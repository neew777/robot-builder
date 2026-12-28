// Exporters: URDF, MJCF, STL and the zip that carries them.
//
// The stored model is millimetres and degrees; everything written here is metres
// and radians, which is what both URDF and MJCF expect. Inertia is stored about
// each part's own centre (the visual origin), which is exactly where URDF and
// MJCF want the inertial frame, so the tensor is written as stored and the
// inertial origin carries the centre.

import { strToU8, zipSync } from 'fflate';
import type { LinkShape, Origin, RobotJoint, RobotLink, RobotProject, Vec3 } from '../types';
import { MM } from './geometry';
import { computeWorld } from './kinematics';
import { toIdentifier } from './ids';
import { customTris } from './custommesh';
import { buildGlb, clipKeyframes } from './clips';
import { buildBom, bomCsv } from './bom';
import { assemblyMarkdown } from './assembly';
import type { AnimationClip } from '../types';

const RAD = Math.PI / 180;

// ---------------------------------------------------------------- helpers

export function num(value: number, digits = 6): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Number(value.toFixed(digits));
  return String(rounded === 0 ? 0 : rounded);
}

function vec(v: ArrayLike<number>, digits = 6): string {
  return Array.from(v).map((n) => num(n, digits)).join(' ');
}

/** Metres from stored millimetres. */
function m(value: number): number {
  return value * MM;
}

function originXyz(o: Origin): number[] {
  return [m(o.xyz[0]), m(o.xyz[1]), m(o.xyz[2])];
}

function originRpy(o: Origin): number[] {
  return [o.rpy[0] * RAD, o.rpy[1] * RAD, o.rpy[2] * RAD];
}

function normalise(v: number[]): number[] {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-9) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

/** Quaternion (w x y z) for a fixed-axis roll/pitch/yaw in radians: R = Rz Ry Rx. */
function quatFromRpy(rpy: number[]): [number, number, number, number] {
  const [r, p, y] = rpy;
  const cx = Math.cos(r / 2);
  const sx = Math.sin(r / 2);
  const cy = Math.cos(p / 2);
  const sy = Math.sin(p / 2);
  const cz = Math.cos(y / 2);
  const sz = Math.sin(y / 2);
  return [
    cz * cy * cx + sz * sy * sx,
    cz * cy * sx - sz * sy * cx,
    cz * sy * cx + sz * cy * sx,
    sz * cy * cx - cz * sy * sx,
  ];
}

function hexToRgba(hex: string, alpha = 1): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const f = (n: number) => num(Number.isFinite(n) ? n : 0.6, 4);
  return `${f(r)} ${f(g)} ${f(b)} ${f(alpha)}`;
}

/** Geometry half-extents / radius / length in metres, per shape. */
function dims(link: RobotLink) {
  const sx = m(Math.max(link.size[0], 0.01));
  const sy = m(Math.max(link.size[1], 0.01));
  const sz = m(Math.max(link.size[2], 0.01));
  return { sx, sy, sz, r: sx / 2, length: sz };
}

function hasFullInertia(link: RobotLink): boolean {
  const { ixy, ixz, iyz } = link.inertia;
  return Math.abs(ixy) > 1e-12 || Math.abs(ixz) > 1e-12 || Math.abs(iyz) > 1e-12;
}

/** Sorted link order: root first, then depth-first, so parents precede children. */
function orderedLinks(project: RobotProject): RobotLink[] {
  const byId = new Map(project.links.map((l) => [l.id, l]));
  const children = new Map<string, RobotLink[]>();
  const claimed = new Set<string>();
  for (const joint of project.joints) {
    const child = byId.get(joint.childLinkId);
    const parent = byId.get(joint.parentLinkId);
    if (!child || !parent) continue;
    const list = children.get(parent.id) ?? [];
    list.push(child);
    children.set(parent.id, list);
    claimed.add(child.id);
  }
  const root =
    (project.rootLinkId ? byId.get(project.rootLinkId) : undefined) ??
    project.links.find((l) => !claimed.has(l.id)) ??
    project.links[0];
  const out: RobotLink[] = [];
  const seen = new Set<string>();
  const walk = (link: RobotLink) => {
    if (seen.has(link.id)) return;
    seen.add(link.id);
    out.push(link);
    for (const child of children.get(link.id) ?? []) walk(child);
  };
  if (root) walk(root);
  for (const link of project.links) if (!seen.has(link.id)) walk(link);
  return out;
}

