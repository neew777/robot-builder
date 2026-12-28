// OPTIONAL PATH - NOT DEPLOYED, NOT USED BY THE APP.
// The app calls a keyless free endpoint straight from the page, so nothing here
// is required to run. This function exists for the day a keyed model is wanted:
// deploy it, set MODEL_API_KEY, and build the app with VITE_BRAIN_PROXY=1.
//
// The robot's mind. This is the only place the model key lives.
//
// Deploy: supabase functions deploy brain
// Secret: supabase secrets set MODEL_API_KEY=...
//
// The browser posts the conversation, the robot's own description and the
// lessons it was taught. This function adds the system prompt, calls a model
// and returns a reply plus a validated action list.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const KINDS = ["set_joint", "go_to_pose", "walk", "stop"];

type Turn = { role: "user" | "robot"; content: string };

function systemPrompt(robot: string, lessons: string[]): string {
  const lines = [
    "You are the mind of the six-legged robot described below.",
    "Speak as that robot, in first person, plainly, two or three sentences.",
    "You know your own body: links, joints, limits, what you can do.",
    "Never claim a movement your joints cannot make.",
    "",
    robot,
    "",
  ];
  if (lessons.length) {
    lines.push("Things your builder taught you, follow these:");
    for (const l of lessons) lines.push("- " + l);
    lines.push("");
  }
  lines.push("To act, end your reply with one fenced block:");
  lines.push("```actions");
  lines.push('[{"kind":"set_joint","joint":"knee_front_l","degrees":30}]');
  lines.push("```");
  lines.push("Kinds: set_joint (joint, degrees), go_to_pose (name),");
  lines.push("walk (on true or false), stop. At most three actions.");
  lines.push("If you are only talking, omit the block.");
  return lines.join("\n");
}

function pick(raw: unknown): unknown[] {
  if (!Array.isArray(raw)) return [];
  const out: unknown[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const a = item as Record<string, unknown>;
    if (KINDS.includes(String(a.kind))) out.push(a);
    if (out.length >= 3) break;
  }
  return out;
}

function parseActions(text: string): unknown[] {
  const m = text.match(/```actions\s*([\s\S]*?)```/);
  if (!m) return [];
  try {
    return pick(JSON.parse(m[1]));
  } catch {
    return [];
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

type Call = {
  name: string;
  url: string;
  model: string;
  headers: Record<string, string>;
};

async function listModels(url: string, headers: Record<string, string>): Promise<string[]> {
  try {
    const res = await fetch(url, { headers });
    if (!res.ok) return [];
    const data = await res.json();
    const ids = (data?.data ?? []).map((m: { id?: string }) => m.id).filter(Boolean);
    return ids as string[];
  } catch {
    return [];
  }
}

async function callModel(
  call: Call,
  messages: unknown[],
): Promise<{ text: string } | { error: string }> {
  const res = await fetch(call.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...call.headers },
    body: JSON.stringify({
      model: call.model,
      messages,
      max_tokens: 400,
      temperature: 0.6,
    }),
  });
  if (!res.ok) {
    const detail = await res.text();
    return { error: res.status + " " + detail.slice(0, 240) };
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) {
    return { error: "empty reply" };
  }
  return { text };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }

  let body: { robot?: string; lessons?: string[]; messages?: Turn[] };
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  const messages = [
    {
      role: "system",
      content: systemPrompt(body.robot ?? "", body.lessons ?? []),
    },
    ...(body.messages ?? []).map((m) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: m.content,
    })),
  ];

  const key = (Deno.env.get("MODEL_API_KEY") ?? "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
  const calls: Call[] = [];
  if (key) {
    calls.push({
      name: "groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      model: Deno.env.get("MODEL_NAME") ?? "openai/gpt-oss-120b",
      headers: { Authorization: "Bearer " + key },
    });
    calls.push({
      name: "openrouter",
      url: "https://openrouter.ai/api/v1/chat/completions",
      model: Deno.env.get("OPENROUTER_MODEL") ??
        "meta-llama/llama-3.3-70b-instruct:free",
      headers: { Authorization: "Bearer " + key },
    });
  }
  calls.push({
    name: "pollinations",
    url: "https://text.pollinations.ai/openai",
    model: "openai",
    headers: {},
  });

  // Diagnostic: ask only the keyed provider and report exactly what it said.
  if ((body as { probe?: boolean }).probe) {
    const groq = calls.find((c) => c.name === "groq");
    if (!groq) return json({ probe: true, keyed: false, note: "no MODEL_API_KEY in secrets" });
    const out = await callModel(groq, messages);
    const models = await listModels("https://api.groq.com/openai/v1/models", groq.headers);
    return json({
      probe: true,
      keyed: true,
      keyLength: key.length,
      model: groq.model,
      result: "text" in out ? { ok: true, sample: out.text.slice(0, 120) } : { ok: false, error: out.error },
      models: models.slice(0, 15),
    });
  }

  const tried: string[] = [];
  const failures: Record<string, string> = {};
  for (const call of calls) {
    tried.push(call.name);
    const out = await callModel(call, messages);
    if ("error" in out) failures[call.name] = out.error;
    if ("text" in out) {
      const reply = out.text.replace(/```actions[\s\S]*?```/g, "").trim();
      return json({
        reply,
        actions: parseActions(out.text),
        provider: call.name,
      });
    }
    if (call === calls[calls.length - 1]) {
      const groq = calls.find((c) => c.name === "groq");
      if (groq && /40[04]|model_not_found|does not exist/i.test(failures.groq ?? "")) {
        const models = await listModels("https://api.groq.com/openai/v1/models", groq.headers);
        failures.groq_models = models.slice(0, 12).join(", ") || "none returned";
      }
      return json({
        error: "model_failed",
        provider: call.name,
        tried,
        failures,
        detail: out.error,
      });
    }
  }
  return json({ error: "model_failed", tried });
});

const _unused = 0;
