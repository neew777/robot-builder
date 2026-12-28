// The robot's mind, from the browser's side: describe the body, ask the model,
// run the actions it asks for, and keep the thread and the lessons it has been
// taught. The model key never comes near this file: it lives in the Supabase
// edge function at supabase/functions/brain.

import type { RobotProject } from '../types';
import { supabase, supabaseConfigured } from './supabase';
import { validateClip } from './clips';
import type { AnimationClip } from '../types';

export type RobotAction =
  | { kind: 'set_joint'; joint: string; degrees: number }
  | { kind: 'go_to_pose'; name: string }
  | { kind: 'walk'; on: boolean }
  | { kind: 'stop' };

export interface ChatTurn {
  role: 'user' | 'robot';
  content: string;
  actions?: RobotAction[];
  at?: string;
}

export interface Lesson {
  id: string;
  kind: 'fact' | 'correction' | 'skill';
  title: string;
  detail: string;
  payload?: Record<string, number> | null;
}

export interface BrainReply {
  reply: string;
  actions: RobotAction[];
  clip?: AnimationClip;
  error?: 'no_key' | 'no_backend' | 'model_failed' | 'offline';
  detail?: string;
}

/** A short, factual description of the body, for the system prompt. */
export function robotBrief(project: RobotProject): string {
  const movable = project.joints.filter((j) => j.type !== 'fixed');
  const lines: string[] = [];
  lines.push(`Your body: ${project.name}, ${project.links.length} links, ${project.joints.length} joints.`);
  const total = project.links.reduce((sum, l) => sum + l.mass, 0);
  lines.push(`Total mass ${total.toFixed(2)} kg, units ${project.units}, Z up, front is +X.`);
  if (project.notes) lines.push(project.notes);
  lines.push('Movable joints you can drive (name: type, limits in degrees):');
  for (const j of movable.slice(0, 40)) {
    const lim =
      j.type === 'revolute'
        ? `${Math.min(j.limits.lower, j.limits.upper)} to ${Math.max(j.limits.lower, j.limits.upper)}`
        : j.type === 'continuous'
          ? 'no limit'
          : j.type === 'prismatic'
            ? `${j.limits.lower} to ${j.limits.upper} mm`
            : 'ball';
    lines.push(`- ${j.name}: ${j.type}, ${lim}`);
  }
  lines.push(
    'To answer a movement request, return a JSON clip inside a ```clip fenced block: ' +
      '{"name": "dance", "duration": 3.0, "tracks": [{"joint": "<joint name>", "keys": [{"t": 0, "value": 0}, {"t": 0.5, "value": 25}]}]}. ' +
      'Use joint names exactly as listed above. Times are seconds from the start, values are degrees for revolute and continuous joints and millimetres for prismatic ones. ' +
      'Every value must be inside that joint\'s own limits. Give every joint you move at least two keys, and make the first key its resting value.',
  );
  if (project.poses.length) {
    lines.push(`Saved poses you can go to: ${project.poses.map((p) => p.name).join(', ')}.`);
  }
  return lines.join('\n');
}

function sanitize(raw: unknown): RobotAction[] {
  if (!Array.isArray(raw)) return [];
  const out: RobotAction[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    if (a.kind === 'set_joint' && typeof a.joint === 'string' && typeof a.degrees === 'number') {
      out.push({ kind: 'set_joint', joint: a.joint, degrees: a.degrees });
    } else if (a.kind === 'go_to_pose' && typeof a.name === 'string') {
      out.push({ kind: 'go_to_pose', name: a.name });
    } else if (a.kind === 'walk' && typeof a.on === 'boolean') {
      out.push({ kind: 'walk', on: a.on });
    } else if (a.kind === 'stop') {
      out.push({ kind: 'stop' });
    }
    if (out.length >= 3) break;
  }
  return out;
}

/** Offline stand-in used by the build's own tests, and by the app with no backend. */
function stubReply(text: string, project: RobotProject): BrainReply {
  const lower = text.toLowerCase();
  const jointMatch = lower.match(/([a-z]+_[a-z]+_[lr])\D{0,12}(-?\d{1,3})/);
  if (jointMatch) {
    const joint = project.joints.find((j) => j.name.includes(jointMatch[1]));
    if (joint) {
      const degrees = Number(jointMatch[2]);
      return {
        reply: `Moving ${joint.name} to ${degrees} degrees.`,
        actions: [{ kind: 'set_joint', joint: joint.name, degrees }],
      };
    }
  }
  const pose = project.poses.find((p) => lower.includes(p.name.toLowerCase()));
  if (pose) {
    return { reply: `Going to the ${pose.name} pose.`, actions: [{ kind: 'go_to_pose', name: pose.name }] };
  }
  if (lower.includes('walk')) {
    return { reply: 'Walking now. Six legs, one at a time.', actions: [{ kind: 'walk', on: true }] };
  }
  if (lower.includes('stop')) {
    return { reply: 'Stopped.', actions: [{ kind: 'stop' }] };
  }
  return {
    reply: `I am ${project.name}: ${project.links.length} links, ${project.joints.length} joints. Ask me to move a joint, go to a pose, walk or stop.`,
    actions: [],
  };
}

