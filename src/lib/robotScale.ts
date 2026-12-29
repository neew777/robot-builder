// One number for the robot's size. Every length in the demo model, the planner
// clearance and the "stand next to the furniture" offset come from here, so the
// robot, the plan and the room agree with each other.
//
// Why it exists: at full size the feet stand 0.97 m apart in a 3.2 x 2.6 m room
// next to a 0.6 m table and a 0.3 m crate. The robot was nearly as wide as the
// furniture it was asked to walk round.

/** Everything in the demo model is built at this fraction of its design size. */
export const ROBOT_SCALE = 0.6;

/** Foot radius from the body centre at design size, metres. */
const DESIGN_LEG_RADIUS = 0.485;

/** How far the feet reach from the body centre, metres. */
export const LEG_RADIUS = DESIGN_LEG_RADIUS * ROBOT_SCALE;

/** Foot box half-size, metres, so the planner clears the foot and not just the leg. */
const FOOT_HALF = 0.03 * ROBOT_SCALE;

/** Planner clearance: the legs, the feet, and a small margin. */
export const PLANNER_RADIUS = LEG_RADIUS + FOOT_HALF + 0.02;

/** Where "at the table" means: far enough out that the feet stay clear of it. */
export const STANDOFF = LEG_RADIUS + 0.22;
