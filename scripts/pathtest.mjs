import { planRoute } from '../src/lib/path.ts';
const obstacles = [
  { x: 1.05, y: 0.75, sx: 0.6, sy: 0.6, name: 'table' },
  { x: -0.95, y: -0.7, sx: 0.3, sy: 0.3, name: 'crate' },
];
const cases = [
  ['home -> table approach', { x: 0, y: 0 }, { x: 0.45, y: 0.35 }],
  ['home -> far corner', { x: 0, y: 0 }, { x: 1.25, y: -1.0 }],
  ['north of table -> east of table', { x: 0.2, y: 1.0 }, { x: 1.3, y: 0.2 }],
  ['crate corner -> north-west of table', { x: -1.2, y: -0.2 }, { x: 0.3, y: 1.05 }],
];
let bad = 0;
for (const [name, start, goal] of cases) {
  const r = planRoute(start, goal, obstacles);
  const inside = r.points.filter((p) =>
    obstacles.some((o) => Math.abs(p.x - o.x) < o.sx / 2 && Math.abs(p.y - o.y) < o.sy / 2));
  const straight = Math.hypot(goal.x - start.x, goal.y - start.y);
  console.log(`${name}: ${r.points.length} pts, ${r.length.toFixed(2)} m vs ${straight.toFixed(2)} straight, bends=${r.bends}, around=${r.around.join('+') || 'nothing'}, inside=${inside.length}`);
  console.log('   ', r.points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' -> '));
  if (inside.length) bad += 1;
}
console.log(bad === 0 ? 'PASS: no waypoint lands inside furniture' : `FAIL: ${bad} routes clip furniture`);
