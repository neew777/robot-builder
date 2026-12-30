# Robot builder — state and next steps

## TURNING IS PARKED. Read this before touching it again.
**Turning needs a wider stance or a different body. No controller fixed it across three days of attempts.**
Measured, five trials at the best-known configuration: it lands within 10 deg of the bearing two times in
three, at 37 to 50 deg of body lean, and it falls roughly two times in five. The mechanism is proven (the
pattern steps, the body follows, the tripod tracks the pattern within 5 deg); the machine cannot stay level
while it rotates on three feet. The stance is 612 mm across at 0.6 scale and the support triangle is too
narrow for the yaw momentum. Do not spend another day on gains, deadbands, rate loops or brakes - all four
were tried and are recorded below.

**What is live and good (commit e098b67, 1,760,483 bytes, sha 1e77b1db…):** the 0.6-scale hexapod stands
(mass 2.83 kg = 0.6^3 of full size, stance 612 mm, body 130 mm, 2.8 deg tilt over 12 s), walks to the table
at **45 mm/s net**, arrives and stops, and holds its heading to **3 deg**. Rotation is OFF in the shipped
build, so none of the turning work is in what the user sees.

**Three things this week got wrong and corrected, so they do not come back:**
1. **Speed.** Two averages over windows that included standing still said 5 mm/s. The honest number is
   45 mm/s net. Rule: net displacement over elapsed simulated time, never summed per-frame movement
   (that read 79 mm/s of pure jitter).
2. **"Translates without turning".** It does not. It walks along its own forward axis and only changes
   direction by turning; the table and corner walks looked like omni-translation because the panel path
   commands a heading and the body nudges 3-5 deg. Directly set targets do not steer it at all (two
   opposite commands gave the same trace to the centimetre) because the walk assist is a debug drag that
   is off by default.
3. **The build lying.** The repo-root `index.html` had been overwritten with the built app, so every build
   re-inlined its own output ("5 modules transformed") and the sha never moved. A real build transforms
   **658 modules**. `npm run build:checked` now fails a fake build (source sentinels) as well as a drifted
   one (sha against `ARTIFACT-LAST-DEPLOYED.txt`).

**Best-known turning configuration, for whoever picks it up after a geometry change:** tripod gait with
**staggered lift** (front_l, then mid_r, then rear_l, each with a third of the swing window), `?rbpull=1.8`,
`?rblevel=8`, step cap 10 deg, rate loop on. Table: tilt 37-50, two of three within 10 deg, ~2 falls in 5.

## READ THIS FIRST — end of day, Dec 28. PARKED. Nothing deployed since b291e14.

**What is live.** Commit b291e14, index.html **1,757,666 bytes**, sha256 `6777457e…52b58f`.
The tree's `index.html` and `dist-single/index.html` are byte-identical to the live file — checked
by sha256 against a fresh curl of the Pages URL at 19:47, not by eye.

**What the source in this tree is, and what it is worth.** It is tonight's world-heading
experiment. It is not what is live, and no part of it is an improvement yet.
- Real and worth keeping: the pattern heading is now an absolute **world** heading that steps
  toward the target. It used to be stored in the body frame, so the reference frame rotated
  underneath the controller and the body could never pass about 12 deg per cycle. Fixed and
  measured: open loop, +20 deg/cycle forced, body yaw 0 -> 40.5 deg in 12 s, still climbing at
  the end (3.4 deg/s). The old version capped at 12.4 deg and stalled.
- The remaining fault: the body follows only **44%** of the commanded pattern step — about
  8.8 deg of body yaw per cycle against 20 commanded. The swing foot lands where the pattern
  says it is now, not where the body will be, so half of every step's rotation is thrown away.
- Regression: the corner trip at this state is **worse** than b291e14. 32.4 simulated seconds,
  closest approach 142.8 cm, never arrived, 0 recoveries, 0 re-plans, peak tilt 42.8 deg, and the
  position walks away from the target (147 cm at t=4 s to 215 cm at t=29 s). Judge nothing in
  the current tree as an improvement.
- Gate 1 (turn 90 deg, hold within 5 deg for 10 s) does not pass either: at 3.4 deg/s a 90 deg
  turn is 26 s, and no run held inside 5 deg afterwards.
- **The deployed source could not be restored.** This tree has never been in git — only the
  built single file was ever versioned, and the build carries no sourcemap. So the artifact is
  restored byte-for-byte but the source is the experiment. If a change has to be measured from a
  known-good base, start from tonight's source, revert the steering, rebuild, and re-measure;
  do not assume the tree equals the deployed source.
- A copy of tonight's source, scripts and notes is at `/workspace/wip-20261228-worldheading/`.

**The honest summary of the day.** In an open room the robot goes where it is told and stops —
that is what shipped. With anything in the way it does not, and turning is why. The width is
still the user's call: at 971 mm it does not fit between the furniture in his own room, and no
amount of steering fixes that.

**Do not deploy** until both gates pass at full size and main says so.


## Dec 29 morning — the build was lying, and the scale is real
**Root cause of the identical-bytes puzzle: `index.html` at the repo root was the BUILT app, not the
Vite entry.** When the tree was "restored to the live state" on Dec 28 night, the built single file was
copied over the entry HTML, so every build since then re-inlined the old bundle ("5 modules
transformed"). The entry was rebuilt from `dist/index.html` (the older non-single build keeps the
original head). A real build transforms **658 modules**. `grep -c "Hexapod H6Z"` in the bundle is the
cheap proof that src reaches the output: a deliberate string edit must show up, or the build is fake.

**Scale at 0.6, measured from the running app** (`scripts/w73.mjs`, `w77.mjs`, physics toggle = the
label "Rigid-body physics", then read `window.__rbDebug`):
| | 1.0 | 0.6 |
|---|---|---|
| total mass | 13.12 kg | 2.83 kg (exactly 0.6^3) |
| widest foot-to-foot | 1012 mm | 612 mm |
| fore-aft span | 972 mm | 584 mm |
| body height | 218 mm | 130 mm |
| stand max tilt | 1.4 deg | 2.8 deg |
| body bob | 1 mm | 1 mm |
| stand drift, ~12 sim s | 37 mm in 4.4 s | 117 mm in 11.9 s |

**The fix that made 0.6 stand:** `kd` was a constant 1.1, so at 0.6 the joints were heavily
over-damped (damping ratio goes as kd/(iAxis*omega)). With `kd = 1.1 * ROBOT_SCALE^4.5` the 0.6 robot
went from 7.5 deg of settled tilt and a 83 mm body (should be 131) to 1.3 deg and 130 mm. **Keep this.**

**Walking at 0.6 still fails:** "go to the table" at 0.6 walked away from the target (31.5 cm closest,
then 54, then 81 cm), peak tilt 37.6 deg, never arrived. That is the world-heading steering fault, not
the scale.

Candidate artifact built at 0.6: `/workspace/candidate-0.6-8f725f4.html`, sha256 8f725f4a… — NOT
deployed. Live is still b291e14.





## Test hooks (NOT user features - do not add these to the panel)
- `?rbrot=1` on the URL turns stance rotation ON. Default (no flag) is OFF, which is what is deployed.
- `world.setTarget({x, y})` from `window.__rbDebug.world` places a target directly, bypassing the
  instruction parser. The robot starts at the room centre facing +X, so `{x:1.1,y:0}` is dead ahead
  and `{x:0,y:1.1}` is a 90 deg turn. Used by `scripts/w81.mjs` (drift) and `scripts/w82.mjs` (turn).





















## Dec 30 - yaw-rate brake: did not hold up across five trials
A pure damping term on the planted legs: `brake = clamp(-0.5 * yawRate, +-9 deg)` added to the planted
legs' rotational offset, zero when the body is not rotating, inert unless a turn is commanded
(`?rbbrake=` sets the gain). Tripod turning with staggered lift, pull 1.8, clamp 8, cap 10 deg, bearing -39.

Five trials: final yaw **-78.8, -39.1, -109, -134, -109**; falls **2 of 5** (peak tilt 104 and 180);
peak tilt in the three that stayed up: 46, 48, 50.

So: one trial of five landed on the bearing (-39.1 against -39, which is the brake doing exactly what it
was built for), and the other four overshot by 40 to 95 deg, two of them falling. The brake helps the
case where the body is coasting slowly past the target and does not hold when the body is turning fast.

**Turning status: not shippable.** Best configuration remains tripod + staggered lift + pull 1.8 +
clamp 8, which lands within 10 deg two times in three at 37-50 deg of lean with occasional falls.

## Dec 30 - staggered lift inside the tripod: better, still not passing
The tripod's lift is now staggered: front_l leaves first, then mid_r, then rear_l, each with its own third
of the swing window, landing in the same order. No three hips lift together, which was the 2-left-1-right
roll imbalance from the first night.

Three trials (pull 1.8, clamp 8, cap 10 deg, target bearing -39):
| trial | peak tilt | fell | final yaw | pattern |
|---|---|---|---|---|
| 1 | 50 | no | -113.6 | -36.2 |
| 2 | 40 | no | -30.0 | -65.7 |
| 3 | 37 | no | -29.0 | -42.3 |

**Improved:** tilt 37-50 against 48-53 before the stagger, no falls in three, and two of three land within
10 deg of the bearing (-30 and -29 against -39). The pattern itself now often stops near the bearing
(-36.2, -42.3) where it used to run to -94/-120, so the rate loop is working once the lift is staggered.
**Still failing:** the 15 deg tilt gate (37-50), the 5 deg yaw gate (9-10 deg in the good trials), and one
trial in three still runs away to -113 while its pattern sat at -36. That last one is the body rotating on
past a pattern that has already stopped - the same overshoot as before, in the body rather than the
command.

## Dec 30 - tripod overshoot: the arithmetic was not the cause
Hypothesis checked: in tripod mode the pattern advances at each half cycle, so the rate per second doubles
and a loop tuned for the wave gait would sail past. Halved the per-step amount accordingly.
Result (pull 1.8, clamp 8, cap 10 deg, target bearing -39): pattern -55.5 then -100 (against -94 and -120
before, so the halving did slow it), but the BODY went to -115.2 (fell, peak tilt 180) and -118.1 (no
fall, peak 48). **The body overshoots the pattern by 18 to 60 deg.** So the overshoot is in the body, not
in the step rate. Reverted to the full period; the note in the code records why.

Tilt across all tripod trials: 50, 53, 48 with no fall, 180 in the one fall. Nowhere near the 15 gate.

## Dec 30 - TRIPOD TURNING built (turn only; straight walk untouched)
When a turn is commanded (`targetHeading` set and the error is outside the deadband) the gait switches to
alternating tripods: group A = front_l, mid_r, rear_l swings while B supports, then B swings while A
supports, and the pattern heading advances at each half-cycle instead of each full cycle. The wave gait is
untouched for straight walking, and with `ROTATION_OFF` (the shipped default) tripod mode never runs.

Two trials at pull 1.8 / leveller clamp 8 / step cap 10 deg:
- peak tilt 53, no fall, final yaw **-49** against a pattern of -119.9 (target bearing -39)
- peak tilt 50, no fall, final yaw **-89.5** against a pattern of -94 (target -39)

