import type {
  JointType,
  LinkCategory,
  LinkShape,
  RobotJoint,
  RobotLink,
  RobotProject,
  Vec3,
} from '../types';
import { inertiaFor } from '../lib/geometry';
import { ROBOT_SCALE } from '../lib/robotScale';
import { scaleProject } from '../lib/scale';
import { newId } from '../lib/ids';

export const PALETTE = {
  shell: '#eef2f7',
  shellShade: '#c3ccd8',
  dark: '#262c35',
  visor: '#0d1319',
  accent: '#f97316',
  sensor: '#0ea5e9',
  wheel: '#1f2430',
};

export interface PartTemplate {
  key: string;
  label: string;
  group: 'Shapes' | 'Body presets' | 'Joints' | 'Wheels' | 'Sensor mounts';
  shape: LinkShape;
  category: LinkCategory;
  jointType: JointType;
  size: Vec3;
  mass: number;
  material: string;
  /** Visual origin, so a preset can arrive already oriented (e.g. a visor disc). */
  visualOrigin?: { xyz: Vec3; rpy: Vec3 };
  /** Base name for the new parts, numbered on add. */
  baseName: string;
  hint: string;
}

export const PART_TEMPLATES: PartTemplate[] = [
  {
    key: 'box',
    label: 'Box',
    group: 'Shapes',
    shape: 'box',
    category: 'link',
    jointType: 'fixed',
    size: [100, 60, 40],
    mass: 0.5,
    material: PALETTE.shellShade,
    baseName: 'box',
    hint: 'Rigid plate or chassis block',
  },
  {
    key: 'cylinder',
    label: 'Cylinder',
    group: 'Shapes',
    shape: 'cylinder',
    category: 'link',
    jointType: 'fixed',
    size: [60, 60, 120],
    mass: 0.3,
    material: PALETTE.shell,
    baseName: 'tube',
    hint: 'Tube or post, axis along Z',
  },
  {
    key: 'sphere',
    label: 'Sphere',
    group: 'Shapes',
    shape: 'sphere',
    category: 'link',
    jointType: 'fixed',
    size: [60, 60, 60],
    mass: 0.2,
    material: PALETTE.shell,
    baseName: 'ball',
    hint: 'Ball, pad or dome',
  },
  {
    key: 'capsule',
    label: 'Capsule',
    group: 'Shapes',
    shape: 'capsule',
    category: 'link',
    jointType: 'fixed',
    size: [60, 60, 160],
    mass: 0.25,
    material: PALETTE.shell,
    baseName: 'capsule',
    hint: 'Rounded limb segment',
  },
  {
    key: 'panel',
    label: 'Body panel',
    group: 'Body presets',
    shape: 'capsule',
    category: 'link',
    jointType: 'fixed',
    size: [170, 170, 260],
    mass: 0.45,
    material: PALETTE.shell,
    visualOrigin: { xyz: [0, 0, 130], rpy: [0, 0, 0] },
    baseName: 'panel',
    hint: 'Rounded torso or limb shell',
  },
  {
    key: 'head',
    label: 'Head shell',
    group: 'Body presets',
    shape: 'box',
    category: 'link',
    jointType: 'fixed',
    size: [200, 215, 320],
    mass: 0.6,
    material: PALETTE.shell,
    visualOrigin: { xyz: [0, 0, 160], rpy: [0, 0, 0] },
    baseName: 'head',
    hint: 'Head block, visor mounts on the front',
  },
  {
    key: 'visor',
    label: 'Visor',
    group: 'Body presets',
    shape: 'cylinder',
    category: 'sensor',
    jointType: 'fixed',
    size: [180, 180, 40],
    mass: 0.08,
    material: PALETTE.visor,
    visualOrigin: { xyz: [0, -80, 0], rpy: [90, 0, 0] },
    baseName: 'visor',
    hint: 'Dark face band, faces -Y',
  },
  {
    key: 'foot',
    label: 'Foot plate',
    group: 'Body presets',
    shape: 'box',
    category: 'link',
    jointType: 'fixed',
    size: [270, 115, 80],
    mass: 0.4,
    material: PALETTE.shell,
    visualOrigin: { xyz: [30, 0, -40], rpy: [0, 0, 0] },
    baseName: 'foot',
    hint: 'Flat foot under an ankle',
  },
  {
    key: 'joint-revolute',
    label: 'Revolute',
    group: 'Joints',
    shape: 'cylinder',
    category: 'link',
    jointType: 'revolute',
    size: [46, 46, 70],
    mass: 0.15,
    material: PALETTE.dark,
    baseName: 'hinge',
    hint: 'Hinge with limits',
  },
  {
    key: 'joint-continuous',
    label: 'Continuous',
    group: 'Joints',
    shape: 'cylinder',
    category: 'link',
    jointType: 'continuous',
    size: [46, 46, 70],
    mass: 0.15,
    material: PALETTE.dark,
    baseName: 'spinner',
    hint: 'Free-spinning hinge',
  },
  {
    key: 'joint-prismatic',
    label: 'Prismatic',
    group: 'Joints',
    shape: 'box',
    category: 'link',
    jointType: 'prismatic',
    size: [50, 50, 90],
    mass: 0.2,
    material: PALETTE.dark,
    baseName: 'slider',
    hint: 'Sliding joint with travel',
  },
  {
    key: 'joint-fixed',
    label: 'Fixed',
    group: 'Joints',
    shape: 'box',
    category: 'link',
    jointType: 'fixed',
    size: [40, 40, 40],
    mass: 0.1,
    material: PALETTE.dark,
    baseName: 'bracket',
    hint: 'Rigid mount',
  },
  {
    key: 'joint-ball',
    label: 'Ball',
    group: 'Joints',
    shape: 'sphere',
    category: 'link',
    jointType: 'ball',
    size: [44, 44, 44],
    mass: 0.1,
    material: PALETTE.dark,
    baseName: 'balljoint',
    hint: '3-axis rotation',
  },
  {
    key: 'wheel',
    label: 'Wheel',
    group: 'Wheels',
    shape: 'cylinder',
    category: 'wheel',
    jointType: 'continuous',
    size: [120, 120, 32],
    mass: 0.25,
    material: PALETTE.wheel,
    baseName: 'wheel',
    hint: 'Drive wheel on a continuous joint',
  },
  {
    key: 'sensor-mount',
    label: 'Sensor mount',
    group: 'Sensor mounts',
    shape: 'cylinder',
    category: 'sensor',
    jointType: 'fixed',
    size: [40, 40, 30],
    mass: 0.05,
    material: PALETTE.sensor,
    baseName: 'sensor_mount',
    hint: 'Deck for a camera, lidar or IMU',
  },
  {
    key: 'sensor-box',
    label: 'Sensor head',
    group: 'Sensor mounts',
    shape: 'box',
    category: 'sensor',
    jointType: 'fixed',
    size: [46, 26, 26],
    mass: 0.08,
    material: PALETTE.sensor,
    baseName: 'sensor',
    hint: 'Camera or lidar housing',
  },
];

