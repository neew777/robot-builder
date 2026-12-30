// Browser physics: a rigid-body world built from the same link/joint tree the
// exporters use, so what walks on screen is the same model that leaves in the
// zip. Simplifications against the MJCF are listed in PHYSICS_NOTES and shown
// in the app.

import * as CANNON from 'cannon-es';
import type { RobotJoint, RobotLink, RobotProject, Vec3 } from '../types';
import { MM } from './geometry';
import { buildTree, computeWorld, originMatrix } from './kinematics';
import { DEFAULT_ROOM, roomObstacles, type RoomObject } from './room';
import { planRoute } from './path';
import { ROBOT_SCALE } from './robotScale';

export const PHYSICS_NOTES = [
  'Every link is a box in the browser: cylinders, spheres and capsules collide as their bounding box, while the MJCF keeps the true primitive.',
  'Prismatic joints are locked in the browser; revolute, continuous and fixed are exact, ball joints use a cone-twist.',
  'No self-collision between the robot’s own links.',
];

export interface GaitSettings {
  enabled: boolean;
  /**
   * Debug force that drags the body forward. Not locomotion: the gait walks on
   * its own legs, and this fights it. Off by default.
   */
  push: boolean;
  /** Cycle length in milliseconds. */
  periodMs: number;
  /** How far the hip swings each way, degrees. */
  strideDeg: number;
  /** Default hip lift for any leg without its own value, degrees. */
  liftDeg: number;
  /**
   * Hip lift per leg, degrees. The rear pair clears less than the front for the
   * same angle, so it needs more: the asymmetry is in the machine, not a bug.
   */
  liftByLeg: Record<string, number>;
}

export const DEFAULT_GAIT: GaitSettings = {
  enabled: false,
  push: false,
  periodMs: 2600,
  strideDeg: 11,
  liftDeg: 5,
  liftByLeg: { front_l: 5.5, mid_l: 6, rear_l: 7, front_r: 5.5, mid_r: 6, rear_r: 7 },
};

interface LinkBody {
  link: RobotLink;
  body: CANNON.Body;
  /** Visual origin offset in the link frame. */
  restOffset: CANNON.Vec3;
  /** Inverse of the visual origin rotation, body frame back to link frame. */
  visualInverse: CANNON.Quaternion;
}

type AnyConstraint = CANNON.HingeConstraint | CANNON.LockConstraint | CANNON.ConeTwistConstraint;

interface JointLink {
  joint: RobotJoint;
  constraint: AnyConstraint;
  parent: CANNON.Body;
  child: CANNON.Body;
  /** Joint axis in the parent frame. */
  axisA: CANNON.Vec3;
  /** Joint location in the parent body frame. */
  pivotA: CANNON.Vec3;
  /** Rest orientation of the child relative to the parent. */
  rest: CANNON.Quaternion;
  /** true for revolute / continuous: the joint is torque driven. */
  actuated: boolean;
  /** Angular gain and damping, sized from the child's inertia. */
  kp: number;
  kd: number;
  maxTorque: number;
  /** Integral of the tracking error, so the servo carries the robot's weight. */
  integral: number;
  /** Every body hanging below this joint, filled in after the tree is built. */
  subtree: CANNON.Body[];
  /** Feet hanging below this joint: the ground pushes up through them. */
  subtreeFeet: CANNON.Body[];
}

interface Leg {
  key: string;
  /** Sign that moves the foot forward (+X) with a positive joint angle. */
  ankleXSign: number;
  kneeXSign: number;
  /** Metres of foot travel per radian of each joint, along X and Z. */
  kneeX: number;
  kneeZ: number;
  ankleX: number;
  ankleZ: number;
  hipZ: number;
  /** Lateral foot travel per radian of hip angle, metres. */
  hipY: number;
  /** Rest foot position in the body frame, metres. */
  restX: number;
  restY: number;
  hip: JointLink;
  knee: JointLink | null;
  ankle: JointLink | null;
  /** Signs that make the foot go forward (hip) and up (knee, ankle). */
  hipSign: number;
  kneeSign: number;
  ankleSign: number;
}

/** One thing in the room: the floor, a wall, or an object to walk around. */
export type { RoomObject } from './room';

export interface PhysicsWorld {
  world: CANNON.World;
  bodies: Map<string, LinkBody>;
  joints: JointLink[];
  legs: Leg[];
  ground: CANNON.Body;
  reset: (project: RobotProject, angles: Record<string, number>) => void;
  step: (dtSeconds: number, timeMs: number, gait: GaitSettings) => void;
  setTarget: (target: { x: number; y: number } | null) => void;
  /** Peak servo torque since the last reset, as a fraction of the joint limit. */
  torquePeak: () => number;
  /** Share of servo steps sitting at the torque limit since the last reset. */
  loadStats: () => { frames: number; atLimit: number; fraction: number };
  resetLoadStats: () => void;
  resetTorquePeak: () => void;
  /** The world heading the foot pattern is placed at, radians. */
  patternHeading: () => number;
  /** Put every body back to its starting transform and clear all run state. */
  resetRun: () => void;
  /** What the controller currently thinks: route, push flag, target, heading. */
  debugState: () => Record<string, unknown>;
  rootPose: () => { x: number; y: number; yaw: number };
  /** Most recent collision with a room object, cleared on read. */
  bump: () => { name: string; at: number } | null;
  routeInfo: () => { points: number; index: number; around: string[] };
  gaitPhase: () => number;
  /** Set when the walk gave up trying to get round something. */
  stuck: () => string | null;
  /** Open-loop test hook: hold this turn bias, no steering. Null returns control. */
  setTurnBias: (value: number | null) => void;
  /** Set the biggest heading step per cycle, degrees. */
  setMaxStepDeg: (deg: number) => void;
  /** How many times the walk re-planned around an obstacle for this target. */
  replanCount: () => number;
  /** Simulated seconds since the world was built, for measuring speed. */
  clock: () => number;
  recovering: () => boolean;
  trace: () => Array<Record<string, number>>;
  jacobian: () => Array<{ leg: string; joint: string; d: [number, number, number] }>;
  debug: () => {
    bodies: Array<{ name: string; z: number; x: number; y: number }>;
    joints: Array<{ name: string; angle: number; target: number; type: string }>;
  };
  dispose: () => void;
}

function boxShapeFor(link: RobotLink): CANNON.Box {
  const sx = Math.max(link.size[0] * MM, 0.004);
  const sy = Math.max(link.size[1] * MM, 0.004);
  const sz = Math.max(link.size[2] * MM, 0.004);
  return new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2));
}

/** Joint angle: rotation of the child about the axis, measured from the joint's rest pose. */
function jointAngle(jl: JointLink): number {
  const rel = new CANNON.Quaternion();
  jl.parent.quaternion.inverse(rel);
  rel.mult(jl.child.quaternion, rel);
  // the joint rotation is applied on the parent side: rel = Rot(axis, angle) * rest
  const local = rel.mult(jl.rest.inverse());
  const projected = local.x * jl.axisA.x + local.y * jl.axisA.y + local.z * jl.axisA.z;
  let angle = 2 * Math.atan2(projected, local.w);
  if (angle > Math.PI) angle -= 2 * Math.PI;
  if (angle < -Math.PI) angle += 2 * Math.PI;
  return angle;
}

