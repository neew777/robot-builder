import * as THREE from 'three';
import type { Origin, RobotLink, RobotJoint, RobotProject } from '../types';
import { MM } from './geometry';

export interface WorldTransform {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  matrix: THREE.Matrix4;
}

/** URDF fixed-axis roll/pitch/yaw: R = Rz(yaw) · Ry(pitch) · Rx(roll). */
export function originMatrix(origin: Origin): THREE.Matrix4 {
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(origin.rpy[0]),
    THREE.MathUtils.degToRad(origin.rpy[1]),
    THREE.MathUtils.degToRad(origin.rpy[2]),
    'ZYX',
  );
  const m = new THREE.Matrix4().makeRotationFromEuler(euler);
  m.setPosition(origin.xyz[0] * MM, origin.xyz[1] * MM, origin.xyz[2] * MM);
  return m;
}

/** Joint angle (deg or mm) applied on top of the joint origin. */
export type JointAngles = Record<string, number>;

function jointMotion(joint: RobotJoint, angle: number): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  if (!angle) return m;
  const axis = new THREE.Vector3(joint.axis[0], joint.axis[1], joint.axis[2]);
  if (axis.lengthSq() < 1e-12) axis.set(0, 0, 1);
  axis.normalize();
  if (joint.type === 'prismatic') {
    return m.makeTranslation(axis.x * angle * MM, axis.y * angle * MM, axis.z * angle * MM);
  }
  if (joint.type === 'fixed') return m;
  return m.makeRotationAxis(axis, THREE.MathUtils.degToRad(angle));
}

export interface TreeChild {
  link: RobotLink;
  joint: RobotJoint;
}

export interface RobotTree {
  root: RobotLink | null;
  children: Map<string, TreeChild[]>;
  /** The joint that brings a link into the tree (absent for the root). */
  parentJoint: Map<string, RobotJoint>;
  /** Depth of each link for the tree view. */
  depth: Map<string, number>;
  /** Links in depth-first order. */
  order: string[];
  /** Links that are reachable from the root (others are orphaned). */
  reachable: Set<string>;
}

export function buildTree(project: RobotProject): RobotTree {
  const byId = new Map(project.links.map((l) => [l.id, l]));
  const children = new Map<string, TreeChild[]>();
  const parentJoint = new Map<string, RobotJoint>();

  for (const joint of project.joints) {
    const child = byId.get(joint.childLinkId);
    const parent = byId.get(joint.parentLinkId);
    if (!child || !parent) continue;
    const list = children.get(parent.id) ?? [];
    list.push({ link: child, joint });
    children.set(parent.id, list);
    parentJoint.set(child.id, joint);
  }

  let root = project.rootLinkId ? byId.get(project.rootLinkId) ?? null : null;
  if (!root && project.links.length) {
    // fall back to a link no joint claims as a child
    const claimed = new Set(project.joints.map((j) => j.childLinkId));
    root = project.links.find((l) => !claimed.has(l.id)) ?? project.links[0];
  }

  const depth = new Map<string, number>();
  const order: string[] = [];
  const reachable = new Set<string>();
  const walk = (link: RobotLink, d: number) => {
    if (reachable.has(link.id)) return;
    reachable.add(link.id);
    depth.set(link.id, d);
    order.push(link.id);
    for (const child of children.get(link.id) ?? []) walk(child.link, d + 1);
  };
  if (root) walk(root, 0);
  // orphaned links still show in the tree, at depth 0
  for (const link of project.links) {
    if (!reachable.has(link.id)) walk(link, 0);
  }

  return { root, children, parentJoint, depth, order, reachable };
}

/** World transform of every link, metres, Z-up in the model frame. */
export function computeWorld(
  project: RobotProject,
  angles: JointAngles = {},
): Map<string, WorldTransform> {
  const tree = buildTree(project);
  const byId = new Map(project.links.map((l) => [l.id, l]));
  const world = new Map<string, WorldTransform>();

  const visit = (linkId: string, parentMatrix: THREE.Matrix4) => {
    if (world.has(linkId)) return;
    const link = byId.get(linkId);
    if (!link) return;
    const matrix = parentMatrix.clone();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    matrix.decompose(position, quaternion, scale);
    world.set(linkId, { position, quaternion, matrix });
    for (const child of tree.children.get(linkId) ?? []) {
      const childMatrix = parentMatrix
        .clone()
        .multiply(originMatrix(child.joint.origin))
        .multiply(jointMotion(child.joint, angles[child.joint.id] ?? 0));
      visit(child.link.id, childMatrix);
    }
  };

  const identity = new THREE.Matrix4();
  for (const linkId of tree.order) {
    if (world.has(linkId)) continue;
    const joint = tree.parentJoint.get(linkId);
    if (joint && !world.has(joint.parentLinkId)) continue; // visited with its parent
    visit(linkId, identity);
  }
  return world;
}

/** Subtree link ids for a link, including itself. */
export function subtreeIds(project: RobotProject, linkId: string): string[] {
  const tree = buildTree(project);
  const out: string[] = [];
  const walk = (id: string) => {
    out.push(id);
    for (const child of tree.children.get(id) ?? []) walk(child.link.id);
  };
  walk(linkId);
  return out;
}