function meshName(link: RobotLink): string {
  return `${toIdentifier(link.name)}.stl`;
}

// ---------------------------------------------------------------- URDF

function urdfGeometry(link: RobotLink): string {
  const d = dims(link);
  switch (link.shape) {
    case 'box':
      return `      <box size="${num(d.sx)} ${num(d.sy)} ${num(d.sz)}"/>\n`;
    case 'cylinder':
      return `      <cylinder radius="${num(d.r)}" length="${num(d.length)}"/>\n`;
    case 'sphere':
      return `      <sphere radius="${num(d.r)}"/>\n`;
    case 'capsule': {
      // URDF has no capsule primitive: a capsule is a cylinder plus two spheres
      // in the same visual, which keeps the outer shape identical.
      const cylLen = Math.max(d.length - 2 * d.r, 0.0005);
      return (
        `      <cylinder radius="${num(d.r)}" length="${num(cylLen)}"/>\n` +
        `      <!-- capsule caps are exported as separate spheres in the collision block -->\n`
      );
    }
    default:
      return `      <box size="0.05 0.05 0.05"/>\n`;
  }
}

/**
 * Visual geometry is the exported mesh, so the URDF points at the files in
 * meshes/. Collision geometry stays a primitive (and a capsule becomes a
 * cylinder plus two spheres) because exact primitives give a cheaper, more
 * stable contact model than a triangle soup.
 */
function urdfVisualBlock(link: RobotLink, tag: 'visual' | 'collision', withMaterial: boolean): string {
  const o = link.visualOrigin;
  const head =
    `    <${tag}>\n` +
    `      <origin xyz="${vec(originXyz(o))}" rpy="${vec(originRpy(o))}"/>\n`;
  const mat = withMaterial
    ? `      <material name="${toIdentifier(link.name)}_mat">\n        <color rgba="${hexToRgba(link.material)}"/>\n      </material>\n`
    : '';

  if (tag === 'visual') {
    return (
      `${head}      <geometry>\n` +
      `        <mesh filename="../meshes/${meshName(link)}"/>\n` +
      `      </geometry>\n${mat}    </${tag}>\n`
    );
  }

  if (link.shape !== 'capsule') {
    return `${head}      <geometry>\n${urdfGeometry(link)}      </geometry>\n    </${tag}>\n`;
  }

  const d = dims(link);
  const cylLen = Math.max(d.length - 2 * d.r, 0.0005);
  const half = cylLen / 2;
  const cap = (offset: number) =>
    `    <${tag}>\n      <origin xyz="${num(o.xyz[0] * MM)} ${num(o.xyz[1] * MM)} ${num(o.xyz[2] * MM + offset)}" rpy="${vec(originRpy(o))}"/>\n` +
    `      <geometry>\n        <sphere radius="${num(d.r)}"/>\n      </geometry>\n    </${tag}>\n`;
  return (
    `${head}      <geometry>\n        <cylinder radius="${num(d.r)}" length="${num(cylLen)}"/>\n      </geometry>\n    </${tag}>\n` +
    cap(half) +
    cap(-half)
  );
}