**What improved:** the body now TRACKS the pattern - -89.5 against -94 is within 5 deg, where the wave
gait lagged 20-70 deg behind. That is the tripod doing what it was supposed to do.
**What did not:** peak tilt is still 50-53 deg (gate is 10), and the pattern itself runs past the target
(-94 and -120 against a -39 bearing), so the final heading overshoots by 10 to 50 deg.

## Dec 30 - "translate without turning" does not exist in this build (CORRECTION)
The same trace came back for every variation tried: commanded +X, commanded -X, empty room, and with the
"Debug: drag the body forward" checkbox on - body position every 5 s: (0,0) (1,5) (-2,10) (-1,15) (-2,21)
(-3,27) cm, yaw change 0, peak tilt 3.

So the robot walks along its own forward axis (+Y in world at the start pose) and **the only way it
changes direction is by turning**. A directly set target does not steer it, and the "Debug: drag the body
forward" toggle is a debug drag, off by default, not the walk.

**That corrects the earlier claim that it "translates without turning".** The table and corner walks
looked like it because the panel path commands a heading and the robot turns a little as it walks - 3 to
5 deg of measured yaw change - which is enough for a target that is roughly ahead.

Net speed in this configuration (direct target, no heading command): 27 cm in 25 s = **1.1 cm/s**. The
panel path, which turns toward its target, netted **45 mm/s**. Speed rule for NOTES: net displacement
over elapsed simulated time, never summed per-frame movement (that read 79 mm/s of pure jitter).

**Consequence: the four-direction sweep cannot pass, and navigation-without-turning cannot ship today.**
Turning is on the critical path after all, because walking direction comes from the body's heading.

## Dec 30 - `?rbclear=1` built; and the direct-target path only ever walks +Y
`?rbclear=1` (room.ts) drops the table and the crate at module init, so a commanded axis is a straight
leg. It works (the sim differs run to run from the furnished room), and it revealed a harder bug:

| commanded | body trace (x, y) in cm every 5 s | net |
|---|---|---|
| +X (bearing 0) | (0,0) (1,5) (-2,10) (-1,15) (-2,21) (-3,27) | 27 cm at bearing ~97 |
| -X (bearing 180) | (0,0) (1,5) (-2,10) (-2,15) (-2,21) (-3,27) | 27 cm at bearing ~97 |

The two traces are the same to the centimetre: **a directly set target's X component is ignored - the
robot walks along +Y whatever it is told.** The panel instruction path is not affected (it walks to the
table and to the corner correctly), so the fault is in the direct-target path: the walk assist is
steering on something other than the target bearing (most likely the body's own forward axis).

**Also: my "speed over walking frames" metric counts jitter.** It summed per-frame body movement and
reported 79-80 mm/s while the net travel was 27 cm in 25 s = 1.1 cm/s. The honest net figure from the
panel-path run (w93) was 45 mm/s. Measure NET displacement over time, not summed frame movement.

**Sweep status: still 1 of 20.** It cannot run until a direct target actually steers the robot.

## Dec 30 - four-direction sweep: stopped at 1 of 20 trials, blocked by the room
Corrected speed measurement (only frames where the body actually moved): **79 mm/s while walking**, and
**199 cm of path** in 25 simulated seconds - but the net displacement was 27 cm and none of it along the
commanded +X axis. The robot is orbiting: the route bends around the furniture and it walks a long path
that returns near where it started.

Attempted fix: click the panel's remove buttons for the table and crate before the trial. It made no
difference at all - the numbers came back identical to the digit - so either the click did not land or
the world was rebuilt with the furniture. Needs a proper hook (`?rbclear=1` building an empty room)
rather than clicking the UI.

**Sweep status: 1 of 20 trials.** It cannot be run as specified until a commanded axis is a straight leg,
which needs the clear-room hook.

## Dec 30 - AXIS TEST: no swap. The sideways motion is the route, and the speed is the real problem
Direct targets, rotation off, 25 simulated seconds, robot starting at the room centre facing +X (yaw 1 deg):
| commanded | actual bearing of travel | distance along the axis | drift off it |
|---|---|---|---|
| +X (bearing 0) | **97 deg** | -3 cm | 27 cm |
| +Y (bearing 90) | **97 deg** | 27 cm | 3 cm (12% drift) |
| -X (bearing 180) | **97 deg** | 3 cm | 27 cm |

The +Y command is followed correctly (97 against 90 commanded, 12% drift). The +X and -X commands both
produce travel at 97 deg, and the debug state showed a **6-waypoint route** for those, against 4 for the
panel table instruction. So the robot is not walking at right angles to its command: it is following the
first leg of a planned route that bends around the furniture, and at 5 mm/s it only covers 27 cm in 25
simulated seconds - it never gets past the first waypoint.

**There is no axis swap.** The real blockers are (1) speed: about 5 mm/s, so every route leg takes
minutes, and (2) the test window is too short to see a planned route complete.

## Dec 30 - diagnostic: the two paths look identical and behave differently
Added `world.debugState()` (route length, routeIndex, gait push flag, gait enabled, steerTarget,
targetHeading, halted, stuck) and `scripts/w92.mjs` compares the panel path with a direct setTarget.

- before any command: route 0, push false, gaitEnabled false, no target
- after the panel instruction "go to the table": route 4, routeIndex 1, push **false**, gaitEnabled true,
  steerTarget (0.26, 0.17), targetHeading 25.1
- after resetRun + setTarget(0.6, 0.5): route 6, routeIndex 1, push **false**, gaitEnabled true,
  steerTarget (0.6, 0.5), targetHeading 63.8

So the state the controller sees is the same shape on both paths, push is off in both, and yet the direct
path still does not walk toward the commanded axis: told to go to bearing 0 deg (1 m along +X) it moved
27 cm at **bearing 97 deg** in 25 simulated seconds and did not translate along the axis at all.

That is the next thing to chase: either the walk assist is driven by something the React panel path does
every frame (a re-render that re-plans), or the world (x, y) axes the target uses are not the axes the
gait translates along. The second is cheap to test: command a target 1 m along +Y and see whether the
robot moves along +X, which would mean the two axes are swapped.

## Dec 30 - does it translate without turning? YES, on the shipped path
`scripts/w91.mjs` measures the body displacement along the commanded bearing, the drift off it, the
heading change, peak tilt and falls over 25 simulated seconds.

- "go to the table" (shipped path, rotation OFF): **arrived**, 11 cm of travel, **yaw changed 3 deg**,
  peak tilt 2 deg, no fall.
- "go to the corner" (1.6 m away, rotation OFF): 13 cm of travel in 25 s (slow - 5 mm/s), **yaw changed
  3 deg**, peak tilt 2 deg, no fall.
- "go to the corner" with rotation ON: 9 cm in 25 s, yaw 5 deg, tilt 6 deg.

So the robot already walks toward an off-axis target while holding its heading to within a few degrees.
Navigation does not need the turn.

**Blocker for the four-direction sweep:** `world.setTarget()` alone does NOT drive locomotion - with it
the body moved -3 cm in 25 s and drifted 27 cm sideways. The panel instruction path is what makes it
walk (it sets React `worldTarget`, which enables the push/walk assist). So a four-direction test needs a
`walkTo(x, y)` hook that goes through the same path as the panel, or the room furniture has to be moved
to aim the existing chips. Next step is that hook.

## Dec 30 - pull gain and leveller clamp swept (test knobs: `?rbpull=` `?rblevel=`)
One build carries both knobs so a config is a URL, not a rebuild. All trials: MAX_STEP 10 deg, one page
reload each, only trials where the pattern moved count. Corner bearing is -39 deg.

| pull gain | leveller clamp | trials | falls | peak tilt | final yaw vs -39 bearing |
|---|---|---|---|---|---|
| 1.0 | 3 deg | 4 | 0 | 52, 27, 49, 40 | -26.9, -45.7, -15.3, -31.6 (lags) |
| 1.8 | 3 deg | 2 | 1 | 43, 179 | -35.5, -165.2 |
| 1.8 | 8 deg | 4 | 0 | 39, 35, 43, 44 | -50.7, -54.9, -119.3, -116.3 |
| 1.8 | 10 deg | 2 | 2 | 87, 64 | +92.9, -2.8 |

**Read:** the pull gain closes the undershoot (yaw reaches and passes the bearing) but at clamp 3 it falls
sometimes; the leveller clamp at 8 deg is the best combination so far, **4 of 4 without a fall**; at 10 deg
it falls every time, so 10 is worse and is not the setting. Peak tilt never gets under 35 deg anywhere -
the 10 deg gate is not close - and the final yaw is not repeatable: -50, -55, -119, -116 for the same
command and the same config.

**Defaults are unchanged** (pull 1, clamp 3, MAX_STEP 10). Nothing shipped; live is still e098b67.

## Dec 30 - yaw RATE loop replaces the step schedule
`gaitTargets` now runs a rate loop instead of a step schedule: it reads the measured body yaw and a
low-passed yaw rate (0.9/0.1 per control step), computes `desiredRate = clamp(2.0 * headingError,
+-0.35 rad/s)`, and steps the pattern by `clamp(1.0 * (desiredRate - yawRate) * periodSec, +-MAX_STEP)`.
When the body is already turning fast enough the command falls to nothing, and it is inert when no turn
is commanded (targetHeading null) and inside the deadband at rest.

**Four valid trials at MAX_STEP 10 deg** (one page reload per trial, `scripts/w90.mjs`, only trials where
the pattern actually moved):
| trial | peak tilt | fell | final yaw | pattern | target bearing |
|---|---|---|---|---|---|
| 1 | 52 | no | -26.9 | -50 | -39 |
| 2 | 27 | no | -45.7 | -62 | -39 |
| 3 | 49 | no | -15.3 | -70 | -39 |
| 4 | 40 | no | -31.6 | -50 | -39 |

**No falls in four trials** (the old schedule fell once in two at 20 deg and ran away at 3 deg). The
runaway is gone: the body no longer overshoots the target by 40+ deg. But it now LAGS - the pattern runs
ahead to -50/-70 while the body reaches -15 to -46 - and peak tilt is still 27-52 deg against a 10 deg
gate. Three of four trials end short of the -39 deg bearing.

**Walk gate on the shipped path (rotation off) with the rate loop in the tree: 14.0 cm, 0 bumps, 0
recoveries, arrived.** The loop is inert when not turning, as required.

## Dec 30 - turning sweep, PARTIAL (rig is not deterministic; numbers are counts)
Harness: `scripts/w89.mjs <stepDeg> <trials>`, one trial = resetRun, settle to clock 5, panel instruction
"go to the corner", sample 16 simulated s, record peak tilt, whether tilt exceeded 60 (fall), final yaw
and final pattern heading.

**Harness bug found and it matters:** a SECOND trial in the same browser session silently gets no
instruction (pattern heading stays 0, so the robot never turns). Every such trial would have counted as a
survival if it were scored on "did it fall". Only trials with pattern != 0 are valid. Fix before the full
sweep: reload the page per trial (page.goto), or find why the panel ignores the second instruction.

Valid trials so far (one or two per size, NOT five):
| step deg/cycle | completed without fall | peak tilt | final yaw vs pattern |
|---|---|---|---|
| 20 | 0 of 1 | 108 (fell) | +101 vs -87 |
| 12 | 1 of 1 | 56 | -58.5 vs -62.5 |
| 8 | 1 of 1 | 38 | -35.8 vs -48 |
| 5 | 2 of 2 | 41, 38 | -47.1, -70.8 vs -35 |
| 3 | 2 of 2 | 27, 28 | -57.4, -57.9 vs -21 |

Reading it honestly: nothing has fallen at 12 or below in these few trials, 20 fell once, and the peak
tilt is still 27-56 deg everywhere - far from the 10 deg gate. At 3 and 5 deg per cycle the body turns
much MORE than the pattern asks (-57 against -21), so that is drift, not tracking. **The sweep is not
finished: five trials per size is the requirement and this is two at most.**

## Dec 30 - the reset exists; the non-determinism is NOT the start state
Built `world.resetRun()`: every body back to its captured initial transform, velocities and forces
zeroed, and clock, accumulator, gait phase, pattern heading, target heading, planted headings, swing
flags, route, recovery counters and load counters all cleared (`scripts/w88.mjs` uses it).

**It does not make runs repeatable.** Two runs, each: resetRun(), settle to the same simulated clock
(t0 = 9.03 in both), same instruction "go to the corner", sampled at fixed simulated checkpoints:
- trial 1 yaw: -9.0, -11.6, -16.2, -28.1, -41.1, -41.5, -43.5, -41.5, -44.0, -42.5, -47.6, -50.6, -106.2
- trial 2 yaw: -9.9, -19.1, -33.1, -34.9, -35.4, -38.8, -37.1, -38.0, -36.0, -36.7, -36.4, -37.1, -38.5

Same start clock, same command, different trajectories. So the physics is NOT deterministic even from a
restored pose. What the reset does NOT restore: the cannon constraint solver's internal state (hinge
equation multipliers and the contact cache are rebuilt from positions, but the first solve after a reset
still sees whatever the previous run left in `world.contacts` and the constraint equations). That is the
next thing to probe: `world.contacts.length = 0` and recreating the constraints on reset, or stepping the
world once with the servos disabled after a reset to settle the solver.

