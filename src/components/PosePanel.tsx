import { useEffect, useMemo, useRef, useState } from 'react';
import type { RobotJoint, RobotProject } from '../types';
import { buildTree } from '../lib/kinematics';
import { useBuilder } from '../store';
import { parseInstruction, unknownReply } from '../lib/instruction';

function rangeFor(joint: RobotJoint): { min: number; max: number; step: number; unit: string } {
  if (joint.type === 'prismatic') {
    return {
      min: Math.min(joint.limits.lower, joint.limits.upper),
      max: Math.max(joint.limits.lower, joint.limits.upper),
      step: 1,
      unit: 'mm',
    };
  }
  if (joint.type === 'revolute') {
    return {
      min: Math.min(joint.limits.lower, joint.limits.upper),
      max: Math.max(joint.limits.lower, joint.limits.upper),
      step: 1,
      unit: '°',
    };
  }
  return { min: -180, max: 180, step: 1, unit: '°' };
}

/** Groups joints by the limb they hang from: the child of the root that owns them. */
function groupJoints(project: RobotProject) {
  const tree = buildTree(project);
  const byId = new Map(project.links.map((l) => [l.id, l]));
  const parentOf = tree.parentJoint;
  const groups = new Map<string, { label: string; joints: RobotJoint[] }>();

  const limbOf = (linkId: string): string => {
    let current = linkId;
    for (let guard = 0; guard < 64; guard += 1) {
      const joint = parentOf.get(current);
      if (!joint) return linkId;
      if (joint.parentLinkId === project.rootLinkId) return current;
      current = joint.parentLinkId;
    }
    return linkId;
  };

  for (const joint of project.joints) {
    if (joint.type === 'fixed') continue;
    const limb = limbOf(joint.childLinkId);
    const label = byId.get(limb)?.name ?? 'Other';
    const group = groups.get(limb) ?? { label, joints: [] };
    group.joints.push(joint);
    groups.set(limb, group);
  }
  return [...groups.values()];
}

function Slider({ joint }: { joint: RobotJoint }) {
  const value = useBuilder((s) => s.angles[joint.id] ?? 0);
  const setAngle = useBuilder((s) => s.setAngle);
  const { min, max, step, unit } = rangeFor(joint);
  const centred = joint.type === 'continuous' || joint.type === 'ball';
  return (
    <label className="joint-row">
      <span className="joint-name" title={joint.name}>
        {joint.name}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(Math.max(value, min), max)}
        onChange={(e) => setAngle(joint.id, Number(e.target.value))}
        aria-label={`${joint.name} angle`}
      />
      <span className={`joint-value${centred && value === 0 ? ' is-zero' : ''}`}>
        {Math.round(value)}
        {unit}
      </span>
    </label>
  );
}

