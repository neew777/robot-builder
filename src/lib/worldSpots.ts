import type { RoomObject } from './room';
import { STANDOFF } from './robotScale';

// Fixed places that are not furniture.
export const SPOTS: Record<string, { x: number; y: number }> = {
  corner: { x: 1.25, y: -1.0 },
  home: { x: 0, y: 0 },
};

export function matchSpot(name: string, room: RoomObject[] = []): string {
  const lower = name.toLowerCase();
  const furniture = room.find((item) => item.kind !== 'floor' && lower.includes(item.name.toLowerCase()));
  if (furniture) return furniture.name;
  return Object.keys(SPOTS).find((k) => lower.includes(k)) ?? 'corner';
}

/**
 * Where to stand to be "at" something: a point outside the item, on the side
 * facing the middle of the room, so the robot never has to walk into the
 * furniture it was sent to. Follows the item when it is moved in the editor.
 */
export function approachPoint(room: RoomObject[], name: string): { x: number; y: number } | null {
  const item = room.find((entry) => entry.name === name);
  if (!item) return null;
  const [x, y] = item.position;
  const [sx, sy] = item.size;
  const len = Math.hypot(x, y) || 1;
  // Stand off far enough for the robot's own feet. At 0.35 m the approach point
  // sat 0.35 m from the table edge while the legs reach 0.485 m, so "at the
  // table" was a pose the robot could never hold without its feet inside it.
  const back = Math.max(sx, sy) / 2 + STANDOFF;
  return { x: x - (x / len) * back, y: y - (y / len) * back };
}

export function spotFor(room: RoomObject[], name: string): { x: number; y: number } {
  return approachPoint(room, name) ?? SPOTS[name] ?? SPOTS.corner;
}

export function tripNote(key: string, spot: { x: number; y: number }): string {
  const dist = Math.hypot(spot.x, spot.y);
  const heading = Math.round((Math.atan2(spot.y, spot.x) * 180) / Math.PI);
  return (
    `Going to the ${key}: ${dist.toFixed(2)} m away, turning to ${heading} degrees. ` +
    'Placeholder gait: a scripted tripod walk with attitude feedback, not a trained controller. ' +
    'It can still tip over on the way, which is why the trained walk is next.'
  );
}
