import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Edges, Grid, OrbitControls } from '@react-three/drei';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { RobotJoint, RobotLink, RobotProject, Vec3 } from '../types';
import { MM } from '../lib/geometry';
import { computeWorld, originMatrix } from '../lib/kinematics';
import { createPhysicsWorld, type GaitSettings, type PhysicsWorld } from '../lib/physics';
import type { RoomObject } from '../lib/room';
import { useBuilder } from '../store';
import { customGeometry } from '../lib/custommesh';

const SELECT = '#22d3ee';

function useFrames(project: RobotProject, angles: Record<string, number>) {
  return useMemo(() => {
    const world = computeWorld(project, angles);
    const jointWorld = new Map<string, THREE.Matrix4>();
    for (const joint of project.joints) {
      const parent = world.get(joint.parentLinkId);
      if (!parent) continue;
      jointWorld.set(joint.id, parent.matrix.clone().multiply(originMatrix(joint.origin)));
    }
    return { world, jointWorld };
  }, [project, angles]);
}

function visualMatrix(link: RobotLink): THREE.Matrix4 {
  return originMatrix(link.visualOrigin);
}

function PartGeometry({ link }: { link: RobotLink }) {
  const custom = useMemo(() => customGeometry(link), [link.custom?.triangles]);
  if (custom) return <primitive object={custom} attach="geometry" />;
  const [sx, sy, sz] = [link.size[0] * MM, link.size[1] * MM, link.size[2] * MM];
  switch (link.shape) {
    case 'box':
      return <boxGeometry args={[Math.max(sx, 0.001), Math.max(sy, 0.001), Math.max(sz, 0.001)]} />;
    case 'cylinder':
      return (
        <cylinderGeometry
          args={[Math.max(sx / 2, 0.0005), Math.max(sx / 2, 0.0005), Math.max(sz, 0.001), 40]}
        />
      );
    case 'sphere':
      return <sphereGeometry args={[Math.max(sx / 2, 0.0005), 32, 24]} />;
    case 'capsule': {
      const r = Math.max(sx / 2, 0.0005);
      const length = Math.max(sz - 2 * r, 0.001);
      return <capsuleGeometry args={[r, length, 12, 24]} />;
    }
    default:
      return <boxGeometry args={[0.05, 0.05, 0.05]} />;
  }
}

/** Cylinders and capsules are built along Y; the model uses Z as the axis. */
function needsZAxisRotation(link: RobotLink): boolean {
  if (link.custom) return false;
  return link.shape === 'cylinder' || link.shape === 'capsule';
}

function Part({ link, matrix, selected, onSelect, register }: {
  link: RobotLink;
  matrix: THREE.Matrix4;
  selected: boolean;
  onSelect: (link: RobotLink) => void;
  register?: (id: string, group: THREE.Group | null) => void;
}) {
  const group = useRef<THREE.Group>(null);
  const inner = useMemo(() => visualMatrix(link), [link.visualOrigin.xyz[0], link.visualOrigin.xyz[1], link.visualOrigin.xyz[2], link.visualOrigin.rpy[0], link.visualOrigin.rpy[1], link.visualOrigin.rpy[2]]);

  if (!link.visible) return null;

  return (
    <group
      ref={(g) => {
        group.current = g;
        register?.(link.id, g);
      }}
      matrixAutoUpdate={false}
      matrix={matrix.clone()}
    >
      <group matrixAutoUpdate={false} matrix={inner}>
        <mesh
          castShadow={false}
          receiveShadow={false}
          rotation={needsZAxisRotation(link) ? [Math.PI / 2, 0, 0] : [0, 0, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(link);
          }}
        >
          <PartGeometry link={link} />
          <meshPhysicalMaterial
            color={link.material}
            roughness={link.appearance?.roughness ?? (link.category === 'sensor' ? 0.35 : 0.62)}
            metalness={link.appearance?.metalness ?? (link.category === 'wheel' ? 0.05 : 0.25)}
            clearcoat={link.appearance?.preset === 'gloss' ? 0.6 : 0}
            transmission={link.appearance?.transmission ?? 0}
            thickness={link.appearance && link.appearance.transmission > 0.2 ? 0.01 : 0}
            emissive={selected ? SELECT : (link.appearance?.emissive || '#000000')}
            emissiveIntensity={selected ? 0.35 : (link.appearance?.emissive && link.appearance.emissive !== '#000000' ? 0.6 : 0)}
          />
          {selected ? <Edges color={SELECT} threshold={20} /> : null}
        </mesh>
        {link.category === 'wheel' ? (
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry
              args={[link.size[0] * MM * 0.34, link.size[0] * MM * 0.34, link.size[2] * MM * 1.04, 28]}
            />
            <meshStandardMaterial color="#94a3b8" roughness={0.4} metalness={0.6} />
          </mesh>
        ) : null}
        {link.mesh ? (
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[Math.max(link.size[0] * MM * 0.62, 0.01), 0.0015, 8, 40]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.5} />
          </mesh>
        ) : null}
      </group>
    </group>
  );
}

