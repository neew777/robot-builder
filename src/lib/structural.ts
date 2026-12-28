// Static load check.
//
// For one joint: everything below it in the tree hangs off it, so the torque it
// must hold at rest is the sum of each descendant's weight times its lever arm
// about the joint axis. This is a static check at the rest pose, not a dynamic
// simulation: it says whether a motor of that rating could hold the arm out,
// not what happens when it moves.

import type { RobotProject } from '../types';
import { computeWorld } from './kinematics';

const G = 9.81;

export interface JointLoad {
  jointId: string;
  jointName: string;
  /** N·m. */
  torque: number;
  /** N·m, from the joint's own limits. */
  limit: number;
  /** Mass hanging below the joint, kg. */
  mass: number;
  /** Longest lever arm, mm. */
  arm: number;
  pass: boolean;
  suggestion: string;
}

function descendants(project: RobotProject, linkId: string, out: Set<string>) {
  for (const joint of project.joints) {
    if (joint.parentLinkId !== linkId) continue;
    if (out.has(joint.childLinkId)) continue;
    out.add(joint.childLinkId);
    descendants(project, joint.childLinkId, out);
  }
  return out;
}

export function checkJoints(project: RobotProject): JointLoad[] {
  const world = computeWorld(project, {});
  const pos = (linkId: string): [number, number, number] | null => {
    const frame = world.get(linkId);
    if (!frame) return null;
    const e = frame.matrix.elements;
    return [e[12] * 1000, e[13] * 1000, e[14] * 1000];
  };

  const loads: JointLoad[] = [];
  for (const joint of project.joints) {
    if (joint.type === 'fixed') continue;
    const parent = pos(joint.parentLinkId);
    if (!parent) continue;
    const below = descendants(project, joint.childLinkId, new Set<string>());
    let torque = 0;
    let mass = 0;
    let arm = 0;
    for (const linkId of below) {
      const link = project.links.find((l) => l.id === linkId);
      const p = pos(linkId);
      if (!link || !p) continue;
      const r = [p[0] - parent[0], p[1] - parent[1], p[2] - parent[2]];
      const dot = r[0] * joint.axis[0] + r[1] * joint.axis[1] + r[2] * joint.axis[2];
      const perp = [r[0] - dot * joint.axis[0], r[1] - dot * joint.axis[1], r[2] - dot * joint.axis[2]];
      const lever = Math.hypot(perp[0], perp[1], perp[2]) / 1000;
      torque += link.mass * G * lever;
      mass += link.mass;
      arm = Math.max(arm, lever * 1000);
    }
    const limit = joint.limits.effort;
    loads.push({
      jointId: joint.id,
      jointName: joint.name,
      torque: Math.round(torque * 1000) / 1000,
      limit,
      mass: Math.round(mass * 1000) / 1000,
      arm: Math.round(arm),
      pass: limit > 0 ? torque <= limit : false,
      suggestion: suggest(torque),
    });
  }
  return loads.sort((a, b) => b.torque - a.torque);
}

/** A rough motor class, with 50 percent headroom for acceleration and shock. */
function suggest(torque: number): string {
  const need = torque * 1.5;
  const classes = [0.2, 0.5, 1, 2, 4, 8, 15, 30, 60];
  const pick = classes.find((c) => c >= need) ?? 100;
  if (pick >= 100) return 'over 60 N·m: a geared industrial servo';
  return `${pick} N·m class servo`;
}