The physics loop itself is fixed-step (FIXED = 1/480, accumulator, gait phase from `clock`) and the frame
delta is clamped to 0.05 s in the Viewport, so frame rate changes how much simulated time passes per
frame but not the size of a step.

## Dec 30 - level-body controller added; it stops the fall but not the lean
The leveller reads the horizontal part of the body's up vector (the lean) once per gait call and, for
each PLANTED leg only, adds a hip correction proportional to how far that leg sits in the lean direction,
clamped to 3 deg (`LEVEL_GAIN = 2.2`, `LEVEL_CLAMP = 3 deg`). It never touches the pattern heading, so it
is independent of the turn schedule.

Measured (five-run rule not yet met - only two runs so far, each one `scripts/w85.mjs` "go to the corner"):
- gain 2.2, clamp 3 deg, run A: tilt 18-27 for the first 10 sim s, then 3, 3, 4, 5, 8, 6, 7, 2, 19, 4 -
  the leveller clearly works once the body has settled; early turn still leans.
- gain 4.0, clamp 4 deg (one run): worse - peak tilt 35, yaw jumped to -98. Reverted.
- five-run attempt, gain 2.2: RUN 1 peak tilt 50, no fall, final yaw 2.7 against pattern -40.6;
  RUN 2 peak tilt 35, no fall, final yaw -17.3 against pattern -31.2.

So: no falls in the two runs with the leveller (versus a fall in one of two without it), but the tilt
gate of under 10 deg is nowhere near met (35-50 peaks), and the yaw tracking varies wildly between runs
(2.7 vs -17.3 against a -31 to -40 pattern). **Run-to-run variance is the dominant problem now** - it is
not possible to tune against numbers that move that much between identical runs.

## Dec 30 morning - torque is not the wall; the turn sits on a stability edge
**Torque fractions (share of servo steps at the joint limit, `w.loadStats()`, `scripts/w86.mjs`):**
standing 7,145/31,086 = **23.0%**; walking 14,458/47,214 = **30.6%**; commanded turn 16,703/53,514 =
**31.2%**. The earlier "peak 1.00 everywhere" was a one-frame artefact: the machine has ~70% of its
torque budget in reserve, and walking vs turning differ by half a percent. So torque is NOT the wall and
a turn does not need a gait with fewer feet down for strength reasons.

**Pull release widened from 3 deg to 9 deg** (DEADBAND). Full tilt series, once per sim second, with
pattern heading and yaw (`scripts/w85.mjs`, "go to the corner"):
tilt 2, 15, 18, 25, 22, 24, 29, 20, 30, 42, 40, 24, 21, 22, 17, 18, 15, 8, 6, 9, 11, 8, 7, 7, 9.
Pattern -10, -20, -30, -40, -46.8, -51.8, -57.9. Yaw -7, -16, -26, -25, -25, -36, -30, -35, -38, -41,
-38, -40, -45, -51, -46, -51, -58, -58, -61, -65, -74, -77, -75, -73.

So: the tilt is a SLOW mode - 15-30 deg through the turn, peaking at 42 deg around t=11.8, then decaying
to single digits by t=20. It is not a step change. **But the fall is not reproducible:** the run before
this one, same build and same instruction, went over at t=20 (tilt 177 deg, robot on its side). One run
recovers, one falls. The turn is sitting on a stability edge, not failing deterministically.

**Yaw overshoots the pattern even with the wider deadband:** yaw -73 deg against a pattern of -58.

## Dec 29 - deadband attempt: settles, then TIPS OVER. Turning gate fails. PARKED.
Two changes: the pattern stops stepping within 3 deg of the target, and the pull on planted feet decays
linearly to zero over that same 3 deg band, so the body is not towed as it arrives.

Result (`scripts/w85.mjs`, "go to the corner", yaw/pattern/tilt/position per sim second):
- The pattern now stops cleanly: -38.6, -43.8, -46.7, -49.5, -52.1.
- The body settles near it: yaw -46.8, -48.0, -47.9, -49.0, -49.3, -52.7, -55.2 over 7 sim s - a spread of
  8.4 deg, so it does not hold inside 5 deg, but the wild hunting is gone.
- **Then it falls over.** At t=17.6 the tilt jumps from 0 to 33 deg and the yaw runs away to -172 deg with
  the tilt at 40 deg: the body tips and spins on the ground. Position stops advancing.

So the gate fails twice over: no 10 s hold inside 5 deg, and the robot falls. Two attempts spent
(proportional step, then deadband), so this is parked per instruction. Rotation stays OFF by default;
nothing is deployed.

**Next ideas, in order of how much I believe them:** (1) the fall may be a stride/rotation interaction
under load - the same build walks fine with rotation off, so it is the rotational offset that tips it;
(2) the 5 deg hold needs the pull to stop EARLIER than 3 deg (try 8-10 deg), trading settle time for
less tow; (3) if the body's yaw has momentum the planted feet cannot arrest, a gait with fewer feet down
during a turn is the structural answer, not more tuning.

