// Animation clips.
//
// A clip is a list of named-joint tracks, each a sorted list of (time, value)
// keys. Time is in seconds from the start. Every value is clamped to that
// joint's own limits when the clip is validated, so a model that asks for 400
// degrees on a joint that stops at 70 gets 70 and the clip says so.

import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { AnimationClip, ClipTrack, RobotJoint, RobotProject } from '../types';

export interface ClipWarning {
  joint: string;
  asked: number;
  used: number;
  reason: string;
}

export interface ValidatedClip {
  clip: AnimationClip;
  warnings: ClipWarning[];
  dropped: string[];
}

function limitsFor(joint: RobotJoint): { lower: number; upper: number } | null {
  if (joint.type === 'fixed') return null;
  if (joint.type === 'continuous') return { lower: -360, upper: 360 };
  return { lower: joint.limits.lower, upper: joint.limits.upper };
}

/** Accepts what a model tends to send and turns it into a legal clip. */
export function validateClip(raw: unknown, project: RobotProject): ValidatedClip {
  const warnings: ClipWarning[] = [];
  const dropped: string[] = [];
  const byName = new Map(project.joints.map((j) => [j.name, j]));
  const byId = new Map(project.joints.map((j) => [j.id, j]));

  const source = raw as {
    name?: unknown;
    duration?: unknown;
    tracks?: Array<{ joint?: unknown; keys?: Array<{ t?: unknown; time?: unknown; value?: unknown; v?: unknown }> }>;
  };

  const tracks: ClipTrack[] = [];
  for (const rawTrack of source?.tracks ?? []) {
    const name = typeof rawTrack?.joint === 'string' ? rawTrack.joint : '';
    const joint = byName.get(name) ?? byId.get(name);
    if (!joint) {
      dropped.push(name || '(unnamed)');
      continue;
    }
    const lim = limitsFor(joint);
    const keys = (rawTrack.keys ?? [])
      .map((k) => ({
        t: Number(k?.t ?? k?.time ?? 0),
        value: Number(k?.value ?? k?.v ?? 0),
      }))
      .filter((k) => Number.isFinite(k.t) && Number.isFinite(k.value))
      .sort((a, b) => a.t - b.t);
    if (keys.length === 0) {
      dropped.push(joint.name);
      continue;
    }
    const clamped = keys.map((k) => {
      if (!lim) {
        if (Math.abs(k.value) > 1e-9) {
          warnings.push({ joint: joint.name, asked: k.value, used: 0, reason: 'fixed joint' });
        }
        return { t: Math.max(0, k.t), value: 0 };
      }
      if (k.value < lim.lower || k.value > lim.upper) {
        const used = Math.min(lim.upper, Math.max(lim.lower, k.value));
        warnings.push({ joint: joint.name, asked: k.value, used, reason: `outside ${lim.lower} to ${lim.upper}` });
        return { t: Math.max(0, k.t), value: used };
      }
      return { t: Math.max(0, k.t), value: k.value };
    });
    tracks.push({ joint: joint.id, keys: clamped });
  }

  const last = Math.max(0.6, ...tracks.map((tr) => tr.keys[tr.keys.length - 1]?.t ?? 0), Number(source?.duration) || 0);
  const name = typeof source?.name === 'string' && source.name.trim() ? source.name.trim().slice(0, 60) : 'Untitled move';
  return {
    clip: { id: `clip-${Math.random().toString(36).slice(2, 10)}`, name, duration: Math.round(last * 1000) / 1000, tracks, source: 'brain' },
    warnings,
    dropped,
  };
}

const smooth = (u: number) => u * u * (3 - 2 * u);

/** Joint angles at time t, with smoothstep easing between keys. */
export function sampleClip(clip: AnimationClip, t: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const track of clip.tracks) {
    const keys = track.keys;
    if (keys.length === 0) continue;
    if (t <= keys[0].t) { out[track.joint] = keys[0].value; continue; }
    if (t >= keys[keys.length - 1].t) { out[track.joint] = keys[keys.length - 1].value; continue; }
    for (let i = 0; i + 1 < keys.length; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      if (t >= a.t && t <= b.t) {
        const span = b.t - a.t || 1e-6;
        const u = smooth(Math.min(1, Math.max(0, (t - a.t) / span)));
        out[track.joint] = a.value + (b.value - a.value) * u;
        break;
      }
    }
  }
  return out;
}

