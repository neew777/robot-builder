// Parametric body generator.
//
// This reads a short description and turns it into a curved hull. It is not a
// model and it does not draw anything: a few words pick numbers (how long, how
// tall, how round, how tapered, how many leg bosses), and those numbers drive
// the same surface-of-revolution maths every time. Say so in the UI and in the
// report; the words it understands are listed there too.

export interface BodyParams {
  /** Overall length, mm. */
  length: number;
  /** Overall height, mm. */
  height: number;
  /** Width as a fraction of length. */
  widthRatio: number;
  /** 0 = egg, 1 = boxy. Exponent of the superellipse cross-section. */
  squareness: number;
  /** How much the front narrows, 0 to 0.6. */
  taper: number;
  /** How flat the underside sits, 0 to 0.5. */
  flatBottom: number;
  /** Raised bosses on the sides, for leg mounts. */
  bosses: number;
  /** Words that were recognised, for the UI to show back. */
  matched: string[];
}

const DEFAULTS: BodyParams = {
  length: 220,
  height: 90,
  widthRatio: 0.72,
  squareness: 0.45,
  taper: 0.18,
  flatBottom: 0.22,
  bosses: 0,
  matched: [],
};

const RULES: Array<{ words: string[]; apply: (p: BodyParams) => void }> = [
  { words: ['long', 'sleek', 'stretched', 'fast'], apply: (p) => { p.length *= 1.3; p.taper = Math.min(0.6, p.taper + 0.15); p.squareness *= 0.7; } },
  { words: ['tall', 'upright', 'tower'], apply: (p) => { p.height *= 1.35; } },
  { words: ['low', 'flat', 'squat', 'sleek'], apply: (p) => { p.height *= 0.7; p.widthRatio = Math.min(0.95, p.widthRatio + 0.08); } },
  { words: ['wide', 'broad', 'fat', 'chunky', 'round', 'roundish'], apply: (p) => { p.widthRatio = Math.min(1, p.widthRatio + 0.16); p.squareness *= 0.8; } },
  { words: ['boxy', 'square', 'industrial', 'blocky'], apply: (p) => { p.squareness = Math.min(1, p.squareness + 0.4); } },
  { words: ['spider', 'beetle', 'insect', 'bug'], apply: (p) => { p.bosses = 6; p.height *= 0.85; p.widthRatio = Math.min(1, p.widthRatio + 0.1); } },
  { words: ['armoured', 'armored', 'tank', 'heavy'], apply: (p) => { p.squareness = Math.min(1, p.squareness + 0.3); p.flatBottom = Math.min(0.5, p.flatBottom + 0.12); } },
  { words: ['small', 'tiny', 'mini'], apply: (p) => { p.length *= 0.6; p.height *= 0.6; } },
  { words: ['big', 'large', 'huge'], apply: (p) => { p.length *= 1.5; p.height *= 1.4; } },
  { words: ['tapered', 'nose', 'pointed', 'shark'], apply: (p) => { p.taper = Math.min(0.6, p.taper + 0.25); } },
];

export function parseBody(text: string, targetMm?: number): BodyParams {
  const p: BodyParams = { ...DEFAULTS };
  p.matched = [];
  const words: string[] = text.toLowerCase().match(/[a-z]+/g) ?? [];
  for (const rule of RULES) {
    const hit = rule.words.find((w) => words.includes(w));
    if (hit) {
      rule.apply(p);
      p.matched.push(hit);
    }
  }
  // A millimetre figure in the sentence wins over the scaled default.
  const mm = text.match(/(\d{2,4})\s*(mm|millimet)/i);
  if (mm) {
    const value = Number(mm[1]);
    if (value >= 40 && value <= 1200) {
      p.height *= value / p.length;
      p.length = value;
      p.matched.push(`${value} mm`);
    }
  } else if (targetMm && targetMm >= 40) {
    p.height *= targetMm / p.length;
    p.length = targetMm;
  }
  return p;
}

export function describeParams(p: BodyParams): string {
  const heard = p.matched.length ? p.matched.join(', ') : 'nothing specific, so the defaults';
  return `${Math.round(p.length)} x ${Math.round(p.length * p.widthRatio)} x ${Math.round(p.height)} mm · ${p.bosses} leg bosses · heard: ${heard}`;
}

/** Surface of revolution with an elliptical, superelliptic cross-section. */
export function generateBody(p: BodyParams): Float32Array {
  const seg = 56;
  const rings = 26;
  const L = p.length / 1000;
  const H = p.height / 1000;
  const W = (p.length * p.widthRatio) / 1000;
  const n = 2 + p.squareness * 6; // superellipse exponent
  const tris: number[] = [];

  const radiusAt = (t: number) => {
    // t: 0 at the back, 1 at the front. Egg-shaped along the length.
    const bulge = Math.sin(Math.PI * Math.min(1, Math.max(0, t * 0.92 + 0.06)));
    return Math.max(0.02, Math.pow(bulge, 0.55));
  };
  const taperAt = (t: number) => 1 - p.taper * Math.max(0, (t - 0.35) / 0.65);

  const point = (i: number, j: number): number[] => {
    const t = i / rings;
    const a = (j / seg) * Math.PI * 2;
    const r = radiusAt(t) * taperAt(t);
    const z = -L / 2 + t * L;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / n);
    const sy = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / n);
    let x = (W / 2) * r * sx;
    let y = (H / 2) * r * sy;
    // Flatten the underside so it can stand.
    if (y < 0) y *= 1 - p.flatBottom;
    // Leg bosses: pinch the sides into vertical ribs.
    if (p.bosses > 0 && Math.abs(x) > (W / 2) * 0.25) {
      const rib = 1 + 0.06 * Math.cos((z / L) * Math.PI * 2 * p.bosses);
      x *= rib;
    }
    return [x, y, z];
  };

  const push = (a: number[], b: number[], c: number[]) => tris.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < seg; j++) {
      // j + 1 wraps to 0 so the seam reuses the exact vertices of j = 0;
      // without the wrap sin(2*pi) leaves a hair of difference and the
      // surface never closes.
      const a = point(i, j);
      const b = point(i, (j + 1) % seg);
      const c = point(i + 1, (j + 1) % seg);
      const d = point(i + 1, j);
      push(a, b, c);
      push(a, c, d);
    }
  }
  // Caps, so the solid is closed and prints.
  const back = point(0, 0);
  const front = point(rings, 0);
  const backC = [0, 0, -L / 2];
  const frontC = [0, 0, L / 2];
  for (let j = 0; j < seg; j++) {
    push(backC, point(0, (j + 1) % seg), point(0, j));
    push(frontC, point(rings, j), point(rings, (j + 1) % seg));
  }
  void back; void front;
  return new Float32Array(tris);
}