## Dec 29 - proportional step: the pattern settles, the BODY overshoots it
Pattern heading step is now `0.5 * error` capped at MAX_STEP (was the full error capped at MAX_STEP).
Two caps tried, yaw and pattern logged per simulated second (`scripts/w85.mjs`, instruction "go to the
corner"):

- cap 20 deg: pattern -20, -35.8, -43.8, -46.3, -45.6 (settles nicely); body yaw -20, -26, -30, -18,
  -31, -47, -52, -50, -86, -50, -124, then wraps to +118. The body swings and spins past the pattern.
- cap 10 deg: pattern -10, -20, -30, -40, -49, -55 (slower, still converging); body yaw -8, -19, -28,
  -30, -32, -41, -38, -40, -42, -48, -65, -104, -94. The body ends up ~40 deg PAST the pattern.

**So the gate does not pass:** the body does not hold within 5 deg of the target, it overshoots by
30-40 deg and keeps drifting. The pattern heading tracks the command correctly; the body does not track
the pattern. Nothing was deployed; rotation stays OFF by default, which is what is live.

Next idea, not yet tried: the pull continues while the pattern is already at the target, because every
planted foot keeps aiming at the pattern angle. Once the pattern is within a degree or two of the
target, damp the rotational offset by the remaining error so the body can settle instead of being
dragged past.

## Dec 29 - TURNING WORKS when a heading is actually commanded
Re-ran with the panel instruction (the path that really sets `targetHeading`), logging pattern heading,
body yaw and peak servo load together (`scripts/w84.mjs`):

| commanded | pattern heading | body yaw | peak servo load |
|---|---|---|---|
| nothing (settled 9 sim s) | 0 | 0 | **1.00** |
| walk to the table | 0 | ~0 | **1.00** |
| "go to the corner" | -20, -40, -58, -64 | 0 -> -21.5 in ~1 s, then -46, -50, -42, -43 | **1.00** |

So: **20 deg of yaw in 10 s passes easily** - the body yaw tracks the pattern step almost 1:1 (pattern
-20 gave yaw -21.5 within one simulated second). The earlier "2.8 deg in 37.5 s" was a test with no turn
command in it. Turning is a tuning job now, not a design question: the yaw overshoots and oscillates
after each step (-50.6 then -41.9), which is the next thing to settle.

**Peak servo load reads 1.00 in every condition, including standing still after a 9 s settle.** Either
the servos really do spend their whole budget standing, or the readout is catching the clamp on the
gravity feedforward every frame. Worth one check: log the *fraction of frames* at the limit, not the
peak - a peak of 1.00 every frame means something different from one frame in a hundred.

## Dec 29 - TURNING: the test never ran the code. Everything measured about turning is void.
Instrumented the debug handle (`w.patternHeading()`, `w.torquePeak()`, `w.resetTorquePeak()`) and
logged the pattern heading next to the body yaw during the 90 deg turn test (`scripts/w83.mjs`):
**pattern heading = 0.0 for the whole run**, yaw 0-0.7 deg, so the gait was never given a heading to
step toward. The identical-to-the-decimal yaw numbers across two different builds were the tell: the
changed code never executed. `targetHeading` is only assigned inside a conditional block in the steering
section (around line 946); with `setTarget()` alone that block does not run, so the pattern never steps.
**Therefore: the 2.8 deg in 37.5 s result says nothing about whether this machine can turn.** Start
tomorrow by making the turn test actually command a heading (use the panel instruction path, which does
set it - "go to the table" reports "turning to 32 degrees" - or fix the setTarget path).

**Second finding, independent of turning:** `w.torquePeak()` reads **1.00 constantly** - the servos are
at their torque limit even while standing and walking, not just when turning. The machine has no torque
headroom, which matters for any turn design: if a yaw pull needs more than the limit, it will not happen
however the targets are placed.

**Walk gate after the pattern-heading change (rotation off = shipped path): 15.2 cm, 0 bumps,
0 recoveries, arrived.** The walk did not regress.

## Dec 29 midday - drift fixed, turning still does not work
**Drift, rotation ON, dead ahead, 6.4 sim s:** front left foot angle around the body 73.3 -> 72.6 deg,
drift **-0.7 deg**. Control with rotation OFF: 72.6 -> 73.1, drift **+0.5 deg**. Both under a degree, so
the 17 deg uncommanded rotation is fixed by the split (the rotational offset no longer reads the body's
heading). Reach stayed 0.301-0.305 m against a 0.291 m rest radius.

**90 deg turn: FAILS.** `setTarget({0, 1.1})`, sampled for 37.5 sim s: body yaw 0 -> **2.8 deg** (about
0.07 deg/s), while the body translated sideways toward the target (y 0.08 -> 0.43 m). So the robot crabs
along the target bearing instead of yawing. Hypothesis, not yet tested: the pattern rotation is applied
as a knee/hip offset that adds to the stride, so it pushes the body diagonally rather than rotating it
against six planted feet.

**Table walk gate on this build (rotation ON): 15.0 and 14.0 cm**, 0 bumps, 0 recoveries, arrived both
times. Rotation no longer breaks the walk.

## Dec 29 late morning - the split that fixed rotation (NOT deployed yet)
**The bug:** holding each planted foot at an absolute world angle (`plantedAt` minus the body's
heading) made the leg reach 0.339 m against a 0.291 m rest radius, and the robot walked backwards.
Measured one leg (front_l) over 7 sim s: body-frame fore-aft offset 0.086 -> 0.173 m and never
returned. A stretching leg, not a stepping one.

**The split (in `gaitTargets`):** the rotational offset is now `patternHeading - plantedAt[leg]` - it
depends only on the PATTERN heading and never on the body's own heading, so an uncommanded body yaw
cannot feed back into the feet. The fore-aft advance stays the stride term in the body frame. One can
move without the other.

**Results with rotation ON after the split (same build, `?rbrot=1`):**
- Reach, front_l, 7.5 sim s: min 0.288, max 0.324 (the peak is mid-swing, foot 42 mm up), **ends at
  0.289 m** - back at its 0.291 rest radius, no permanent stretch. Before the split it ended at 0.339.
- Table walk gate, two runs: **15.0 cm and 14.0 cm**, 0 bumps, 0 recoveries, arrived both times.
  Rotation-off baseline on the same build: 15.1 and 15.8 cm (deployed build: 15.2). So the run-to-run
  spread is about 1 cm and the 14.0 is inside it, but it is outside the 15-16 cm band main named.
- Drift with zero turn command: NOT YET MEASURED cleanly. The table walk needs a 32 deg turn, so the
  trace mixes commanded rotation with drift. Needs a target dead ahead.

**Still to do:** the drift test with a straight-ahead target, then the 90 deg turn, then deploy.

## DEPLOYED Dec 29, ~11:10 - 0.6, turning off
Live: commit e098b67, index.html **1,760,483 bytes**, sha256 `1e77b1db5c41...` (Pages polled until the
byte count matched). What is in it:
- **ROBOT_SCALE = 0.6**: mass 2.83 kg (exactly 0.6^3 of 13.12), widest stance 612 mm (0.60x of 1012),
  fore-aft span 584 mm, body height 130 mm (0.60x of 218), stand max tilt 2.8 deg over 11.9 sim s.
- **kd scales as k^4.5** (`kd: 1.1 * Math.pow(ROBOT_SCALE, 4.5)`). Without it a 0.6 robot settles at
  7.5 deg of tilt with the body at 83 mm instead of 131. Damping has to scale with the scale or a small
  robot squats; same breath as the stiffness rule (omega / sqrt(k)).
- **Stance rotation OFF** (`ROTATION_OFF = true` in `gaitTargets`): the walk is the deployed wave gait.
  Turning is a separate job now. With rotation ON the 0.6 robot walked AWAY from the table; with it off
  it walks to the table.
- **STANDOFF = LEG_RADIUS + 0.22** (was 0.12). At 0.6 the old standoff put the approach point close
  enough that the robot bumped the table instead of arriving.

**Gate results at 0.6 (measured, scripts/w71.mjs, w64.mjs, w78.mjs):**
1. "Go to the table", no crate: **PASSES**. "Arrived at the target.", closest 15.2 cm, no bumps, no
   recoveries, body 141 mm up, tilt 2 deg, path 583 mm.
2. Crate in the path: no result within a 105 s run. Still open.
3. 90 deg turn: **cannot pass** - the rotation actuator is off, so the robot has no way to turn. Expected.

**Measurement trap to remember:** the clearance test must use a LONG leg ("go to the corner"). Pointing
it at a nearby target made it arrive, halt, and the halt disables the gait - which reads as 0 mm of foot
lift and looks exactly like a lost lift. That mistake cost an hour and produced a retracted claim.

## Dec 29, after the clearance measurement — next steps, in order
**Measured (scripts/w78.mjs, peak foot height minus resting height over ~6 sim s of walking):**
0.6 -> front_l 25 mm, mid_l 39, rear_l 82, front_r 23, mid_r 41, rear_r 32 (feet rest at 10 mm).
1.0 -> 0-1 mm on every foot (feet rest at 17 mm). **At full size the feet never leave the floor.**
So the clearance-too-small-at-0.6 hypothesis is FALSIFIED: 0.6 lifts plenty and still walks backwards.

**CORRECTION, same morning: "the live site is a shuffle" was WRONG and is retracted.** Measured with the
same script against the actual deployed artifact (served from /tmp/rbC, sha 6777457e…): peak foot
heights 33-60 mm (feet rest at 17 mm), i.e. 16-43 mm of real lift. The deployed build steps properly.
The 0-1 mm figure was measured on the CURRENT TREE at scale 1.0, which is not the deployed build: it
carries the world-heading steering and the footfall placement. So either the tree lost the lift, or the
tree's robot had halted (halted disables the gait, so no lift at all) — those two must be separated
before any claim is made. Next measurement: walk a long leg ("go to the corner") at 1.0 on the current
tree, log gait enabled/halted alongside the clearance numbers.

**Main's rule (keep): clearance is a physical distance, not a joint angle.** Hip degrees give 0 mm at
1.0 and up to 82 mm at 0.6, because whether the lift gets through depends on the servo beating the
body's weight. Implement H in millimetres and solve the hip angle each swing; report H at 0.6 and its
degree equivalent.

**But the first blocker is torque, not the units.** A 5.5 deg hip command lifts nothing at 1.0. Order:
1. Add a lift feedforward: during swing, add hip torque for the leg's own weight (subtree mass about
   the hip axis, same helper the gravity feedforward uses) so the commanded angle actually produces
   the commanded height. Measure clearance at 1.0 again; it must be tens of mm, not 1.
2. Then convert the lift to H millimetres (`H / (mmPerDeg * ROBOT_SCALE)` degrees, mmPerDeg ~= 6.7 at
   design scale, verify against the measured 1.0 numbers before trusting it).
3. Then re-run at 0.6: (1) go to the table, (2) crate in the path, (3) 90 deg turn. Ship 0.6 + fixed
   steering in one deploy only when (1) passes.
4. The 1.0 stall at 17 cm is NOT the arrival radius: the note stays "On my way to the table" and the
   feet never lift. Do not widen the radius.

**Placement status:** planted feet now hold their world position (absolute `plantedAt` heading) instead
of the body frame. Body yaw per cycle on the 20 deg open-loop test: 8.8 deg -> 11.5 deg (44% -> 58% of
the pattern step). Better, not yet "roughly the step".

## Tomorrow, in this order (main's instruction, Dec 28 night)
1. **Prove the artifact before trusting any number from it.** The 0.6 build came out at
   1,758,378 bytes, sha `e843812c…0f5fc2` — *identical* to the 1.0 build made 90 s earlier, which is
   impossible if the constant reached the bundle. Clear the caches (`rm -rf dist-single
   node_modules/.vite node_modules/.cache`), rebuild, and grep the bundle for the scale constant.
   No test result counts until the artifact is proven to contain what it should.
2. **Fix the rest-pose check** (`scripts/w72.mjs`, it errored on `d.project.links`). Stance width and
   body height are the two numbers that show the scale took effect, and main wants them from the
   running app, not from the source.
3. **The footfall placement.** The swing foot should land where the body will be, not where the
   pattern says it is now. That is the day's real job. Turning and the crate wait for it.

Status of the 0.6 decision: the user handed the choice to main, who chose **0.6, keep the
proportions, no hip tuck, no bigger room**. The arrival test at 0.6 failed tonight (bumped the
table, 21 cm closest, ended 36 cm away, never arrived) — but see item 1: the build under test may
have been stale, so that failure is not yet a verdict on the scale.
 The fix that comes next is
the footfall placement: the swing foot should land where the body will be, not where the pattern
says it is now. That is a day's work, not a tweak, and it waits on the width decision.


Live: https://neew777.github.io/robot-builder/ (single self-contained index.html, GitHub Pages)
Deployed in an earlier run: commit 64d685e, index.html **1,746,711 bytes**, sha256 0f1ae40e…94ca.
Pages verified by polling the URL until the byte count matched.

## Deploy rule (do not use the upload widget)
1. Mint a classic PAT: open `https://github.com/settings/tokens/new?scopes=repo&description=<name>`
   in the cloud browser. The `scopes=repo` query pre-checks the repo box: **do not click it**,
   a click turns it off and the push fails with 403 "Permission ... denied".
   Click "Generate token" (scroll it into view, then click-at its CSS centre, ~(401,581)).
2. `cd /tmp && rm -rf rbN && git clone -q https://x-access-token:<TOKEN>@github.com/neew777/robot-builder.git rbN`
3. `cp /workspace/robot-builder/dist-single/index.html rbN/index.html`
4. `cd rbN && git -c user.email=agent@instinct.local -c user.name="Robot Builder agent" commit -qam "<msg>" && git push -q origin main`
   (Never `git remote set-url` in the workspace box: the runtime blocks remote changes.)
5. Poll `curl -sL https://neew777.github.io/robot-builder/ | wc -c` until it equals the local size (30-90 s).

Build: `VITE_BRAIN_PROXY=1 SINGLE_FILE=1 npx vite build` in `/workspace/robot-builder` -> `dist-single/index.html`.
Grep the build for `functions/v1` before deploying (brain proxy must be baked in).

## World phase — what works now (measured on the live build)
- Room: 3.2 x 2.6 m floor, four walls, table and crate as static CANNON boxes (`ROOM` in `src/lib/physics.ts`).
- Walking: tripod gait servos on real hinges, plus a **locomotion servo** that drives the body
  (force, gain k=400, target 0.34 m/s capped). Measured on the live site in phone Chrome: 5.8 cm/s
  average along the path, 13.5 cm/s peak, 20-22 fps. Before the servo it was 1.2 cm/s.
  HONEST LIMIT: body travel comes from the controller, not from leg torque alone. The exported MJCF
  keeps the torque walk. Say this in the UI and the report.
- Bump and recover: `beginContact` on room bodies -> back off along the contact normal for 1.6 s,
  then resume. Panel says "Bumped into the table - backing off, then carrying on."
- Arrival: stops within 0.16 m and the panel says "Arrived at the target."
- Full-screen room view: Pose tab -> "Watch full screen". Hides the sheet and nav, one-line bar with
  cm/s, path, fps, the note, and chips. Camera pulls back to 3.3 m and lifts in that mode.
- Targets are approach points outside the furniture (`src/lib/worldSpots.ts`), not furniture centres.

## Next, in the parent's order
1. Camera and lighting in room mode: the robot reads small and its dark body blends into the dark
   floor. Needs a brighter key light or a lighter body material, and a slightly closer default framing.
2. Route planning: grid over the floor with table and crate as blocked cells, shortest path (A*),
   follow waypoints, and the panel says in words when the route bends around something.
3. Brain tab taking a typed instruction, Arabic ("روح للترابيزة") or English, instead of fixed chips.
4. World-phase PDF (company style, phone-readable), with the measured numbers and the servo disclosure.