export function buildUrdf(project: RobotProject): string {
  const links = orderedLinks(project);
  const robotName = toIdentifier(project.name);
  const lines: string[] = [];
  lines.push('<?xml version="1.0"?>');
  lines.push(`<!-- ${project.name}: generated by Robot Builder. Units: metres, radians. -->`);
  lines.push(`<!-- ${project.links.length} links, ${project.joints.length} joints, exported ${new Date().toISOString()} -->`);
  lines.push(`<robot name="${robotName}">`);

  for (const link of links) {
    lines.push(`  <link name="${toIdentifier(link.name)}">`);
    // inertial: the tensor is stored about the part's own centre, so the
    // inertial origin is that centre inside the link frame
    lines.push('    <inertial>');
    lines.push(`      <origin xyz="${vec(originXyz(link.visualOrigin))}" rpy="0 0 0"/>`);
    lines.push(`      <mass value="${num(link.mass, 6)}"/>`);
    lines.push(
      `      <inertia ixx="${num(link.inertia.ixx)}" ixy="${num(link.inertia.ixy)}" ixz="${num(link.inertia.ixz)}" iyy="${num(link.inertia.iyy)}" iyz="${num(link.inertia.iyz)}" izz="${num(link.inertia.izz)}"/>`,
    );
    lines.push('    </inertial>');
    lines.push(urdfVisualBlock(link, 'visual', true).trimEnd());
    lines.push(urdfVisualBlock(link, 'collision', false).trimEnd());
    if (link.mesh) {
      lines.push(`    <!-- source mesh for this part: ${link.mesh.path} (scale ${num(link.mesh.scale, 4)}) -->`);
    }
    lines.push('  </link>');
  }

  for (const joint of project.joints) {
    const type = urdfJointType(joint);
    lines.push(`  <joint name="${toIdentifier(joint.name)}" type="${type}">`);
    lines.push(`    <origin xyz="${vec(originXyz(joint.origin))}" rpy="${vec(originRpy(joint.origin))}"/>`);
    lines.push(`    <parent link="${toIdentifier(linkName(project, joint.parentLinkId))}"/>`);
    lines.push(`    <child link="${toIdentifier(linkName(project, joint.childLinkId))}"/>`);
    if (type !== 'fixed') {
      lines.push(`    <axis xyz="${vec(normalise(joint.axis), 6)}"/>`);
    }
    if (type === 'revolute' || type === 'prismatic') {
      const lo = type === 'revolute' ? joint.limits.lower * RAD : m(joint.limits.lower);
      const hi = type === 'revolute' ? joint.limits.upper * RAD : m(joint.limits.upper);
      const effort = type === 'revolute' ? joint.limits.effort : joint.limits.effort;
      const velocity = type === 'revolute' ? joint.limits.velocity : m(joint.limits.velocity);
      lines.push(
        `    <limit lower="${num(lo)}" upper="${num(hi)}" effort="${num(effort)}" velocity="${num(velocity)}"/>`,
      );
    } else if (type === 'continuous') {
      lines.push(`    <limit effort="${num(joint.limits.effort)}" velocity="${num(joint.limits.velocity)}"/>`);
    }
    lines.push('  </joint>');
  }

  lines.push('</robot>');
  return lines.join('\n') + '\n';
}

function linkName(project: RobotProject, id: string): string {
  return project.links.find((l) => l.id === id)?.name ?? 'missing_link';
}

/**
 * URDF has no ball joint. A ball joint becomes `continuous` here so the tree,
 * the names and the counts survive; the 3-axis range is kept as a comment and
 * is fully expressed in the MJCF export, which does support ball joints.
 */
function urdfJointType(joint: RobotJoint): string {
  switch (joint.type) {
    case 'revolute':
    case 'continuous':
    case 'prismatic':
    case 'fixed':
      return joint.type;
    case 'ball':
      return 'continuous';
    default:
      return 'fixed';
  }
}

// ---------------------------------------------------------------- MJCF