export function makeLink(
  partial: Partial<RobotLink> & { name: string; shape: LinkShape; size: Vec3; mass: number },
): RobotLink {
  return {
    id: partial.id ?? newId('lnk'),
    name: partial.name,
    category: partial.category ?? 'link',
    shape: partial.shape,
    size: partial.size,
    visualOrigin: partial.visualOrigin ?? { xyz: [0, 0, 0], rpy: [0, 0, 0] },
    mass: partial.mass,
    inertia: partial.inertia ?? inertiaFor(partial.shape, partial.size, partial.mass),
    material: partial.material ?? PALETTE.shell,
    mesh: partial.mesh ?? null,
    visible: partial.visible ?? true,
  };
}

export function makeJoint(
  partial: Partial<RobotJoint> & {
    name: string;
    type: JointType;
    parentLinkId: string;
    childLinkId: string;
  },
): RobotJoint {
  return {
    id: partial.id ?? newId('jnt'),
    name: partial.name,
    type: partial.type,
    parentLinkId: partial.parentLinkId,
    childLinkId: partial.childLinkId,
    origin: partial.origin ?? { xyz: [0, 0, 0], rpy: [0, 0, 0] },
    axis: partial.axis ?? [0, 0, 1],
    limits: partial.limits ?? {
      lower: -90,
      upper: 90,
      effort: 2,
      velocity: 1,
      range3: [45, 45, 45],
    },
  };
}

/**
 * Hexapod demo: 33 links, 33 joints. A low rounded body with a sensor pod, two
 * cameras, a lidar and two antennae, and six three-segment legs (revolute hip,
 * knee and ankle plus a fixed pointed foot). Z up, feet on z = 0, front is +X,
 * the robot's left is +Y, and the stance is about 980 mm wide.
 *
 * Every link frame sits at its joint, so a segment's geometry is pushed along
 * its own axis by visualOrigin and each joint origin reads as "where this joint
 * sits in the parent frame". Height ladder: hips 300, knees 197, ankles 34.
 */
/** Bumped when the demo's geometry changes; saved projects keep their own copy. */
export const DEMO_MODEL_VERSION = 4;