export function PosePanel() {
  const project = useBuilder((s) => s.project);
  const playing = useBuilder((s) => s.playing);
  const setPlaying = useBuilder((s) => s.setPlaying);
  const setAngles = useBuilder((s) => s.setAngles);
  const savePose = useBuilder((s) => s.savePose);
  const applyPose = useBuilder((s) => s.applyPose);
  const deletePose = useBuilder((s) => s.deletePose);
  const setPoseDuration = useBuilder((s) => s.setPoseDuration);
  const resetAngles = useBuilder((s) => s.resetAngles);
  const settle = useBuilder((s) => s.settle);
  const physics = useBuilder((s) => s.physics);
  const setPhysics = useBuilder((s) => s.setPhysics);
  const worldTarget = useBuilder((s) => s.worldTarget);
  const setWorldTarget = useBuilder((s) => s.setWorldTarget);
  const worldNote = useBuilder((s) => s.worldNote);
  const setRoomMode = useBuilder((s) => s.setRoomMode);
  const room = useBuilder((s) => s.room);
  const nudgeRoomItem = useBuilder((s) => s.nudgeRoomItem);
  const resizeRoomItem = useBuilder((s) => s.resizeRoomItem);
  const removeRoomItem = useBuilder((s) => s.removeRoomItem);
  const addRoomItem = useBuilder((s) => s.addRoomItem);
  const setWorldNote = useBuilder((s) => s.setWorldNote);
  const gait = useBuilder((s) => s.gait);
  const setGait = useBuilder((s) => s.setGait);
  const status = useBuilder((s) => s.physicsStatus);
  const angles = useBuilder((s) => s.angles);
  const [poseName, setPoseName] = useState('');

  const groups = useMemo(() => groupJoints(project), [project]);
  const movable = useMemo(() => project.joints.filter((j) => j.type !== 'fixed'), [project]);

  // play the pose sequence: ease from the current angles into each pose in turn
  const raf = useRef<number | null>(null);
  useEffect(() => {
    if (!playing || project.poses.length === 0) return;
    let index = 0;
    let startedAt = performance.now();
    let from: Record<string, number> = { ...angles };
    let cancelled = false;

    const step = (now: number) => {
      if (cancelled) return;
      const pose = project.poses[index % project.poses.length];
      const duration = Math.max(120, pose.durationMs);
      const t = Math.min(1, (now - startedAt) / duration);
      const eased = t * t * (3 - 2 * t);
      const next: Record<string, number> = {};
      for (const joint of movable) {
        const a = from[joint.id] ?? 0;
        const b = pose.angles[joint.id] ?? 0;
        next[joint.id] = a + (b - a) * eased;
      }
      setAngles(next);
      if (t >= 1) {
        index += 1;
        from = { ...next };
        startedAt = now;
        if (index >= project.poses.length) {
          // hold the last pose, then stop
          setPlaying(false);
          return;
        }
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => {
      cancelled = true;
      if (raf.current) cancelAnimationFrame(raf.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, project.poses]);

  /**
   * One parser for both panels. If the words do not name a place we say so and
   * stand still: the old version quietly walked to the corner, which looks like
   * it worked and is the worst kind of wrong.
   */
  const goTo = (text: string) => {
    const instruction = parseInstruction(text, room);
    if (!instruction) {
      setWorldTarget(null);
      setWorldNote(unknownReply(text));
      return;
    }
    setPhysics(true);
    setGait({ ...gait, enabled: true });
    setWorldTarget(instruction.target);
    setWorldNote(instruction.reply);
  };

  return (
    <div className="panel-body">
      <section className="joint-group">
        <h3>Room</h3>
        <label className="textfield">
          <span>Say where to go</span>
          <input type="text" defaultValue="go to the table" placeholder="go to the table" id="world-instruction"
            onKeyDown={(e) => { if (e.key === 'Enter') goTo((e.target as HTMLInputElement).value); }} />
        </label>
        <div className="chips chips-wrap">
          {[...room.filter((item) => item.kind === 'object').map((item) => item.name), 'corner', 'home'].map(
            (spot) => (
              <button key={spot} type="button" className="chip" onClick={() => goTo(`go to the ${spot}`)}>
                go to the {spot}
              </button>
            ),
          )}
        </div>
        {worldTarget ? (
          <p className="field-note">
            Target {worldTarget.x.toFixed(2)}, {worldTarget.y.toFixed(2)} m{worldNote ? ` · ${worldNote}` : ''}
          </p>
        ) : worldNote ? (
          <p className="field-note">{worldNote}</p>
        ) : (
          <p className="field-note">
            A 3.2 x 2.6 m room with walls, a table and a crate. Turn physics on and pick a place to go.
          </p>
        )}
        <button type="button" className="ghost-button compact" onClick={() => setRoomMode(true)}>
          Watch full screen
        </button>

        <div className="room-editor">
          <p className="field-note">
            Move a wall or a piece of furniture: the room, the collisions and the planner all follow.
            Editing rebuilds the physics world, so the robot starts again from the middle of the room.
          </p>
          {room
            .filter((item) => item.kind !== 'floor')
            .map((item) => (
              <div key={item.name} className="room-row">
                <span className="room-name">{item.name}</span>
                <button type="button" className="mini-button" aria-label={`${item.name} west`} onClick={() => nudgeRoomItem(item.name, -0.1, 0)}>←</button>
                <button type="button" className="mini-button" aria-label={`${item.name} east`} onClick={() => nudgeRoomItem(item.name, 0.1, 0)}>→</button>
                <button type="button" className="mini-button" aria-label={`${item.name} south`} onClick={() => nudgeRoomItem(item.name, 0, -0.1)}>↓</button>
                <button type="button" className="mini-button" aria-label={`${item.name} north`} onClick={() => nudgeRoomItem(item.name, 0, 0.1)}>↑</button>
                <button type="button" className="mini-button" aria-label={`${item.name} smaller`} onClick={() => resizeRoomItem(item.name, -0.1)}>−</button>
                <button type="button" className="mini-button" aria-label={`${item.name} bigger`} onClick={() => resizeRoomItem(item.name, 0.1)}>+</button>
                <button type="button" className="mini-button" aria-label={`remove ${item.name}`} onClick={() => removeRoomItem(item.name)}>✕</button>
              </div>
            ))}
          <div className="chips chips-wrap">
            <button type="button" className="chip" onClick={() => addRoomItem('wall')}>add wall</button>
            <button type="button" className="chip" onClick={() => addRoomItem('object')}>add box</button>
          </div>
        </div>
      </section>
      <section className="joint-group">
        <h3>Physics</h3>
        <label className="toggle">
          <input type="checkbox" checked={physics} onChange={(e) => setPhysics(e.target.checked)} />
          <span>Rigid-body physics</span>
        </label>
        {physics ? (
          <>
            <p className="field-note">
              {status
                ? `Body ${(status.height * 1000).toFixed(0)} mm up · tilt ${status.tilt.toFixed(0)}° · ${(status.speed * 100).toFixed(1)} cm/s · path ${(status.walked * 1000).toFixed(0)} mm · ${status.fps} fps${status.stuck ? ` · ${status.stuck}` : ''}`
                : 'Starting the physics world...'}
            </p>
            <label className="toggle">
              <input
                type="checkbox"
                checked={gait.enabled}
                onChange={(e) => setGait({ enabled: e.target.checked })}
              />
              <span>Walk: wave gait</span>
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={gait.push}
                onChange={(e) => setGait({ push: e.target.checked })}
              />
              <span>Debug: drag the body forward (not the walk)</span>
            </label>
            <label className="joint-row">
              <span className="joint-name">Cycle</span>
              <input type="range" min={800} max={3000} step={50} value={gait.periodMs}
                onChange={(e) => setGait({ periodMs: Number(e.target.value) })} />
              <span className="joint-value">{(gait.periodMs / 1000).toFixed(1)}s</span>
            </label>
            <label className="joint-row">
              <span className="joint-name">Stride</span>
              <input type="range" min={5} max={90} step={1} value={gait.strideDeg}
                onChange={(e) => setGait({ strideDeg: Number(e.target.value) })} />
              <span className="joint-value">{gait.strideDeg} deg</span>
            </label>
            <p className="field-note">Step height per leg, degrees. The rear pair needs more
              than the front to clear the same height.</p>
            <div className="leg-lift-grid">
              {['front_l', 'mid_l', 'rear_l', 'front_r', 'mid_r', 'rear_r'].map((k) => (
                <label className="leg-lift" key={k}>
                  <span>{k.replace('_', ' ')}</span>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    step={0.5}
                    value={gait.liftByLeg?.[k] ?? gait.liftDeg}
                    onChange={(e) =>
                      setGait({
                        liftByLeg: { ...(gait.liftByLeg ?? {}), [k]: Number(e.target.value) },
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <p className="field-note">
              Browser model vs the exported MJCF: every link is a box here, so a cylinder or capsule
              touches the ground as its bounding box; prismatic joints are locked; there is no
              self-collision. The MJCF keeps true primitives and real joint types, so it is the
              reference model.
            </p>
          </>
        ) : (
          <p className="field-note">
            Off: the viewport shows the kinematic pose. Turn it on to let gravity, contact and the
            joints move the robot.
          </p>
        )}
      </section>
      <div className="pose-actions">
        <button type="button" className="ghost-button" onClick={() => resetAngles()}>
          Zero all
        </button>
        <button
          type="button"
          className="ghost-button"
          onClick={() => settle()}
          title="Drop the joints toward the lowest centre of mass within their limits"
        >
          Settle
        </button>
        <button
          type="button"
          className={playing ? 'primary-button compact' : 'ghost-button'}
          onClick={() => setPlaying(!playing)}
          disabled={project.poses.length === 0}
        >
          {playing ? 'Stop' : 'Play poses'}
        </button>
      </div>
      <p className="panel-hint">
        Settle is a <strong>kinematic</strong> gravity preview: joints step toward the lowest centre
        of mass inside their limits. It is not rigid-body physics; the exported MJCF is.
      </p>

      {movable.length === 0 ? (
        <p className="panel-hint">This robot has no movable joints yet.</p>
      ) : (
        groups.map((group) => (
          <section key={group.label} className="joint-group">
            <h3>{group.label}</h3>
            {group.joints.map((joint) => (
              <Slider key={joint.id} joint={joint} />
            ))}
          </section>
        ))
      )}

      <section className="joint-group">
        <h3>Poses</h3>
        <div className="pose-save">
          <input
            type="text"
            placeholder="Pose name"
            value={poseName}
            onChange={(e) => setPoseName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                savePose(poseName);
                setPoseName('');
              }
            }}
          />
          <button
            type="button"
            className="mini-button"
            onClick={() => {
              savePose(poseName);
              setPoseName('');
            }}
          >
            Save pose
          </button>
        </div>
        {project.poses.length === 0 ? (
          <p className="panel-hint">No poses yet. Move the joints, then save one.</p>
        ) : (
          <ul className="pose-list">
            {project.poses.map((pose, i) => (
              <li key={pose.id}>
                <button type="button" className="pose-apply" onClick={() => applyPose(pose.id)}>
                  <span className="pose-index">{i + 1}</span>
                  <span className="pose-name">{pose.name}</span>
                </button>
                <label className="pose-duration">
                  <input
                    type="number"
                    min={60}
                    step={100}
                    value={pose.durationMs}
                    onChange={(e) => setPoseDuration(pose.id, Number(e.target.value))}
                    aria-label={`${pose.name} duration`}
                  />
                  <span>ms</span>
                </label>
                <button
                  type="button"
                  className="icon-button is-danger"
                  aria-label={`Delete ${pose.name}`}
                  onClick={() => deletePose(pose.id)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
