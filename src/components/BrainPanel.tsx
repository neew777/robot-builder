import { useEffect, useMemo, useRef, useState } from 'react';
import { useBuilder } from '../store';
import {
  askBrain,
  appendTurn,
  loadLessons,
  loadThread,
  loadClips,
  saveClip,
  removeClip,
  saveLesson,
  type ChatTurn,
  type Lesson,
  type RobotAction,
} from '../lib/brain';
import type { AnimationClip } from '../types';
import { parseInstruction } from '../lib/instruction';

function describe(action: RobotAction): string {
  if (action.kind === 'set_joint') return `${action.joint} to ${action.degrees} deg`;
  if (action.kind === 'go_to_pose') return `pose ${action.name}`;
  if (action.kind === 'walk') return action.on ? 'walk' : 'stand still';
  return 'stop';
}

export function BrainPanel() {
  const project = useBuilder((s) => s.project);
  const setAngle = useBuilder((s) => s.setAngle);
  const applyPose = useBuilder((s) => s.applyPose);
  const setGait = useBuilder((s) => s.setGait);
  const setPhysics = useBuilder((s) => s.setPhysics);
  const savePose = useBuilder((s) => s.savePose);
  const addClip = useBuilder((s) => s.addClip);
  const deleteClip = useBuilder((s) => s.deleteClip);
  const setClipPlaying = useBuilder((s) => s.setClipPlaying);
  const clipPlaying = useBuilder((s) => s.clipPlaying);
  const room = useBuilder((s) => s.room);
  const setWorldTarget = useBuilder((s) => s.setWorldTarget);
  const setWorldNote = useBuilder((s) => s.setWorldNote);
  const clips = project.clips ?? [];
  const angles = useBuilder((s) => s.angles);

  const [thread, setThread] = useState<ChatTurn[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [fact, setFact] = useState('');
  const [pendingClip, setPendingClip] = useState<AnimationClip | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [t, l, saved] = await Promise.all([
        loadThread(project.id),
        loadLessons(project.id),
        loadClips(project.id),
      ]);
      if (!alive) return;
      setThread(t);
      setLessons(l);
      const known = new Set((useBuilder.getState().project.clips ?? []).map((c) => c.id));
      for (const clip of saved) if (!known.has(clip.id)) addClip(clip);
    })();
    return () => {
      alive = false;
    };
  }, [project.id]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    // Put the newest message fully in view, and scroll the panel too when it
    // is taller than the sheet the phone gives us.
    const last = el.lastElementChild as HTMLElement | null;
    if (!last) {
      el.scrollTop = el.scrollHeight;
      return;
    }
    // A reply taller than the panel cannot be shown whole, so show its first
    // line: landing on its last line looks like the robot did not answer.
    if (last.offsetHeight > el.clientHeight - 8) {
      el.scrollTop = Math.max(0, el.scrollTop + (last.getBoundingClientRect().top - el.getBoundingClientRect().top) - 4);
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }, [thread.length, busy]);

  function run(action: RobotAction): string {
    if (action.kind === 'set_joint') {
      const joint = project.joints.find((j) => j.name === action.joint);
      if (!joint) return `${action.joint} is not one of my joints`;
      setAngle(joint.id, action.degrees);
      return `moved ${action.joint} to ${action.degrees} deg`;
    }
    if (action.kind === 'go_to_pose') {
      const pose = project.poses.find((p) => p.name.toLowerCase() === action.name.toLowerCase());
      if (!pose) return `I have no pose called ${action.name}`;
      applyPose(pose.id);
      return `went to ${pose.name}`;
    }
    if (action.kind === 'walk') {
      setPhysics(action.on);
      setGait({ enabled: action.on });
      return action.on ? 'started walking' : 'stopped walking';
    }
    setGait({ enabled: false });
    return 'stopped';
  }

  async function send() {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    setBusy(true);
    setNote(null);
    const userTurn: ChatTurn = { role: 'user', content: text };
    setThread((t) => [...t, userTurn]);
    await appendTurn(project.id, userTurn);

    // A place instruction is handled here, without a model: it has to work with
    // no network, and the answer comes back in the language it was asked in.
    const instruction = parseInstruction(text, room);
    if (instruction) {
      setPhysics(true);
      setGait({ enabled: true });
      setWorldTarget(instruction.target);
      setWorldNote(instruction.reply);
      const robotTurn: ChatTurn = { role: 'robot', content: instruction.reply };
      setThread((t) => [...t, robotTurn]);
      await appendTurn(project.id, robotTurn);
      setBusy(false);
      return;
    }

    const answer = await askBrain({ project, history: thread, lessons, text });
    const done: string[] = [];
    for (const action of answer.actions) done.push(run(action));
    const robotTurn: ChatTurn = {
      role: 'robot',
      content: answer.reply || 'I did not have an answer.',
      actions: answer.actions,
    };
    setThread((t) => [...t, robotTurn]);
    await appendTurn(project.id, robotTurn);
    if (answer.clip) {
      setPendingClip(answer.clip);
      setClipPlaying({ clipId: answer.clip.id, startedAt: performance.now() });
      if (answer.clip.notes?.length) setNote(answer.clip.notes.join(' '));
    }
    if (done.length) setNote(`I ${done.join(', ')}.`);
    else if (answer.error === 'no_key') setNote('No model key is configured on the server, so I cannot think yet.');
    else if (answer.error === 'no_backend') setNote('This build has no Supabase project configured.');
    else if (answer.error === 'offline' || answer.error === 'model_failed')
      setNote('Not connected: the free endpoint refused, and no keyed model is set up yet.');
    setBusy(false);
  }

  async function teach(kind: Lesson['kind'], title: string, detail: string, payload?: Record<string, number>) {
    const lesson: Lesson = { id: `${Date.now()}`, kind, title, detail, payload: payload ?? null };
    setLessons((l) => [...l, lesson]);
    await saveLesson(project.id, lesson);
    setNote(`Learned: ${title}`);
  }

  const canSaveSkill = useMemo(() => Object.keys(angles).length > 0, [angles]);

  return (
    <div className="panel-body brain">
      <div className="brain-thread" ref={listRef}>
        {thread.length === 0 ? (
          <p className="field-note">
            Talk to {project.name}. It knows its own {project.links.length} links and{' '}
            {project.joints.length} joints, and it can move them. Try "lift your front left knee to
            30 degrees", "walk", or "stop".
          </p>
        ) : null}
        {thread.map((turn, i) => (
          <div key={i} className={`brain-turn ${turn.role}`}>
            <div className="brain-who">{turn.role === 'user' ? 'You' : project.name}</div>
            <div className="brain-text">{turn.content}</div>
            {turn.actions?.length ? (
              <div className="brain-actions">
                {turn.actions.map((a, j) => (
                  <span key={j} className="brain-chip">
                    {describe(a)}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ))}
        {busy ? <div className="brain-turn robot"><div className="brain-who">{project.name}</div><div className="brain-text muted">thinking...</div></div> : null}
      </div>

      {pendingClip ? (
        <div className="clip-card">
          <div className="clip-head">
            <strong>{pendingClip.name}</strong>
            <span>{pendingClip.duration.toFixed(1)}s · {pendingClip.tracks.length} joints</span>
          </div>
          {pendingClip.notes?.length ? <p className="field-note">{pendingClip.notes.join(' ')}</p> : null}
          <div className="clip-actions">
            <button type="button" className="ghost-button" onClick={() => setClipPlaying({ clipId: pendingClip.id, startedAt: performance.now() })}>Play</button>
            <button type="button" className="ghost-button" onClick={() => { addClip(pendingClip); void saveClip(project.id, pendingClip); setPendingClip(null); setNote(`Saved "${pendingClip.name}" to the library.`); }}>Keep it</button>
            <button type="button" className="ghost-button" onClick={() => setPendingClip(null)}>Discard</button>
          </div>
        </div>
      ) : null}

      {clips.length ? (
        <div className="clip-list">
          <span className="field-label">Saved moves</span>
          {clips.map((clip) => (
            <div key={clip.id} className="clip-row">
              <button type="button" className={`clip-name${clipPlaying?.clipId === clip.id ? ' is-playing' : ''}`} onClick={() => setClipPlaying({ clipId: clip.id, startedAt: performance.now() })}>
                {clip.name}
                <span>{clip.duration.toFixed(1)}s{clip.storage === 'local' ? ' · this browser only' : ''}</span>
              </button>
              <button type="button" className="ghost-button compact" onClick={() => { deleteClip(clip.id); void removeClip(project.id, clip.id); setNote(`Deleted "${clip.name}".`); }}>Delete</button>
            </div>
          ))}
        </div>
      ) : null}

      {note ? <p className="field-note">{note}</p> : null}
      <p className="field-note">
        Thinking runs on a small server function, so no key ever sits in this page. The function
        tries a keyed model first and falls back to a free public one. The free one caps itself at
        one reply every 45 seconds per network, so if it says it is out of replies for a moment, that
        is why. Whatever answered is named under each reply.
      </p>

      <div className="brain-compose">
        <input
          value={draft}
          placeholder="Say something to your robot"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void send();
          }}
        />
        <button type="button" onClick={() => void send()} disabled={busy || !draft.trim()}>
          Send
        </button>
      </div>

      <section className="joint-group">
        <h3>Teach it</h3>
        <div className="brain-compose">
          <input
            value={fact}
            placeholder="A fact or a correction, e.g. my knees bend backwards"
            onChange={(e) => setFact(e.target.value)}
          />
          <button
            type="button"
            disabled={!fact.trim()}
            onClick={() => {
              void teach('fact', fact.trim(), '');
              setFact('');
            }}
          >
            Add
          </button>
        </div>
        <button
          type="button"
          className="ghost-button"
          disabled={!canSaveSkill}
          onClick={() => {
            const name = `skill ${lessons.filter((l) => l.kind === 'skill').length + 1}`;
            void teach('skill', name, 'current joint angles', angles);
          }}
        >
          Save the current pose as a skill
        </button>
        <p className="field-note">
          {lessons.length
            ? `${lessons.length} lesson${lessons.length === 1 ? '' : 's'} stored for this robot. They go into its prompt every time it answers.`
            : 'Nothing taught yet. Corrections and facts you add are stored against this robot and fed back into its prompt.'}
        </p>
      </section>
    </div>
  );
}
