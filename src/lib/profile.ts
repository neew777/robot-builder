// Profile modelling: a 2D outline turned into a solid, either by extruding it
// along Z or by revolving it about the Z axis. Output is a triangle soup in the
// link frame in metres, the same representation imported meshes use, so the
// viewport and the exporters need nothing new.

export interface ProfilePoint {
  /** Radius or half-width, mm, must be >= 0. */
  x: number;
  /** Height along the profile, mm. */
  z: number;
}

export interface ProfileSpec {
  points: ProfilePoint[];
  mode: 'extrude' | 'revolve';
  /** Extrude only: depth along Y, mm. */
  depth: number;
  /** Revolve only: segments around Z. */
  segments: number;
}

export const PROFILE_SHAPES: Record<string, ProfilePoint[]> = {
  'Plate': [{ x: 0, z: 0 }, { x: 40, z: 0 }, { x: 40, z: 6 }, { x: 0, z: 6 }],
  'Bracket': [{ x: 0, z: 0 }, { x: 45, z: 0 }, { x: 45, z: 8 }, { x: 12, z: 8 }, { x: 12, z: 45 }, { x: 0, z: 45 }],
  'Bottle': [{ x: 0, z: 0 }, { x: 22, z: 0 }, { x: 22, z: 45 }, { x: 14, z: 55 }, { x: 12, z: 70 }, { x: 0, z: 70 }],
  'Hull': [{ x: 0, z: 0 }, { x: 30, z: 0 }, { x: 34, z: 14 }, { x: 24, z: 34 }, { x: 0, z: 40 }],
};

function push(tris: number[], a: number[], b: number[], c: number[]) {
  tris.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
}

/**
 * Extrude: the outline lives in the XZ plane, extruded symmetrically along Y.
 * The outline is treated as a closed polygon; caps are fan triangulated from
 * the first point, which is right for the convex outlines the panel offers.
 */
function extrude(points: ProfilePoint[], depthMm: number): number[] {
  const tris: number[] = [];
  const half = depthMm / 2000;
  const ring = points.map((p) => [p.x / 1000, p.z / 1000] as [number, number]);
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const a = [ring[i][0], -half, ring[i][1]];
    const b = [ring[j][0], -half, ring[j][1]];
    const c = [ring[j][0], half, ring[j][1]];
    const d = [ring[i][0], half, ring[i][1]];
    push(tris, a, b, c);
    push(tris, a, c, d);
  }
  // Caps, wound so the normals point out along +/-Y.
  for (let i = 1; i + 1 < ring.length; i++) {
    push(tris, [ring[0][0], -half, ring[0][1]], [ring[i + 1][0], -half, ring[i + 1][1]], [ring[i][0], -half, ring[i][1]]);
    push(tris, [ring[0][0], half, ring[0][1]], [ring[i][0], half, ring[i][1]], [ring[i + 1][0], half, ring[i + 1][1]]);
  }
  return tris;
}

/**
 * Revolve: the profile is (radius, height) and sweeps once around Z. Points with
 * x = 0 collapse to the axis, which closes the top and bottom.
 */
function revolve(points: ProfilePoint[], segments: number): number[] {
  const tris: number[] = [];
  const seg = Math.max(3, Math.round(segments));
  const rings = points.map((p) => ({ r: p.x / 1000, z: p.z / 1000 }));
  const at = (ri: number, si: number) => {
    const a = (si / seg) * Math.PI * 2;
    return [rings[ri].r * Math.cos(a), rings[ri].r * Math.sin(a), rings[ri].z];
  };
  for (let ri = 0; ri + 1 < rings.length; ri++) {
    for (let si = 0; si < seg; si++) {
      const a = at(ri, si), b = at(ri, si + 1), c = at(ri + 1, si + 1), d = at(ri + 1, si);
      if (rings[ri].r > 1e-6) push(tris, a, b, c);
      if (rings[ri + 1].r > 1e-6) push(tris, a, c, d);
      if (rings[ri].r <= 1e-6) push(tris, a, c, d);
      if (rings[ri + 1].r <= 1e-6) push(tris, a, b, c);
    }
  }
  return tris;
}

export function buildProfile(spec: ProfileSpec): Float32Array {
  const pts = spec.points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.z));
  if (pts.length < 2) throw new Error('A profile needs at least two points.');
  if (spec.mode === 'extrude') {
    if (spec.depth <= 0) throw new Error('Extrude depth must be more than zero.');
    return new Float32Array(extrude(pts, spec.depth));
  }
  const raw = revolve(pts, spec.segments);
  if (raw.length === 0) throw new Error('That profile has no surface. Give it a radius.');
  return new Float32Array(raw);
}