function AxisGizmo({ matrix, axis }: { matrix: THREE.Matrix4; axis: Vec3 }) {
  const quaternion = useMemo(() => {
    const dir = new THREE.Vector3(axis[0], axis[1], axis[2]);
    if (dir.lengthSq() === 0) dir.set(0, 0, 1);
    dir.normalize();
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  }, [axis[0], axis[1], axis[2]]);
  const position = useMemo(() => new THREE.Vector3().setFromMatrixPosition(matrix), [matrix]);
  return (
    <group position={position} quaternion={quaternion}>
      <mesh>
        <cylinderGeometry args={[0.0022, 0.0022, 0.16, 12]} />
        <meshStandardMaterial color={SELECT} emissive={SELECT} emissiveIntensity={0.6} />
      </mesh>
    </group>
  );
}

function CameraRig({ project }: { project: RobotProject }) {
  const { camera, controls, size } = useThree();
  const fitted = useRef<string | null>(null);

  useEffect(() => {
    const key = `${project.id}:${Math.round(size.width)}x${Math.round(size.height)}`;
    if (fitted.current === key) return;
    fitted.current = key;
    const world = computeWorld(project);
    const box = new THREE.Box3();
    let any = false;
    const toScene = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
    for (const link of project.links) {
      const t = world.get(link.id);
      if (!t) continue;
      // the link's own geometry spans +/- size/2 in its visual frame
      const visual = t.matrix.clone().multiply(originMatrix(link.visualOrigin));
      const half = [
        (link.size[0] * MM) / 2,
        (link.size[1] * MM) / 2,
        (link.size[2] * MM) / 2,
      ];
      for (let i = 0; i < 8; i += 1) {
        const corner = new THREE.Vector3(
          i & 1 ? half[0] : -half[0],
          i & 2 ? half[1] : -half[1],
          i & 4 ? half[2] : -half[2],
        );
        corner.applyMatrix4(visual); // model space, Z up
        // the scene group rotates the model into Y-up: (x, y, z) -> (x, z, -y)
        box.expandByPoint(new THREE.Vector3(corner.x, corner.z, -corner.y));
      }
      any = true;
    }
    void toScene;
    if (!any) return;
    const center = box.getCenter(new THREE.Vector3());
    const perspective = camera as THREE.PerspectiveCamera;
    const vFov = THREE.MathUtils.degToRad(perspective.fov ?? 45);
    const aspect = perspective.aspect || 1;
    // the horizontal field of view is much narrower on a phone in portrait, so
    // fit against whichever half-angle is tighter
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const dir = new THREE.Vector3(1, 0.5, 1.1).normalize();
    const forward = dir.clone().negate(); // camera looks from center + dir*d toward the center
    const up = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(forward, up).normalize();
    const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();
    const tanV = Math.tan(vFov / 2);
    const tanH = Math.tan(hFov / 2);
    // exact fit: each corner needs d >= z + |x|/tanH and d >= z + |y|/tanV
    let distance = 0;
    const corners: THREE.Vector3[] = [];
    for (let i = 0; i < 8; i += 1) {
      corners.push(
        new THREE.Vector3(
          i & 1 ? box.max.x : box.min.x,
          i & 2 ? box.max.y : box.min.y,
          i & 4 ? box.max.z : box.min.z,
        ),
      );
    }
    for (const corner of corners) {
      const rel = corner.clone().sub(center);
      const z = rel.dot(forward);
      const x = Math.abs(rel.dot(right));
      const y = Math.abs(rel.dot(camUp));
      distance = Math.max(distance, z + x / tanH, z + y / tanV);
    }
    distance = Math.max(distance * 1.02, 0.2);
    camera.position.copy(center.clone().add(dir.multiplyScalar(distance)));
    camera.near = Math.max(distance / 100, 0.01);
    camera.far = distance * 40;
    camera.updateProjectionMatrix();
    if (controls && 'target' in controls) {
      const c = controls as unknown as { target: THREE.Vector3; update: () => void };
      c.target.copy(center);
      c.update();
    }
  }, [project, camera, controls, size.width, size.height]);

  return null;
}