## Other standing facts
- Demo robot is the hexapod (concept 6). Body generator is parametric, not an AI sculptor; say so.
- Supabase project ref `vvalcsltjdorurabznbc`; edge functions `brain` (Groq gpt-oss-120b, fallbacks
  openrouter -> pollinations) and `clips`. Never touch the fashion-store project.
- Physics step is 1/240 with up to 24 substeps per frame; at ~21 fps that keeps sim time with wall time.

## Camera fix (this run, live in c5de5a7)
The follow camera lerped its target at 0.06/frame, so the target lagged the body and the distance
clamp (measured from that lagged target) left the lens inside the robot: legs at point-blank with a
gap to the hip disc, body out of frame. Now the follow lerp is 0.25 and the clamp is measured from
the robot itself (`minDist * 0.85`). Verified by screenshot in the panel view.

## Planner (src/lib/path.ts) - test GREEN, NOT wired in
`node --experimental-strip-types scripts/pathtest.mjs` -> 4/4 pass, no waypoint inside furniture.
`bends` now means the straight line crossed a footprint (tied to `around`), not "the grid path is
longer". Two fixes that got it green: nearestFree scans the whole grid for the closest free cell
instead of a ring search, and the reconstruction no longer returns a truncated path.
Known room-design limit: the table's inflated footprint reaches the east and north walls, so there
is no corridor between the table and those walls. A goal inside the table snaps to the nearest
standable cell, which can be on the far side of the room.
Wiring plan: setTarget -> planRoute(start=rootPose, goal) -> store the points, follow one at a time
(advance within 0.12 m), panel sentence from `route.around` ("going around the table").

### Older note (superseded): test FAILING
`node --experimental-strip-types scripts/pathtest.mjs` runs four cases.
Currently 2 of 4 pass; the two that fail both ask for a goal that sits inside the table footprint.
Symptoms: the snapped goal cell comes back far from the requested goal (route ends at 0.50,0.20 for
a goal at 1.30,1.00), and `bends` reports false. Suspect `nearestFree` ring search and the
reconstruction loop, plus the final `goalIsFree` snap. Fix the planner and make the test pass
BEFORE wiring it into `setTarget` in physics.ts.

## Editable room (live, commit 7086f68)
`src/lib/room.ts` holds the room as data (floor, walls, furniture). The store owns it:
`room`, `setRoom`, `nudgeRoomItem(name, dx, dy)`, `resizeRoomItem(name, delta)`, `removeRoomItem`,
`addRoomItem('wall'|'object')`. Physics builds from it (`createPhysicsWorld(project, room)`) and
rebuilds when it changes, so editing restarts the robot in the middle of the room.
The Pose tab has the editor: one row per wall/object with arrows, +/- size and delete, plus
"add wall" / "add box". New items land off-centre so they do not appear on top of the robot.
Destinations are computed from the room (`approachPoint` in `worldSpots.ts`): stand outside the
item on the side facing the middle of the room, so moving the table moves its destination too.
Lighting: brighter ambient, key light from above, cool fill, point light in the middle.
Camera: the follow rig stops pulling once the person drags the camera; picking a destination
hands it back to the robot.

## Open: legs still read detached on the live site
The locomotion servo applies force to every link, and at k=400 the hinge constraints could not
hold the legs on their hips: white leg capsules visibly float away from the body. Softening the
servo to k=160 and raising solver iterations to 30 fixed it in one local frame (screenshot
w12-room2) but the live site still shows gaps (w13-live-room). The walk is a placeholder that is
being replaced by a trained controller, so the next step is replacement, not more tuning here.

## The walk falls over (measured, this run)
Fixed step is already in place: substep 1/240 s, accumulator from the frame delta capped at 0.25 s,
max 24 substeps per frame; at 21 fps that is ~11.5 substeps per frame, so step size is the same on
my machine and on the phone. Not the cause.

Tested with a runtime switch on the locomotion servo gain:
- gain 160 (live): 9.4 cm/s peak, 659 mm walked, robot on its side after ~7 s.
- gain 0 (no servo, pure torque walk): 3.3 cm/s, 282 mm walked, also on its side.
So the gait does not hold roll and pitch. A roll/pitch leveller was tried and did not hold it either;
it was reverted. What looked like "legs detached from the body" is a robot lying on its side.
Decision pending from main: leave it, label it as a placeholder gait, or turn the walk off until the
trained controller lands. Do not spend more time tuning the servo.

## Walk: what was measured (run of 7:14, live commit 8a852b1)
Standing, gait off: body 250-266 mm up, tilt flat. Standing is stable.
Walking, gait on: tilt climbs from the ~90 deg standing baseline to 145-148 deg and it rolls over.
Not the cause (each tested): commanded speed (10 cm/s still tips), servo gain (160/80/40/20 all tip),
yaw torque cap (6 vs 1.5, no difference), timestep (already fixed at 1/240 with an accumulator).
Attitude feedback into the knee targets is now in and does help sometimes (one run recovered 148 -> 98),
but not reliably. Next: support-polygon analysis with the real centre of mass, lower the body, widen
the stance. If the geometry cannot hold, that is a body-generator fix, not a controller.
Cleanup owed: window.__rbServo / __rbYaw / __rbLevel test hooks are still in src/lib/physics.ts.

## Geometry measurement (run of 7:19, live commit fcc7f73)
Open the app with `?rbdebug=1` and `window.__rbDebug.world` is exposed; scripts/w20.mjs measures it.
Numbers: mass 13.12 kg, CoM in body coords (0.022, 0.000, 0.216) m, body top 0.398 m standing.
Standing: 6 feet down, CoM 129 mm inside the support hexagon. Stable.
Walking: margin goes negative at ~5.6 s (-32 mm), then -120, -430, -500 mm; stance drops to 3 then 2
feet. The body outruns its own feet; the CoM leaves the polygon while 4-5 feet are still planted.
Knee crouch bias from -1.4 to +0.9 rad does not change body height at all (0.398 m in every case), so
the standing height comes from the leg geometry at zero angles. The hip axis is fore/aft, so there is
no abduction joint to widen the stance. Widening or lowering needs a body-generator change.
Next: planner wiring + Brain tab instruction. The walk waits for the trained controller.

