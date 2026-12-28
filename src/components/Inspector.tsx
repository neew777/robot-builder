import type { JointType, LinkShape, RobotJoint, RobotLink, RobotProject, Vec3 } from '../types';
import { JOINT_TYPES } from '../types';
import { formatInertia } from '../lib/geometry';
import { computeWorld } from '../lib/kinematics';
import { useBuilder } from '../store';
import { NumberField, VectorField } from './fields';
import { useMemo, useState } from 'react';
import { PRESETS, applyPreset } from '../lib/materials';
import { importMeshFile, makeCustom, customExtents } from '../lib/custommesh';
import { checkJoints } from '../lib/structural';
import { PROFILE_SHAPES, buildProfile, type ProfileSpec } from '../lib/profile';
import { parseBody, generateBody, describeParams } from '../lib/bodygen';

const SWATCHES = ['#5b6472', '#8b94a3', '#cbd5e1', '#1f2430', '#0ea5e9', '#f59e0b', '#ef4444', '#22c55e'];

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="inspector-section">
      <header>
        <h3>{title}</h3>
        {action}
      </header>
      <div className="inspector-fields">{children}</div>
    </section>
  );
}

function Chips<T extends string>({ options, value, onChange }: { options: T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="chips">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          className={`chip${option === value ? ' is-active' : ''}`}
          onClick={() => onChange(option)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

function LinkEditor({ link, isRoot }: { link: RobotLink; isRoot: boolean }) {
  const updateLink = useBuilder((s) => s.updateLink);
  const updateLinkSize = useBuilder((s) => s.updateLinkSize);
  const rename = useBuilder((s) => s.rename);
  const autoInertia = useBuilder((s) => s.autoInertia);
  const duplicateLink = useBuilder((s) => s.duplicateLink);
  const deleteLink = useBuilder((s) => s.deleteLink);

  const round = link.shape !== 'box';

  return (
    <>
      <Section title={isRoot ? 'Base link' : 'Link'}>
        <label className="textfield">
          <span>Name</span>
          <input
            type="text"
            value={link.name}
            onChange={(e) => rename(link.id, e.target.value)}
            spellCheck={false}
            autoCapitalize="off"
          />
        </label>
        <div className="field">
          <span className="field-label">Shape</span>
          <Chips<LinkShape>
            options={['box', 'cylinder', 'sphere', 'capsule']}
            value={link.shape}
            onChange={(shape) => updateLink(link.id, { shape })}
          />
        </div>

        {link.shape === 'box' ? (
          <div className="field-row">
            <NumberField label="Length X" unit="mm" value={link.size[0]} onChange={(v) => updateLinkSize(link.id, 0, v)} />
            <NumberField label="Width Y" unit="mm" value={link.size[1]} onChange={(v) => updateLinkSize(link.id, 1, v)} />
            <NumberField label="Height Z" unit="mm" value={link.size[2]} onChange={(v) => updateLinkSize(link.id, 2, v)} />
          </div>
        ) : null}

        {link.shape === 'sphere' ? (
          <div className="field-row">
            <NumberField
              label="Diameter"
              unit="mm"
              value={link.size[0]}
              onChange={(v) => updateLinkSize(link.id, 0, v)}
            />
          </div>
        ) : null}

        {round && link.shape !== 'sphere' ? (
          <div className="field-row">
            <NumberField
              label="Radius"
              unit="mm"
              value={link.size[0] / 2}
              onChange={(v) => updateLinkSize(link.id, 0, v * 2)}
            />
            <NumberField
              label="Length"
              unit="mm"
              value={link.size[2]}
              onChange={(v) => updateLinkSize(link.id, 2, v)}
            />
          </div>
        ) : null}

        <VectorField
          label="Visual origin"
          unit="xyz mm"
          value={link.visualOrigin.xyz}
          onChange={(axis, v) => {
            const xyz = [...link.visualOrigin.xyz] as Vec3;
            xyz[axis] = v;
            updateLink(link.id, { visualOrigin: { ...link.visualOrigin, xyz } });
          }}
        />
        <VectorField
          label="Visual rotation"
          unit="rpy °"
          value={link.visualOrigin.rpy}
          onChange={(axis, v) => {
            const rpy = [...link.visualOrigin.rpy] as Vec3;
            rpy[axis] = v;
            updateLink(link.id, { visualOrigin: { ...link.visualOrigin, rpy } });
          }}
        />
      </Section>

      <Section
        title="Physical"
        action={
          <button type="button" className="mini-button" onClick={() => autoInertia(link.id)}>
            From shape
          </button>
        }
      >
        <div className="field-row">
          <NumberField
            label="Mass"
            unit="kg"
            step={0.01}
            min={0}
            value={link.mass}
            onChange={(mass) => updateLink(link.id, { mass })}
          />
        </div>
        <div className="field-row field-row-3">
          <NumberField label="Ixx kg·m²" step={0.0001} value={link.inertia.ixx} onChange={(v) => updateLink(link.id, { inertia: { ...link.inertia, ixx: v } })} />
          <NumberField label="Iyy kg·m²" step={0.0001} value={link.inertia.iyy} onChange={(v) => updateLink(link.id, { inertia: { ...link.inertia, iyy: v } })} />
          <NumberField label="Izz kg·m²" step={0.0001} value={link.inertia.izz} onChange={(v) => updateLink(link.id, { inertia: { ...link.inertia, izz: v } })} />
        </div>
        <div className="field-row field-row-3">
          <NumberField label="Ixy kg·m²" step={0.0001} value={link.inertia.ixy} onChange={(v) => updateLink(link.id, { inertia: { ...link.inertia, ixy: v } })} />
          <NumberField label="Ixz kg·m²" step={0.0001} value={link.inertia.ixz} onChange={(v) => updateLink(link.id, { inertia: { ...link.inertia, ixz: v } })} />
          <NumberField label="Iyz kg·m²" step={0.0001} value={link.inertia.iyz} onChange={(v) => updateLink(link.id, { inertia: { ...link.inertia, iyz: v } })} />
        </div>
        <p className="field-note">
          Inertia is estimated from shape and mass; edit any value by hand. Diagonal{' '}
          {formatInertia(link.inertia.ixx)} / {formatInertia(link.inertia.iyy)} /{' '}
          {formatInertia(link.inertia.izz)}.
        </p>
      </Section>

      <Section title="Surface">
        <div className="field">
          <span className="field-label">Preset</span>
          <div className="chips chips-wrap">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`chip${link.appearance?.preset === preset.id ? ' is-active' : ''}`}
                onClick={() =>
                  updateLink(link.id, {
                    appearance: applyPreset(link.appearance, preset),
                    material: preset.colour ?? link.material,
                  })
                }
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="field-label">Colour</span>
          <div className="swatches">
            {SWATCHES.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Colour ${color}`}
                className={`swatch${link.material.toLowerCase() === color ? ' is-active' : ''}`}
                style={{ background: color }}
                onClick={() => updateLink(link.id, { material: color })}
              />
            ))}
            <input
              type="color"
              className="swatch-color"
              value={link.material}
              onChange={(e) => updateLink(link.id, { material: e.target.value })}
            />
          </div>
        </div>
        <div className="field-row">
          <NumberField
            label="Metalness"
            step={0.05}
            value={link.appearance?.metalness ?? 0.25}
            onChange={(metalness) =>
              updateLink(link.id, { appearance: { ...(link.appearance ?? { metalness: 0.25, roughness: 0.62, emissive: '#000000', transmission: 0, preset: '' }), metalness } })
            }
          />
          <NumberField
            label="Roughness"
            step={0.05}
            value={link.appearance?.roughness ?? 0.62}
            onChange={(roughness) =>
              updateLink(link.id, { appearance: { ...(link.appearance ?? { metalness: 0.25, roughness: 0.62, emissive: '#000000', transmission: 0, preset: '' }), roughness } })
            }
          />
        </div>
        <div className="field-row">
          <NumberField
            label="Glass 0-1"
            step={0.05}
            value={link.appearance?.transmission ?? 0}
            onChange={(transmission) =>
              updateLink(link.id, { appearance: { ...(link.appearance ?? { metalness: 0.25, roughness: 0.62, emissive: '#000000', transmission: 0, preset: '' }), transmission } })
            }
          />
          <label className="textfield">
            <span>Emissive</span>
            <input
              type="color"
              value={link.appearance?.emissive ?? '#000000'}
              onChange={(e) =>
                updateLink(link.id, { appearance: { ...(link.appearance ?? { metalness: 0.25, roughness: 0.62, emissive: '#000000', transmission: 0, preset: '' }), emissive: e.target.value } })
              }
            />
          </label>
        </div>
        <p className="field-note">
          Metalness, roughness, glass and emissive are how it looks in the viewport. URDF and MJCF
          carry only the colour, so the rest is not in the export.
        </p>
        <GeometryBlock link={link} />
        <label className="textfield">
          <span>Mesh file note (for export)</span>
          <input
            type="text"
            placeholder="meshes/part.stl"
            value={link.mesh?.path ?? ''}
            spellCheck={false}
            autoCapitalize="off"
            onChange={(e) => {
              const path = e.target.value;
              updateLink(link.id, {
                mesh: path ? { path, scale: link.mesh?.scale ?? 1 } : null,
              });
            }}
          />
        </label>
        {link.mesh ? (
          <div className="field-row">
            <NumberField
              label="Mesh scale"
              step={0.01}
              value={link.mesh.scale}
              onChange={(scale) => updateLink(link.id, { mesh: { path: link.mesh!.path, scale } })}
            />
          </div>
        ) : null}
        <label className="toggle">
          <input
            type="checkbox"
            checked={link.visible}
            onChange={(e) => updateLink(link.id, { visible: e.target.checked })}
          />
          <span>Show in viewport</span>
        </label>
      </Section>

      <div className="inspector-actions">
        <button type="button" className="ghost-button" onClick={() => duplicateLink(link.id)}>
          Duplicate
        </button>
        <button
          type="button"
          className="ghost-button is-danger"
          onClick={() => deleteLink(link.id)}
          disabled={isRoot}
          title={isRoot ? 'The base link cannot be deleted' : undefined}
        >
          Delete
        </button>
      </div>
    </>
  );
}

function GeometryBlock({ link }: { link: RobotLink }) {
  const updateLink = useBuilder((s) => s.updateLink);
  const [target, setTarget] = useState(120);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profileName, setProfileName] = useState('Plate');
  const [profileMode, setProfileMode] = useState<'extrude' | 'revolve'>('extrude');
  const [profileDepth, setProfileDepth] = useState(12);
  const [profileSegments, setProfileSegments] = useState(48);
  const [bodyText, setBodyText] = useState('long low armoured beetle about 300 mm');
  const [generated, setGenerated] = useState<string | null>(null);
  const extents = customExtents(link);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const result = await importMeshFile(file, target);
      updateLink(link.id, {
        custom: makeCustom('imported', file.name, result.tris),
        shape: 'box',
        size: extents ? extents : link.size,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field">
      <span className="field-label">Geometry</span>
      {link.custom ? (
        <>
          <p className="field-note">
            {link.custom.source === 'imported' ? 'Imported' : link.custom.source === 'profile' ? 'Profiled' : 'Generated'}:{' '}
            <strong>{link.custom.name}</strong> · {link.custom.count.toLocaleString()} triangles
            {extents ? ` · ${extents[0]} x ${extents[1]} x ${extents[2]} mm` : ''}
          </p>
          <div className="inspector-actions">
            <button type="button" className="ghost-button" onClick={() => updateLink(link.id, { custom: undefined })}>
              Back to primitive
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="field-row">
            <NumberField label="Longest side mm" step={10} value={target} onChange={setTarget} />
          </div>
          <label className="textfield file-field">
            <span>{busy ? 'Reading the file...' : 'Import STL, OBJ, GLB or glTF'}</span>
            <input
              type="file"
              accept=".stl,.obj,.glb,.gltf"
              disabled={busy}
              onChange={(e) => onFile(e.target.files?.[0])}
            />
          </label>
          <p className="field-note">
            The part is scaled so its longest side is the millimetre value above, and it exports as
            its own mesh file that the URDF and MJCF point at.
          </p>
          {error ? <p className="field-note is-error">{error}</p> : null}
          <div className="field">
            <span className="field-label">Profile</span>
            <div className="chips chips-wrap">
              {Object.keys(PROFILE_SHAPES).map((name) => (
                <button key={name} type="button" className="chip" onClick={() => setProfileName(name)}>
                  {name}
                </button>
              ))}
            </div>
            <div className="chips">
              {(['extrude', 'revolve'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`chip${profileMode === m ? ' is-active' : ''}`}
                  onClick={() => setProfileMode(m)}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="field-row">
              <NumberField label={profileMode === 'extrude' ? 'Depth mm' : 'Segments'} step={profileMode === 'extrude' ? 2 : 4} value={profileMode === 'extrude' ? profileDepth : profileSegments} onChange={profileMode === 'extrude' ? setProfileDepth : setProfileSegments} />
            </div>
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                try {
                  const spec: ProfileSpec = {
                    points: PROFILE_SHAPES[profileName],
                    mode: profileMode,
                    depth: profileDepth,
                    segments: profileSegments,
                  };
                  const tris = buildProfile(spec);
                  updateLink(link.id, { custom: makeCustom('profile', `${profileName} ${profileMode}`, tris), shape: 'box' });
                  setError(null);
                } catch (e) {
                  setError(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              Build {profileName.toLowerCase()} ({profileMode})
            </button>
            <p className="field-note">
              A 2D outline turned into a solid: extruded along Y, or revolved about Z. The result is
              a normal part, so it exports like any other.
            </p>
          </div>
          <div className="field">
            <span className="field-label">Body from a description</span>
            <label className="textfield">
              <span>Describe it</span>
              <input
                type="text"
                value={bodyText}
                placeholder="long low armoured beetle about 300 mm"
                onChange={(e) => setBodyText(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="ghost-button"
              onClick={() => {
                try {
                  const params = parseBody(bodyText, target);
                  const tris = generateBody(params);
                  updateLink(link.id, { custom: makeCustom('generated', bodyText.slice(0, 40) || 'body', tris), shape: 'box' });
                  setGenerated(describeParams(params));
                  setError(null);
                } catch (e) {
                  setError(e instanceof Error ? e.message : String(e));
                }
              }}
            >
              Generate hull
            </button>
            <p className="field-note">
              Parametric generation, not an AI sculptor. It reads a few words (long, tall, low,
              wide, boxy, spider, armoured, tapered, small, big, or a millimetre figure) and drives
              one hull formula. Same words, same hull, every time.
            </p>
            {generated ? <p className="field-note">{generated}</p> : null}
          </div>
        </>
      )}
    </div>
  );
}

/** What this joint must hold, against what it says it can hold. */
function JointLoadCheck({ jointId }: { jointId: string }) {
  const project = useBuilder((s) => s.project);
  const joint = project.joints.find((j) => j.id === jointId);
  const load = useMemo(() => checkJoints(project).find((l) => l.jointId === jointId), [project, jointId]);
  if (!load) {
    if (joint?.type !== 'fixed') return null;
    return (
      <div className="load-check">
        <div className="load-head">
          <strong>Fixed joint</strong>
          <span>no actuator</span>
        </div>
        <p className="field-note">
          This joint does not move, so there is no torque to check. Its loads pass straight into the
          part it is bolted to.
        </p>
      </div>
    );
  }
  const margin = load.limit > 0 ? Math.round((1 - load.torque / load.limit) * 100) : -100;
  return (
    <div className={`load-check${load.pass ? ' is-pass' : ' is-fail'}`}>
      <div className="load-head">
        <strong>{load.pass ? 'Holds at rest' : 'Fails at rest'}</strong>
        <span>{load.torque.toFixed(2)} N·m needed · {load.limit.toFixed(2)} N·m rated</span>
      </div>
      <p className="field-note">
        {load.mass.toFixed(2)} kg hangs below this joint, longest lever {load.arm} mm.
        {load.pass ? ` Margin ${margin} percent of the rating left.` : ` Over the rating by ${(load.torque - load.limit).toFixed(2)} N·m.`}{' '}
        Suggested: {load.suggestion}.
      </p>
      <p className="field-note">
        Static check at the rest pose. It ignores acceleration, friction and what a printed part can
        take, so treat a pass as a floor, not a promise.
      </p>
    </div>
  );
}

function JointEditor({ joint }: { joint: RobotJoint }) {
  const updateJoint = useBuilder((s) => s.updateJoint);
  const updateJointOrigin = useBuilder((s) => s.updateJointOrigin);
  const updateJointAxis = useBuilder((s) => s.updateJointAxis);
  const updateJointLimit = useBuilder((s) => s.updateJointLimit);
  const setJointType = useBuilder((s) => s.setJointType);
  const rename = useBuilder((s) => s.rename);
  const project = useBuilder((s) => s.project);

  const parent = project.links.find((l) => l.id === joint.parentLinkId);
  const child = project.links.find((l) => l.id === joint.childLinkId);
  const limited = joint.type === 'revolute' || joint.type === 'prismatic';
  const isBall = joint.type === 'ball';
  const unit = joint.type === 'prismatic' ? 'mm' : '°';

  return (
    <Section title="Joint">
      <JointLoadCheck jointId={joint.id} />
      <label className="textfield">
        <span>Name</span>
        <input
          type="text"
          value={joint.name}
          spellCheck={false}
          autoCapitalize="off"
          onChange={(e) => rename(joint.id, e.target.value)}
        />
      </label>
      <div className="field">
        <span className="field-label">Type</span>
        <Chips<JointType> options={JOINT_TYPES} value={joint.type} onChange={(t) => setJointType(joint.id, t)} />
      </div>
      <p className="field-note">
        {parent?.name ?? '?'} → {child?.name ?? '?'}
      </p>
      <VectorField
        label="Origin"
        unit="xyz mm"
        value={joint.origin.xyz}
        onChange={(axis, v) => updateJointOrigin(joint.id, 'xyz', axis, v)}
      />
      <VectorField
        label="Rotation"
        unit="rpy °"
        value={joint.origin.rpy}
        onChange={(axis, v) => updateJointOrigin(joint.id, 'rpy', axis, v)}
      />
      {joint.type !== 'fixed' ? (
        <VectorField
          label="Axis"
          value={joint.axis}
          step={0.1}
          onChange={(axis, v) => updateJointAxis(joint.id, axis, v)}
        />
      ) : null}

      {limited ? (
        <div className="field-row">
          <NumberField label="Lower" unit={unit} value={joint.limits.lower} onChange={(v) => updateJointLimit(joint.id, 'lower', v)} />
          <NumberField label="Upper" unit={unit} value={joint.limits.upper} onChange={(v) => updateJointLimit(joint.id, 'upper', v)} />
        </div>
      ) : null}

      {isBall ? (
        <VectorField
          label="Range"
          unit="±° per axis"
          value={joint.limits.range3}
          onChange={(axis, v) => {
            const range3 = [...joint.limits.range3] as Vec3;
            range3[axis] = v;
            updateJoint(joint.id, { limits: { ...joint.limits, range3 } });
          }}
        />
      ) : null}

      {joint.type !== 'fixed' && !isBall ? (
        <div className="field-row">
          <NumberField
            label="Effort"
            unit={joint.type === 'prismatic' ? 'N' : 'N·m'}
            step={0.5}
            value={joint.limits.effort}
            onChange={(v) => updateJointLimit(joint.id, 'effort', v)}
          />
          <NumberField
            label="Velocity"
            unit={joint.type === 'prismatic' ? 'mm/s' : 'rad/s'}
            step={0.1}
            value={joint.limits.velocity}
            onChange={(v) => updateJointLimit(joint.id, 'velocity', v)}
          />
        </div>
      ) : null}
      {joint.type === 'continuous' ? (
        <p className="field-note">Continuous joints export without limits; effort and velocity are kept.</p>
      ) : null}
    </Section>
  );
}

export function Inspector() {
  const project = useBuilder((s) => s.project);
  const selection = useBuilder((s) => s.selection);
  const select = useBuilder((s) => s.select);

  if (!selection) {
    return (
      <div className="panel-body">
        <p className="panel-hint">Select a part in the viewport or the tree to edit it.</p>
      </div>
    );
  }

  if (selection.kind === 'joint') {
    const joint = project.joints.find((j) => j.id === selection.id);
    if (!joint) return <div className="panel-body"><p className="panel-hint">Joint not found.</p></div>;
    return (
      <div className="panel-body">
        <JointEditor joint={joint} />
      </div>
    );
  }

  const link = project.links.find((l) => l.id === selection.id);
  if (!link) return <div className="panel-body"><p className="panel-hint">Part not found.</p></div>;

  const parentJoint = project.joints.find((j) => j.childLinkId === link.id);
  const world = computeWorld(project).get(link.id);
  const isRoot = project.rootLinkId === link.id;

  return (
    <div className="panel-body">
      <LinkEditor link={link} isRoot={isRoot} />
      {parentJoint ? (
        <>
          <JointEditor joint={parentJoint} />
          <button
            type="button"
            className="ghost-button"
            onClick={() => select({ id: parentJoint.id, kind: 'joint' })}
          >
            Select joint only
          </button>
        </>
      ) : (
        <p className="field-note">This is the base link, so no joint holds it.</p>
      )}
      {world ? (
        <p className="field-note">
          World position{' '}
          {[world.position.x, world.position.y, world.position.z]
            .map((v) => Math.round(v * 1000 * 10) / 10)
            .join(', ')}{' '}
          mm
        </p>
      ) : null}
    </div>
  );
}
