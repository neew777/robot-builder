// Imported, profiled and generated parts.
//
// Every non-primitive part is stored as a triangle soup in the link frame in
// metres, base64 of a Float32Array. That one representation feeds the viewport
// and the exporters, so a part that looks right on screen is the same geometry
// that lands in meshes/<part>.stl and that the URDF/MJCF reference.

import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CustomMesh, RobotLink } from '../types';
import type { Tri } from './exporters';

/** Hard ceiling so a 200k-triangle CAD file cannot freeze a phone. */
export const MAX_TRIANGLES = 200000;

export function encodeTriangles(tris: Float32Array): string {
  const bytes = new Uint8Array(tris.buffer, tris.byteOffset, tris.byteLength);
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}

export function decodeTriangles(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer, 0, bytes.length / 4);
}

export function decodeTrianglesBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Exporter view of a custom part: the same Tri[] the primitives produce. */
export function customTris(link: RobotLink): Tri[] | null {
  if (!link.custom) return null;
  const f = decodeTriangles(link.custom.triangles);
  const out: Tri[] = [];
  for (let i = 0; i + 8 < f.length; i += 9) {
    out.push([
      f[i], f[i + 1], f[i + 2],
      f[i + 3], f[i + 4], f[i + 5],
      f[i + 6], f[i + 7], f[i + 8],
    ]);
  }
  return out;
}

/** Viewport geometry. Normals are computed, so imported files need none. */
export function customGeometry(link: RobotLink): THREE.BufferGeometry | null {
  if (!link.custom) return null;
  const f = decodeTriangles(link.custom.triangles);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(f, 3));
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function collectTriangles(root: THREE.Object3D): Float32Array {
  const out: number[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const g = (m.geometry as THREE.BufferGeometry).clone();
    if (!g.getAttribute('position')) return;
    const nonIndexed = g.index ? g.toNonIndexed() : g;
    nonIndexed.applyMatrix4(m.matrixWorld);
    const pos = nonIndexed.getAttribute('position').array as ArrayLike<number>;
    for (let i = 0; i < pos.length; i++) out.push(pos[i]);
  });
  return new Float32Array(out);
}

export interface ImportResult {
  tris: Float32Array;
  count: number;
  /** Longest side of the file as it arrived, in its own units. */
  rawLongest: number;
  sourceFormat: string;
}

/**
 * Parse an STL/OBJ/GLB/GLTF file into a triangle soup, then scale it so its
 * longest side equals `targetMm` and centre it on the link origin. Units in the
 * file are treated as millimetres unless the caller says otherwise; the caller
 * asks for a target size in mm, so a wrong assumption is visible and fixable.
 */
export async function importMeshFile(
  file: File,
  targetMm: number,
): Promise<ImportResult> {
  const name = file.name.toLowerCase();
  const buf = await file.arrayBuffer();
  let root: THREE.Object3D;
  let sourceFormat = 'unknown';
  if (name.endsWith('.stl')) {
    sourceFormat = 'STL';
    const g = new STLLoader().parse(buf);
    root = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
  } else if (name.endsWith('.obj')) {
    sourceFormat = 'OBJ';
    root = new OBJLoader().parse(new TextDecoder().decode(buf));
  } else if (name.endsWith('.glb') || name.endsWith('.gltf')) {
    sourceFormat = name.endsWith('.glb') ? 'GLB' : 'GLTF';
    const loader = new GLTFLoader();
    const gltf = await new Promise<any>((resolve, reject) => {
      loader.parse(buf, '', resolve, reject);
    });
    root = gltf.scene as THREE.Object3D;
  } else {
    throw new Error('Unsupported file. Use STL, OBJ, GLB or glTF.');
  }
  let tris = collectTriangles(root);
  if (tris.length === 0) throw new Error('That file has no triangles in it.');
  const count = Math.floor(tris.length / 9);
  if (count > MAX_TRIANGLES) {
    throw new Error(
      `${count.toLocaleString()} triangles is over the ${MAX_TRIANGLES.toLocaleString()} limit. Decimate the file first.`,
    );
  }
  // Bounding box in the file's own units.
  let minx = Infinity, miny = Infinity, minz = Infinity;
  let maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
  for (let i = 0; i < tris.length; i += 3) {
    minx = Math.min(minx, tris[i]); maxx = Math.max(maxx, tris[i]);
    miny = Math.min(miny, tris[i + 1]); maxy = Math.max(maxy, tris[i + 1]);
    minz = Math.min(minz, tris[i + 2]); maxz = Math.max(maxz, tris[i + 2]);
  }
  const longest = Math.max(maxx - minx, maxy - miny, maxz - minz) || 1;
  // Metres in the link frame: longest side becomes targetMm millimetres.
  const scale = targetMm / 1000 / longest;
  const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2, cz = (minz + maxz) / 2;
  for (let i = 0; i < tris.length; i += 3) {
    tris[i] = (tris[i] - cx) * scale;
    tris[i + 1] = (tris[i + 1] - cy) * scale;
    tris[i + 2] = (tris[i + 2] - cz) * scale;
  }
  return { tris, count, rawLongest: longest, sourceFormat };
}

export function makeCustom(
  source: CustomMesh['source'],
  name: string,
  tris: Float32Array,
): CustomMesh {
  return {
    source,
    name,
    triangles: encodeTriangles(tris),
    count: Math.floor(tris.length / 9),
  };
}

/** Extents of a custom part, mm, for the tree label and the inspector. */
export function customExtents(link: RobotLink): [number, number, number] | null {
  if (!link.custom) return null;
  const f = decodeTriangles(link.custom.triangles);
  let minx = Infinity, miny = Infinity, minz = Infinity;
  let maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
  for (let i = 0; i < f.length; i += 3) {
    minx = Math.min(minx, f[i]); maxx = Math.max(maxx, f[i]);
    miny = Math.min(miny, f[i + 1]); maxy = Math.max(maxy, f[i + 1]);
    minz = Math.min(minz, f[i + 2]); maxz = Math.max(maxz, f[i + 2]);
  }
  return [
    Math.round((maxx - minx) * 1000),
    Math.round((maxy - miny) * 1000),
    Math.round((maxz - minz) * 1000),
  ];
}
