import { matchSpot, spotFor, tripNote } from '../lib/worldSpots';
import { useBuilder } from '../store';

/**
 * Full-screen room view: the robot and the floor, with the controls reduced to
 * one line so you can actually watch it walk on a phone.
 */
export function RoomOverlay() {
  const setRoomMode = useBuilder((s) => s.setRoomMode);
  const setPhysics = useBuilder((s) => s.setPhysics);
  const gait = useBuilder((s) => s.gait);
  const setGait = useBuilder((s) => s.setGait);
  const setWorldTarget = useBuilder((s) => s.setWorldTarget);
  const worldNote = useBuilder((s) => s.worldNote);
  const setWorldNote = useBuilder((s) => s.setWorldNote);
  const room = useBuilder((s) => s.room);
  const status = useBuilder((s) => s.physicsStatus);

  const places = [...room.filter((item) => item.kind === 'object').map((item) => item.name), 'corner', 'home'];

  const go = (name: string) => {
    const key = matchSpot(name, room);
    const spot = spotFor(room, key);
    setPhysics(true);
    setGait({ ...gait, enabled: true });
    setWorldTarget(spot);
    setWorldNote(tripNote(key, spot));
  };

  return (
    <div className="room-overlay">
      <p className="room-note">
        {status
          ? `${(status.speed * 100).toFixed(1)} cm/s · ${(status.walked * 1000).toFixed(0)} mm walked · tilt ${status.tilt.toFixed(0)}° · ${status.fps} fps`
          : 'Starting the room...'}
        {worldNote ? ` · ${worldNote}` : ''}
      </p>
      <div className="room-actions">
        {places.map((spot) => (
          <button key={spot} type="button" className="chip" onClick={() => go(spot)}>
            {spot}
          </button>
        ))}
        <button type="button" className="chip" onClick={() => setRoomMode(false)}>
          Done
        </button>
      </div>
    </div>
  );
}