function Room() {
  const room = useBuilder((s) => s.room);
  return (
    <group>
      {room.map((item) => (
        <mesh key={item.name} position={item.position} receiveShadow>
          <boxGeometry args={item.size} />
          <meshStandardMaterial
          color={item.color}
          roughness={item.kind === 'floor' ? 0.85 : 0.55}
          metalness={item.kind === 'wall' ? 0.15 : 0.05}
        />
        </mesh>
      ))}
    </group>
  );
}

function TargetMarker({ target }: { target: { x: number; y: number } }) {
  return (
    <mesh position={[target.x, target.y, 0.012]} rotation={[Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.06, 0.09, 32]} />
      <meshBasicMaterial color="#22d3ee" />
    </mesh>
  );
}

function PhysicsRunner({ project, physics, gait, groups }: {
  project: RobotProject;
  physics: boolean;
  gait: GaitSettings;
  groups: React.MutableRefObject<Map<string, THREE.Group>>;
}) {
  const worldRef = useRef<PhysicsWorld | null>(null);
  const elapsed = useRef(0);
  const start = useRef(new THREE.Vector3());
  const statusAt = useRef(0);
  const samples = useRef<Array<{ t: number; x: number; y: number }>>([]);
  const walked = useRef(0);
  const frames = useRef(0);
  const setStatus = useBuilder((s) => s.setPhysicsStatus);
  const controls = useThree((s) => s.controls) as unknown as
    | { target: THREE.Vector3; update: () => void }
    | null;
  const camera = useThree((s) => s.camera);
  const follow = useRef<THREE.Vector3 | null>(null);
  const framed = useRef(false);
  // Once the person moves the camera themselves, the follow rig stops pulling
  // it back. Picking a place to go hands the camera back to the robot.
  const userMoved = useRef(false);
  const room = useBuilder((s) => s.room);

  useEffect(() => {
    if (!physics) {
      worldRef.current?.dispose();
      worldRef.current = null;
      return;
    }
    const w = createPhysicsWorld(project, room);
    worldRef.current = w;
    elapsed.current = 0;
    frames.current = 0;
    const rootId = project.rootLinkId;
    const root = rootId ? w.bodies.get(rootId) : null;
    if (root) start.current.set(root.body.position.x, root.body.position.y, root.body.position.z);
    return () => {
      w.dispose();
      worldRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [physics, project.id, room]);

  const worldTarget = useBuilder((s) => s.worldTarget);
  const setWorldNote = useBuilder((s) => s.setWorldNote);
  const roomMode = useBuilder((s) => s.roomMode);
  useEffect(() => {
    worldRef.current?.setTarget(worldTarget);
  }, [worldTarget, physics]);

  useFrame((_state, delta) => {
    const w = worldRef.current;
    if (!w) return;
    const dt = Math.min(delta, 0.05);
    elapsed.current += dt * 1000;
    frames.current += 1;
    w.step(dt, elapsed.current, gait);

    for (const [id, lb] of w.bodies) {
      const g = groups.current.get(id);
      if (!g) continue;
      const q = lb.body.quaternion;
      const vi = lb.visualInverse;
      const linkQuat = new THREE.Quaternion(q.x, q.y, q.z, q.w).multiply(
        new THREE.Quaternion(vi.x, vi.y, vi.z, vi.w),
      );
      const off = new THREE.Vector3(lb.restOffset.x, lb.restOffset.y, lb.restOffset.z);
      const rotated = off.clone().applyQuaternion(linkQuat);
      const linkPos = new THREE.Vector3(
        lb.body.position.x - rotated.x,
        lb.body.position.y - rotated.y,
        lb.body.position.z - rotated.z,
      );
      const m = new THREE.Matrix4().makeRotationFromQuaternion(linkQuat);
      m.setPosition(linkPos);
      g.matrix.copy(m);
      g.matrixWorldNeedsUpdate = true;
    }

    const rootBody = project.rootLinkId ? w.bodies.get(project.rootLinkId) : null;
    if (rootBody && controls && camera && !framed.current) {
      // First physics frame: pull back to a view that shows the room.
      framed.current = true;
      const p0 = rootBody.body.position;
      controls.target.set(p0.x, p0.z * 0.35, -p0.y);
      camera.position.set(p0.x + 1.1, 1.5, -p0.y + 1.9);
      controls.update();
    }
    if (rootBody && controls && camera && !userMoved.current) {
      const p = rootBody.body.position;
      const want = new THREE.Vector3(p.x, p.z * 0.35, -p.y);
      if (!follow.current) follow.current = want.clone();
      follow.current.lerp(want, 0.25);
      const delta = follow.current.clone().sub(controls.target);
      camera.position.add(delta);
      controls.target.copy(follow.current);
      // Keep enough distance that the room reads, not just the nearest wall.
      const minDist = roomMode ? 3.3 : 2.1;
      const away = camera.position.clone().sub(controls.target);
      if (away.length() < minDist) camera.position.copy(controls.target.clone().add(away.setLength(minDist)));
      // Keep the lens off the robot itself. The follow target lags the body, so
      // a clamp measured from the target can still leave the camera inside the
      // robot, where the legs look detached from the body.
      const toRobot = camera.position.clone().sub(want);
      if (toRobot.length() < minDist * 0.85) {
        camera.position.copy(want.clone().add(toRobot.setLength(minDist * 0.85)));
      }
      if (roomMode) {
        // Full-screen room view: a higher, wider angle so the whole robot and
        // the floor it walks on are in frame.
        const flat = new THREE.Vector3(
          camera.position.x - controls.target.x,
          0,
          camera.position.z - controls.target.z,
        );
        const len = flat.length() || minDist;
        const wantY = controls.target.y + len * 0.5;
        camera.position.y += (wantY - camera.position.y) * 0.1;
      }
      controls.update();
    }
    if (new URLSearchParams(window.location.search).has('rbdebug') || import.meta.env.VITE_DEBUG_PHYSICS) {
      (window as unknown as { __rbDebug?: unknown }).__rbDebug = {
        world: w,
        project,
        rootId: project.rootLinkId,
        computeWorld,
      };
    }

    // Say it in words when the route has to bend around something.
    const info = w.routeInfo();
    if (worldTarget && info.around.length && !w.recovering()) {
      const pose = w.rootPose();
      if (Math.hypot(pose.x - worldTarget.x, pose.y - worldTarget.y) > 0.25) {
        const around = info.around.join(' and the ');
        setWorldNote(`Going around the ${around}: ${info.points} waypoints to the target.`);
      }
    }
    const bump = w.bump();
    if (bump) {
      const what = bump.name.startsWith('wall') ? 'the wall' : `the ${bump.name}`;
      setWorldNote(`Bumped into ${what} - backing off, then carrying on.`);
    } else if (worldTarget && w.recovering() === false) {
      const pose = w.rootPose();
      if (Math.hypot(pose.x - worldTarget.x, pose.y - worldTarget.y) < 0.17) setWorldNote('Arrived at the target.');
    }
    if (elapsed.current - statusAt.current > 250) {
      statusAt.current = elapsed.current;
      const rootId = project.rootLinkId;
      const root = rootId ? w.bodies.get(rootId) : null;
      const height = root ? root.body.position.z : 0;
      const distance = root
        ? Math.hypot(root.body.position.x - start.current.x, root.body.position.y - start.current.y)
        : 0;
      // Speed is measured, not assumed: path length over the wall-clock time
      // between samples, smoothed over the last second.
      const now = performance.now();
      if (root) {
        const p = root.body.position;
        const last = samples.current[samples.current.length - 1];
        if (last) {
          const d = Math.hypot(p.x - last.x, p.y - last.y);
          if (d < 0.5) walked.current += d;
        }
        samples.current.push({ t: now, x: p.x, y: p.y });
      }
      while (samples.current.length > 2 && now - samples.current[0].t > 1200) samples.current.shift();
      const first = samples.current[0];
      const tail = samples.current[samples.current.length - 1];
      const speed = first && tail && tail.t - first.t > 400
        ? Math.hypot(tail.x - first.x, tail.y - first.y) / ((tail.t - first.t) / 1000)
        : 0;
      // Tilt: how far the body's up-axis has fallen away from vertical.
      // Tilt of the body from level. The model's up axis is local -X (its local
      // +Z runs front to back), so measuring against world Z reads 90 degrees
      // for a perfectly level robot.
      let tilt = 0;
      if (root) {
        const up = new THREE.Vector3(-1, 0, 0).applyQuaternion(
          root.body.quaternion as unknown as THREE.Quaternion,
        );
        tilt = (Math.acos(Math.max(-1, Math.min(1, up.z))) * 180) / Math.PI;
      }
      setStatus({
        height,
        distance,
        speed,
        walked: walked.current,
        tilt,
        stuck: w.stuck ? w.stuck() : null,
        fps: Math.round(frames.current / (elapsed.current / 1000)),
      });
    }
  });

  return null;
}

export function Viewport({ project, angles, onSelectLink, onSelectJoint, selectedId, selectedKind, physics, gait }: {
  project: RobotProject;
  angles: Record<string, number>;
  physics: boolean;
  gait: GaitSettings;
  onSelectLink: (id: string) => void;
  onSelectJoint: (id: string) => void;
  selectedId: string | null;
  selectedKind: 'link' | 'joint' | null;
}) {
  const { world, jointWorld } = useFrames(project, angles);
  const worldTarget = useBuilder((s) => s.worldTarget);
  const groups = useRef(new Map<string, THREE.Group>());
  const register = useCallback((id: string, group: THREE.Group | null) => {
    if (group) groups.current.set(id, group);
    else groups.current.delete(id);
  }, []);

  const selectedJoint: RobotJoint | null =
    selectedKind === 'joint' ? project.joints.find((j) => j.id === selectedId) ?? null : null;
  const activeJointId =
    selectedJoint?.id ??
    (selectedKind === 'link'
      ? project.joints.find((j) => j.childLinkId === selectedId)?.id ?? null
      : null);
  const gizmo = activeJointId ? jointWorld.get(activeJointId) : null;
  const gizmoAxis = activeJointId
    ? project.joints.find((j) => j.id === activeJointId)?.axis ?? [0, 0, 1]
    : [0, 0, 1];

  return (
    <Canvas
      dpr={[1, 2]}
      shadows={false}
      camera={{ position: [1.1, 0.8, 1.3], fov: 45, near: 0.01, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      onPointerMissed={() => onSelectLink('')}
    >
      <ambientLight intensity={0.72} />
      <hemisphereLight args={['#dbeafe', '#0f172a', 0.9]} />
      {/* Key light above the room plus a cool fill: the robot has to read
          against the floor instead of sinking into it. */}
      <directionalLight position={[2.4, 3.6, 2.6]} intensity={2.4} />
      <directionalLight position={[-2.8, 2.2, -2.2]} intensity={0.7} color="#93c5fd" />
      <pointLight position={[0, 1.8, 0]} intensity={2.2} distance={9} decay={1.2} />
      <CameraRig project={project} />
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={0.12}
        maxDistance={8}
        maxPolarAngle={Math.PI / 2 + 0.35}
        touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
      />
      <Grid
        position={[0, 0, 0]}
        args={[4, 4]}
        cellSize={0.05}
        cellThickness={0.6}
        cellColor="#1e293b"
        sectionSize={0.25}
        sectionThickness={1}
        sectionColor="#334155"
        fadeDistance={7}
        fadeStrength={1.4}
        infiniteGrid
        followCamera={false}
      />
      {/* model is Z-up: rotate the whole robot into the Y-up scene */}
      <PhysicsRunner project={project} physics={physics} gait={gait} groups={groups} />
      {physics ? <Room /> : null}
      {physics && worldTarget ? <TargetMarker target={worldTarget} /> : null}
      <group rotation={[-Math.PI / 2, 0, 0]}>
        {project.links.map((link) => {
          const t = world.get(link.id);
          if (!t) return null;
          return (
            <Part
              key={link.id}
              link={link}
              matrix={t.matrix}
              selected={selectedKind === 'link' && selectedId === link.id}
              onSelect={(l) => onSelectLink(l.id)}
              register={register}
            />
          );
        })}
        {gizmo ? <AxisGizmo matrix={gizmo} axis={gizmoAxis as Vec3} /> : null}
      </group>
    </Canvas>
  );
}
