// Floor plan for the room: a coarse grid with the furniture blocked, a
// shortest path, and waypoints the walker can follow. Pure functions, no
// physics, so the planner can be tested on its own.

import { PLANNER_RADIUS } from './robotScale';

export interface Obstacle {
  x: number;
  y: number;
  sx: number;
  sy: number;
  name: string;
}

export interface RoutePoint {
  x: number;
  y: number;
}

export interface Route {
  points: RoutePoint[];
  bends: boolean;
  around: string[];
  length: number;
}

const CELL = 0.1;
// Clearance comes from the robot's own size, not a guess: the planner used to
// treat it as a 0.36 m circle, which is the body, while its feet stood 0.97 m
// apart, so every plan it made walked the legs through the furniture.
const ROBOT_RADIUS = PLANNER_RADIUS;

export const ROOM_BOUNDS = { minX: -1.5, maxX: 1.5, minY: -1.2, maxY: 1.2 };

interface Grid {
  cols: number;
  rows: number;
  blocked: Uint8Array;
}

const key = (cx: number, cy: number) => `${cx},${cy}`;

function buildGrid(obstacles: Obstacle[], bounds = ROOM_BOUNDS): Grid {
  const cols = Math.round((bounds.maxX - bounds.minX) / CELL) + 1;
  const rows = Math.round((bounds.maxY - bounds.minY) / CELL) + 1;
  const blocked = new Uint8Array(cols * rows);
  for (let cx = 0; cx < cols; cx += 1) {
    for (let cy = 0; cy < rows; cy += 1) {
      const x = bounds.minX + cx * CELL;
      const y = bounds.minY + cy * CELL;
      const hit = obstacles.some(
        (o) => Math.abs(x - o.x) <= o.sx / 2 + ROBOT_RADIUS && Math.abs(y - o.y) <= o.sy / 2 + ROBOT_RADIUS,
      );
      if (hit) blocked[cy * cols + cx] = 1;
    }
  }
  return { cols, rows, blocked };
}

const toCell = (value: number, min: number) => Math.round((value - min) / CELL);
const fromCell = (cell: number, min: number) => min + cell * CELL;

function nearestFree(grid: Grid, cx: number, cy: number): [number, number] | null {
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < grid.cols && y < grid.rows;
  const free = (x: number, y: number) => inside(x, y) && grid.blocked[y * grid.cols + x] === 0;
  if (free(cx, cy)) return [cx, cy];
  // Closest free cell anywhere, measured in cells: a goal inside a footprint
  // snaps to the nearest standable point, not to whatever a ring search hits.
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (let x = 0; x < grid.cols; x += 1) {
    for (let y = 0; y < grid.rows; y += 1) {
      if (grid.blocked[y * grid.cols + x]) continue;
      const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < bestD) {
        bestD = d;
        best = [x, y];
      }
    }
  }
  return best;
}

/** A* on the grid, eight neighbours, no cutting across blocked corners. */
export function planRoute(
  start: RoutePoint,
  goal: RoutePoint,
  obstacles: Obstacle[],
  bounds = ROOM_BOUNDS,
): Route {
  const grid = buildGrid(obstacles, bounds);
  const s = nearestFree(grid, toCell(start.x, bounds.minX), toCell(start.y, bounds.minY));
  const g = nearestFree(grid, toCell(goal.x, bounds.minX), toCell(goal.y, bounds.minY));
  if (!s || !g) return { points: [goal], bends: false, around: [], length: 0 };

  const free = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < grid.cols && y < grid.rows && grid.blocked[y * grid.cols + x] === 0;

  const open: Array<{ cx: number; cy: number; f: number }> = [{ cx: s[0], cy: s[1], f: 0 }];
  const came = new Map<string, string>();
  const cost = new Map<string, number>([[key(s[0], s[1]), 0]]);
  const goalKey = key(g[0], g[1]);
  const seen = new Set<string>();

  while (open.length) {
    open.sort((a, b) => a.f - b.f);
    const current = open.shift()!;
    const ck = key(current.cx, current.cy);
    if (seen.has(ck)) continue;
    seen.add(ck);
    if (ck === goalKey) break;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        if (dx === 0 && dy === 0) continue;
        const nx = current.cx + dx;
        const ny = current.cy + dy;
        if (!free(nx, ny)) continue;
        if (dx !== 0 && dy !== 0 && (!free(current.cx + dx, current.cy) || !free(current.cx, current.cy + dy))) {
          continue;
        }
        const nk = key(nx, ny);
        const step = dx !== 0 && dy !== 0 ? Math.SQRT2 : 1;
        const next = (cost.get(ck) ?? 0) + step;
        if (next < (cost.get(nk) ?? Infinity)) {
          cost.set(nk, next);
          came.set(nk, ck);
          const h = Math.hypot(nx - g[0], ny - g[1]);
          open.push({ cx: nx, cy: ny, f: next + h });
        }
      }
    }
  }

  if (!came.has(goalKey) && goalKey !== key(s[0], s[1])) return { points: [goal], bends: false, around: [], length: 0 };

  const cells: Array<[number, number]> = [];
  let cursor = goalKey;
  while (cursor !== key(s[0], s[1])) {
    const [cx, cy] = cursor.split(',').map(Number);
    cells.push([cx, cy]);
    const prev = came.get(cursor);
    if (!prev) break;
    cursor = prev;
  }
  cells.reverse();

  const raw = cells.map(([cx, cy]) => ({ x: fromCell(cx, bounds.minX), y: fromCell(cy, bounds.minY) }));
  const points: RoutePoint[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const prev = points[points.length - 1];
    const next = raw[i + 1];
    if (!prev || !next) {
      points.push(raw[i]);
      continue;
    }
    const a = Math.atan2(raw[i].y - prev.y, raw[i].x - prev.x);
    const b = Math.atan2(next.y - raw[i].y, next.x - raw[i].x);
    if (Math.abs(a - b) > 1e-6) points.push(raw[i]);
  }
  // Only aim at the exact goal when the goal is somewhere the robot can stand.
  // A goal inside a footprint snaps to the nearest free cell instead.
  const goalIsFree =
    Math.abs(g[0] - toCell(goal.x, bounds.minX)) < 0.5 && Math.abs(g[1] - toCell(goal.y, bounds.minY)) < 0.5;
  points.push(goalIsFree ? goal : { x: fromCell(g[0], bounds.minX), y: fromCell(g[1], bounds.minY) });

  let length = 0;
  let from = start;
  for (const p of points) {
    length += Math.hypot(p.x - from.x, p.y - from.y);
    from = p;
  }
  // "Bends" means the straight line was blocked and the path had to go around
  // something, not merely that the grid path is a little longer.
  const around = obstacles
    .filter((o) => {
      const steps = 40;
      for (let i = 0; i <= steps; i += 1) {
        const x = start.x + ((goal.x - start.x) * i) / steps;
        const y = start.y + ((goal.y - start.y) * i) / steps;
        if (Math.abs(x - o.x) <= o.sx / 2 && Math.abs(y - o.y) <= o.sy / 2) return true;
      }
      return false;
    })
    .map((o) => o.name);
  const bends = around.length > 0;

  return { points, bends, around, length };
}