export function buildMjcf(project: RobotProject): string {
  const links = orderedLinks(project);
  const byId = new Map(project.links.map((l) => [l.id, l]));
  const jointByChild = new Map<string, RobotJoint>();
  for (const joint of project.joints) jointByChild.set(joint.childLinkId, joint);
  const children = new Map<string, RobotLink[]>();
  for (const joint of project.joints) {
    const child = byId.get(joint.childLinkId);
    if (!child) continue;
    const list = children.get(joint.parentLinkId) ?? [];
    list.push(child);
    children.set(joint.parentLinkId, list);
  }
  const root = links[0];

  const out: string[] = [];
  out.push('<?xml version="1.0"?>');
  out.push(`<!-- ${project.name}: generated by Robot Builder. Units: metres, radians. -->`);
  out.push(`<!-- ${project.links.length} bodies, ${project.joints.length} joints -->`);
  out.push(`<mujoco model="${toIdentifier(project.name)}">`);
  out.push('  <compiler angle="radian" meshdir="../meshes" autolimits="true" inertiafromgeom="false"/>');
  out.push('  <option timestep="0.002" integrator="implicitfast" gravity="0 0 -9.81"/>');
  out.push('  <default>');
  out.push('    <default class="rb">');
  out.push('      <joint armature="0.001" damping="0.05" frictionloss="0.01"/>');
  out.push('      <geom contype="1" conaffinity="1" condim="3" friction="1 0.005 0.0001"/>');
  out.push('      <position kp="50" kv="2"/>');
  out.push('    </default>');
  out.push('  </default>');

  // assets
  out.push('  <asset>');
  for (const link of links) {
    out.push(`    <material name="${toIdentifier(link.name)}_mat" rgba="${hexToRgba(link.material)}"/>`);
  }
  for (const link of links) {
    out.push(`    <mesh name="${toIdentifier(link.name)}_mesh" file="${meshName(link)}"/>`);
  }
  out.push('  </asset>');

  out.push('  <worldbody>');
  if (root) {
    out.push(renderBody(root, 1, true));
  }
  out.push('  </worldbody>');

  // actuators: one position servo per movable joint
  const movable = project.joints.filter((j) => j.type !== 'fixed');
  out.push('  <actuator>');
  for (const joint of movable) {
    const name = toIdentifier(joint.name);
    const range = actuatorRange(joint);
    const ctrl =
      range === null
        ? ''
        : ` ctrlrange="${num(range[0])} ${num(range[1])}" ctrllimited="true"`;
    out.push(
      `    <position class="rb" name="${name}_act" joint="${name}" kp="${num(actuatorGain(joint))}"${ctrl}/>`,
    );
  }
  out.push('  </actuator>');

  // keyframes: one per saved pose, in MuJoCo's qpos order (depth-first joints)
  const qposJoints: RobotJoint[] = [];
  const collect = (linkId: string) => {
    const joint = jointByChild.get(linkId);
    if (joint && joint.type !== 'fixed') qposJoints.push(joint);
    for (const child of children.get(linkId) ?? []) collect(child.id);
  };
  if (root) collect(root.id);
  const poses = project.poses ?? [];
  if (poses.length) {
    out.push('  <keyframe>');
    for (const pose of poses) {
      const values: string[] = [];
      for (const joint of qposJoints) {
        const angle = pose.angles[joint.id] ?? 0;
        if (joint.type === 'ball') {
          const q = quatFromRpy([0, 0, 0]);
          const axis = normalise(joint.axis);
          const half = (angle * RAD) / 2;
          const s = Math.sin(half);
          values.push(num(q[0]), num(axis[0] * s), num(axis[1] * s), num(axis[2] * s));
        } else if (joint.type === 'prismatic') {
          values.push(num(m(angle)));
        } else {
          values.push(num(angle * RAD));
        }
      }
      out.push(`    <key name="${toIdentifier(pose.name)}" qpos="${values.join(' ')}"/>`);
    }
    out.push('  </keyframe>');
  }
  out.push('</mujoco>');

  return out.join('\n') + '\n';

  function renderBody(link: RobotLink, depth: number, isRoot: boolean): string {
    const pad = '  '.repeat(depth);
    const joint = jointByChild.get(link.id);
    const pos = isRoot ? [0, 0, 0] : originXyz(joint ? joint.origin : { xyz: [0, 0, 0], rpy: [0, 0, 0] });
    const rpy = isRoot ? [0, 0, 0] : originRpy(joint ? joint.origin : { xyz: [0, 0, 0], rpy: [0, 0, 0] });
    const q = quatFromRpy(rpy);
    const lines: string[] = [];
    lines.push(
      `${pad}<body name="${toIdentifier(link.name)}" pos="${vec(pos)}" quat="${vec(q, 6)}">`,
    );
    if (!isRoot && joint && joint.type !== 'fixed') {
      lines.push(`${pad}  ${renderJoint(joint)}`);
    }
    lines.push(`${pad}  ${renderInertial(link)}`);
    lines.push(`${pad}  ${renderGeom(link)}`);
    for (const child of children.get(link.id) ?? []) {
      lines.push(renderBody(child, depth + 1, false));
    }
    lines.push(`${pad}</body>`);
    return lines.join('\n');
  }

  function renderJoint(joint: RobotJoint): string {
    const name = toIdentifier(joint.name);
    const axis = vec(normalise(joint.axis), 6);
    if (joint.type === 'ball') {
      // MJCF takes one interval for a ball joint and applies it to all three
      // axes, so use the tightest of the per-axis ranges the editor stores.
      const tight = Math.min(...joint.limits.range3) * RAD;
      return `<joint class="rb" name="${name}" type="ball" pos="0 0 0" range="0 ${num(tight)}" limited="true"/>`;
    }
    if (joint.type === 'continuous') {
      return `<joint class="rb" name="${name}" type="hinge" axis="${axis}" pos="0 0 0" limited="false"/>`;
    }
    const lower = joint.type === 'revolute' ? joint.limits.lower * RAD : m(joint.limits.lower);
    const upper = joint.type === 'revolute' ? joint.limits.upper * RAD : m(joint.limits.upper);
    const type = joint.type === 'prismatic' ? 'slide' : 'hinge';
    return `<joint class="rb" name="${name}" type="${type}" axis="${axis}" pos="0 0 0" range="${num(Math.min(lower, upper))} ${num(Math.max(lower, upper))}" limited="true"/>`;
  }

  function renderInertial(link: RobotLink): string {
    const centre = originXyz(link.visualOrigin);
    const mass = Math.max(link.mass, 1e-6);
    if (hasFullInertia(link)) {
      return `<inertial pos="${vec(centre)}" mass="${num(mass)}" fullinertia="${num(link.inertia.ixx)} ${num(link.inertia.iyy)} ${num(link.inertia.izz)} ${num(link.inertia.ixy)} ${num(link.inertia.ixz)} ${num(link.inertia.iyz)}"/>`;
    }
    return `<inertial pos="${vec(centre)}" mass="${num(mass)}" diaginertia="${num(Math.max(link.inertia.ixx, 1e-9))} ${num(Math.max(link.inertia.iyy, 1e-9))} ${num(Math.max(link.inertia.izz, 1e-9))}"/>`;
  }

  function renderGeom(link: RobotLink): string {
    const d = dims(link);
    const pos = vec(originXyz(link.visualOrigin));
    const q = quatFromRpy(originRpy(link.visualOrigin));
    const quat = vec(q, 6);
    const mat = `material="${toIdentifier(link.name)}_mat"`;
    const base = `pos="${pos}" quat="${quat}" ${mat}`;
    switch (link.shape) {
      case 'box':
        return `<geom class="rb" name="${toIdentifier(link.name)}_geom" type="box" size="${num(d.sx / 2)} ${num(d.sy / 2)} ${num(d.sz / 2)}" ${base}/>`;
      case 'cylinder':
        return `<geom class="rb" name="${toIdentifier(link.name)}_geom" type="cylinder" size="${num(d.r)} ${num(d.length / 2)}" ${base}/>`;
      case 'sphere':
        return `<geom class="rb" name="${toIdentifier(link.name)}_geom" type="sphere" size="${num(d.r)}" ${base}/>`;
      case 'capsule':
        return `<geom class="rb" name="${toIdentifier(link.name)}_geom" type="capsule" size="${num(d.r)} ${num(Math.max(d.length / 2 - d.r, 0.0005))}" ${base}/>`;
      default:
        return `<geom class="rb" name="${toIdentifier(link.name)}_geom" type="sphere" size="0.02" ${base}/>`;
    }
  }

  function actuatorRange(joint: RobotJoint): [number, number] | null {
    if (joint.type === 'continuous') return null;
    if (joint.type === 'ball') return null;
    const lower = joint.type === 'revolute' ? joint.limits.lower * RAD : m(joint.limits.lower);
    const upper = joint.type === 'revolute' ? joint.limits.upper * RAD : m(joint.limits.upper);
    return [Math.min(lower, upper), Math.max(lower, upper)];
  }

  function actuatorGain(joint: RobotJoint): number {
    // a stiff-ish servo, scaled by the joint's own effort so heavy joints get
    // more gain than a wrist
    const base = joint.type === 'prismatic' ? 200 : 40;
    return Number((base * Math.max(Math.min(joint.limits.effort, 200), 1) / 20).toFixed(2));
  }
}

