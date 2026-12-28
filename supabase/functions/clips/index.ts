// Clip store: every saved movement lands in the brain_clips table, whether or
// not the person is signed in. The service role key lives here, never in the
// page, so nobody has to log in to keep their work.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !service) return json({ error: 'server_misconfigured' }, 500);

  let body: {
    action?: string;
    project?: string;
    clip?: { id: string; name: string; duration: number; tracks: unknown; source?: string };
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_json' }, 400);
  }

  const project = String(body.project ?? '');
  if (!project) return json({ error: 'missing_project' }, 400);

  const headers = {
    apikey: service,
    Authorization: `Bearer ${service}`,
    'Content-Type': 'application/json',
  };
  const base = `${url}/rest/v1/brain_clips`;

  if (body.action === 'list') {
    const res = await fetch(
      `${base}?project_id=eq.${encodeURIComponent(project)}&select=id,name,duration,tracks,source&order=created_at.asc&limit=60`,
      { headers },
    );
    if (!res.ok) return json({ error: 'db_failed', detail: await res.text() }, 500);
    return json({ clips: await res.json() });
  }

  if (body.action === 'save') {
    const clip = body.clip;
    if (!clip?.id || !clip.name || !Array.isArray(clip.tracks)) return json({ error: 'bad_clip' }, 400);
    const res = await fetch(`${base}?on_conflict=id`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        id: clip.id,
        project_id: project,
        name: clip.name,
        duration: clip.duration,
        tracks: clip.tracks,
        source: clip.source ?? 'brain',
      }),
    });
    if (!res.ok) return json({ error: 'db_failed', detail: await res.text() }, 500);
    return json({ saved: true, id: clip.id });
  }

  if (body.action === 'delete') {
    const id = String(body.clip?.id ?? '');
    if (!id) return json({ error: 'missing_id' }, 400);
    const res = await fetch(`${base}?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers });
    if (!res.ok) return json({ error: 'db_failed', detail: await res.text() }, 500);
    return json({ deleted: true, id });
  }

  return json({ error: 'unknown_action' }, 400);
});
