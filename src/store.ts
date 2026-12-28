import { create } from 'zustand';
import type {
  AnimationClip,
  JointType,
  Pose,
  RobotJoint,
  RobotLink,
  RobotProject,
  Selection,
  Vec3,
} from './types';
import { MM } from './lib/geometry';
import { DEFAULT_ROOM, nextRoomName, type RoomObject } from './lib/room';
import { DEFAULT_GAIT, type GaitSettings } from './lib/physics';
import { inertiaFor } from './lib/geometry';
import { newId, toIdentifier } from './lib/ids';
import { buildTree, computeWorld, subtreeIds, type JointAngles } from './lib/kinematics';
import { DEMO_MODEL_VERSION, PART_TEMPLATES, blankProject, demoProject, makeJoint, makeLink } from './model/templates';
import type { PartTemplate } from './model/templates';

const DRAFT_KEY = 'robotbuilder.draft.v1';

function touch(project: RobotProject): RobotProject {
  return { ...project, updatedAt: new Date().toISOString() };
}

function uniqueName(project: RobotProject, base: string): string {
  const taken = new Set([
    ...project.links.map((l) => l.name),
    ...project.joints.map((j) => j.name),
  ]);
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}_${i}`)) i += 1;
  return `${base}_${i}`;
}

/** Offset a new part so it does not land exactly inside its parent. */
function placementFor(parent: RobotLink): Vec3 {
  const top = parent.visualOrigin.xyz[2] + parent.size[2] / 2;
  return [0, 0, Math.max(top, 0)];
}

export interface BuilderState {
  project: RobotProject;
  /** Live joint angles: deg for revolute/continuous/ball, mm for prismatic. */
  angles: JointAngles;
  playing: boolean;
  physics: boolean;
  gait: GaitSettings;
  room: RoomObject[];
  roomMode: boolean;
  physicsStatus: { height: number; distance: number; speed: number; walked: number; tilt: number; fps: number; stuck?: string | null } | null;
  selection: Selection | null;
  expanded: Record<string, boolean>;
  dirty: boolean;
  toast: string | null;

  select: (selection: Selection | null) => void;
  toggleExpanded: (linkId: string) => void;
  setExpanded: (linkId: string, open: boolean) => void;
  setProjectName: (name: string) => void;
  setNotes: (notes: string) => void;
  replaceProject: (project: RobotProject) => void;
  /** A saved robot built before the demo's leg axes were corrected. */
  staleAxes: boolean;
  dismissStaleAxes: () => void;
  newProject: () => void;
  loadDemo: () => void;
  markSaved: () => void;
  showToast: (message: string | null) => void;

  setAngle: (jointId: string, value: number) => void;
  setAngles: (angles: JointAngles) => void;
  resetAngles: () => void;
  savePose: (name: string) => void;
  applyPose: (poseId: string) => void;
  deletePose: (poseId: string) => void;
  addClip: (clip: AnimationClip) => void;
  deleteClip: (clipId: string) => void;
  worldTarget: { x: number; y: number } | null;
  setWorldTarget: (t: { x: number; y: number } | null) => void;
  worldNote: string;
  setWorldNote: (n: string) => void;
  clipPlaying: { clipId: string; startedAt: number } | null;
  setClipPlaying: (playing: { clipId: string; startedAt: number } | null) => void;
  setPoseDuration: (poseId: string, ms: number) => void;
  setPlaying: (playing: boolean) => void;
  setPhysics: (on: boolean) => void;
  setGait: (patch: Partial<GaitSettings>) => void;
  setRoom: (room: RoomObject[]) => void;
  nudgeRoomItem: (name: string, dx: number, dy: number) => void;
  resizeRoomItem: (name: string, delta: number) => void;
  removeRoomItem: (name: string) => void;
  addRoomItem: (kind: 'wall' | 'object') => void;
  setPhysicsStatus: (status: { height: number; distance: number; speed: number; walked: number; tilt: number; fps: number; stuck?: string | null } | null) => void;
  setRoomMode: (on: boolean) => void;
  settle: () => void;

  addPart: (templateKey: string, parentLinkId?: string) => void;
  updateLink: (id: string, patch: Partial<RobotLink>) => void;
  updateLinkSize: (id: string, axis: 0 | 1 | 2, value: number) => void;
  updateJoint: (id: string, patch: Partial<RobotJoint>) => void;
  updateJointOrigin: (id: string, field: 'xyz' | 'rpy', axis: 0 | 1 | 2, value: number) => void;
  updateJointAxis: (id: string, axis: 0 | 1 | 2, value: number) => void;
  updateJointLimit: (id: string, field: 'lower' | 'upper' | 'effort' | 'velocity', value: number) => void;
  setJointType: (id: string, type: JointType) => void;
  rename: (id: string, name: string) => void;
  duplicateLink: (id: string) => void;
  deleteLink: (id: string) => void;
  autoInertia: (id: string) => void;
}

function loadDraft(): RobotProject | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RobotProject;
    if (!parsed || !Array.isArray(parsed.links) || parsed.links.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveDraft(project: RobotProject) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(project));
  } catch {
    /* storage can be unavailable; the app still works in memory */
  }
}

const storedDraft = loadDraft();
// A draft saved with an older demo body is replaced, so a body change actually
// reaches a browser that has been open before.
const initialProject =
  storedDraft && (storedDraft.modelVersion ?? 1) >= DEMO_MODEL_VERSION ? storedDraft : demoProject();
// keep the id stable from the very first load, so anything stored against this
// robot (the brain's thread and lessons) is still there after a reload
saveDraft(initialProject);

export const useBuilder = create<BuilderState>((set, get) => {
  const commit = (project: RobotProject, extra: Partial<BuilderState> = {}) => {
    const next = touch(project);
    saveDraft(next);
    set({ project: next, dirty: true, ...extra });
  };

  return {
    project: initialProject,
    angles: {},
    playing: false,
    physics: false,
    staleAxes: false,
    gait: { ...DEFAULT_GAIT },
    room: DEFAULT_ROOM.map((item) => ({ ...item })),
    roomMode: false,
    physicsStatus: null,
    selection: initialProject.rootLinkId
      ? { id: initialProject.rootLinkId, kind: 'link' }
      : null,
    expanded: Object.fromEntries(initialProject.links.map((l) => [l.id, true])),
    dirty: false,
    toast: null,

    select: (selection) => set({ selection }),

    toggleExpanded: (linkId) =>
      set((s) => ({ expanded: { ...s.expanded, [linkId]: !s.expanded[linkId] } })),

    setExpanded: (linkId, open) =>
      set((s) => ({ expanded: { ...s.expanded, [linkId]: open } })),

    setProjectName: (name) => commit({ ...get().project, name }),

    setNotes: (notes) => commit({ ...get().project, notes }),

    replaceProject: (project) =>
      set({
        staleAxes:
          (project.modelVersion ?? 1) < DEMO_MODEL_VERSION &&
          project.joints.some((j) => /^(knee|ankle)_/.test(j.name)),
        project: touch(project),
        angles: {},
        playing: false,
        selection: project.rootLinkId ? { id: project.rootLinkId, kind: 'link' } : null,
        expanded: Object.fromEntries(project.links.map((l) => [l.id, true])),
        dirty: false,
      }),

    newProject: () => {
      const project = blankProject();
      saveDraft(project);
      set({
        project,
        selection: project.rootLinkId ? { id: project.rootLinkId, kind: 'link' } : null,
        expanded: Object.fromEntries(project.links.map((l) => [l.id, true])),
        dirty: true,
        toast: 'New robot started',
      });
    },

    loadDemo: () => {
      const project = demoProject();
      saveDraft(project);
      set({
        project,
        selection: project.rootLinkId ? { id: project.rootLinkId, kind: 'link' } : null,
        expanded: Object.fromEntries(project.links.map((l) => [l.id, true])),
        dirty: true,
        staleAxes: false,
        toast: 'Demo robot loaded',
      });
    },

    dismissStaleAxes: () => set({ staleAxes: false }),

    markSaved: () => set({ dirty: false }),

    setAngle: (jointId, value) => set((s) => ({ angles: { ...s.angles, [jointId]: value } })),

    setAngles: (angles) => set({ angles }),

    resetAngles: () => set({ angles: {}, playing: false }),

    savePose: (name) => {
      const { project, angles } = get();
      const pose: Pose = {
        id: newId('pose'),
        name: name.trim() || `Pose ${project.poses.length + 1}`,
        angles: { ...angles },
        durationMs: 600,
      };
      commit({ ...project, poses: [...project.poses, pose] }, { toast: `Saved pose ${pose.name}` });
    },

    applyPose: (poseId) => {
      const pose = get().project.poses.find((p) => p.id === poseId);
      if (pose) set({ angles: { ...pose.angles }, playing: false });
    },

    addClip: (clip) =>
      commit({ ...get().project, clips: [...(get().project.clips ?? []), clip] }),
    deleteClip: (clipId) =>
      commit({ ...get().project, clips: (get().project.clips ?? []).filter((c) => c.id !== clipId) }),
    worldTarget: null,
    setWorldTarget: (worldTarget) => set({ worldTarget }),
    worldNote: '',
    setWorldNote: (worldNote) => set({ worldNote }),
    clipPlaying: null,
    setClipPlaying: (clipPlaying) => set({ clipPlaying }),
    deletePose: (poseId) => {
      const project = get().project;
      commit({ ...project, poses: project.poses.filter((p) => p.id !== poseId) });
    },

    setPoseDuration: (poseId, ms) => {
      const project = get().project;
      commit({
        ...project,
        poses: project.poses.map((p) =>
          p.id === poseId ? { ...p, durationMs: Math.max(60, Math.round(ms)) } : p,
        ),
      });
    },

    setPlaying: (playing) => set({ playing }),

    setPhysics: (on) => set({ physics: on, physicsStatus: null, playing: false }),

    setGait: (patch) => set((s) => ({ gait: { ...s.gait, ...patch } })),
    setRoom: (room) => set({ room }),
    nudgeRoomItem: (name, dx, dy) =>
      set((s) => ({
        room: s.room.map((item) =>
          item.name === name
            ? { ...item, position: [item.position[0] + dx, item.position[1] + dy, item.position[2]] as [number, number, number] }
            : item,
        ),
      })),
    resizeRoomItem: (name, delta) =>
      set((s) => ({
        room: s.room.map((item) =>
          item.name === name
            ? {
                ...item,
                size: [
                  Math.max(0.05, item.size[0] + delta),
                  Math.max(0.05, item.size[1] + delta),
                  item.size[2],
                ] as [number, number, number],
              }
            : item,
        ),
      })),
    removeRoomItem: (name) => set((s) => ({ room: s.room.filter((item) => item.name !== name) })),
    addRoomItem: (kind) =>
      set((s) => {
        const name = nextRoomName(s.room, kind === 'wall' ? 'wall' : 'box');
        const item: RoomObject =
          kind === 'wall'
            ? { name, kind: 'wall', position: [0.9, 0.9, 0.35], size: [1.2, 0.06, 0.7], color: '#46586f' }
            : { name, kind: 'object', position: [0.85, -0.85, 0.15], size: [0.3, 0.3, 0.3], color: '#9c6b43' };
        return { room: [...s.room, item] };
      }),

    setPhysicsStatus: (status) => set({ physicsStatus: status }),
    setRoomMode: (on) => set({ roomMode: on }),

    /**
     * A gravity settle, not rigid-body physics: each movable joint steps downhill
     * on the height of the mass below it, within its limits, then the result is
     * eased in. The real dynamics live in the exported MJCF.
     */
    settle: () => {
      const project = get().project;
      const movable = project.joints.filter((j) => j.type !== 'fixed');
      const angles: JointAngles = { ...get().angles };
      const height = (a: JointAngles) => {
        const world = computeWorld(project, a);
        let sum = 0;
        let mass = 0;
        for (const link of project.links) {
          const t = world.get(link.id);
          if (!t) continue;
          const w = Math.max(link.mass, 1e-6);
          sum += (t.position.z + link.visualOrigin.xyz[2] * MM) * w;
          mass += w;
        }
        return mass > 0 ? sum / mass : 0;
      };
      const clamp = (joint: RobotJoint, value: number) => {
        if (joint.type === 'revolute' || joint.type === 'prismatic') {
          const lo = Math.min(joint.limits.lower, joint.limits.upper);
          const hi = Math.max(joint.limits.lower, joint.limits.upper);
          return Math.min(Math.max(value, lo), hi);
        }
        return Math.min(Math.max(value, -180), 180);
      };
      for (let iter = 0; iter < 12; iter += 1) {
        for (const joint of movable) {
          const step = joint.type === 'prismatic' ? 4 : 3;
          const current = angles[joint.id] ?? 0;
          const base = height(angles);
          angles[joint.id] = clamp(joint, current + step);
          const up = height(angles);
          angles[joint.id] = clamp(joint, current - step);
          const down = height(angles);
          if (up < base && up <= down) angles[joint.id] = clamp(joint, current + step);
          else if (down < base) angles[joint.id] = clamp(joint, current - step);
          else angles[joint.id] = current;
        }
      }
      set({ angles, playing: false, toast: 'Settled: kinematic preview, not rigid-body physics' });
    },

    showToast: (message) => set({ toast: message }),

    addPart: (templateKey, parentLinkId) => {
      const template = PART_TEMPLATES.find((t) => t.key === templateKey);
      if (!template) return;
      const project = get().project;
      const tree = buildTree(project);
      const parent =
        (parentLinkId ? project.links.find((l) => l.id === parentLinkId) : null) ??
        (get().selection?.kind === 'link'
          ? project.links.find((l) => l.id === get().selection!.id)
          : null) ??
        tree.root ??
        project.links[0];
      if (!parent) return;

      const base = toIdentifier(uniqueName(project, template.baseName));
      const link = makeLink({
        name: base,
        category: template.category,
        shape: template.shape,
        size: [...template.size] as Vec3,
        mass: template.mass,
        material: template.material,
        visualOrigin: template.visualOrigin
          ? {
              xyz: [...template.visualOrigin.xyz] as Vec3,
              rpy: [...template.visualOrigin.rpy] as Vec3,
            }
          : undefined,
      });
      const placement = placementFor(parent);
      const joint = makeJoint({
        name: `${base}_joint`,
        type: template.jointType,
        parentLinkId: parent.id,
        childLinkId: link.id,
        origin: { xyz: placement, rpy: [0, 0, 0] },
        axis: template.category === 'wheel' ? [0, 0, 1] : [0, 1, 0],
        limits: {
          lower: template.jointType === 'prismatic' ? -50 : -90,
          upper: template.jointType === 'prismatic' ? 50 : 90,
          effort: 2,
          velocity: 1,
          range3: [45, 45, 45],
        },
      });

      commit(
        { ...project, links: [...project.links, link], joints: [...project.joints, joint] },
        {
          selection: { id: link.id, kind: 'link' },
          expanded: { ...get().expanded, [parent.id]: true },
          toast: `Added ${template.label.toLowerCase()}`,
        },
      );
    },

    updateLink: (id, patch) =>
      commit({
        ...get().project,
        links: get().project.links.map((l) => {
          if (l.id !== id) return l;
          const next = { ...l, ...patch };
          const sizeChanged = patch.size !== undefined;
          const massChanged = patch.mass !== undefined;
          const shapeChanged = patch.shape !== undefined;
          if ((sizeChanged || massChanged || shapeChanged) && !patch.inertia) {
            next.inertia = inertiaFor(next.shape, next.size, next.mass);
          }
          return next;
        }),
      }),

    updateLinkSize: (id, axis, value) =>
      commit({
        ...get().project,
        links: get().project.links.map((l) => {
          if (l.id !== id) return l;
          const size = [...l.size] as Vec3;
          size[axis] = value;
          // keep round parts circular: a radius edit moves both cross-section axes
          if (l.shape !== 'box' && axis === 0) size[1] = value;
          if (l.shape === 'sphere') size[2] = value;
          if (l.shape !== 'box' && axis === 1) size[0] = value;
          return { ...l, size, inertia: inertiaFor(l.shape, size, l.mass) };
        }),
      }),

    updateJoint: (id, patch) =>
      commit({
        ...get().project,
        joints: get().project.joints.map((j) => (j.id === id ? { ...j, ...patch } : j)),
      }),

    updateJointOrigin: (id, field, axis, value) =>
      commit({
        ...get().project,
        joints: get().project.joints.map((j) => {
          if (j.id !== id) return j;
          const vec = [...j.origin[field]] as Vec3;
          vec[axis] = value;
          return { ...j, origin: { ...j.origin, [field]: vec } };
        }),
      }),

    updateJointAxis: (id, axis, value) =>
      commit({
        ...get().project,
        joints: get().project.joints.map((j) => {
          if (j.id !== id) return j;
          const vec = [...j.axis] as Vec3;
          vec[axis] = value;
          return { ...j, axis: vec };
        }),
      }),

    updateJointLimit: (id, field, value) =>
      commit({
        ...get().project,
        joints: get().project.joints.map((j) =>
          j.id === id ? { ...j, limits: { ...j.limits, [field]: value } } : j,
        ),
      }),

    setJointType: (id, type) =>
      commit({
        ...get().project,
        joints: get().project.joints.map((j) => (j.id === id ? { ...j, type } : j)),
      }),

    rename: (id, name) => {
      const project = get().project;
      const clean = toIdentifier(name);
      if (!clean) return;
      if (project.links.some((l) => l.id === id)) {
        commit({
          ...project,
          links: project.links.map((l) => (l.id === id ? { ...l, name: clean } : l)),
        });
      } else {
        commit({
          ...project,
          joints: project.joints.map((j) => (j.id === id ? { ...j, name: clean } : j)),
        });
      }
    },

    duplicateLink: (id) => {
      const project = get().project;
      const tree = buildTree(project);
      const source = project.links.find((l) => l.id === id);
      if (!source) return;
      const ids = subtreeIds(project, id);
      const idMap = new Map<string, string>();
      const copiedLinks: RobotLink[] = [];
      const copiedJoints: RobotJoint[] = [];

      for (const linkId of ids) {
        const link = project.links.find((l) => l.id === linkId);
        if (!link) continue;
        const newLinkId = newId('lnk');
        idMap.set(link.id, newLinkId);
        copiedLinks.push({
          ...link,
          id: newLinkId,
          name: uniqueName({ ...project, links: [...project.links, ...copiedLinks] }, link.name),
          size: [...link.size] as Vec3,
          visualOrigin: {
            xyz: [...link.visualOrigin.xyz] as Vec3,
            rpy: [...link.visualOrigin.rpy] as Vec3,
          },
          inertia: { ...link.inertia },
          mesh: link.mesh ? { ...link.mesh } : null,
        });
      }

      // joints inside the copied subtree
      for (const linkId of ids.slice(1)) {
        const joint = tree.parentJoint.get(linkId);
        if (!joint || !idMap.has(linkId)) continue;
        const newParent = idMap.get(joint.parentLinkId);
        if (!newParent) continue;
        copiedJoints.push({
          ...joint,
          id: newId('jnt'),
          name: uniqueName(project, joint.name),
          parentLinkId: newParent,
          childLinkId: idMap.get(linkId)!,
          origin: {
            xyz: [...joint.origin.xyz] as Vec3,
            rpy: [...joint.origin.rpy] as Vec3,
          },
          axis: [...joint.axis] as Vec3,
          limits: { ...joint.limits, range3: [...joint.limits.range3] as Vec3 },
        });
      }

      // the copy hangs off the same parent as the original
      const parentJoint = tree.parentJoint.get(id);
      const copyRootId = idMap.get(id)!;
      if (parentJoint) {
        const offset = [...parentJoint.origin.xyz] as Vec3;
        offset[1] += 0;
        offset[0] += 0;
        copiedJoints.push({
          ...parentJoint,
          id: newId('jnt'),
          name: uniqueName(project, parentJoint.name),
          childLinkId: copyRootId,
          origin: {
            xyz: [parentJoint.origin.xyz[0], parentJoint.origin.xyz[1] + 60, parentJoint.origin.xyz[2]],
            rpy: [...parentJoint.origin.rpy] as Vec3,
          },
          limits: { ...parentJoint.limits, range3: [...parentJoint.limits.range3] as Vec3 },
        });
      }

      commit(
        {
          ...project,
          links: [...project.links, ...copiedLinks],
          joints: [...project.joints, ...copiedJoints],
        },
        {
          selection: { id: copyRootId, kind: 'link' },
          expanded: { ...get().expanded, ...Object.fromEntries([...idMap.values()].map((v) => [v, true])) },
          toast: 'Duplicated',
        },
      );
    },

    deleteLink: (id) => {
      const project = get().project;
      if (id === project.rootLinkId) {
        set({ toast: 'The base link cannot be deleted' });
        return;
      }
      const ids = new Set(subtreeIds(project, id));
      const links = project.links.filter((l) => !ids.has(l.id));
      const joints = project.joints.filter(
        (j) => !ids.has(j.childLinkId) && !ids.has(j.parentLinkId),
      );
      const selection = get().selection;
      commit(
        { ...project, links, joints, rootLinkId: project.rootLinkId },
        {
          selection:
            selection && ids.has(selection.id)
              ? project.rootLinkId
                ? { id: project.rootLinkId, kind: 'link' }
                : null
              : selection,
          toast: ids.size > 1 ? `Deleted ${ids.size} parts` : 'Deleted part',
        },
      );
    },

    autoInertia: (id) => {
      commit({
        ...get().project,
        links: get().project.links.map((l) =>
          l.id === id ? { ...l, inertia: inertiaFor(l.shape, l.size, l.mass) } : l,
        ),
      });
    },
  };
});

export function selectedLink(state: BuilderState): RobotLink | null {
  if (state.selection?.kind !== 'link') return null;
  return state.project.links.find((l) => l.id === state.selection!.id) ?? null;
}

export function selectedJoint(state: BuilderState): RobotJoint | null {
  if (state.selection?.kind !== 'joint') return null;
  return state.project.joints.find((j) => j.id === state.selection!.id) ?? null;
}

export { PART_TEMPLATES };
export type { PartTemplate };