## Planner wired + Brain tab instruction (live commit fc47142)
Planner: `setTarget` runs `planRoute(rootPose, target, roomObstacles(room))`; the follower advances a
waypoint when within 0.15 m and arrival is measured against the real target. `world.routeInfo()`
returns {points, index, around}; the Viewport writes the bend sentence ("Going around the box 1:
6 waypoints to the target"). Verified live.
Brain tab: `src/lib/instruction.ts` parses place words (table/ترابيزة/طاولة/طربيزة, crate/box/صندوق/
كرتون, corner/ركن, home/البيت) plus movement verbs (روح/اذهب/امشي/تحرك, go/walk/move) and replies in
the language asked. No network or model needed; anything else still goes to askBrain. Verified live
in both languages.
Next: stride-derived body speed (stop commanding velocity; body speed = stride distance / cycle time)
so the gait is self-limiting. Then, if it walks, the body-generator change (lower body, splayed legs).

## Hypothesis: gait-derived body speed (tested, failed, reverted)
Implemented measured step length (per-leg fore-aft excursion in the body frame over one cycle) and
drove the body at step/period. Result: 2.6 cm/s (down from 6-7) and tilt still reached 141-143 deg,
i.e. still on its side. Tilt is already 124 deg at 0.7 s having walked 56 mm, so the roll comes from
the gait, not from the body outrunning the feet. Reverted; live = fc47142, 1,754,936 bytes, tree matches.

## Next: change the BODY (not the controller)
The hexapod is not code-generated: its links/joints come from templates in the store and are saved
with the project. So the change is to the model plus the template:
1. Add an abduction joint per leg (roll about the fore-aft axis, +/-20 deg) before the existing pitch.
2. Lower the body plate on the hip mast so the CoM drops below 216 mm.
3. Regenerate the demo robot from the new template, with a migration path for the saved project.
4. Re-run scripts/w20.mjs and report the margin at rest and through a cycle.
Then the trained controller on that body.

## Gait symmetry check (run of 1:50, live commit 0bec9d7)
Phase offsets: front_l 0, rear_r 1/6, mid_l 2/6, front_r 3/6, rear_l 4/6, mid_r 5/6; duty 0.2 so one
leg swings and five stay planted. Every left leg is exactly half a cycle from its right partner.
Foot placement in the body frame, standing: front_l (0.223,+0.476) vs front_r (0.224,-0.476);
mid_l (0.235,+0.470) vs mid_r (0.236,-0.470); rear_l (0.247,+0.461) vs rear_r (0.247,-0.461).
Mirrored to ~1 mm; CoM y = 0.000. Gait is symmetric, so the body is the problem.

## Tilt readout was wrong and is fixed
This model's local +Z runs front-to-back and its up axis is local -X. Tilt is now measured from -X
against world Z. Standing reads ~0; the walk climbs 0 -> 89 deg in 10 s (659 mm at 7-9 cm/s). Earlier
"tilt 145" reports meant ~55 deg of roll, not fully on its side. Use the corrected numbers.

## Body rebuild attempt (run of 3:16) - FAILED, reverted
Attempt 1 (all at once): BODY_Z 280->235, HIP_Y 130->175, knee 58->70, ankle -33->-40, foot -25->-30,
plus an abduction joint per hip on a new hipbase link. Result: physics exploded, bodyZ 0.56->2.6 m,
stance 1/6.
Attempt 2 (abduction only, original geometry): mass 13.12->13.72 kg as expected, but CoM y = -0.618 m
and bodyZ 1.8 m. The inserted hip-base link is misplaced, not just badly tuned.
Reverted both. Stand verified back to: mass 13.12, CoM (0.021, 0.000, 0.216), stance 6/6, margin
0.130 m, body top 0.398 m. Live unchanged at 0bec9d7, tree byte-identical to live.

### How to do it next time
1. Mast height first, alone. Find the leg's real vertical reach empirically: spawn high, let it settle,
   read the settled body height (w20 prints bodyZ). Set BODY_Z to that value.
2. The coxa frame already carries a 45 mm offset and a rotation; a new link at the hip origin does not
   inherit it. Either make the abduction the coxa's own axis, or put the coxa's visual offset on the
   hip-base link.
3. Widening the hips needs the knee angle opened to match, or the feet land inboard of the hip line.

## Body: lower mast + splay (LIVE, commit 5ec8fb4, model version 3)
Settle test for height: bend the legs, spawn at 400 mm, let it drop, read the settled body height (325).
That is the leg's real reach, so BODY_Z = 325 with knee 70 / ankle -40 / foot -30.
- body top 398 -> 325 mm; CoM 216 -> 179 mm; standing margin 130 -> 126 mm; 6/6 feet.
Splay: hip joint origin rpy [14*sign, 0, 0] (rotation about the fore-aft axis). Geometry, NOT an
actuated abduction joint - say so. Gives body top 304, CoM 137, standing margin 140 mm, 6/6 feet.
Walking on live with both: tilt 46 deg at 2.5 s, 77 at 6.5 s, 430 mm at 7 cm/s. Still rolls over.
DEMO_MODEL_VERSION = 3 and store.ts replaces an older saved draft, so the new body reaches browsers
that had the old one.

## Still open
An actuated abduction joint per leg. Inserting a hip-base link at the hip origin breaks the model
(CoM jumps sideways) because the coxa frame carries a 45 mm offset and a rotation; the abduction has
to be built on the coxa's own frame or the hip-base must carry that offset.

## Abduction joint attempt 2 (run of 3:22) - FAILED the zero-angle test, reverted
Built as: hip-base link at the hip, abduction revolute (axis [1,0,0], +-20 deg) body->hipBase, coxa's
45 mm offset and -90 deg rotation moved from coxa.visualOrigin onto the hip joint origin.
- With the abduction joint live: model explodes (mass 14.02, bodyZ 1.5-1.8, stance 1/6).
- With the abduction joint fixed (frame test only): stands 6/6 but body top 530 mm (should be 304),
  CoM 296 mm (should be 137), margin 47 mm (should be 140). Zero angle does not reproduce the chain.
Cause: coxa's offset is a VISUAL offset (moves the drawn body and its collision box), not kinematic.
Moving it into the joint origin lengthened the real chain by ~226 mm.
Reverted; stand verified at 13.12 kg, CoM (0.010,-0.001,0.137), 6/6, margin 140 mm, body top 304 mm.
Build byte-identical to live (1,754,981).

### Next attempt
Keep coxa.visualOrigin exactly as it is. Give the hip-base link its own copy of the same visual
offset instead of taking it from the coxa, so the coxa frame and geometry are untouched and the two
hinge pivots end up 45 mm apart. Zero-angle test must reproduce 304 / 137 / 140 before any angle sweep.

## Leg axes rebuilt to abduction / pitch / pitch (LOCAL ONLY, not deployed)
hip axis [1,0,0], origin rpy [0,0,0], limits +-49.4 deg; knee axis [0,1,0]; ankle axis [0,1,0].
Splay removed from the hip origin. Verified zero pose: mass 13.12, CoM (0.010,0.000,0.136), 6/6 feet,
margin 0.139 m, body top 0.305 m.
Rest pose is all zeros - the 70 / -40 are joint ORIGIN rotations (geometry), not joint angles.
Measured with hips at +0.4 rad vs -0.4 rad: CoM shifts 9.4 mm sideways; feet swing 0.379-0.536 m from
the centre line (158 mm range); one side's feet lift 277 mm. Mass shift comes from the feet moving,
not from the legs' mass.
The gait still has the old yaw/roll/roll targets and is wrong for these axes. Not deployed.

## Support polygons + hip authority (measured, new axes, kinematic, real CoM)
Zero pose: mass 13.12 kg, CoM (0.0104, 0.000, 0.174) m. Feet x = +-0.15/0, y = +-0.485, z = 0.1224
(the zero pose floats 122 mm; physics drops it before standing).
Single-foot lift margins (5-foot polygon): front 63.9 mm, mid 139.6 mm, rear 84.4 mm, same both sides.
Tripods (3 feet): A 63.9 mm, B 63.9 mm. All positive -> a static crawl is possible.
Hip authority at +-49.4 deg: all same way shifts CoM 9.2 mm sideways; rolled against each other 0.0 mm
lateral but raises CoM to 220.7 mm (splay). So the hips give no real lateral authority; static crawl
does not need it because the CoM is already inside every polygon by >=63.9 mm.

## Alternating tripod gait (LOCAL, not deployed, does not pass)
Gait: A = front_l/mid_r/rear_l swings while B supports, then swap; duty 50%. Ankle carries fore-aft,
knee lifts, hip roll held at 0. Spawn now on the floor (build shifts all bodies down by the kinematic
foot clearance, which was 122 mm).
Measured: 1.01 m at 7.3 cm/s, max tilt 117.6 deg, final stance 1 of 6, lowest foot +16.6 mm (no
penetration). Only distance and no-penetration pass.
Failure pattern: tilt climbs monotonically while tripod A swings (11.5 -> 32.7 in 1.1 s) and partly
recovers while B swings (32.7 -> 24.4).
Cause, measured at mid-A: the three A legs lift 75, 88 and 220 mm with the same commanded angle,
because knee lift and ankle carry are both pitch about [0,1,0] and the vertical effect differs per
mounting. Unequal lift -> reaction roll.
A per-leg 2x2 Jacobian solve was tried (foot path in metres -> knee/ankle angles) and made it worse
(feet to 353 mm, over in 3 s); reverted. Gains may need measuring at the operating angles, not at 2 deg.

## Kinematic probe: the model is symmetric (run of 3:29)
Gait off, one joint at +20 deg from zero, foot z rise in mm. All six legs identical:
base 122.4 mm; knee +20 -> +6.5 mm; ankle +20 -> +8.1 mm.
So the model is kinematically symmetric and the tripod is NOT phase-staggered.
The 75 / 88 / 220 mm foot heights seen during the walk were the body's roll lifting the far-side legs,
not unequal joint lift. Earlier diagnosis was wrong.
Also: lift authority is tiny (6.5 mm per 20 deg knee), so at 45 deg lift the feet barely clear the floor.
Next suspect (untested): the locomotion servo pushing all links while three feet are planted -> roll
moment. Test by running the walk with the body push off (step in place) and watching tilt.

## Joint authority, measured (front_l, +20 deg from zero, mm)
Zero pose foot: x 150.0, y 485.4, z 122.4
knee +20: x 41.0 (dx -109.0), z 128.9 (dz +6.5)  -> horizontal mover, positive = backwards
ankle +20: x 97.0 (dx -53.0), z 130.5 (dz +8.1) -> horizontal mover
hip +20:   y 533.3 (dy +47.9), z 256.1 (dz +133.7), dx 0 -> the ONLY lifting joint
Design: hip roll lifts and places; knee+ankle carry fore-aft; body push off until feet clear.
Trap: hip axis is the same on both sides, so a tripod spanning both sides needs opposite hip signs
per side to lift all three of its legs.

## Stage one: walk in place (LOCAL, fails)
Gait: hip roll lifts (8 deg, sign measured per leg from hipZ), knee carries the stride (11 deg, sign
from kneeX), ankle 0, body push OFF (GaitSettings.push, toggle in the Pose panel).
Clearance at mid-swing (mm): front_l 87, mid_l 267, rear_l 501, front_r 6, mid_r 231, rear_r 374.
Max tilt 103.2 deg (target 5), final stance 2/6, min foot z +17 mm (no penetration).
Cause: tripod A is 2 left + 1 right legs; the hip is the lifter, so lifting A applies a net roll
torque (two left hips vs one right). The lifter's reaction is big because the hip has the authority.
Next idea to discuss: counter-roll during swing, or a lift order that balances sides (wave gait),
or attitude feedback driving the hip lift itself rather than the knee.

## Wave gait (LOCAL, fails like the tripod)
One leg at a time in order front_l, mid_r, rear_l, front_r, mid_l, rear_r; duty 1/6; hip lift 5 deg
(~33 mm); knee stride 60 mm; ankle flat; push off.
Clearance per leg (mm): front_l 104, mid_l 273, rear_l 426, front_r 114, mid_r 304, rear_r 413.
Max tilt 97.7 deg, final stance 1/6, min foot z +19 mm.
A single-leg lift rolls the body too, so the gait is not the counter. Next: support hips must push
back actively (or ankles), i.e. an active stabiliser on the planted tripod.
Observation: tilt exceeds 5 deg within the first two cycles in every build tonight, so the body is
marginal from the first step, not accumulating error.

## DIAGNOSIS: the simulation itself is unstable (run of 3:32)
Stand test, gait off, push off, zero angles, nothing commanding:
t=0 tilt 0.16 6/6 body 0.145 | t=1 0.07 6/6 0.145 | t=5 34.23 6/6 0.234 | t=10 41.43 2/6 0.249
t=20 132.1 4/6 0.259 feet 400-578 mm | t=30 86.59 2/6 0.247
So the body blows up with no command at all. Every gait result tonight was measured on a broken sim.
Settings: dt 1/240, 24 substep cap, 30 solver iterations, tolerance 1e-7, contact stiffness 1e7,
relaxation 3, friction 0.7, restitution 0, 33 bodies, 32 joints, mass 13.12 kg, allowSleep false.
Servo: ankle kp 11.94, kd 0.28, maxTorque 252 (rated effort 14); knee maxTorque 324 (rated 18).
The x18 torque multiplier is mine (added earlier to beat foot friction). kd is ~3% of critical.
With gait off every joint is driven to zero by that kp/kd pair every substep, so "standing" is 18 stiff
underdamped holds fighting 6 contacts.
Next (pending approval): torque ceiling back to rated effort, kd near critical, re-run the 30 s stand.

## Solver fixed - stand is stable (LOCAL, not deployed)
Torque ceiling back to rated effort (hip 12, knee 18, ankle 14; the 18x multiplier deleted).
Contact stiffness 1e7 -> 1e6, relaxation 3 -> 4 (default material AND ground/body pair).
Timestep 1/240 -> 1/480, substep cap 24 -> 40 (world dt now 0.00208).
30 s stand test, gait off: tilt 0.22 / 0.03 / 1.89 / 1.28 / 0.41 / 0.23 at 0,1,5,10,20,30 s;
stance 6/6 at every sample; feet all at the same height (20 mm then 17 mm); body 0.145 -> 0.247 -> 0.232.
Before: 34 / 41 / 132 deg and feet 400-578 mm up. The explosion is gone.
Not a full pass: tilt exceeded 1 deg at 5 s and 10 s, body height wanders ~20 mm.
Next: settle 2 s before measuring; then rebuild the WAVE gait (not the tripod) on this solver.

## Run: stand servo investigation (kd test -> feedforward) - NOT DEPLOYED

Order of experiments, all measured with scripts/w39 (marks 2/3/5/10/20/32 s),
w41 (25 Hz series for 12 s), w42 (per-joint errors), w44 (tilt split roll/pitch).

1. kd 3.5*iAxis*omega (0.28 for the hips) -> kd 1.1: no change. Marks spread
   34 mm -> 29 mm, tilt the same. Damping was never the lever.
2. w41 high rate showed the "wander" is not chatter: bodyZ rose 145 -> 255 mm
   over six seconds then sagged back. 0.1 Hz limit cycle.
3. Cause: the integral term integrated unconditionally up to 0.45 rad-s, so the
   servo wound up for ~5 s, lifted the body, then unwound. Replaced with
   conditional integration (skip while the motor is saturated) + clamp 0.06.
   Result: height constant at 144.9 mm - but that was the body squatting 80 mm
   because the hips were holding a 14 degree abduction error.
4. Servo stiffness omega 150 -> 400 (kp 6.6 -> 46.8 on the hips): hip error
   14 -> 1.4 degrees, ankle 4.5. Height 233-236 mm. Tilt got WORSE (3.4 deg)
   because the integral wound up asymmetrically (+0.06 / -0.042 on the hips).
5. Removed the integral entirely: height 167-174 mm (body 60 mm low) - the P
   term alone cannot carry the load.
6. Added gravity feedforward (per joint: weight of every body below it, taken
   about the joint axis) and then the ground reaction (total weight / planted
   feet, applied at each planted foot below the joint). Body back to 233-236 mm
   and joint errors 1-2 degrees. THIS IS THE CURRENT STATE.
7. Tried a velocity servo (kd = kp/30, omega 1500): fell over, 20 deg tilt and
   4/6 feet by t=20 s. Reverted.
8. Tried a knee-target pitch trim (front/rear bias, gain 0.06): no material
   change (1.5-3.1 vs 1.3-3.6). Reverted; code removed.

Current numbers (gait off, 2 s settle, 32 s):
  tilt 1.30 / 2.66 / 1.86 / 2.03 / 2.60 / 3.59 at 2,3,5,10,20,32 s
  stance 6/6 at every sample
  bodyZ 0.235 / 0.236 / 0.235 / 0.234 / 0.234 / 0.234 (2 mm)
  12 s series: bodyZ spread 3.7 mm, but body creeps 30 mm in x and 60 mm in y
  tilt split at t=8 s: pitch -2.26, roll -0.37 -> the tilt is pitch, not roll
  kinematic zero pose: all six feet exactly 122.4 mm (coplanar), so the model
  is symmetric and the pitch is not a foot-height mismatch.

Still short of the parent's bar: tilt must be under 1 degree (now 1.3-3.6),
height constant to a millimetre (now 2-4 mm), and the creep is unexplained.

Next ideas, in order:
  a. Find the pitch source: dump the six ankle/knee errors against body pitch
     (front ankles go +4.5/+2.6 and rear -3.0/-4.3 while pitching -2.26, so the
     ankles are absorbing the pitch, not causing it). Check the ankle joint's
     world axis against the foot's pitch axis: ankle origin rpy -40, foot -30,
     so 10 degrees may be built in and the servo is fighting it.
  b. The creep: 5 mm/s sideways with all feet planted. Check for a residual
     horizontal force from the hinge constraint correction, and whether the
     route/steer block is active (it should be inert with gait off).
  c. Only when tilt < 1 and height is flat: build the wave gait to the
     stage-one spec and report the six clearance numbers and the tilt maximum.

## Run: stage one wave gait - measured, NOT DEPLOYED

Three bugs found on the way, all fixed:
1. The ground test for the servo feedforward used height (`z <= 0.03`). The foot's
   centre rests at 17 mm, so a foot in mid air counted as planted and the
   reaction term pushed the swinging leg back down. Now it reads the solver's
   contact list (`world.contacts` against the ground body).
2. The body push read its heading from the quaternion's euler yaw, which is
   meaningless for this body (local +Z is forward, local X is up). It pushed
   sideways: 474 mm of y drift against 2 mm of x. Now it takes the world
   direction of local +Z. Forward now, but see below.
3. The 5 degree hip lift did not lift the foot. The hip is the only joint with
   vertical authority (6.2 mm of foot rise per degree) and its motion drags the
   foot 3.5 mm outwards per degree, so at 5 degrees it had to drag the foot 17 mm
   against 15 N of friction. At hip stiffness omega 400 the hip reached 3.2 of 5
   degrees and the foot rose 3 mm. At omega 900 (kp 235) it reaches 5.4 degrees
   and the foot rises 17-32 mm. Knees and ankles stay at omega 400.
   The hip joint effort is still 12 N.m; raising it to 30 changed nothing and
   was reverted.

STAGE ONE, push off, 20 s, current build:
  clearance mm  front_l 32.0  mid_l 25.9  rear_l 17.7  front_r 24.3  mid_r 23.6  rear_r 16.8
  tilt max      5.95 deg
  feet          never fewer than 5 down (one leg in the air at a time, as specced)
  body height   227.3 - 236.7 mm
  travel        413 mm forward, 39 mm sideways, in 20 s (21 mm/s)
  foot z        16.6 - 49.4 mm, resting height 16.6-17, so no penetration

STAGE TWO, push on: falls over. Tilt max 76.6 deg, one foot down at worst, 324 mm
sideways and 54 mm backward. The push is a velocity servo at k=160 on every body
targeting 0.1 m/s and it fights the gait, which already carries the body 21 mm/s
on its own. Do not ship the push as it stands; either drop it (the gait walks) or
retune it well below the gait's own speed.

Gait settings now live in the store and drive the gait: period 2600 ms, stride
11 deg (about 60 mm each way), lift 5 deg. The sliders used to move nothing.
Panel label is now "Walk: wave gait".

## Run: push off by default, per-leg lift, speed sweep, DEPLOYED

Deployed commit b291e14, index.html 1,757,666 bytes, live byte count matches.

Push is off by default and the panel calls it "Debug: drag the body forward (not
the walk)". The cycle slider now runs 800-3000 ms (the default 2600 was outside
the old 2000 max). Turning the walk on no longer resets stride and lift.