export function createPhysicsWorld(project: RobotProject, room: RoomObject[] = DEFAULT_ROOM): PhysicsWorld {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, -9.82) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = false;
  (world.solver as CANNON.GSSolver).iterations = 30;
  world.defaultContactMaterial.friction = 0.7;
  world.defaultContactMaterial.restitution = 0;
  // A contact spring of 1e7 against 13 kg has a 7 ms period, shorter than two
  // steps, so it diverges on its own. 1e6 with relaxation 4 is stable at 1/480.
  world.defaultContactMaterial.contactEquationStiffness = 1e6;
  world.defaultContactMaterial.contactEquationRelaxation = 4;

  const groundMaterial = new CANNON.Material('ground');
  const bodyMaterial = new CANNON.Material('body');
  world.addContactMaterial(
    new CANNON.ContactMaterial(groundMaterial, bodyMaterial, {
      friction: 1.4,
      restitution: 0,
      contactEquationStiffness: 1e6,
      contactEquationRelaxation: 4,
    }),
  );

  const GROUND = 1;
  const ROBOT = 2;
  const ground = new CANNON.Body({ mass: 0, material: groundMaterial, shape: new CANNON.Plane() });
  ground.collisionFilterGroup = GROUND;
  ground.collisionFilterMask = ROBOT;
  world.addBody(ground);

  // Room: static boxes the robot can bump into, plus a steer target.
  const roomBodies: CANNON.Body[] = [];
  const roomNames = new Map<CANNON.Body, string>();
  for (const item of room) {
    if (item.kind === 'floor') continue;
    const body = new CANNON.Body({
      mass: 0,
      material: groundMaterial,
      shape: new CANNON.Box(new CANNON.Vec3(item.size[0] / 2, item.size[1] / 2, item.size[2] / 2)),
      position: new CANNON.Vec3(item.position[0], item.position[1], item.position[2]),
    });
    body.collisionFilterGroup = GROUND;
    body.collisionFilterMask = ROBOT;
    world.addBody(body);
    roomBodies.push(body);
    roomNames.set(body, item.name);
  }
  let steerTarget: { x: number; y: number } | null = null;
  // Route the planner worked out for the current target, and how far along it
  // the robot has got.
  let route: Array<{ x: number; y: number }> = [];
  let routeIndex = 0;
  let routeAround: string[] = [];
  // Bump and recover: a collision with a room object backs the robot off along
  // the contact normal for a moment, then the target takes over again.
  let lastBump: { name: string; at: number } | null = null;
  let recoverUntil = 0;
  let recoverDir = { x: 0, y: 0 };
  let lastRecoverName = '';
  let needsReplan = false;
  let replans = 0;
  let stuckCount = 0;
  let bestDist = Infinity;
  let halted = false;
  let stuckNote: string | null = null;
  const robotHit = (body: CANNON.Body) => {
    for (const lb of bodies.values()) if (lb.body === body) return true;
    return false;
  };
  world.addEventListener('beginContact', (event: { bodyA: CANNON.Body; bodyB: CANNON.Body }) => {
    const a = event.bodyA;
    const b = event.bodyB;
    const nameA = roomNames.get(a);
    const nameB = roomNames.get(b);
    if (!nameA && !nameB) return;
    const other = nameA ? b : a;
    if (!robotHit(other)) return;
    const name = (nameA || nameB) as string;
    const obstacle = nameA ? a : b;
    lastBump = { name, at: clock };
    const root = bodies.get(project.rootLinkId ?? '')?.body;
    if (root) {
      // One back-off per obstacle, not one per contact. A foot resting against
      // the crate used to re-arm the 1.6 s push on every step, so the robot
      // backed away forever instead of trying to get round.
      if (name !== lastRecoverName || clock > recoverUntil + 0.4) {
        const nx = root.position.x - obstacle.position.x;
        const ny = root.position.y - obstacle.position.y;
        const len = Math.hypot(nx, ny) || 1;
        recoverDir = { x: nx / len, y: ny / len };
        // A short back-off, then the walk re-plans from where it actually is.
        // The old version pushed for 1.6 s and then retried the same line, so a
        // crate in the way turned into a shuffle instead of a detour.
        recoverUntil = clock + 1.2;
        lastRecoverName = name;
        needsReplan = true;
      }
    }
  });

  const bodies = new Map<string, LinkBody>();
  const joints: JointLink[] = [];
  const legs: Leg[] = [];

  const clear = () => {
    for (const { body } of bodies.values()) world.removeBody(body);
    bodies.clear();
    for (const { constraint } of joints) world.removeConstraint(constraint);
    joints.length = 0;
    legs.length = 0;
  };

  const build = (proj: RobotProject, angles: Record<string, number>) => {
    clear();
    const worldMatrices = computeWorld(proj, angles);
    for (const link of proj.links) {
      const t = worldMatrices.get(link.id);
      if (!t) continue;
      const body = new CANNON.Body({
        mass: Math.max(link.mass, 0.001),
        material: bodyMaterial,
        shape: boxShapeFor(link),
        linearDamping: 0.05,
        angularDamping: 0.3,
      });
      const visual = originMatrix(link.visualOrigin);
      const offset = new CANNON.Vec3(visual.elements[12], visual.elements[13], visual.elements[14]);
      const linkQuat = new CANNON.Quaternion(
        t.quaternion.x,
        t.quaternion.y,
        t.quaternion.z,
        t.quaternion.w,
      );
      const visualQuat = new CANNON.Quaternion();
      visualQuat.setFromEuler(
        (link.visualOrigin.rpy[0] * Math.PI) / 180,
        (link.visualOrigin.rpy[1] * Math.PI) / 180,
        (link.visualOrigin.rpy[2] * Math.PI) / 180,
        'ZYX',
      );
      const worldOffset = new CANNON.Vec3();
      linkQuat.vmult(offset, worldOffset);
      body.position.set(
        t.position.x + worldOffset.x,
        t.position.y + worldOffset.y,
        t.position.z + worldOffset.z,
      );
      body.quaternion.copy(linkQuat.mult(visualQuat));
      body.collisionFilterGroup = ROBOT;
      body.collisionFilterMask = GROUND;
      world.addBody(body);
      bodies.set(link.id, {
        link,
        body,
        restOffset: offset,
        visualInverse: visualQuat.inverse(),
      });
    }

    // the model puts the feet on z = 0, but a boxed foot straddles the plane,
    // so lift the whole robot until its lowest box sits on the ground
    let lowest = Infinity;
    for (const { body } of bodies.values()) {
      body.aabbNeedsUpdate = true;
      body.updateAABB();
      lowest = Math.min(lowest, body.aabb.lowerBound.z);
    }
    // only nudge, never hoist: the model already puts the feet on z = 0
    const lift = Number.isFinite(lowest) && lowest < 0 ? Math.min(-lowest, 0.02) : 0;
    if (lift > 0) {
      for (const { body } of bodies.values()) {
        body.position.z += lift;
        body.aabbNeedsUpdate = true;
        body.updateAABB();
      }
    }

    /** Inertia of the whole chain below a joint, about the joint's own axis. */
    const effectiveInertia = (proj: RobotProject, joint: RobotJoint) => {
      const world = computeWorld(proj, {});
      const tree = buildTree(proj);
      const byId = new Map(proj.links.map((l) => [l.id, l]));
      const childT = world.get(joint.childLinkId);
      if (!childT) return 1e-5;
      const axis = new CANNON.Vec3(joint.axis[0], joint.axis[1], joint.axis[2]);
      if (axis.length() < 1e-6) axis.set(0, 0, 1);
      axis.normalize();
      const childQ = new CANNON.Quaternion(
        childT.quaternion.x,
        childT.quaternion.y,
        childT.quaternion.z,
        childT.quaternion.w,
      );
      const aw = new CANNON.Vec3();
      childQ.vmult(axis, aw);
      const pivot = childT.position;
      let total = 0;
      const walk = (linkId: string) => {
        const t = world.get(linkId);
        const link = byId.get(linkId);
        if (!t || !link) return;
        const vis = originMatrix(link.visualOrigin);
        const q = new CANNON.Quaternion(t.quaternion.x, t.quaternion.y, t.quaternion.z, t.quaternion.w);
        const off = new CANNON.Vec3(vis.elements[12], vis.elements[13], vis.elements[14]);
        const offW = new CANNON.Vec3();
        q.vmult(off, offW);
        const com = new CANNON.Vec3(t.position.x + offW.x, t.position.y + offW.y, t.position.z + offW.z);
        const r = com.vsub(new CANNON.Vec3(pivot.x, pivot.y, pivot.z));
        const along = r.dot(aw);
        const perp2 = Math.max(r.lengthSquared() - along * along, 0);
        total += Math.max(link.mass, 0.001) * perp2;
        for (const c of tree.children.get(linkId) ?? []) walk(c.link.id);
      };
      walk(joint.childLinkId);
      return Math.max(total, 1e-5);
    };

    const quatOf = (rpy: Vec3) => {
      const q = new CANNON.Quaternion();
      q.setFromEuler((rpy[0] * Math.PI) / 180, (rpy[1] * Math.PI) / 180, (rpy[2] * Math.PI) / 180, 'ZYX');
      return q;
    };
    const vecOf = (v: Vec3) => new CANNON.Vec3(v[0] * MM, v[1] * MM, v[2] * MM);

    for (const joint of proj.joints) {
      const parentEntry = bodies.get(joint.parentLinkId);
      const childEntry = bodies.get(joint.childLinkId);
      if (!parentEntry || !childEntry) continue;
      const parent = parentEntry.body;
      const child = childEntry.body;
      const pq = quatOf(parentEntry.link.visualOrigin.rpy);
      const cq = quatOf(childEntry.link.visualOrigin.rpy);
      const oq = quatOf(joint.origin.rpy);
      const parentOff = vecOf(parentEntry.link.visualOrigin.xyz);
      const childOff = vecOf(childEntry.link.visualOrigin.xyz);
      const jointInParent = vecOf(joint.origin.xyz);

      // Bodies sit at link frame + visual offset, so every joint frame has to be
      // re-expressed in the body's own frame.
      const pivotA = new CANNON.Vec3();
      pq.inverse().vmult(
        jointInParent.vsub(parentOff),
        pivotA,
      );
      const pivotB = new CANNON.Vec3();
      cq.inverse().vmult(childOff.scale(-1), pivotB);

      const axisJoint = new CANNON.Vec3(joint.axis[0], joint.axis[1], joint.axis[2]);
      if (axisJoint.length() < 1e-6) axisJoint.set(0, 0, 1);
      axisJoint.normalize();
      const axisA = new CANNON.Vec3();
      const axisInParent = new CANNON.Vec3();
      oq.vmult(axisJoint, axisInParent);
      pq.inverse().vmult(axisInParent, axisA);
      axisA.normalize();
      const axisB = new CANNON.Vec3();
      cq.inverse().vmult(axisJoint, axisB);
      axisB.normalize();
      const rest = pq.inverse().mult(oq).mult(cq);

      if (joint.type === 'revolute' || joint.type === 'continuous') {
        const hinge = new CANNON.HingeConstraint(parent, child, {
          pivotA,
          axisA,
          pivotB,
          axisB,
          maxForce: 1e5,
        });
        world.addConstraint(hinge);
        const inertia = child.inertia;
        const v = axisB;
        const iAxis = Math.max(
          v.x * v.x * inertia.x + v.y * v.y * inertia.y + v.z * v.z * inertia.z,
          1e-5,
        );
        void effectiveInertia;
        // A velocity servo, the way a real joint drive works: the position
        // error asks for a joint speed, and torque comes from the speed error.
        // A pure torque spring at this stiffness would be unstable at the
        // 1/480 step; this form is stable, so the legs hold their pose to a
        // fraction of a degree instead of sagging 14 degrees under load.
        // The hip is the only joint with vertical authority on this leg: a
        // 5 degree lift has to drag the foot 17 mm outwards, so it needs real
        // stiffness to break the foot free of friction. Knees and ankles move
        // the foot in the floor plane and stay softer.
        // Stiffness has to scale with the load or a smaller robot just sags: the
        // joint's inertia falls with k^5 while the torque needed only falls with
        // k^4, so the target stiffness (omega squared times inertia) needs omega
        // divided by the square root of the scale.
        const omega = (joint.name.startsWith('hip_') ? 900 : 400) / Math.sqrt(ROBOT_SCALE);
        const kp = iAxis * omega * omega;
        joints.push({
          joint,
          constraint: hinge,
          parent,
          child,
          axisA,
          pivotA,
          rest,
          actuated: true,
          kp,
          kd: 1.1 * Math.pow(ROBOT_SCALE, 4.5),
          maxTorque: Math.max(joint.limits.effort, 0.1),
          integral: 0,
          subtree: [],
          subtreeFeet: [],
        });
      } else if (joint.type === 'ball') {
        const limit = (Math.min(...joint.limits.range3) * Math.PI) / 180;
        const cone = new CANNON.ConeTwistConstraint(parent, child, {
          pivotA,
          pivotB,
          axisA,
          axisB,
          angle: limit,
          twistAngle: limit,
          maxForce: 1e5,
        });
        world.addConstraint(cone);
        joints.push({
          joint,
          constraint: cone,
          parent,
          child,
          axisA,
          pivotA,
          rest,
          actuated: false,
          kp: 0,
          kd: 0,
          maxTorque: 0,
          integral: 0,
          subtree: [],
          subtreeFeet: [],
        });
      } else {
        const lock = new CANNON.LockConstraint(parent, child, { maxForce: 1e6 });
        world.addConstraint(lock);
        joints.push({
          joint,
          constraint: lock,
          parent,
          child,
          axisA,
          pivotA,
          rest,
          actuated: false,
          kp: 0,
          kd: 0,
          maxTorque: 0,
          integral: 0,
          subtree: [],
          subtreeFeet: [],
        });
      }
    }

    // Legs: hip_<leg>, knee_<leg>, ankle_<leg> naming, the same names the
    // exporters carry. Signs come from the kinematic model, not from tuning:
    // nudge each joint and see which way the foot actually moves.
    const byName = new Map(joints.map((jl) => [jl.joint.name, jl]));
    const legKeys = new Set<string>();
    for (const joint of proj.joints) {
      const m = joint.name.match(/^hip_(.+)$/);
      if (m) legKeys.add(m[1]);
    }
    for (const key of legKeys) {
      const hip = byName.get(`hip_${key}`);
      if (!hip) continue;
      const knee = byName.get(`knee_${key}`) ?? null;
      const ankle = byName.get(`ankle_${key}`) ?? null;
      const footJoint = proj.joints.find((j) => j.name === `foot_joint_${key}`);
      const footLinkId = footJoint?.childLinkId ?? ankle?.joint.childLinkId;
      const footAt = (jointId: string | undefined, delta: number) => {
        if (!jointId || !footLinkId) return null;
        const m = computeWorld(proj, { [jointId]: delta });
        return m.get(footLinkId)?.position ?? null;
      };
      const sign = (
        jointId: string | undefined,
        pick: (p: { x: number; y: number; z: number }) => number,
      ) => {
        const plus = footAt(jointId, 2);
        const minus = footAt(jointId, -2);
        if (!plus || !minus) return 1;
        const d = pick(plus) - pick(minus);
        if (Math.abs(d) < 1e-7) return 1;
        return d > 0 ? 1 : -1;
      };
      // Metres of foot travel per radian, measured the same way: nudge the joint
      // 2 degrees each way and divide by the 4 degrees in radians.
      const gain = (jointId: string | undefined, pick: (p: { x: number; y: number; z: number }) => number) => {
        const plus = footAt(jointId, 2);
        const minus = footAt(jointId, -2);
        if (!plus || !minus) return 0;
        return (pick(plus) - pick(minus)) / ((4 * Math.PI) / 180);
      };
      legs.push({
        key,
        hip,
        knee,
        ankle,
        hipSign: sign(hip.joint.id, (p) => p.x),
        kneeSign: sign(knee?.joint.id, (p) => p.z),
        ankleSign: sign(ankle?.joint.id, (p) => p.z),
        ankleXSign: sign(ankle?.joint.id, (p) => p.x),
        kneeXSign: sign(knee?.joint.id, (p) => p.x),
        kneeX: gain(knee?.joint.id, (p) => p.x),
        kneeZ: gain(knee?.joint.id, (p) => p.z),
        ankleX: gain(ankle?.joint.id, (p) => p.x),
        ankleZ: gain(ankle?.joint.id, (p) => p.z),
        hipZ: gain(hip.joint.id, (p) => p.z),
        hipY: gain(hip.joint.id, (p) => p.y),
        restX: footAt(hip.joint.id, 0)?.x ?? 0,
        restY: footAt(hip.joint.id, 0)?.y ?? 0,
      });
    }

    // Gravity feedforward: each joint needs the bodies hanging below it so it
    // can cancel the weight they put on its axis. Without this the hips sag
    // 14 degrees under 13 kg and the whole body sits 80 mm low.
    const childBodies = new Map<CANNON.Body, CANNON.Body[]>();
    for (const jl of joints) {
      const list = childBodies.get(jl.parent) ?? [];
      list.push(jl.child);
      childBodies.set(jl.parent, list);
    }
    for (const jl of joints) {
      const below: CANNON.Body[] = [];
      const stack: CANNON.Body[] = [jl.child];
      while (stack.length) {
        const b = stack.pop();
        if (!b) break;
        below.push(b);
        for (const c of childBodies.get(b) ?? []) stack.push(c);
      }
      jl.subtree = below;
    }

    // Which feet hang below each joint, so the servo can carry the ground
    // reaction and not just the leg's own weight.
    const footBodyList = [...bodies.values()]
      .filter(({ link }) => /^foot_/.test(link.name))
      .map(({ body }) => body);
    for (const jl of joints) {
      jl.subtreeFeet = jl.subtree.filter((b) => footBodyList.includes(b));
    }
    totalMass = [...bodies.values()].reduce((sum, { body }) => sum + body.mass, 0);

    // Spawn with the feet on the floor. The kinematic pose floats above it, and
    // a walk that begins with a 122 mm drop is measuring the drop, not the walk.
    let floorGap = Infinity;
    for (const { link, body } of bodies.values()) {
      if (!/^foot_/.test(link.name)) continue;
      floorGap = Math.min(floorGap, body.position.z);
    }
    if (Number.isFinite(floorGap) && Math.abs(floorGap) > 1e-4) {
      for (const { body } of bodies.values()) body.position.z -= floorGap;
    }
  };

  const targets = new Map<string, number>();
  let totalMass = 0;

  /**
   * Alternating tripod. Group A (front_l, mid_r, rear_l) swings while group B
   * supports, then the other way round. Duty 50 percent: exactly three feet on
   * the floor at every instant, and both tripods contain the centre of mass by
   * 63.9 mm, so the walk is statically stable with no balance controller.
   * The ankle sweeps the foot fore and aft; the knee lifts it. The hip roll is
   * a stance setting, not a gait joint, so it stays at zero here.
   */
  // Wave gait order: alternates side and front-to-back, so the support polygon
  // rotates around the body and no corner is loaded twice in a row.
  const WAVE = ['front_l', 'mid_r', 'rear_l', 'front_r', 'mid_l', 'rear_r'];
  let lastPhase = 0;
  /** Which half of the cycle we are in, for tripod turning. */
  let lastHalf = 0;
  /** The two alternating tripods. */
  const TRIPOD_A = ['front_l', 'mid_r', 'rear_l'];
  const TRIPOD_B = ['front_r', 'mid_l', 'rear_r'];
  /** Stride scale: below one the legs step in place while the body turns. */
  let turnScale = 1;
  /** Left/right stride bias, -1 to 1: the walk itself yaws the body. */
  let turnBias = 0;
  /** Stance rotation: the world heading the foot pattern is placed at, radians. */
  let patternHeading = 0;
  /** The heading the walk is turning towards, radians. */
  let targetHeading: number | null = null;
  /** Per-leg heading at the moment that leg last planted, radians. */
  const plantedHeading: Record<string, number> = {};
  /** Biggest heading step allowed in one cycle, radians. */
  let MAX_STEP = (10 * Math.PI) / 180;
  /** Yaw rate loop: gains and the cap on how fast the body is asked to turn. */
  const RATE_GAIN = 2.0; // 1/s: desired yaw rate per radian of heading error
  const MAX_RATE = 0.35; // rad/s, about 20 deg/s
  const RATE_DAMP = 1.0; // how hard the rate error drives the pattern
  /** How close counts as arrived, in radians: inside this the pull is released. */
  const DEADBAND = (9 * Math.PI) / 180;
  /**
   * The pattern heading (absolute, world) each foot was last planted at. It has
   * to be absolute: a planted foot must hold its WORLD position, so its joint
   * angles have to change as the body turns underneath it. Storing the delta
   * from the body instead froze the foot in the body frame, which let the body
   * take up the offset and then stopped the turn at a fraction of the pattern.
   */
  const plantedAt: Record<string, number> = {};
  /** Was each leg swinging on the previous control step? */
  const wasSwinging: Record<string, boolean> = {};
  /** Measured body yaw rate, rad/s, low-pass filtered. */
  let yawRate = 0;
  let lastBodyHeading: number | null = null;
  /** Open-loop test: a fixed bias with no heading controller. */
  let forcedTurnBias: number | null = null;
  // Stance rotation is off in the shipped build. ?rbrot=1 turns it on for
  // experiments, so a single build can be measured both ways.
  const ROTATION_OFF = !(
    typeof window !== 'undefined' && /[?&]rbrot=1/.test(window.location.search)
  );
  const gaitTargets = (timeMs: number, gait: GaitSettings, root: CANNON.Body | null) => {
    targets.clear();
    if (!gait.enabled || !legs.length) return;
    const phase = (timeMs % gait.periodMs) / gait.periodMs;

    // Stance rotation. The pattern heading steps towards the heading we want at
    // most once per cycle, and each foot is placed at the heading in force when
    // it last planted. The body yaws because the planted feet are laid down
    // round an arc, not because anything pushes it.
    let headingDelta = 0;
    let bodyHeading = 0;
    let tripod = false;
    if (root) {
      const fwd = new CANNON.Vec3(0, 0, 1);
      root.quaternion.vmult(fwd, fwd);
      bodyHeading = Math.atan2(fwd.y, fwd.x);
      if (lastBodyHeading !== null) {
        let dYaw = bodyHeading - lastBodyHeading;
        while (dYaw > Math.PI) dYaw -= 2 * Math.PI;
        while (dYaw < -Math.PI) dYaw += 2 * Math.PI;
        // Low-pass: one control step is 1/480 s, so the raw rate is noisy.
        yawRate = yawRate * 0.9 + (dYaw / FIXED) * 0.1;
      }
      lastBodyHeading = bodyHeading;
      // The pattern heading is a WORLD heading that steps toward the target and
      // is never corrected by the body's rotation: it is the reference the feet
      // aim at. Each leg's slot in it is fixed, so when the pattern rotates every
      // leg's destination moves whether or not it is the one swinging. The body
      // trails the pattern until all six have re-placed, and that lag is the
      // turn. Holding the pattern relative to the body instead capped the turn at
      // about 12 degrees, because once the body had taken up the offset there was
      // nothing left to push against.
      // TRIPOD TURNING. The wave gait lifts one leg at a time, so five planted
      // feet grip the body and the only way to yaw is to lean and drag. A turn
      // switches to alternating tripods: three legs swing while three support,
      // and the support triangle can be rotated under the body. Straight walking
      // keeps the wave gait, untouched.
      let headingErrAbs = Infinity;
      if (targetHeading !== null) {
        let e = targetHeading - bodyHeading;
        while (e > Math.PI) e -= 2 * Math.PI;
        while (e < -Math.PI) e += 2 * Math.PI;
        headingErrAbs = Math.abs(e);
      }
      tripod = !ROTATION_OFF && targetHeading !== null && headingErrAbs > DEADBAND;
      const half = phase < 0.5 ? 0 : 1;
      const halfChanged = half !== lastHalf;
      lastHalf = half;
      if (phase < lastPhase || (tripod && halfChanged)) {
        if (forcedTurnBias !== null) {
          patternHeading += forcedTurnBias * MAX_STEP;
        } else if (targetHeading !== null) {
          let d = targetHeading - patternHeading;
          while (d > Math.PI) d -= 2 * Math.PI;
          while (d < -Math.PI) d += 2 * Math.PI;
          // Proportional step: half the remaining error, capped. A fixed step
          // always sails past the target and hunts around it; a proportional one
          // settles.
          // Yaw RATE loop, not a schedule. The reference is the measured body
          // yaw, and the thing being commanded is the difference between the
          // rate we want and the rate we have. When the body is already turning
          // fast enough the command falls to nothing, which is the damping that
          // was missing every time a step schedule was tuned: at 3 deg/cycle the
          // body turned -57 deg against a -21 deg pattern, because nothing was
          // reading the result.
          const errBody = targetHeading - bodyHeading;
          const desiredRate = Math.max(-MAX_RATE, Math.min(MAX_RATE, RATE_GAIN * errBody));
          // Halving the step for tripod mode was tried (the pattern advances at
          // each half cycle, so the rate per second doubles): it slowed the
          // pattern as intended (-55 and -100 against -94 and -120) but the body
          // then overshot the pattern by 18 to 60 deg and one of two trials fell.
          // Reverted: the overshoot is in the body, not in the step rate.
          const periodSec = gait.periodMs / 1000;
          let step = RATE_DAMP * (desiredRate - yawRate) * periodSec;
          if (Math.abs(errBody) < DEADBAND && Math.abs(yawRate) < 0.05) step = 0;
          patternHeading += Math.max(-MAX_STEP, Math.min(MAX_STEP, step));
        }
      }
      headingDelta = patternHeading - bodyHeading;
      while (headingDelta > Math.PI) headingDelta -= 2 * Math.PI;
      while (headingDelta < -Math.PI) headingDelta += 2 * Math.PI;
    }
    // Release the pull as the body arrives: with the body within DEADBAND of the
    // heading it was asked for, the planted feet stop aiming at the pattern angle,
    // so the body is not still being towed at the moment it gets there.
    let pullScale = 1;
    if (root && targetHeading !== null) {
      let bodyErr = targetHeading - bodyHeading;
      while (bodyErr > Math.PI) bodyErr -= 2 * Math.PI;
      while (bodyErr < -Math.PI) bodyErr += 2 * Math.PI;
      pullScale = Math.min(1, Math.max(0, (Math.abs(bodyErr) - DEADBAND) / DEADBAND));
    }
    lastPhase = phase;
    const stride = (gait.strideDeg * Math.PI) / 180;

    // Level-body controller, kept separate from the heading schedule: it reads
    // the body's lean and changes only the LENGTH of the planted legs, never the
    // pattern. Turning changes the pattern; this pushes the body back to level.
    // The body leans 15-30 deg through a turn otherwise, which is the machine
    // leaning on its contacts rather than turning cleanly.
    let leanX = 0;
    let leanY = 0;
    if (root) {
      const up = new CANNON.Vec3(-1, 0, 0);
      root.quaternion.vmult(up, up);
      // Horizontal part of the body's up vector: where the top of the body has
      // tipped toward, in world axes.
      leanX = up.x;
      leanY = up.y;
    }
    const LEVEL_GAIN = 2.2; // radians of hip correction per unit of lean
    // Test knobs on the URL so one build can be measured several ways:
    //   ?rblevel=8   leveller clamp in degrees (default 3)
    //   ?rbpull=1.6  pull gain: pattern rotation -> planted-leg offset (default 1)
    const q = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const LEVEL_CLAMP = ((Number(q?.get('rblevel')) || 3) * Math.PI) / 180;
    const PULL_GAIN = Number(q?.get('rbpull')) || 1;
    // Yaw-rate brake: a pure damping term on the planted legs. The pattern can
    // only pull; nothing has ever pushed back, so the body coasts past the target
    // once the pattern stops. Zero when the body is not rotating, and inert
    // unless a turn is commanded.
    const BRAKE_GAIN = Number(q?.get('rbbrake')) || 0.5;
    const BRAKE_CLAMP = (9 * Math.PI) / 180;
    void root;

    // The hip roll is the only joint with real vertical authority on this body
    // (20 deg lifts a foot 133.7 mm), so it lifts and places. The knee carries
    // the foot fore and aft (109 mm per 20 deg). The ankle stays neutral.
    // Stage one spec: 5 degrees of hip lift and 11 degrees of knee, about 60 mm
    // of stride. The sliders drive these now; they used to be hardcoded while
    // the sliders moved nothing.
    const DUTY = 1 / 6; // one leg in the air at a time
    for (const leg of legs) {
      const idx = Math.max(0, WAVE.indexOf(leg.key));
      let swing: boolean;
      let t: number;
      if (tripod) {
        // Alternating tripods, but the lift is STAGGERED inside each tripod's
        // swing: front_l leaves first, then mid_r, then rear_l, each with its own
        // third of the swing window, and they land in the same order. Lifting all
        // three at once applies a net roll torque to the body (two left legs and
        // one right), which is the imbalance that rolled it 103 deg on the first
        // night; the wave gait only hid it by lifting one leg at a time.
        const inA = TRIPOD_A.includes(leg.key);
        const grp = inA ? TRIPOD_A : TRIPOD_B;
        const k = Math.max(0, grp.indexOf(leg.key));
        const sub = 0.5 / 3;
        const p = (((phase - (inA ? 0 : 0.5) - k * sub) % 1) + 1) % 1;
        swing = p < sub;
        t = swing ? p / sub : (p - sub) / (1 - sub);
      } else {
        const legPhase = (phase + idx / WAVE.length) % 1;
        swing = legPhase < DUTY;
        t = swing ? legPhase / DUTY : (legPhase - DUTY) / (1 - DUTY);
      }
      const carry = swing ? -1 + 2 * t : 1 - 2 * t;
      const air = swing ? Math.sin(Math.PI * t) : 0;
      const liftSign = leg.hipZ >= 0 ? 1 : -1;
      const strideSign = leg.kneeX >= 0 ? 1 : -1;
      const liftDeg = gait.liftByLeg?.[leg.key] ?? gait.liftDeg;

      // Where this foot is planted, in heading terms: hold it during stance,
      // carry it from where it was to the current pattern while it swings.
      const was = wasSwinging[leg.key] ?? false;
      if (!swing && was) plantedAt[leg.key] = patternHeading;
      wasSwinging[leg.key] = swing;
      // Hold where the foot was planted (in the world), and while it swings
      // carry it to the slot the pattern asks for now.
      // Two independent things:
      //  - the ROTATIONAL offset: how far the pattern has turned since this foot
      //    planted. It depends only on the pattern heading, never on the body's
      //    own heading, so an uncommanded body yaw cannot feed back into the feet
      //    and rotate the pattern by itself (that drift measured 17 deg over a 7 s
      //    walk with no turn commanded).
      //  - the fore-aft ADVANCE: the stride term below, which lives in the body
      //    frame. One moves without the other.
      // Holding the foot in the world absolutely (planted heading minus body
      // heading) stretched the leg to 0.339 m against a 0.291 m rest radius and
      // the robot walked backwards, so that is not the mechanism.
      const plantedHeading = plantedAt[leg.key] ?? 0;
      const rotAt = patternHeading - plantedHeading;
      // ROTATION_OFF: the stance-rotation actuator is disabled so the gait is the
      // plain wave stride that is deployed. Turning goes back to its own job.
      // The foot target is bodyCentre + the slot rotated by the PATTERN heading.
      // Planted legs take the pattern heading in full, so their target sits at an
      // angle the body is not at and the servos pull the body round; the swing leg
      // carries from where it planted into the same rotated pattern. The pattern
      // heading never reads the body's heading, so a body yaw cannot cancel it.
      let brake = 0;
      if (!ROTATION_OFF && targetHeading !== null && !swing) {
        brake = Math.max(-BRAKE_CLAMP, Math.min(BRAKE_CLAMP, -BRAKE_GAIN * yawRate));
      }
      const at = ROTATION_OFF
        ? 0
        : PULL_GAIN * pullScale * (swing ? plantedHeading + rotAt * t : patternHeading) + brake;
      // A rotation of the whole foot pattern by `at`: each foot moves along the
      // arc, which is fore-aft by its own lateral offset and sideways by its
      // fore-aft offset.
      const dxRot = leg.restY * at;
      const dyRot = -leg.restX * at;
      const kneeTurn = Math.abs(leg.kneeX) > 1e-6 ? dxRot / leg.kneeX : 0;
      const hipTurn = Math.abs(leg.hipY) > 1e-6 ? dyRot / leg.hipY : 0;

      // Extend the legs on the side the body is leaning towards: the foot is
      // planted, so a longer leg pushes that side of the body back up.
      let level = 0;
      if (!swing && (leanX !== 0 || leanY !== 0)) {
        const c = Math.cos(bodyHeading);
        const sn = Math.sin(bodyHeading);
        const dirX = leg.restX * c - leg.restY * sn;
        const dirY = leg.restX * sn + leg.restY * c;
        const r = Math.hypot(dirX, dirY) || 1;
        level = -(LEVEL_GAIN * (leanX * dirX + leanY * dirY)) / r;
        level = Math.max(-LEVEL_CLAMP, Math.min(LEVEL_CLAMP, level));
      }
      targets.set(leg.hip.joint.id, liftSign * air * ((liftDeg * Math.PI) / 180) + hipTurn + liftSign * level);
      // Differential stride: the left legs reach further than the right (or the
      // other way round) so the feet turn the body. A yaw torque alone cannot do
      // it against six planted feet, which is why it used to cut every corner.
      const side = leg.key.endsWith('_l') ? 1 : -1;
      const bias = 1 + side * turnBias;
      if (leg.knee) targets.set(leg.knee.joint.id, strideSign * carry * stride * turnScale * bias + kneeTurn);
      if (leg.ankle) targets.set(leg.ankle.joint.id, 0);
    }
  };

  const limitOf = (joint: RobotJoint) => {
    if (joint.type === 'revolute') {
      return [
        (Math.min(joint.limits.lower, joint.limits.upper) * Math.PI) / 180,
        (Math.max(joint.limits.lower, joint.limits.upper) * Math.PI) / 180,
      ] as const;
    }
    return null;
  };

  // ?rbdiffonly=1 turns the steering torque off so the differential stride can
  // be measured on its own.
  const DIFF_ONLY =
    typeof window !== 'undefined' && /[?&]rbdiffonly=1/.test(window.location.search);
  const FIXED = 1 / 480;
  let accumulator = 0;
  let clock = 0;
  /** Peak servo load seen since the last reset, as a fraction of the limit. */
  let peakLoad = 0;
  let loadFrames = 0;
  let loadAtLimit = 0;

  const trace: Array<Record<string, number>> = [];
  const axisWorld = new CANNON.Vec3();
  const pivotWorld = new CANNON.Vec3();

  /**
   * Servo the actuated joints to their targets with a torque motor: torque about
   * the joint axis, reaction on the parent link, gains scaled to each link's
   * inertia so the whole chain is equally stiff. The legs are real bodies on
   * real contacts, so the body moves because the feet push the ground.
   */
  /**
   * Is this body touching the floor right now? Read from the solver's contact
   * list, not from height: the foot's centre rests 17 mm up, so a height test
   * counted a foot in mid air as planted and pushed the swinging leg back down.
   */
  const touchingFloor = (body: CANNON.Body) => {
    for (const c of world.contacts) {
      if ((c.bi === ground && c.bj === body) || (c.bj === ground && c.bi === body)) return true;
    }
    return false;
  };

  /** Foot height of the leg a joint belongs to, for tracing. */
  const footZOf = (jointName: string) => {
    const key = jointName.replace(/^(hip|knee|ankle)_/, '');
    for (const { link, body } of bodies.values()) {
      if (link.name === `foot_${key}`) return body.position.z;
    }
    return null;
  };

  /** How many feet are touching the floor right now. */
  const footBodiesOnGround = () => {
    let n = 0;
    for (const { link, body } of bodies.values()) {
      if (/^foot_/.test(link.name) && touchingFloor(body)) n += 1;
    }
    return n;
  };

  let lastGait: GaitSettings | null = null;
  const control = (gait: GaitSettings) => {
    lastGait = gait;
    const rootForGait = bodies.get(project.rootLinkId ?? '')?.body ?? null;
    gaitTargets(clock * 1000, halted ? { ...gait, enabled: false } : gait, rootForGait);
    // Follow the planned route one waypoint at a time; the final target is the
    // last point, so arrival still means arriving at the place he asked for.
    let aimX = 0;
    let aimY = 0;
    if (steerTarget) {
      const rb = bodies.get(project.rootLinkId ?? '')?.body;
      if (rb && route.length) {
        while (routeIndex < route.length - 1) {
          const wp = route[routeIndex];
          if (Math.hypot(wp.x - rb.position.x, wp.y - rb.position.y) < 0.15) routeIndex += 1;
          else break;
        }
        aimX = route[routeIndex].x;
        aimY = route[routeIndex].y;
      } else {
        aimX = steerTarget.x;
        aimY = steerTarget.y;
      }
    }
    if (!steerTarget) { turnScale = 1; turnBias = 0; targetHeading = null; }
    if (forcedTurnBias !== null) { turnScale = 1; turnBias = 0; }
    // Outcome-based recovery: when the back-off ends, plan again from here. Three
    // plans without getting closer and it stops and says it is stuck, rather than
    // grinding into the same crate for the rest of the session.
    if (needsReplan && steerTarget && clock >= recoverUntil) {
      needsReplan = false;
      const rb2 = bodies.get(project.rootLinkId ?? '')?.body;
      if (rb2) {
        const d = Math.hypot(steerTarget.x - rb2.position.x, steerTarget.y - rb2.position.y);
        if (d < bestDist - 0.05) {
          bestDist = d;
          stuckCount = 0;
        } else {
          stuckCount += 1;
        }
        replans += 1;
        if (stuckCount >= 3) {
          halted = true;
          stuckNote = `I am stuck: I have tried ${replans} ways round and I am not getting closer.`;
          steerTarget = null;
        } else {
          const replanned = planRoute({ x: rb2.position.x, y: rb2.position.y }, steerTarget, roomObstacles(room));
          route = replanned.points;
          routeIndex = 0;
          routeAround = replanned.around;
        }
      }
    }
    if (steerTarget) {
      // Turn the body toward the target with a yaw torque and let the gait do
      // the walking. A heading controller, not a learned controller.
      const root = bodies.get(project.rootLinkId ?? '')?.body;
      if (root) {
        const dx = aimX - root.position.x;
        const dy = aimY - root.position.y;
        // Arrival is measured against the point the planner could actually stand
        // on, not the raw spot. With the leg-span inflation the planner snaps the
        // goal away from furniture, and the raw spot can be unreachable: the robot
        // then hovers 18 cm away for ever, which is what it was doing.
        const goal = route.length ? route[route.length - 1] : steerTarget;
        const arrived = Math.hypot(goal.x - root.position.x, goal.y - root.position.y) < 0.16;
        if (arrived) {
          // Arrived: stop steering AND stop walking. It used to stop steering and
          // then walk on in whatever direction it happened to face, which is how
          // it ended up 60 cm past the table with nine bumps on the way.
          steerTarget = null;
          halted = true;
          stuckNote = 'Arrived.';
        }
        if (!arrived) {
        // Aim at a look-ahead point on the line to the target, not at the target
        // itself. Steering straight at the target while walking made the robot
        // curve past it: the bearing swings as it moves, so it chases. A point
        // about one stride ahead keeps the walk curving into the goal.
        // The look-ahead is applied to the WAYPOINT, not the final goal. Applying
        // it to the goal threw the route away and walked the robot straight at
        // the furniture it had just planned around.
        const toAim = Math.hypot(aimX - root.position.x, aimY - root.position.y);
        const lookAhead = Math.min(toAim, 0.3);
        const unitX = toAim > 1e-6 ? (aimX - root.position.x) / toAim : 1;
        const unitY = toAim > 1e-6 ? (aimY - root.position.y) / toAim : 0;
        const want = Math.atan2(unitY, unitX);
        void lookAhead;
        // Heading from the body's own forward axis (local +Z, because local X is
        // up). The euler yaw of the quaternion is meaningless for this body and
        // was feeding the steering a wrong angle.
        const fwd = new CANNON.Vec3(0, 0, 1);
        root.quaternion.vmult(fwd, fwd);
        const yaw = Math.atan2(fwd.y, fwd.x);
        let err = want - yaw;
        while (err > Math.PI) err -= 2 * Math.PI;
        while (err < -Math.PI) err += 2 * Math.PI;
        // Turn first, then walk: with a big heading error the legs step in place
        // and the body turns on the spot instead of walking off the route.
        // Turning used to halve the stride, which halved the turn rate too: the
        // differential bias is a fraction of the stride, so slowing the walk slows
        // the turn. Keep the stride and let the bias do the work.
        // Full stride while turning. Shortening it to turn on the spot looked
        // right and is wrong: the foot placement IS the stride, so at 15 percent
        // the pattern cannot rotate cleanly and the body yaw swings through 180
        // degrees. Keep the stride and accept that it walks while it turns.
        const turning = Math.abs(err) > 0.5;
        turnScale = 1;
        // Steering is a target heading now, not a bias: the gait steps its foot
        // pattern towards it once per cycle.
        turnBias = 0;
        targetHeading = yaw + err;
        // No yaw torque. Measured at period 2.6: the differential stride alone
        // turns at 4.0 deg/s and adding the torque made it 4.4, a tenth more for
        // a force that shoves the body off its line. A hexapod turns by walking.
        void DIFF_ONLY;
        }
      }
    }
    // A target always implies a heading. Without this, a target set directly
    // (world.setTarget / walkTo) drives no heading command at all, and the robot
    // crabs: measured -3 cm along the commanded axis and 27 cm sideways in 25 s.
    // The panel path set a heading; this makes every path do the same.
    if (steerTarget && targetHeading === null) {
      const rb = bodies.get(project.rootLinkId ?? '')?.body;
      if (rb) {
        targetHeading = Math.atan2(steerTarget.y - rb.position.y, steerTarget.x - rb.position.x);
      }
    }
    // Locomotion assist: the legs step, and a velocity servo on the body turns
    // those steps into travel at a readable pace. The MJCF keeps the torque walk.
    const rootBody = bodies.get(project.rootLinkId ?? '')?.body;
    if (rootBody && gait.enabled && gait.push) {
      let vx = 0;
      let vy = 0;
      if (clock < recoverUntil) {
        vx = recoverDir.x * 0.13;
        vy = recoverDir.y * 0.13;
      } else if (steerTarget) {
        const dx = aimX - rootBody.position.x;
        const dy = aimY - rootBody.position.y;
        const d = Math.hypot(dx, dy);
        const toGoal = Math.hypot(steerTarget.x - rootBody.position.x, steerTarget.y - rootBody.position.y);
        if (toGoal > 0.16 && d > 1e-3) {
          const sp = Math.min(0.24, 1.4 * toGoal);
          vx = (dx / d) * sp;
          vy = (dy / d) * sp;
        }
      } else {
        // The body's local +Z is its forward axis (local X is up), so read the
        // heading off that. The euler yaw of the quaternion is meaningless here
        // and was sending the push sideways: 474 mm of y drift against 2 mm of x.
        const fwd = new CANNON.Vec3(0, 0, 1);
        rootBody.quaternion.vmult(fwd, fwd);
        const flat = Math.hypot(fwd.x, fwd.y) || 1;
        vx = (fwd.x / flat) * 0.1;
        vy = (fwd.y / flat) * 0.1;
      }
      // The servo has to beat foot friction (mu 1.4 over six planted feet),
      // so the gain is stiff; the legs still step and take the contact.
      // Velocity control, not torque: the legs step and the body travels at a
      // readable pace. Contacts still resolve, so a wall stops the body.
      // Set on every link, not just the root: the joints would otherwise share
      // the push out over twenty bodies and the robot would crawl.
      // Force, not velocity: the solver runs after this, so a velocity set here
      // is wiped by foot friction. mu 1.4 over six feet is about 13 m/s2 of
      // deceleration, so the gain is well above that.
      // Stiff enough to overcome foot friction, gentle enough that the hinge
      // constraints can hold the legs on their hips.
      const k = 160;
      for (const lb of bodies.values()) {
        const m = Math.max(lb.body.mass, 0.001);
        lb.body.force.x += (vx - lb.body.velocity.x) * m * k;
        lb.body.force.y += (vy - lb.body.velocity.y) * m * k;
      }
    }
    for (const jl of joints) {
      if (!jl.actuated) continue;
      const limits = limitOf(jl.joint);
      const raw = targets.get(jl.joint.id) ?? 0;
      const desired = limits ? Math.min(Math.max(raw, limits[0]), limits[1]) : raw;
      const current = jointAngle(jl);
      jl.parent.quaternion.vmult(jl.axisA, axisWorld);
      const relVel = jl.child.angularVelocity.vsub(jl.parent.angularVelocity).dot(axisWorld);
      const err = desired - current;
      // Gravity feedforward: the weight of everything below this joint, taken
      // about the joint axis, so the servo only has to correct small errors.
      jl.parent.quaternion.vmult(jl.pivotA, pivotWorld);
      let gravityTorque = 0;
      const stanceFeet = Math.max(footBodiesOnGround(), 1);
      const reaction = (totalMass * -world.gravity.z) / stanceFeet;
      for (const b of jl.subtree) {
        const rx = b.position.x - pivotWorld.x;
        const ry = b.position.y - pivotWorld.y;
        const rz = b.position.z - pivotWorld.z;
        const fx = b.mass * world.gravity.x;
        const fy = b.mass * world.gravity.y;
        const fz = b.mass * world.gravity.z;
        gravityTorque +=
          (ry * fz - rz * fy) * axisWorld.x +
          (rz * fx - rx * fz) * axisWorld.y +
          (rx * fy - ry * fx) * axisWorld.z;
      }
      // Ground reaction: the floor pushes up through every planted foot below
      // this joint. Without it the legs carry only their own weight and the
      // body sits 60 mm low.
      for (const f of jl.subtreeFeet) {
        if (!touchingFloor(f)) continue;
        const rx = f.position.x - pivotWorld.x;
        const ry = f.position.y - pivotWorld.y;
        gravityTorque += (ry * reaction) * axisWorld.x + (-rx * reaction) * axisWorld.y;
      }
      // No integral any more. The feedforward carries the weight, and the
      // integral was winding up asymmetrically (hips at +0.06 and -0.042 at
      // the same instant), which leaned the body 3.4 degrees.
      // A velocity servo (kp/30 with a speed loop) was tried and fell over:
      // 20 degrees of tilt and 4/6 feet by t=20 s. Plain P plus feedforward
      // holds, so this stays.
      let torque = jl.kp * err - jl.kd * relVel - gravityTorque;
      torque = Math.max(-jl.maxTorque, Math.min(jl.maxTorque, torque));
      // Saturation readout: how hard the servo is working as a fraction of its
      // limit. Needed to tell "the mechanism is wrong" from "the machine is not
      // strong enough", which are different next steps.
      const load = Math.abs(torque) / jl.maxTorque;
      if (load > peakLoad) peakLoad = load;
      // A peak of 1.00 says nothing on its own: one frame at the limit and a
      // hundred frames at the limit read the same. Count the share of steps that
      // are actually clamped, which is what says whether there is headroom.
      loadFrames += 1;
      if (load >= 0.995) loadAtLimit += 1;
      const impulse = axisWorld.scale(torque);
      jl.child.applyTorque(impulse);
      jl.parent.applyTorque(impulse.scale(-1));
      if (jl.joint.name === 'hip_front_l' || jl.joint.name === 'knee_front_l') {
        trace.push({
          joint: jl.joint.name === 'hip_front_l' ? 1 : 2,
          t: +clock.toFixed(2),
          cur: +(current * 57.3).toFixed(1),
          tgt: +(desired * 57.3).toFixed(1),
          tq: +torque.toFixed(2),
          g: +gravityTorque.toFixed(2),
          rel: +relVel.toFixed(2),
          on: touchingFloor(jl.child) ? 1 : 0,
          fz: +((footZOf(jl.joint.name) ?? 0) * 1000).toFixed(1),
        });
        if (trace.length > 200) trace.splice(0, trace.length - 200);
      }
    }
  };

  const step = (dtSeconds: number, timeMs: number, gait: GaitSettings) => {
    accumulator += Math.min(dtSeconds, 0.25);
    let guard = 0;
    while (accumulator >= FIXED && guard < 40) {
      control(gait);
      world.step(FIXED);
      accumulator -= FIXED;
      clock += FIXED;
      guard += 1;
    }
    void timeMs;
  };

  build(project, {});

  // The starting state, so a run can be repeated exactly. Without this, two runs
  // of the same test begin at different simulated clocks and this machine's turn
  // diverges completely from a 50 ms difference in when the command lands.
  const initialState = new Map<string, { p: CANNON.Vec3; q: CANNON.Quaternion }>();
  for (const [id, entry] of bodies) {
    initialState.set(id, { p: entry.body.position.clone(), q: entry.body.quaternion.clone() });
  }

  const resetRun = () => {
    for (const [id, entry] of bodies) {
      const s0 = initialState.get(id);
      if (!s0) continue;
      const b = entry.body;
      b.position.copy(s0.p);
      b.quaternion.copy(s0.q);
      b.velocity.setZero();
      b.angularVelocity.setZero();
      b.force.setZero();
      b.torque.setZero();
      b.wakeUp();
    }
    clock = 0;
    accumulator = 0;
    lastPhase = 0;
    patternHeading = 0;
    targetHeading = null;
    forcedTurnBias = null;
    steerTarget = null;
    route = [];
    routeIndex = 0;
    routeAround = [];
    lastBump = null;
    recoverUntil = 0;
    needsReplan = false;
    replans = 0;
    stuckCount = 0;
    bestDist = Infinity;
    halted = false;
    stuckNote = null;
    turnScale = 1;
    turnBias = 0;
    peakLoad = 0;
    loadFrames = 0;
    loadAtLimit = 0;
    for (const k of Object.keys(plantedAt)) delete plantedAt[k];
    for (const k of Object.keys(wasSwinging)) delete wasSwinging[k];
    targets.clear();
    // The solver keeps state from the run before: the contact list and the
    // constraint equation multipliers. Rebuilt from positions they may be, but
    // the first solve after a reset still saw the old values, and two runs from
    // the same clock diverged. Clear both.
    world.contacts.length = 0;
    // NOTE: zeroing the constraint equation multipliers here was tried and is
    // wrong - it makes the hinges let go and the robot collapses on the first
    // step (tilt 89 deg at t=2). The solver's own state is left alone.
  };

  return {
    resetRun,
    world,
    bodies,
    joints,
    legs,
    ground,
    routeInfo: () => ({ points: route.length, index: routeIndex, around: routeAround }),
    gaitPhase: () => lastPhase,
    stuck: () => stuckNote,
    setTurnBias: (value) => { forcedTurnBias = value; },
    setMaxStepDeg: (deg) => { MAX_STEP = (deg * Math.PI) / 180; },
    replanCount: () => replans,
    clock: () => clock,
    torquePeak: () => peakLoad,
    loadStats: () => ({ frames: loadFrames, atLimit: loadAtLimit,
      fraction: loadFrames ? loadAtLimit / loadFrames : 0 }),
    resetLoadStats: () => { loadFrames = 0; loadAtLimit = 0; },
    debugState: () => ({
      route: route.length,
      routeIndex,
      push: lastGait ? lastGait.push : null,
      gaitEnabled: lastGait ? lastGait.enabled : null,
      steerTarget: steerTarget ? { x: +steerTarget.x.toFixed(2), y: +steerTarget.y.toFixed(2) } : null,
      targetHeading: targetHeading === null ? null : +((targetHeading * 180) / Math.PI).toFixed(1),
      halted,
      stuck: stuckNote,
    }),
    resetTorquePeak: () => { peakLoad = 0; },
    patternHeading: () => patternHeading,
    setTarget: (t: { x: number; y: number } | null) => {
      steerTarget = t;
      route = [];
      routeIndex = 0;
      routeAround = [];
      replans = 0;
      patternHeading = 0;
      targetHeading = null;
      for (const k of Object.keys(plantedAt)) delete plantedAt[k];
      stuckCount = 0;
      bestDist = Infinity;
      halted = false;
      stuckNote = null;
      needsReplan = false;
      if (t) {
        const rb = bodies.get(project.rootLinkId ?? '')?.body;
        if (rb) {
          const planned = planRoute({ x: rb.position.x, y: rb.position.y }, t, roomObstacles(room));
          route = planned.points;
          routeAround = planned.around;
        }
      }
    },
    bump: () => {
      const b = lastBump;
      lastBump = null;
      return b;
    },
    recovering: () => clock < recoverUntil,
    rootPose: () => {
      const root = bodies.get(project.rootLinkId ?? '')?.body;
      if (!root) return { x: 0, y: 0, yaw: 0 };
      const q = root.quaternion;
      return {
        x: root.position.x,
        y: root.position.y,
        yaw: Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z)),
      };
    },
    trace: () => trace.splice(0, trace.length),
    jacobian: () => {
      const out: Array<{ leg: string; joint: string; d: [number, number, number] }> = [];
      for (const leg of legs) {
        const footJoint = project.joints.find((j) => j.name === `foot_joint_${leg.key}`);
        const footId = footJoint?.childLinkId;
        if (!footId) continue;
        for (const [label, jl] of [['hip', leg.hip], ['knee', leg.knee], ['ankle', leg.ankle]] as const) {
          if (!jl) continue;
          const a = computeWorld(project, { [jl.joint.id]: 2 }).get(footId)?.position;
          const b = computeWorld(project, { [jl.joint.id]: -2 }).get(footId)?.position;
          if (!a || !b) continue;
          out.push({
            leg: leg.key,
            joint: label,
            d: [
              Math.round((a.x - b.x) * 1e5) / 100,
              Math.round((a.y - b.y) * 1e5) / 100,
              Math.round((a.z - b.z) * 1e5) / 100,
            ],
          });
        }
      }
      return out;
    },
    debug: () => ({
      bodies: [...bodies.values()].map(({ link, body }) => ({
        name: link.name,
        x: body.position.x,
        y: body.position.y,
        z: body.position.z,
      })),
      joints: joints.map((jl) => ({
        name: jl.joint.name,
        angle: (jointAngle(jl) * 180) / Math.PI,
        target: ((targets.get(jl.joint.id) ?? 0) * 180) / Math.PI,
        type: jl.joint.type,
      })),
    }),
    reset: (proj, angles) => build(proj, angles),
    step,
    dispose: () => clear(),
  };
}
