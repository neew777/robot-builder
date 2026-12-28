// Data model for the robot builder.
//
// The whole model is a tree of links connected by joints, carrying every field
// URDF and MJCF need (name, parent, joint type, axis, origin xyz/rpy in mm and
// degrees, limits, mass, inertia, mesh reference). The exporters in the next
// phase read this shape directly, so nothing here is presentation-only.

export type Vec3 = [number, number, number];

export type LinkShape = 'box' | 'cylinder' | 'sphere' | 'capsule';
export type LinkCategory = 'link' | 'wheel' | 'sensor';
export type JointType = 'revolute' | 'continuous' | 'prismatic' | 'fixed' | 'ball';

/** Origin in millimetres and degrees (URDF convention, fixed-axis RPY). */
export interface Origin {
  xyz: Vec3;
  rpy: Vec3;
}

/** Full 6-value inertia tensor, kg·m², in the link frame. */
export interface Inertia {
  ixx: number;
  iyy: number;
  izz: number;
  ixy: number;
  ixz: number;
  iyz: number;
}

/** Mesh reference carried for the exporter; phase 1 renders a placeholder. */
export interface MeshRef {
  path: string;
  scale: number;
}

/** A part whose geometry came from outside the primitive set. */
export interface CustomMesh {
  /** Where it came from, for the tree and the report. */
  source: 'imported' | 'profile' | 'generated';
  /** File name or a short label. */
  name: string;
  /** Triangle soup in the link frame, metres, base64 of a Float32Array. */
  triangles: string;
  /** Triangle count, so the UI does not have to decode to report it. */
  count: number;
}

/** How a part looks. Colour stays in `material` for the exporters. */
export interface Appearance {
  metalness: number;
  roughness: number;
  emissive: string;
  /** 0 = opaque solid, 1 = clear glass. Kept low on phones. */
  transmission: number;
  preset: string;
}

export interface RobotLink {
  id: string;
  name: string;
  category: LinkCategory;
  shape: LinkShape;
  /**
   * Full bounding extents in millimetres.
   * box: [length x, width y, height z]
   * cylinder / capsule: [2r, 2r, length] (axis along local Z)
   * sphere: [2r, 2r, 2r]
   */
  size: Vec3;
  /** Visual origin inside the link frame: mm / deg. */
  visualOrigin: Origin;
  /** kg */
  mass: number;
  inertia: Inertia;
  /** Hex colour used for the viewport and carried as material colour. */
  material: string;
  appearance?: Appearance;
  custom?: CustomMesh;
  mesh: MeshRef | null;
  /** Viewport-only visibility flag; not exported. */
  visible: boolean;
}

export interface JointLimits {
  /** deg for revolute/ball, mm for prismatic. Ignored for continuous/fixed. */
  lower: number;
  upper: number;
  /** N·m (revolute) or N (prismatic). */
  effort: number;
  /** rad/s (revolute) or mm/s (prismatic). */
  velocity: number;
  /** Ball joints only: symmetric per-axis range in degrees, MJCF `range`. */
  range3: Vec3;
}

export interface RobotJoint {
  id: string;
  name: string;
  type: JointType;
  parentLinkId: string;
  childLinkId: string;
  /** Joint frame relative to the parent link frame: mm / deg. */
  origin: Origin;
  /** Joint axis in the joint frame. */
  axis: Vec3;
  limits: JointLimits;
}

/** A named set of joint angles: deg for revolute/continuous/ball, mm for prismatic. */
export interface Pose {
  id: string;
  name: string;
  angles: Record<string, number>;
  /** Time to travel into this pose from the previous one, milliseconds. */
  durationMs: number;
}

/** One joint's track inside a clip: times in seconds, values in deg or mm. */
export interface ClipKey {
  t: number;
  value: number;
}

export interface ClipTrack {
  /** Joint id. */
  joint: string;
  keys: ClipKey[];
}

/** A generated or saved movement. */
export interface AnimationClip {
  id: string;
  name: string;
  /** Seconds. */
  duration: number;
  tracks: ClipTrack[];
  source: 'brain' | 'hand';
  /** Why the model's request was changed on the way in, if it was. */
  notes?: string[];
  /** Where this clip is kept: the database, or this browser only. */
  storage?: 'db' | 'local';
}

export interface RobotProject {
  schemaVersion: 1;
  /** Version of the demo model this robot was built from; older ones predate the leg axis fix. */
  modelVersion?: number;
  id: string;
  name: string;
  notes: string;
  units: 'mm';
  rootLinkId: string | null;
  links: RobotLink[];
  joints: RobotJoint[];
  poses: Pose[];
  clips?: AnimationClip[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  linkCount: number;
}

export type SelectionKind = 'link' | 'joint';

export interface Selection {
  id: string;
  kind: SelectionKind;
}

export const JOINT_TYPES: JointType[] = [
  'revolute',
  'continuous',
  'prismatic',
  'fixed',
  'ball',
];

export const LINK_SHAPES: LinkShape[] = ['box', 'cylinder', 'sphere', 'capsule'];

export function isLimitedJoint(type: JointType): boolean {
  return type === 'revolute' || type === 'prismatic';
}