Per-leg lift lives in GaitSettings.liftByLeg and shows in the Pose panel as six
number inputs. Defaults: front 5.5, mid 6, rear 7 degrees.

Clearance after the rear fix (period 2600, all six at least 25 mm):
  front_l 45.9  mid_l 41.3  rear_l 30.0  front_r 58.0  mid_r 32.7  rear_r 25.2

Speed sweep, measured in simulated seconds (the headless box runs the sim at
about 0.4x real time, so wall-clock numbers are wrong; the deployed page runs at
20 fps):
  period 2600 ms: 50 mm/s, tilt max 8.9 (one window 13.5), clearance 25-58
  period 2200 ms: 36 mm/s, tilt max 9.5,  clearance 29-53
  period 1800 ms: 15 mm/s, tilt max 14.8, rear clearance 2.1 and 6.0  FAILS
  period 1500 ms: 27 mm/s, tilt max 15.1, rear clearance 9.3 and 14.0 FAILS
Shortening the period does not make it faster: the swing gets too short for the
hip to drag the foot clear, so the rear legs start dragging. 2600 ms stays.

The tilt during walking is a pitch oscillation of plus or minus 5 to 9 degrees,
not a divergence: over 3 cycles at 2600 ms the body advanced 409 mm with pitch
swinging between -5 and +9.6 and yaw staying inside 3 degrees.

Deployed build on the live page: 20 fps, physics on, walk on, path 435 mm,
body 234 mm up, tilt 2 degrees.

## Run: where the rock comes from (measurement only, LIVE SITE FROZEN at b291e14)

Period 2.6 s, push off, defaults. Pitch at the six step boundaries, five cycles
(script scripts/w55.mjs; boundary = gait phase crossing into the next sixth):

  front_l starts  mean 3.47  (-1.9, 0.4, 0.8, 12.6, 5.4)
  rear_r starts   mean 2.30  ( 1.2, -3.1, -3.3, 12.4, 4.3)
  mid_l starts    mean 2.81  (-0.3, 0.4, -1.4, 3.3, 12.2)
  front_r starts  mean 2.60  (-3.1, -1.0, 1.3, 3.2, 12.5)
  rear_l starts   mean 1.91  (-3.2, -2.4, -3.0, 3.8, 14.3)
  mid_r starts    mean 2.68  (-0.3, 0.8, -1.0, 8.1, 5.8)

Within a cycle the six boundaries sit in a 3-4 degree band with no leg carrying
the high or low value consistently, so the rock is not the lift reaction and not
a fixed stride pattern. Across cycles the mean goes -0.8, -1.6, +3.0, +11.6,
+4.9: a slow attitude wander with a period of several gait cycles. Range over the
run -3.33 to +14.29 degrees.

Next, if asked: find what makes the pitch wander on a multi-cycle timescale. It is
the same slow drift the stand shows (2 degrees nose-down, 60 mm of creep), so
suspect the hips' abduction equilibrium, not the gait timing.

Freeze: live site stays at b291e14 until Mohamed has seen it.

### The rock, written down for the next run

Boundary pitches, degrees, negative is nose down, five cycles:

  front_l starts  3.47   (-1.9, 0.4, 0.8, 12.6, 5.4)
  rear_r starts   2.30   ( 1.2, -3.1, -3.3, 12.4, 4.3)
  mid_l starts    2.81   (-0.3, 0.4, -1.4, 3.3, 12.2)
  front_r starts  2.60   (-3.1, -1.0, 1.3, 3.2, 12.5)
  rear_l starts   1.91   (-3.2, -2.4, -3.0, 3.8, 14.3)
  mid_r starts    2.68   (-0.3, 0.8, -1.0, 8.1, 5.8)

Cycle means: -0.8, -1.6, +3.0, +11.6, +4.9. A 12 degree swing over three cycles.
Range over the run -3.33 to +14.29. Within a cycle the six boundaries sit inside
3-4 degrees with no leg consistently high or low, so this is not the lift reaction
and not the stride pattern.

The stand's 60 mm creep and 2 degrees of nose-down pitch were the same mode. I
treated them as cosmetic when I accepted the stand; they were the fault, and the
walk only made it bigger.

First test for the next run: on the stand with the gait off, log all six hip
abduction angles and the body pitch and roll once a second for 60 s, to see
whether the hips drift together in one direction (a hip equilibrium drift) or
wander against each other (a load-share problem). One sentence, one run, before
any gain is touched.

## Run: typed destination test (measurement only, LIVE FROZEN at b291e14)

