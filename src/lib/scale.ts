// Scale a whole robot. Lengths scale with k, masses with k cubed and inertias
// with k to the fifth, which is what keeps the proportions and the dynamics the
// same shape: a half-size robot is an eighth of the mass and moves the same way.
import type { RobotProject } from '../types';

export function scaleProject(project: RobotProject, k: number): RobotProject {
  if (k === 1) return project;
  const L = (v: number) => v * k;
  const M = (v: number) => v * k * k * k;
  const I = (v: number) => v * k * k * k * k * k;
  const vec = (v: [number, number, number]): [number, number, number] => [L(v[0]), L(v[1]), L(v[2])];

  return {
    ...project,
    links: project.links.map((link) => ({
      ...link,
      size: vec(link.size),
      visualOrigin: { ...link.visualOrigin, xyz: vec(link.visualOrigin.xyz) },
      mass: M(link.mass),
      inertia: {
        ixx: I(link.inertia.ixx),
        iyy: I(link.inertia.iyy),
        izz: I(link.inertia.izz),
        ixy: I(link.inertia.ixy),
        ixz: I(link.inertia.ixz),
        iyz: I(link.inertia.iyz),
      },
    })),
    joints: project.joints.map((joint) => {
      const prismatic = joint.type === 'prismatic';
      return {
        ...joint,
        origin: { ...joint.origin, xyz: vec(joint.origin.xyz) },
        limits: {
          ...joint.limits,
          lower: prismatic ? L(joint.limits.lower) : joint.limits.lower,
          upper: prismatic ? L(joint.limits.upper) : joint.limits.upper,
          // Torque needed to hold a pose is mass times a lever, so it falls with
          // the fourth power; speeds fall with the length.
          effort: joint.limits.effort * k * k * k * k,
          velocity: joint.limits.velocity * k,
        },
      };
    }),
    poses: project.poses.map((pose) => ({
      ...pose,
      angles: Object.fromEntries(
        Object.entries(pose.angles).map(([id, value]) => {
          const joint = project.joints.find((j) => j.id === id);
          return [id, joint?.type === 'prismatic' ? L(value) : value];
        }),
      ),
    })),
  };
}
