// Assembly steps.
//
// Walked from the tree, so the order is the order you can actually build in:
// a part is only listed once everything it bolts to is already on the bench.
// Fastener torque is a typical value for the screw size, not a measured one.

import type { RobotProject } from '../types';

export interface AssemblyStep {
  index: number;
  part: string;
  attachesTo: string;
  joint: string;
  jointType: string;
  fasteners: string;
  torque: string;
}

const TORQUE: Record<string, string> = { M2: '0.15 N·m', M3: '0.4 N·m', M4: '0.9 N·m' };

export function buildAssembly(project: RobotProject): AssemblyStep[] {
  const root = project.links.find((l) => l.id === project.rootLinkId) ?? project.links[0];
  if (!root) return [];
  const steps: AssemblyStep[] = [
    { index: 1, part: root.name, attachesTo: 'the bench', joint: '-', jointType: 'base', fasteners: 'none', torque: '-' },
  ];
  const seen = new Set([root.id]);
  let index = 2;
  const walk = (parentId: string) => {
    for (const joint of project.joints.filter((j) => j.parentLinkId === parentId)) {
      if (seen.has(joint.childLinkId)) continue;
      seen.add(joint.childLinkId);
      const child = project.links.find((l) => l.id === joint.childLinkId);
      const parent = project.links.find((l) => l.id === parentId);
      if (!child || !parent) continue;
      const moving = joint.type !== 'fixed';
      steps.push({
        index: index++,
        part: child.name,
        attachesTo: parent.name,
        joint: joint.name,
        jointType: joint.type,
        fasteners: moving ? '4x M3 bolt, servo horn' : '2x M3 bolt',
        torque: TORQUE.M3,
      });
      walk(child.id);
    }
  };
  walk(root.id);
  return steps;
}

export function assemblyMarkdown(project: RobotProject): string {
  const steps = buildAssembly(project);
  const lines = [
    `# ${project.name}: assembly order`,
    '',
    'Built from the part tree, so each step only needs parts already assembled.',
    'Torque figures are typical values for the screw size, not measured ones.',
    '',
    '| # | Part | Attaches to | Joint | Type | Fasteners | Torque |',
    '| - | ---- | ----------- | ----- | ---- | --------- | ------ |',
    ...steps.map((s) => `| ${s.index} | ${s.part} | ${s.attachesTo} | ${s.joint} | ${s.jointType} | ${s.fasteners} | ${s.torque} |`),
    '',
  ];
  return lines.join('\n');
}