/** MJCF keyframes: one qpos per distinct key time, in joint order. */
export function clipKeyframes(clip: AnimationClip, project: RobotProject): Array<{ time: number; qpos: number[] }> {
  const times = Array.from(new Set(clip.tracks.flatMap((tr) => tr.keys.map((k) => Math.round(k.t * 1000) / 1000)))).sort((a, b) => a - b);
  const joints = project.joints.filter((j) => j.type !== 'fixed');
  return times.map((time) => {
    const angles = sampleClip(clip, time);
    const qpos = joints.map((j) => {
      const deg = angles[j.id] ?? 0;
      return j.type === 'prismatic' ? deg / 1000 : (deg * Math.PI) / 180;
    });
    return { time, qpos };
  });
}

/**
 * A GLB with the rig and the clips as real glTF animation channels, so Blender
 * opens it with the animations on the timeline. Nodes mirror the joint tree;
 * each animated joint gets a quaternion track.
 */
export async function buildGlb(
  project: RobotProject,
  clips: AnimationClip[],
  trianglesFor?: (linkId: string) => ArrayLike<number> | null,
): Promise<Uint8Array> {
  const root = new THREE.Group();
  root.name = project.name || 'robot';
  const nodeFor = new Map<string, THREE.Object3D>();

  const rootLink = project.links.find((l) => l.id === project.rootLinkId) ?? project.links[0];
  if (!rootLink) throw new Error('The robot has no links to export.');
  const rootNode = new THREE.Object3D();
  rootNode.name = rootLink.name;
  root.add(rootNode);
  nodeFor.set(rootLink.id, rootNode);

  const walk = (parentId: string) => {
    for (const joint of project.joints.filter((j) => j.parentLinkId === parentId)) {
      const child = project.links.find((l) => l.id === joint.childLinkId);
      if (!child) continue;
      const node = new THREE.Object3D();
      node.name = child.name;
      node.position.set(joint.origin.xyz[0] / 1000, joint.origin.xyz[1] / 1000, joint.origin.xyz[2] / 1000);
      const rpy = joint.origin.rpy.map((d) => (d * Math.PI) / 180);
      node.rotation.set(rpy[0], rpy[1], rpy[2], 'ZYX');
      if (trianglesFor) {
        const tris = trianglesFor(child.id);
        if (tris && tris.length >= 9) {
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(tris as ArrayLike<number>), 3));
          geometry.computeVertexNormals();
          const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: child.material }));
          mesh.name = `${child.name}_mesh`;
          node.add(mesh);
        }
      }
      nodeFor.get(parentId)?.add(node);
      nodeFor.set(child.id, node);
      walk(child.id);
    }
  };
  walk(rootLink.id);

  const animations: THREE.AnimationClip[] = [];
  for (const clip of clips) {
    const tracks: THREE.KeyframeTrack[] = [];
    for (const track of clip.tracks) {
      const joint = project.joints.find((j) => j.id === track.joint);
      if (!joint) continue;
      const node = nodeFor.get(joint.childLinkId);
      if (!node || track.keys.length === 0) continue;
      const times = track.keys.map((k) => k.t);
      const axis = new THREE.Vector3(joint.axis[0], joint.axis[1], joint.axis[2]).normalize();
      if (joint.type === 'prismatic') {
        // A slide is a translation track, not a rotation. Values are millimetres.
        const base = node.position.clone();
        const values: number[] = [];
        for (const k of track.keys) {
          const p = base.clone().addScaledVector(axis, k.value / 1000);
          values.push(p.x, p.y, p.z);
        }
        tracks.push(new THREE.VectorKeyframeTrack(`${node.name}.position`, times, values));
      } else {
        const values: number[] = [];
        const base = node.quaternion.clone();
        for (const k of track.keys) {
          const q = new THREE.Quaternion().setFromAxisAngle(axis, (k.value * Math.PI) / 180).multiply(base);
          values.push(q.x, q.y, q.z, q.w);
        }
        tracks.push(new THREE.QuaternionKeyframeTrack(`${node.name}.quaternion`, times, values));
      }
    }
    if (tracks.length === 0) continue;
    animations.push(new THREE.AnimationClip(clip.name, clip.duration, tracks));
  }

  const exporter = new GLTFExporter();
  const out = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      root,
      (result) => {
        if (result instanceof ArrayBuffer) resolve(result);
        else reject(new Error('GLB export returned JSON instead of binary.'));
      },
      (err) => reject(err),
      { binary: true, animations, onlyVisible: false },
    );
  });
  return new Uint8Array(out);
}