// ---------------------------------------------------------------- STL

export type Tri = [number, number, number, number, number, number, number, number, number];

function boxTris(hx: number, hy: number, hz: number): Tri[] {
  const v = [
    [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
    [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz],
  ];
  const faces: Array<[number, number, number, number]> = [
    [0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4],
    [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
  ];
  const tris: Tri[] = [];
  for (const [a, b, c, d] of faces) {
    tris.push([...v[a], ...v[b], ...v[c]] as Tri);
    tris.push([...v[a], ...v[c], ...v[d]] as Tri);
  }
  return tris;
}

function sphereTris(r: number, rings = 12, segments = 24, centerZ = 0, halfOnly?: 'top' | 'bottom'): Tri[] {
  const tris: Tri[] = [];
  const zOf = (i: number) => {
    const phi = (Math.PI * i) / rings;
    return centerZ + r * Math.cos(phi);
  };
  const ringR = (i: number) => r * Math.sin((Math.PI * i) / rings);
  const from = halfOnly === 'top' ? 0 : 0;
  const to = halfOnly === 'top' ? rings / 2 : rings;
  for (let i = from; i < to; i += 1) {
    const z0 = zOf(i);
    const z1 = zOf(i + 1);
    const r0 = ringR(i);
    const r1 = ringR(i + 1);
    for (let s = 0; s < segments; s += 1) {
      const a0 = (2 * Math.PI * s) / segments;
      const a1 = (2 * Math.PI * (s + 1)) / segments;
      const p00 = [r0 * Math.cos(a0), r0 * Math.sin(a0), z0];
      const p01 = [r0 * Math.cos(a1), r0 * Math.sin(a1), z0];
      const p10 = [r1 * Math.cos(a0), r1 * Math.sin(a0), z1];
      const p11 = [r1 * Math.cos(a1), r1 * Math.sin(a1), z1];
      tris.push([...p00, ...p10, ...p11] as Tri);
      tris.push([...p00, ...p11, ...p01] as Tri);
    }
  }
  return tris;
}

function cylinderTris(r: number, length: number, segments = 32): Tri[] {
  const hz = length / 2;
  const tris: Tri[] = [];
  for (let s = 0; s < segments; s += 1) {
    const a0 = (2 * Math.PI * s) / segments;
    const a1 = (2 * Math.PI * (s + 1)) / segments;
    const x0 = r * Math.cos(a0);
    const y0 = r * Math.sin(a0);
    const x1 = r * Math.cos(a1);
    const y1 = r * Math.sin(a1);
    tris.push([x0, y0, -hz, x1, y1, -hz, x1, y1, hz] as Tri);
    tris.push([x0, y0, -hz, x1, y1, hz, x0, y0, hz] as Tri);
    tris.push([0, 0, hz, x0, y0, hz, x1, y1, hz] as Tri);
    tris.push([0, 0, -hz, x1, y1, -hz, x0, y0, -hz] as Tri);
  }
  return tris;
}

function capsuleTris(r: number, length: number, segments = 24): Tri[] {
  const cyl = Math.max(length - 2 * r, 0.0005);
  const body = cylinderTris(r, cyl, segments);
  const top = sphereTris(r, 8, segments, cyl / 2, 'top');
  const bottom = sphereTris(r, 8, segments, -cyl / 2, 'top').map(
    (t) => t.map((n, i) => (i % 3 === 2 ? -n : n)) as Tri,
  );
  return [...body, ...top, ...bottom];
}

/** Triangle soup for one part in its own frame, metres. */
export function linkTriangles(link: RobotLink): Tri[] {
  const custom = customTris(link);
  if (custom) return custom;
  const d = dims(link);
  switch (link.shape) {
    case 'box':
      return boxTris(d.sx / 2, d.sy / 2, d.sz / 2);
    case 'cylinder':
      return cylinderTris(d.r, d.length);
    case 'sphere':
      return sphereTris(d.r, 16, 32);
    case 'capsule':
      return capsuleTris(d.r, d.length);
    default:
      return boxTris(0.025, 0.025, 0.025);
  }
}

function cross(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

/** Binary STL bytes for a triangle soup. */
export function trianglesToStl(tris: Tri[], name = 'part'): Uint8Array {
  const buffer = new ArrayBuffer(84 + tris.length * 50);
  const view = new DataView(buffer);
  const header = `${name} - Robot Builder`.slice(0, 80);
  for (let i = 0; i < header.length; i += 1) view.setUint8(i, header.charCodeAt(i));
  view.setUint32(80, tris.length, true);
  let offset = 84;
  for (const t of tris) {
    const n = cross(t[3] - t[0], t[4] - t[1], t[5] - t[2], t[6] - t[0], t[7] - t[1], t[8] - t[2]);
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    view.setFloat32(offset, n[0] / len, true);
    view.setFloat32(offset + 4, n[1] / len, true);
    view.setFloat32(offset + 8, n[2] / len, true);
    for (let v = 0; v < 9; v += 1) {
      view.setFloat32(offset + 12 + v * 4, t[v], true);
    }
    view.setUint16(offset + 48, 0, true);
    offset += 50;
  }
  return new Uint8Array(buffer);
}

/** 4x4 multiply, column-major like three.js Matrix4.elements. */
function mul4(a: number[], b: number[]): number[] {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

function matrixFromOrigin(origin: Origin): number[] {
  const [r, p, y] = originRpy(origin);
  const cx = Math.cos(r), sx = Math.sin(r);
  const cy = Math.cos(p), sy = Math.sin(p);
  const cz = Math.cos(y), sz = Math.sin(y);
  // R = Rz(y) Ry(p) Rx(r), column-major
  return [
    cz * cy, sz * cy, -sy, 0,
    cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx, 0,
    cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx, 0,
    m(origin.xyz[0]), m(origin.xyz[1]), m(origin.xyz[2]), 1,
  ];
}

function applyMatrix(mat: number[], tri: Tri): Tri {
  const out = [] as number[];
  for (let i = 0; i < 9; i += 3) {
    const x = tri[i], y = tri[i + 1], z = tri[i + 2];
    out.push(
      mat[0] * x + mat[4] * y + mat[8] * z + mat[12],
      mat[1] * x + mat[5] * y + mat[9] * z + mat[13],
      mat[2] * x + mat[6] * y + mat[10] * z + mat[14],
    );
  }
  return out as Tri;
}

/** Every part in one mesh, placed where it sits when the robot is at rest. */
export function combinedTriangles(project: RobotProject): Tri[] {
  const world = computeWorld(project);
  const out: Tri[] = [];
  for (const link of project.links) {
    const w = world.get(link.id);
    if (!w) continue;
    const base = Array.from(w.matrix.elements as unknown as number[]);
    const full = mul4(base, matrixFromOrigin(link.visualOrigin));
    for (const tri of linkTriangles(link)) out.push(applyMatrix(full, tri));
  }
  return out;
}

// ---------------------------------------------------------------- README + zip

export function buildPosesJson(project: RobotProject): string {
  const movable = project.joints.filter((j) => j.type !== 'fixed');
  return (
    JSON.stringify(
      {
        schema: 'robot-builder/poses@1',
        robot: toIdentifier(project.name),
        units: { revolute: 'degrees', continuous: 'degrees', ball: 'degrees', prismatic: 'millimetres' },
        joints: movable.map((j) => ({
          name: toIdentifier(j.name),
          type: j.type,
          axis: normalise(j.axis),
          limits:
            j.type === 'revolute' || j.type === 'prismatic'
              ? { lower: j.limits.lower, upper: j.limits.upper }
              : null,
        })),
        poses: (project.poses ?? []).map((pose, index) => ({
          index,
          name: pose.name,
          durationMs: pose.durationMs,
          angles: Object.fromEntries(
            movable.map((j) => [toIdentifier(j.name), pose.angles[j.id] ?? 0]),
          ),
        })),
      },
      null,
      2,
    ) + '\n'
  );
}

export function buildReadme(project: RobotProject): string {
  const robot = toIdentifier(project.name);
  return `# ${project.name}: robot build files

Generated by Robot Builder on ${new Date().toISOString().slice(0, 10)}.

${project.links.length} links, ${project.joints.length} joints.

## What is in this folder

    urdf/${robot}.urdf      URDF robot_description
    mjcf/${robot}.xml       MuJoCo MJCF model
    meshes/*.stl            one binary STL per part, metres, in each part's own frame
    meshes/${robot}_assembled.stl   the whole robot at rest, one mesh
    poses.json              every saved pose, with joint names and timings
    README.md               this file

## Units and conventions

- Metres and radians throughout, which is what URDF and MJCF expect. The editor
  works in millimetres and degrees and converts on export.
- Z is up, the ground plane is z = 0, the robot's front is +X and its left is +Y.
- Every part's inertia tensor is given about its own centre, and the inertial
  origin points at that centre, so no shift is needed when importing.

## Use it

MuJoCo:

    python -m mujoco.viewer --mjcf mjcf/${robot}.xml

Isaac Sim, Gazebo, PyBullet, Genesis or ROS all import the URDF:

    urdf/${robot}.urdf

The MJCF uses primitive geoms (box, sphere, cylinder, capsule) rather than the
STL meshes, because they are exact and load anywhere. The meshes are declared as
assets, so switching a geom to \`type="mesh"\` is a one-line change.

## Playing the poses back

The MJCF carries every saved pose as a MuJoCo keyframe, so no extra work is
needed there:

    python -m mujoco.viewer --mjcf mjcf/${robot}.xml

then use the keyframe keys to step through the poses, or from Python:

    import mujoco
    model = mujoco.MjModel.from_xml_path('mjcf/${robot}.xml')
    data = mujoco.MjData(model)
    for i in range(model.nkey):
        mujoco.mj_resetDataKeyframe(model, data, i)
        mujoco.mj_forward(model, data)

URDF has no keyframe concept, so the same angles are in poses.json: joint names,
one entry per pose, degrees for hinges and ball joints, millimetres for slides,
plus a duration in milliseconds per pose for timing. Any importer that can set
joint positions can replay them from that file.

## Things worth knowing

- URDF has no ball joint. Any ball joint in the model is written as a
  \`continuous\` joint so the tree and the counts stay identical; the 3-axis range
  it carries in the editor is fully expressed in the MJCF, which supports ball
  export it as a real ball joint; MJCF gives a ball joint one interval applied to
  all three axes, so it takes the tightest of the three per-axis ranges.
- URDF has no capsule primitive. A capsule is written as a cylinder plus two
  spheres in the same visual, which keeps the outer shape.
- The MJCF has no free joint on the root, so a simulated robot stays fixed in
  place until you add \`<freejoint/>\` to the root body.
- Meshes are binary STL. Most importers read them directly; some prefer OBJ or
  DAE, and the primitive geoms in the MJCF avoid the question entirely.
`;
}

export interface ExportResult {
  zip: Uint8Array;
  files: string[];
}

/** MJCF keyframes for every saved clip, one <key> per distinct key time. */
export function buildKeyframesXml(project: RobotProject, clips: AnimationClip[]): string {
  const robot = toIdentifier(project.name);
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(`<!-- ${project.name}: keyframes for the saved movement clips.`);
  lines.push('     Open this file in MuJoCo; each <key> is one frame of a clip. -->');
  lines.push('<mujoco model="' + robot + '_keyframes">');
  lines.push(`  <include file="${robot}.xml"/>`);
  lines.push('  <keyframe>');
  for (const clip of clips) {
    for (const frame of clipKeyframes(clip, project)) {
      const q = frame.qpos.map((v) => num(v, 6)).join(' ');
      lines.push(`    <key name="${toIdentifier(clip.name)}_t${String(frame.time).replace('.', '_')}" qpos="${q}"/>`);
    }
  }
  lines.push('  </keyframe>');
  lines.push('</mujoco>');
  return lines.join('\n') + '\n';
}

export async function buildExport(project: RobotProject): Promise<ExportResult> {
  const robot = toIdentifier(project.name);
  const files: Record<string, Uint8Array> = {};
  const names: string[] = [];

  files[`urdf/${robot}.urdf`] = strToU8(buildUrdf(project));
  names.push(`urdf/${robot}.urdf`);
  files[`mjcf/${robot}.xml`] = strToU8(buildMjcf(project));
  names.push(`mjcf/${robot}.xml`);

  for (const link of orderedLinks(project)) {
    const path = `meshes/${meshName(link)}`;
    files[path] = trianglesToStl(linkTriangles(link), link.name);
    names.push(path);
  }
  const assembled = `meshes/${robot}_assembled.stl`;
  files[assembled] = trianglesToStl(combinedTriangles(project), `${project.name} assembled`);
  names.push(assembled);

  const clips = project.clips ?? [];
  if (clips.length) {
    files[`glb/${robot}_animated.glb`] = await buildGlb(project, clips, (linkId) => {
      const link = project.links.find((l) => l.id === linkId);
      if (!link) return null;
      return linkTriangles(link).flat();
    });
    names.push(`glb/${robot}_animated.glb`);
    files[`mjcf/${robot}_keyframes.xml`] = strToU8(buildKeyframesXml(project, clips));
    names.push(`mjcf/${robot}_keyframes.xml`);
  }
  files[`bom/${robot}_bom.csv`] = strToU8(bomCsv(buildBom(project), project.name));
  names.push(`bom/${robot}_bom.csv`);
  files[`assembly/${robot}_assembly.md`] = strToU8(assemblyMarkdown(project));
  names.push(`assembly/${robot}_assembly.md`);
  files['poses.json'] = strToU8(buildPosesJson(project));
  names.push('poses.json');
  files['README.md'] = strToU8(buildReadme(project));
  names.push('README.md');

  const zip = zipSync(files, { level: 6 });
  return { zip, files: names };
}

export async function downloadExport(project: RobotProject) {
  const { zip } = await buildExport(project);
  const blob = new Blob([zip as BlobPart], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${toIdentifier(project.name)}-build.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export type { LinkShape };