const FREE_ENDPOINT = 'https://text.pollinations.ai/openai';

/** The system prompt, built here because the browser talks to the model directly. */
export function systemPrompt(robot: string, lessons: Lesson[]): string {
  const lines = [
    'You are the mind of the six-legged robot described below.',
    'Speak as that robot, in first person, plainly, in two or three sentences.',
    'You know your own body: your links, your joints, your limits, what you can do.',
    'Never claim a movement your joints cannot make.',
    '',
    robot,
    '',
  ];
  if (lessons.length) {
    lines.push('Things your builder taught you, follow these:');
    for (const l of lessons) {
      lines.push(`- ${l.kind}: ${l.title}${l.detail ? ` - ${l.detail}` : ''}`);
    }
    lines.push('');
  }
  lines.push('When you want to act, end your reply with one fenced block:');
  lines.push('```actions');
  lines.push('[{"kind":"set_joint","joint":"knee_front_l","degrees":30}]');
  lines.push('```');
  lines.push('Allowed kinds: set_joint (joint, degrees), go_to_pose (name),');
  lines.push('walk (on: true or false), stop. At most three actions.');
  lines.push('If you are only talking, omit the block.');
  return lines.join('\n');
}

interface FreeReply {
  text?: string;
  error?: 'limit' | 'offline' | 'model_failed';
  detail?: string;
}

/** Ask the free endpoint directly from the page: no key, no server in between. */
async function askFree(messages: Array<{ role: string; content: string }>): Promise<FreeReply> {
  let res: Response;
  try {
    res = await fetch(FREE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai', messages, max_tokens: 400, temperature: 0.6 }),
    });
  } catch (err) {
    return { error: 'offline', detail: err instanceof Error ? err.message : String(err) };
  }
  if (res.status === 403) {
    return { error: 'limit', detail: 'the endpoint wants a browser challenge (Turnstile)' };
  }
  if (res.status === 402 || res.status === 429) {
    return { error: 'limit', detail: (await res.text()).slice(0, 200) };
  }
  if (!res.ok) {
    return { error: 'model_failed', detail: `${res.status} ${(await res.text()).slice(0, 200)}` };
  }
  try {
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) return { error: 'model_failed', detail: 'empty' };
    return { text };
  } catch (err) {
    return { error: 'model_failed', detail: err instanceof Error ? err.message : String(err) };
  }
}

/** Pull a ```clip block out of a reply, validate it, and report what changed. */
/** When the model answers with a clip and no words, say what the clip is. */
export function clipSummary(clip?: AnimationClip): string {
  if (!clip) return 'I did not have an answer.';
  const joints = clip.tracks.length;
  return `Here is "${clip.name}": ${clip.duration.toFixed(1)} seconds across ${joints} joint${joints === 1 ? '' : 's'}. Playing it now.`;
}

/** Remove a clip block from the words shown to the user. */
export function stripClipBlocks(text: string): string {
  return text
    .replace(/```(?:clip|json|javascript)?\s*\{[\s\S]*?\}\s*```/g, '')
    .replace(/\{\s*"name"[\s\S]*?"tracks"[\s\S]*?\}\s*\}/g, '')
    .trim();
}

export function extractClip(text: string, project: RobotProject): { clip: AnimationClip; notes: string[] } | null {
  const block =
    text.match(/```(?:clip|json|javascript)?\s*(\{[\s\S]*?\})\s*```/) ??
    text.match(/(\{\s*"name"[\s\S]*?"tracks"[\s\S]*?\}\s*\})/);
  if (!block) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(block[1]);
  } catch {
    return null;
  }
  const { clip, warnings, dropped } = validateClip(raw, project);
  if (clip.tracks.length === 0) return null;
  const notes: string[] = [];
  if (warnings.length) {
    notes.push(
      `I clamped ${warnings.length} value${warnings.length === 1 ? '' : 's'} to the joint limits: ` +
        warnings.slice(0, 4).map((w) => `${w.joint} ${w.asked} to ${w.used}`).join(', ') +
        (warnings.length > 4 ? ', and more' : '') + '.',
    );
  }
  if (dropped.length) notes.push(`I ignored joints I do not have: ${dropped.slice(0, 4).join(', ')}.`);
  return { clip: { ...clip, notes }, notes };
}