function buildHexapod(name: string): RobotProject {
  const now = new Date().toISOString();
  const links: RobotLink[] = [];
  const joints: RobotJoint[] = [];

  const BODY_R = 120;
  // Wider hips and a lower mast: the body sits lower and the legs splay out,
  // which is what keeps the centre of mass inside the support polygon.
  const HIP_Y = 130;
  // the root link frame sits on the ground plane, so the body rides BODY_Z up
  // and the feet land on z = 0. Exported models therefore spawn standing up.
  // Settled height of the bent-leg stance, measured by spawning high and
  // letting it drop: the body rides exactly where the legs reach.
  const BODY_Z = 325;

  const body = makeLink({
    name: 'body',
    shape: 'capsule',
    size: [BODY_R * 2, BODY_R * 2, 480], // r = 120, 480 long along local Z
    mass: 5.5,
    material: PALETTE.shell,
    // lay the capsule along X so the body is long front-to-back
    visualOrigin: { xyz: [0, 0, BODY_Z], rpy: [0, 90, 0] },
  });
  links.push(body);

  const belly = makeLink({
    name: 'underbelly',
    shape: 'box',
    size: [210, 210, 70],
    mass: 0.7,
    material: PALETTE.dark,
    visualOrigin: { xyz: [0, 0, 0], rpy: [0, 0, 0] },
  });
  const lidar = makeLink({
    name: 'lidar',
    category: 'sensor',
    shape: 'cylinder',
    size: [110, 110, 26],
    mass: 0.2,
    material: PALETTE.dark,
    visualOrigin: { xyz: [0, 0, 0], rpy: [0, 0, 0] },
  });
  const ring = makeLink({
    name: 'accent_ring',
    shape: 'cylinder',
    size: [122, 122, 8],
    mass: 0.02,
    material: PALETTE.accent,
    visualOrigin: { xyz: [0, 0, 0], rpy: [0, 0, 0] },
  });
  const pod = makeLink({
    name: 'sensor_pod',
    shape: 'box',
    size: [70, 160, 80],
    mass: 0.5,
    material: PALETTE.dark,
    visualOrigin: { xyz: [0, 0, 0], rpy: [0, 0, 0] },
  });
  links.push(belly, lidar, ring, pod);

  joints.push(
    makeJoint({
      name: 'belly_joint',
      type: 'fixed',
      parentLinkId: body.id,
      childLinkId: belly.id,
      origin: { xyz: [0, 0, BODY_Z - 110], rpy: [0, 0, 0] },
    }),
    makeJoint({
      name: 'lidar_joint',
      type: 'fixed',
      parentLinkId: body.id,
      childLinkId: lidar.id,
      origin: { xyz: [0, 0, BODY_Z + 120], rpy: [0, 0, 0] },
    }),
    makeJoint({
      name: 'ring_joint',
      type: 'fixed',
      parentLinkId: body.id,
      childLinkId: ring.id,
      origin: { xyz: [0, 0, BODY_Z + 108], rpy: [0, 0, 0] },
    }),
    makeJoint({
      name: 'pod_joint',
      type: 'fixed',
      parentLinkId: body.id,
      childLinkId: pod.id,
      origin: { xyz: [212, 0, BODY_Z + 20], rpy: [0, 0, 0] },
    }),
  );

  for (const [tag, sign] of [['l', 1], ['r', -1]] as Array<[string, 1 | -1]>) {
    const eye = makeLink({
      name: `camera_${tag}`,
      category: 'sensor',
      shape: 'cylinder',
      size: [52, 52, 30],
      mass: 0.05,
      material: PALETTE.sensor,
      visualOrigin: { xyz: [0, 0, 0], rpy: [0, 90, 0] },
    });
    const antenna = makeLink({
      name: `antenna_${tag}`,
      category: 'sensor',
      shape: 'cylinder',
      size: [16, 16, 110],
      mass: 0.02,
      material: PALETTE.dark,
      visualOrigin: { xyz: [0, 0, 55], rpy: [0, 0, 0] },
    });
    links.push(eye, antenna);
    joints.push(
      makeJoint({
        name: `camera_joint_${tag}`,
        type: 'fixed',
        parentLinkId: pod.id,
        childLinkId: eye.id,
        origin: { xyz: [35, 45 * sign, 0], rpy: [0, 0, 0] },
      }),
      makeJoint({
        name: `antenna_joint_${tag}`,
        type: 'fixed',
        parentLinkId: body.id,
        childLinkId: antenna.id,
        origin: { xyz: [140, 45 * sign, BODY_Z + 105], rpy: [0, 0, 0] },
      }),
    );
  }

  // --- six legs: front / mid / rear on each side ---
  const legRows: Array<{ tag: string; x: number }> = [
    { tag: 'front', x: 150 },
    { tag: 'mid', x: 0 },
    { tag: 'rear', x: -150 },
  ];

  for (const [side, sign] of [['l', 1], ['r', -1]] as Array<[string, 1 | -1]>) {
    for (const row of legRows) {
      const leg = `${row.tag}_${side}`;
      const coxa = makeLink({
        name: `coxa_${leg}`,
        shape: 'capsule',
        size: [60, 60, 90],
        mass: 0.3,
        material: PALETTE.dark,
        visualOrigin: { xyz: [0, 45 * sign, 0], rpy: [-90 * sign, 0, 0] },
      });
      const femur = makeLink({
        name: `femur_${leg}`,
        shape: 'capsule',
        size: [70, 70, 200],
        mass: 0.42,
        material: PALETTE.shell,
        visualOrigin: { xyz: [0, 0, -100], rpy: [0, 0, 0] },
      });
      const tibia = makeLink({
        name: `tibia_${leg}`,
        shape: 'capsule',
        size: [50, 50, 155],
        mass: 0.24,
        material: PALETTE.shell,
        visualOrigin: { xyz: [0, 0, -77], rpy: [0, 0, 0] },
      });
      const foot = makeLink({
        name: `foot_${leg}`,
        shape: 'cylinder',
        size: [34, 34, 34],
        mass: 0.05,
        material: PALETTE.dark,
        visualOrigin: { xyz: [0, 0, -17], rpy: [0, 0, 0] },
      });
      links.push(coxa, femur, tibia, foot);

      joints.push(
        makeJoint({
          name: `hip_${leg}`,
          type: 'revolute',
          parentLinkId: body.id,
          childLinkId: coxa.id,
          // Abduction: roll about the fore-aft axis, like the real robot's hip.
          origin: { xyz: [row.x, HIP_Y * sign, BODY_Z], rpy: [0, 0, 0] },
          axis: [1, 0, 0],
          limits: { lower: -49.4, upper: 49.4, effort: 12, velocity: 3, range3: [45, 45, 45] },
        }),
        makeJoint({
          name: `knee_${leg}`,
          type: 'revolute',
          parentLinkId: coxa.id,
          childLinkId: femur.id,
          origin: { xyz: [0, 90 * sign, 0], rpy: [70 * sign, 0, 0] },
          axis: [0, 1, 0],
          limits: { lower: -20, upper: 70, effort: 18, velocity: 4, range3: [45, 45, 45] },
        }),
        makeJoint({
          name: `ankle_${leg}`,
          type: 'revolute',
          parentLinkId: femur.id,
          childLinkId: tibia.id,
          origin: { xyz: [0, 0, -200], rpy: [-40 * sign, 0, 0] },
          axis: [0, 1, 0],
          limits: { lower: -80, upper: 40, effort: 14, velocity: 4, range3: [45, 45, 45] },
        }),
        makeJoint({
          name: `foot_joint_${leg}`,
          type: 'fixed',
          parentLinkId: tibia.id,
          childLinkId: foot.id,
          origin: { xyz: [0, 0, -155], rpy: [-30 * sign, 0, 0] },
        }),
      );
    }
  }

  return {
    schemaVersion: 1,
    modelVersion: DEMO_MODEL_VERSION,
    id: newId('prj'),
    name,
    notes:
      'Hexapod, 980 mm across the stance, hips 280 mm up, feet on z = 0. 33 links, 32 joints: six legs with revolute hip, knee and ankle joints and a fixed pointed foot, plus a sensor pod with two cameras, a lidar and two antennae.',
    units: 'mm',
    rootLinkId: body.id,
    links,
    joints,
    poses: [],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * The demo robot, built at ROBOT_SCALE of its design size. One factor scales
 * every length, every mass (k cubed) and every inertia (k to the fifth), so the
 * proportions and the way it moves are unchanged: it is the same machine, smaller.
 */
export function demoProject(name = 'Hexapod H6'): RobotProject {
  return scaleProject(buildHexapod(name), ROBOT_SCALE);
}

/** A fresh project starts with one chassis link so the viewport is never empty. */
export function blankProject(name = 'Untitled robot'): RobotProject {
  const now = new Date().toISOString();
  const base = makeLink({
    name: 'base_link',
    shape: 'box',
    size: [200, 160, 80],
    mass: 1,
    material: PALETTE.shellShade,
    visualOrigin: { xyz: [0, 0, 40], rpy: [0, 0, 0] },
  });
  return {
    schemaVersion: 1,
    modelVersion: DEMO_MODEL_VERSION,
    id: newId('prj'),
    name,
    notes: '',
    units: 'mm',
    rootLinkId: base.id,
    links: [base],
    joints: [],
    poses: [],
    createdAt: now,
    updatedAt: now,
  };
}
