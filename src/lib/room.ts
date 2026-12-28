// The room the robot lives in: floor, walls and furniture, in metres, Z up.
// Data, not geometry: the editor, the physics world and the planner all read
// this list, so moving a wall moves it everywhere.

export type RoomKind = 'floor' | 'wall' | 'object';

export interface RoomObject {
  name: string;
  kind: RoomKind;
  /** Centre, metres, Z up. */
  position: [number, number, number];
  /** Full extents, metres. */
  size: [number, number, number];
  color: string;
}

export const DEFAULT_ROOM: RoomObject[] = [
  { name: 'floor', kind: 'floor', position: [0, 0, -0.01], size: [3.2, 2.6, 0.02], color: '#2a3546' },
  { name: 'wall north', kind: 'wall', position: [0, 1.3, 0.35], size: [3.2, 0.06, 0.7], color: '#46586f' },
  { name: 'wall south', kind: 'wall', position: [0, -1.3, 0.35], size: [3.2, 0.06, 0.7], color: '#46586f' },
  { name: 'wall east', kind: 'wall', position: [1.6, 0, 0.35], size: [0.06, 2.6, 0.7], color: '#46586f' },
  { name: 'wall west', kind: 'wall', position: [-1.6, 0, 0.35], size: [0.06, 2.6, 0.7], color: '#46586f' },
  { name: 'table', kind: 'object', position: [0.95, 0.6, 0.24], size: [0.6, 0.6, 0.48], color: '#9c6b43' },
  { name: 'crate', kind: 'object', position: [-0.95, -0.7, 0.13], size: [0.3, 0.3, 0.26], color: '#6b7a8f' },
];

/** Footprints the planner has to walk around. */
export function roomObstacles(room: RoomObject[]) {
  return room
    .filter((item) => item.kind !== 'floor')
    .map((item) => ({
      x: item.position[0],
      y: item.position[1],
      sx: item.size[0],
      sy: item.size[1],
      name: item.name,
    }));
}

export function nextRoomName(room: RoomObject[], base: string): string {
  let n = 1;
  while (room.some((item) => item.name === `${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}