export async function askBrain(args: {
  project: RobotProject;
  history: ChatTurn[];
  lessons: Lesson[];
  text: string;
}): Promise<BrainReply> {
  const { project, history, lessons, text } = args;

  if (import.meta.env.VITE_BRAIN_STUB) {
    return stubReply(text, project);
  }

  const proxy = Boolean(import.meta.env.VITE_BRAIN_PROXY) && supabaseConfigured && supabase;

  if (!proxy) {
    const messages = [
      { role: 'system', content: systemPrompt(robotBrief(project), lessons) },
      ...history.map((t) => ({ role: t.role === 'user' ? 'user' : 'assistant', content: t.content })),
      { role: 'user', content: text },
    ];
    const out = await askFree(messages);
    if (out.text) {
      const reply = out.text.replace(/```actions[\s\S]*?```/g, '').trim();
      const block = out.text.match(/```actions\s*([\s\S]*?)```/);
      let actions: RobotAction[] = [];
      if (block) {
        try {
          actions = sanitize(JSON.parse(block[1]));
        } catch {
          actions = [];
        }
      }
      const found = extractClip(out.text, project);
      const clean = stripClipBlocks(reply);
      return { reply: clean || clipSummary(found?.clip), actions, clip: found?.clip };
    }
    if (out.error === 'limit') {
      return {
        reply:
          'The free model endpoint will not answer a web page: it asks for a browser challenge, and it also caps free use per network per day. I cannot think until a keyed model is connected. Everything else about me still works.',
        actions: [],
        error: 'model_failed',
        detail: out.detail,
      };
    }
    return {
      reply: 'I could not reach the free model just now. Try me again in a moment.',
      actions: [],
      error: 'offline',
      detail: out.detail,
    };
  }

  if (!supabaseConfigured || !supabase) {
    return {
      reply:
        'I have no model behind me yet: this build has no Supabase project configured, so I cannot think. I can still move if you drive me from the Pose tab.',
      actions: [],
      error: 'no_backend',
    };
  }

  const messages = [...history, { role: 'user' as const, content: text }].map((t) => ({
    role: t.role,
    content: t.content,
  }));

  try {
    const { data, error } = await supabase.functions.invoke('brain', {
      body: {
        robot: robotBrief(project),
        lessons: lessons.map((l) => `${l.kind}: ${l.title}${l.detail ? ` - ${l.detail}` : ''}`),
        messages,
      },
    });
    if (error) {
      return {
        reply:
          'I am not connected to a model yet, so I cannot think. The app works; the server side has not been switched on.',
        actions: [],
        error: 'offline',
        detail: error.message,
      };
    }
    if (data?.error === 'no_key') {
      return {
        reply:
          'My mind is not switched on yet: the server has no model key configured. Tell the person who built me to set MODEL_API_KEY, and I will start thinking.',
        actions: [],
        error: 'no_key',
      };
    }
    if (data?.error) {
      return {
        reply: 'I am not connected to a model yet, so I cannot think. The server side has not been switched on.',
        actions: [],
        error: 'model_failed',
        detail: data.detail,
      };
    }
    const raw = String(data?.reply ?? '');
    const found = extractClip(raw, project);
    return {
      reply: stripClipBlocks(raw) || clipSummary(found?.clip),
      actions: sanitize(data?.actions),
      clip: found?.clip,
    };
  } catch (err) {
    return {
      reply:
        'I am not connected to a model yet, so I cannot think. The app works; the server side has not been switched on.',
      actions: [],
      error: 'offline',
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

/* ---------- storage: Supabase when signed in, this browser otherwise ---------- */

const LOCAL_THREAD = 'robotbuilder.brain.thread.v1';
const LOCAL_LESSONS = 'robotbuilder.brain.lessons.v1';

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage can be off; the session still works in memory */
  }
}

export async function loadThread(projectId: string): Promise<ChatTurn[]> {
  if (supabase) {
    const { data: session } = await supabase.auth.getSession();
    if (session.session) {
      const { data } = await supabase
        .from('brain_messages')
        .select('role, content, actions, created_at')
        .eq('project_id', projectId)
        .order('created_at', { ascending: true })
        .limit(200);
      if (data?.length) {
        return data.map((row) => ({
          role: row.role === 'user' ? 'user' : 'robot',
          content: row.content,
          actions: sanitize(row.actions),
          at: row.created_at,
        }));
      }
    }
  }
  const all = readLocal<Record<string, ChatTurn[]>>(LOCAL_THREAD, {});
  return all[projectId] ?? [];
}

export async function appendTurn(projectId: string, turn: ChatTurn): Promise<void> {
  if (supabase) {
    const { data: session } = await supabase.auth.getSession();
    if (session.session) {
      await supabase.from('brain_messages').insert({
        user_id: session.session.user.id,
        project_id: projectId,
        role: turn.role,
        content: turn.content,
        actions: turn.actions ?? [],
      });
      return;
    }
  }
  const all = readLocal<Record<string, ChatTurn[]>>(LOCAL_THREAD, {});
  all[projectId] = [...(all[projectId] ?? []), turn].slice(-200);
  writeLocal(LOCAL_THREAD, all);
}

export async function loadLessons(projectId: string): Promise<Lesson[]> {
  if (supabase) {
    const { data: session } = await supabase.auth.getSession();
    if (session.session) {
      const { data } = await supabase
        .from('brain_lessons')
        .select('id, kind, title, detail, payload')
        .eq('project_id', projectId)
        .order('created_at', { ascending: true })
        .limit(100);
      if (data?.length) {
        return data.map((row) => ({
          id: row.id,
          kind: row.kind as Lesson['kind'],
          title: row.title,
          detail: row.detail ?? '',
          payload: row.payload ?? null,
        }));
      }
    }
  }
  const all = readLocal<Record<string, Lesson[]>>(LOCAL_LESSONS, {});
  return all[projectId] ?? [];
}

export async function saveLesson(projectId: string, lesson: Lesson): Promise<void> {
  if (supabase) {
    const { data: session } = await supabase.auth.getSession();
    if (session.session) {
      await supabase.from('brain_lessons').insert({
        user_id: session.session.user.id,
        project_id: projectId,
        kind: lesson.kind,
        title: lesson.title,
        detail: lesson.detail,
        payload: lesson.payload ?? null,
      });
      return;
    }
  }
  const all = readLocal<Record<string, Lesson[]>>(LOCAL_LESSONS, {});
  all[projectId] = [...(all[projectId] ?? []), lesson];
  writeLocal(LOCAL_LESSONS, all);
}

// ---------------------------------------------------------------- clips

const LOCAL_CLIPS = 'rb.clips.v1';

export async function saveClip(projectId: string, clip: AnimationClip): Promise<'db' | 'local'> {
  if (supabase && supabaseConfigured) {
    try {
      const { data, error } = await supabase.functions.invoke('clips', {
        body: { action: 'save', project: projectId, clip },
      });
      if (!error && (data as { saved?: boolean })?.saved) return 'db';
    } catch {
      // fall through to the local copy, which the UI marks as local
    }
  }
  const all = readLocal<Record<string, AnimationClip[]>>(LOCAL_CLIPS, {});
  all[projectId] = [...(all[projectId] ?? []).filter((c) => c.id !== clip.id), { ...clip, storage: 'local' }];
  writeLocal(LOCAL_CLIPS, all);
  return 'local';
}

export async function loadClips(projectId: string): Promise<AnimationClip[]> {
  const local = readLocal<Record<string, AnimationClip[]>>(LOCAL_CLIPS, {})[projectId] ?? [];
  if (supabase && supabaseConfigured) {
    try {
      const { data, error } = await supabase.functions.invoke('clips', {
        body: { action: 'list', project: projectId },
      });
      const rows = (data as { clips?: Array<Record<string, unknown>> })?.clips;
      if (!error && Array.isArray(rows)) {
        const fromDb: AnimationClip[] = rows.map((row) => ({
          id: String(row.id),
          name: String(row.name),
          duration: Number(row.duration),
          tracks: (row.tracks ?? []) as AnimationClip['tracks'],
          source: 'brain' as const,
          storage: 'db' as const,
        }));
        const seen = new Set(fromDb.map((c) => c.id));
        return [...fromDb, ...local.filter((c) => !seen.has(c.id))];
      }
    } catch {
      // offline: the local copy is all we have
    }
  }
  return local;
}

export async function removeClip(projectId: string, clipId: string): Promise<void> {
  if (supabase && supabaseConfigured) {
    try {
      await supabase.functions.invoke('clips', {
        body: { action: 'delete', project: projectId, clip: { id: clipId } },
      });
    } catch {
      // the local delete below still runs
    }
  }
  const all = readLocal<Record<string, AnimationClip[]>>(LOCAL_CLIPS, {});
  all[projectId] = (all[projectId] ?? []).filter((c) => c.id !== clipId);
  writeLocal(LOCAL_CLIPS, all);
}
