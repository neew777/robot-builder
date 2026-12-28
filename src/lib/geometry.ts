import type { Inertia, LinkShape, Vec3 } from '../types';

export const MM = 0.001; // millimetres -> metres

export function zeroInertia(): Inertia {
  return { ixx: 0, iyy: 0, izz: 0, ixy: 0, ixz: 0, iyz: 0 };
}

function round6(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

/**
 * Inertia tensor from shape, size and mass, about the link frame origin.
 * Solid uniform bodies; a capsule is split into a cylinder plus two hemisphere
 * caps, each placed with the parallel-axis theorem. Approximate by design: the
 * field stays editable by hand for anything that needs exact values.
 */
export function inertiaFor(shape: LinkShape, size: Vec3, mass: number): Inertia {
  const sx = Math.max(size[0], 0.01) * MM;
  const sy = Math.max(size[1], 0.01) * MM;
  const sz = Math.max(size[2], 0.01) * MM;
  const m = Math.max(mass, 0.000001);

  let ixx = 0;
  let iyy = 0;
  let izz = 0;

  if (shape === 'box') {
    ixx = (m / 12) * (sy * sy + sz * sz);
    iyy = (m / 12) * (sx * sx + sz * sz);
    izz = (m / 12) * (sx * sx + sy * sy);
  } else if (shape === 'sphere') {
    const r = sx / 2;
    const i = (2 / 5) * m * r * r;
    ixx = i;
    iyy = i;
    izz = i;
  } else if (shape === 'cylinder') {
    const r = sx / 2;
    const l = sz;
    izz = 0.5 * m * r * r;
    ixx = (m / 12) * (3 * r * r + l * l);
    iyy = ixx;
  } else {
    // capsule: cylinder of radius r and length l, plus two hemispheres
    const r = sx / 2;
    const l = Math.max(sz - 2 * r, 0.0005);
    const vCyl = Math.PI * r * r * l;
    const vHemisphere = (2 / 3) * Math.PI * r * r * r;
    const vTotal = vCyl + 2 * vHemisphere;
    const mCyl = (m * vCyl) / vTotal;
    const mCaps = m - mCyl; // both hemispheres together
    const mCap = mCaps / 2;
    const d = l / 2 + (3 * r) / 8; // hemisphere centroid offset from the link origin
    const iCylZ = 0.5 * mCyl * r * r;
    const iCylX = (mCyl / 12) * (3 * r * r + l * l);
    const iCapZ = (2 / 5) * mCap * r * r;
    const iCapX = (2 / 5) * mCap * r * r;
    izz = iCylZ + 2 * iCapZ;
    ixx = iCylX + 2 * (iCapX + mCap * d * d);
    iyy = ixx;
  }

  return {
    ixx: round6(ixx),
    iyy: round6(iyy),
    izz: round6(izz),
    ixy: 0,
    ixz: 0,
    iyz: 0,
  };
}

/** Millimetres per metre, for display of inertia magnitudes. */
export function formatInertia(v: number): string {
  if (v === 0) return '0';
  if (Math.abs(v) < 0.0001) return v.toExponential(2);
  return String(Math.round(v * 1e6) / 1e6);
}

export function roundMm(v: number): number {
  return Math.round(v * 10) / 10;
}

/** Radius of a round part in mm. */
export function radiusOf(size: Vec3): number {
  return size[0] / 2;
}

/** Length along local Z in mm for cylinder and capsule. */
export function lengthOf(size: Vec3): number {
  return size[2];
}