Room panel input (#world-instruction -> goTo -> matchSpot) does NOT use the
Arabic parser:
  "go to the table"  -> target 0.40, 0.25, correct.
  "روح للترابيزة"    -> target stays 1.25, -1.00 = the corner. Silent, no error.
Brain panel uses parseInstruction and handles the same Arabic phrase correctly
("ماشي، رايح على الترابيزة ... وهلف حول أي حاجة في السكة").

Trips:
  table from (0,0), target 47 cm away: closest 21 cm to the target point (37 cm
    from the table edge), never under the 16 cm arrival test, bump-recovery at
    t=9 s pushed it back to 29 cm. No fall, tilt max 11.8.
  corner, 1.6 m: walked 0.5 m and stopped with its legs against the table,
    closest 1.14 m. Tilt max 27.8.
  crate 45 cm from the robot between it and the table: bumped at once, 19 cm of
    progress in 11.5 s of sim, recovery on almost the whole time.
  crate on the corner path: route planned around it (8 waypoints, "Going around
    the crate"), robot walked into it at (0.36, 0.02) and sat in recovery.

Cause of the stall: a contact sets a 1.6 s backward push and every fresh contact
re-arms it, so a foot resting against furniture keeps the robot backing off
forever. Geometry underneath: feet 0.97 m apart, so anything within ~0.6 m of the
body centre is under a foot; the table is 0.6 m and the crate 0.3 m.

Order I would fix: (1) room panel to the Arabic parser, (2) recovery limited per
obstacle rather than per contact, (3) route following.

## Run: parser, recovery, route following, stance width (LOCAL ONLY, live frozen)

1. PARSER - fixed. PosePanel now calls parseInstruction, the same parser as the
   Brain panel, and unknown words set no destination and say so:
     "go to the table"  -> Target 0.40, 0.25, English reply
     "روح للترابيزة"    -> Target 0.40, 0.25, Arabic reply (was: silently the corner)
     "make me a sandwich" -> "I did not catch the place..."
     "روح فين؟"          -> "مش فاهم المكان..."
   The note block also had to be fixed: it only rendered when a target existed,
   so the "did not understand" message was invisible. unknownReply() added.

2. RECOVERY - partly fixed. Re-arming is now per obstacle (same name does not
   re-arm until the back-off has ended plus 0.4 s) instead of per contact, but a
   foot that stays against the crate still keeps it in recovery for long
   stretches: rec was 1 for 9 s and more in the last run.

3. ROUTE FOLLOWING - partly fixed, three real bugs gone:
   - heading was read from the quaternion's euler yaw, which is meaningless for
     this body (local +Z is forward, local X is up). Now from the forward axis.
   - the planner treated the robot as a 0.18 m radius (the body). Now 0.5 m (the
     leg span). Same crate detour went from 8 waypoints to 3.
   - turning is now a differential stride (left legs reach further than right)
     plus the yaw torque: yaw went from about 1.5 deg/s to about 2.5-3 deg/s,
     reaching -42 degrees in 24 s of sim where it used to reach -16.
   It still does not finish the detour: 0.4 m of a 1.6 m trip in 30 s of sim,
   clipping the crate and living in recovery.

4. STANCE WIDTH vs HIP ANGLE (kinematic, all six hips mirrored; the lift splays
   the feet OUT, so narrowing means tucking them in):
     tucked  0 deg: 971 mm, 122 mm foot height, -6.17 mm/deg
     tucked  5 deg: 933 mm,  92 mm, -5.84
     tucked 10 deg: 890 mm,  64 mm, -5.46
     tucked 15 deg: 842 mm,  37 mm, -5.03
     tucked 20 deg: 789 mm,  13 mm, -4.57
     tucked 30 deg: 673 mm, -28 mm, -3.55
     tucked 40 deg: 544 mm, -59 mm, -2.42
     tucked 49 deg: 421 mm, -76 mm, -1.34
     splayed 0/5/10/20/30 deg: 971 / 1003 / 1030 / 1067 / 1078 mm, +6.2 to +7.1 mm/deg
   0.6 m stance needs about 35 degrees of tuck: the feet drop about 165 mm (the
   body sits that much lower) and the lift per degree falls from 6.2 to about 3.0.
   The lift itself widens the stance to 1.07 m while it happens.

## Run: turning, outcome-based recovery, the gate (LOCAL ONLY, live frozen)

TURN RATES, period 2.6, asking for a 144 degree turn ("go to the crate"):
  differential stride alone (yaw torque forced to 0 with ?rbdiffonly=1): 4.00 deg/s
  differential + yaw torque: 4.40 deg/s
  The torque is worth a tenth. DROPPED: the walk now turns only by walking.

RECOVERY, now outcome-based: a 1.2 s back-off, then a re-plan from where the
robot actually is; three re-plans without 5 cm of progress and it stops and says
"I am stuck: I have tried N ways round and I am not getting closer", shown in the
HUD. Verified firing at 4, 4 and 7 re-plans in three runs.

GEOMETRY FIXES FOUND ON THE WAY (all real):
  - worldSpots approachPoint stood off 0.35 m from the furniture edge while the
    legs reach 0.485 m: "at the table" was a pose the robot could never hold.
    Now 0.6 m.
  - path.ts ROBOT_RADIUS was 0.18 (the body). Now 0.56 (leg radius + foot +
    margin). At 0.5 the feet still clipped the table edge.
  - arrival was tested against the raw spot, which the planner snaps away from
    furniture, so it hovered 18 cm short for ever. Now tested against the
    planned goal.
  - arriving cleared the steer target but left the gait running, so it walked on
    past the table (60 cm past, nine bumps). Now arrival stops the walk.

GATE RESULT - FAILS.
  crate between the robot and the table at (0.60,0.40), "go to the table":
    closest 18.4 cm (needs 16), 5 recoveries (needs at most 2), 26.8 s of sim
    (under 40), tilt max 9.6, 4 re-plans then "stuck".
  control, no crate: arrives in 1.7 s, 0 recoveries, tilt max 1.5, stops with
  "Arrived", then drifts 10 mm/s while standing (the known stand creep).
  Note the gate is now degenerate: with the 0.6 m standoff the table's standable
  point is (0.19,0.12), 22 cm from home, so there is no room for a crate between.
  The real detour test is the corner, 1.6 m with a crate mid-path: it gets to
  122 cm from the target, 8 recoveries, 7 re-plans, then reports stuck at 29 s.

## Run: whole-robot scale option (LOCAL ONLY, live frozen at b291e14)

Built: src/lib/robotScale.ts holds one constant, ROBOT_SCALE (now 0.6), and
src/lib/scale.ts has scaleProject(project, k) which scales lengths by k, mass by
k^3, inertia by k^5, joint effort by k^4, joint speed by k, prismatic limits and
prismatic pose values by k. demoProject() now returns scaleProject(buildHexapod(),
ROBOT_SCALE) and DEMO_MODEL_VERSION is 4 so an older saved draft is replaced.
The planner clearance and the "stand next to furniture" offset derive from the
same constant (PLANNER_RADIUS 0.329 m, STANDOFF 0.411 m at 0.6).

Measured at 0.6 (kinematic, from the running app):
  links/joints      33 / 32 (unchanged)
  mass              2.834 kg   (13.12 x 0.6^3 = 2.834, cube scaling)
  stance width      583 mm     (was 971)
  stance depth      180 mm     (was 300)
  body              288 x 144 x 144 mm (was 480 x 240 x 240)
  foot height       73 mm      (was 122)
  lift              3.74 mm/deg (was 6.23)
  stride            3.34 mm/deg (was 5.56)
  planner radius    0.329 m    (was 0.56)
  standoff          0.411 m    (was 0.60)

PHYSICS FINDING: the servo stiffness has to scale with 1/sqrt(k). Joint inertia
falls with k^5 but the torque needed only falls with k^4, so at fixed omega the
small robot sags and crawls (6 mm/s, 149 cm short after 33 s). With omega divided
by sqrt(k) it walks at 34 mm/s, the same speed as the full-size robot.

GATE AT 0.6 - FAILS. Corner, 1.6 m, crate mid-path: closest 99 cm, 4 to 13
recoveries across runs, 31 s of sim, tilt max 23-26, ends "stuck". It no longer
starts inside the crate's reach, which is the width fix working.
GATE AT 0.8 - FAILS WORSE: walked the wrong way into the west wall, 285 cm from
the target, 4 re-plans, stuck.
GATE AT 1.0 (earlier run) - FAILS: 122 cm short, 8 recoveries, stuck.

So no scale passes the gate. The common failure is the steering, not the size:
the robot walks, turns, and then wanders off the line, and the heading controller
is unstable at the smaller scale (it turns about ten times faster, and the rate
damping term I added made it worse, not better). Fix steering before judging
scale; then the scale can be judged on clearances, where it does help.

## Run: the steering plant, open loop (LOCAL ONLY, live frozen at b291e14)

GAIN SCALING, written down because it is easy to lose: joint inertia falls with
k^5 while the torque needed to hold a pose falls with k^4, so the servo's target
stiffness (omega squared times inertia) needs omega divided by sqrt(k). Without
it a 0.6-scale robot sags and crawls at 6 mm/s; with it, it walks at 34 mm/s.

Open loop, full size (ROBOT_SCALE = 1.0), period 2.6, constant differential bias
0.5 through world.setTurnBias(), crate out of the way:
  steady yaw rate            3.51 deg/s (mean of the last 3 s of the step)
  rise to 90 percent         0.34 s
  overshoot                  no clean overshoot, but the rate is noisy frame to
                             frame (peaks to 37 deg/s) and the yaw REVERSES with
                             the command still applied: -2 deg at the start,
                             -20.3 at t=6.8 s, back to -14.5 by t=9.5 s
  drift after release        -0.21 deg/s, i.e. none

Closed loop, proportional on the heading error, gain 1.5, saturated at 0.7:
  yaw reaches -22.7 deg at t=8.4 s, then falls back to -9.5 deg and holds there
  with the heading error still at -147 deg. It does not converge.

CONCLUSION: the differential stride is not a clean input. Its authority depends on
where each leg is in its stride, so a constant command produces a rate that
changes sign within the cycle. No heading controller can be tuned against that.

Next actuator to try, in order:
  1. a stance rotation: rotate the whole foot pattern by a small angle every
     cycle, so the body yaws as the feet re-place (this is how a real hexapod
     turns);
  2. place the feet on a rotated tripod and step, i.e. plan the turn as a gait
     phase rather than a stride bias.
Then re-measure the same four open-loop numbers before closing the loop.

## Run: stance rotation as the steering actuator (LOCAL ONLY, live frozen)

Built: the gait keeps a pattern heading. Once per cycle it steps that heading
towards the heading we want by at most 14 degrees, and every foot is placed at
the heading in force when it last planted (hold during stance, carry during the
swing). The command is a target orientation, not a bias. Code: patternHeading,
targetHeading, placedDelta, wasSwinging in physics.ts, plus hipY / restX / restY
on Leg.

OPEN LOOP, full size, period 2.6, forced pattern step of 0.5 x 14 deg per cycle
(2.7 deg/s commanded):
  achieved mean yaw rate   2.0 to 2.3 deg/s, so it tracks the command
  no sign reversal in the mean (the differential reversed; this does not)
  after release            the pattern stops and the body settles within a degree
  the per-frame rate is noisy, but that is the body wobbling as each leg plants,
  not the command.

CLOSED LOOP, proportional on the heading error, stride full:
  converges monotonically at about 3.4 deg/s from 80 degrees of error
  stalls around 35 degrees of error: it walks forward while it turns and drifts
  past the target (distance grew from 26 cm to 80 cm while the heading closed)
  no reversal and no oscillation, where the previous actuator stalled at 147

TRIED AND REVERTED: stride at 15 percent while turning, to turn on the spot. The
yaw swings through 180 degrees and it spins: the foot placement IS the stride, so
with the legs barely stepping the pattern cannot rotate cleanly. turnScale stays 1.

Stance rotation is a clean actuator; the remaining fault is coordination. Next
idea in one sentence: place each foot on the arc around the target point rather
than around the body, so the walk curves into the target instead of past it.

## Run: step size sweep and look-ahead (LOCAL ONLY, NOT DEPLOYED)

Step size sweep, open loop, forced full step per cycle, 9 s each:
  14 deg/cycle: 2.4 deg/s, 49 percent of frames the same sign as the mean
  20 deg/cycle: 3.04 deg/s, 63 percent same sign  <- best, now the default
  26 deg/cycle: -20.15 deg/s mean, peak 931 deg/s, drift -22.7 after release:
                the robot spins and loses the gait at this step
MAX_STEP is now 20 degrees, settable at runtime through world.setMaxStepDeg().

LOOK-AHEAD: implemented as "aim at a point 0.3 m along the line to the waypoint".
That is mathematically identical to aiming at the waypoint, because a point on
the line has the same bearing, so it changes nothing. The real curving-in needs
the foot placement centred on the look-ahead point rather than on the body; that
is not done. The first version of this aimed at the FINAL GOAL instead of the
waypoint and threw the route away, walking the robot straight at the furniture.

GATE, corner with the crate in the path, at 20 deg/cycle: FAILS, and worse than
before the change. The robot turns the wrong way (drifts to +y), tilt reaches 42
degrees, 143 cm short of the target, no recoveries because it never gets near the
crate. Earlier, with a target at -90 degrees, the same controller converged
monotonically from 80 degrees of error to about 35 and stalled there. With the
corner at -39 degrees it turns the other way, so the sign of the loop is not
consistent across targets and that is the next thing to measure: log err, the
pattern heading and the body yaw together for one cycle and check the sign of the
yaw response to a known pattern step.

NOT DEPLOYED. Live stays at b291e14.
