// The in-match 3D world: local player controller, third-person camera, remote players, map, effects.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CONFIG } from '../../../shared/config';
import { colliders, insideBuilding, resolveCollision } from '../../../shared/map';
import type { Anim } from '../../../shared/types';
import { useGame } from '../store/useGame';
import { Character, type CharState } from '../characters/Character';
import { Town } from '../environment/Town';
import { Stations, Reveals } from '../missions/Stations';
import { input } from './input';
import { local, net } from './netState';
import { getSocket } from '../multiplayer/socket';
import { audio } from '../audio/audio';

function LocalPlayer() {
  const { camera } = useThree();
  const sendT = useRef(0);
  const stepT = useRef(0);
  const myId = useGame((s) => s.playerId);
  const name = useGame((s) => s.name);
  const settings = useGame((s) => s.settings);
  const anim = useRef<Anim>('idle');
  const camPos = useRef(new THREE.Vector3());
  const state = useRef<CharState>({ x: 0, z: 0, ry: 0, speed: 0, anim: 'idle', appearance: 'survivor', crouch: false, flashlight: false, stunned: false, transformAt: 0, attackAt: 0, skin: 'default', escaped: false });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const g = useGame.getState();
    const snap = net.lastSnap;
    const me = net.players.get(myId);
    const self = snap?.self;
    if (local.correction) { [local.x, local.z] = local.correction; local.correction = null; }

    // camera look
    const sens = 0.0025 * settings.sensitivity;
    local.yaw -= input.lookDX * sens; local.pitch = Math.max(-0.2, Math.min(1.1, local.pitch + input.lookDY * sens));
    input.lookDX = 0; input.lookDY = 0;

    // movement
    const zombie = self?.role === 'zombie';
    const frozen = !me || me.stunned || me.anim === 'transform' || me.escaped || g.chatOpen || !!snap?.meeting || snap?.phase === 'results';
    let mx = (input.r - input.l) + input.joyX, mz = (input.f - input.b) + input.joyY;
    const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    const crouch = input.crouch && !zombie;
    const canSprint = input.sprint && (self?.stamina ?? 0) > 1 && !crouch;
    let speed = crouch ? CONFIG.crouchSpeed : zombie ? (canSprint ? CONFIG.zombieSprintSpeed : CONFIG.zombieWalkSpeed) : canSprint ? CONFIG.sprintSpeed : CONFIG.walkSpeed;
    if ((self?.speedBurst ?? 0) > 0) speed *= CONFIG.abilities.speedBurst.multiplier;
    if (!zombie && snap?.finalMode) speed *= CONFIG.finalSurvivorSpeedBonus;
    if (frozen || (self?.interacting && !zombie)) { mx = 0; mz = 0; }
    const sin = Math.sin(local.yaw), cos = Math.cos(local.yaw);
    // forward is the direction the camera looks (camera sits behind, at +z when yaw=0)
    const wx = -mz * sin + mx * cos, wz = -mz * cos - mx * sin;
    const moving = Math.hypot(mx, mz) > 0.05;
    const px = local.x, pz = local.z;
    if (moving) {
      [local.x, local.z] = resolveCollision(local.x + wx * speed * dt, local.z + wz * speed * dt, colliders(!!snap?.escapeOpen));
      local.ry = Math.atan2(wx, wz);
    }
    local.speed = Math.hypot(local.x - px, local.z - pz) / dt;
    anim.current = !moving ? 'idle' : crouch ? 'crouch' : canSprint ? 'run' : 'walk';
    local.building = insideBuilding(local.x, local.z)?.id ?? '';

    // network: 20 Hz input
    sendT.current -= dt;
    if (sendT.current <= 0 && me && !me.escaped) {
      sendT.current = 1 / 20;
      getSocket().emit('input', { p: [local.x, 0, local.z], ry: local.ry, anim: anim.current, crouch, sprint: canSprint && moving, seq: 0 });
    }

    // footsteps
    stepT.current -= dt * (local.speed > 5 ? 1.6 : 1);
    if (moving && stepT.current <= 0 && !crouch) { stepT.current = 0.42; audio.play(local.speed > 5 ? 'run' : 'footstep', undefined, 0.5); }

    // render state for own character
    if (me) Object.assign(state.current, { x: local.x, z: local.z, ry: local.ry, speed: local.speed, anim: anim.current, appearance: me.appearance, crouch, flashlight: me.flashlight, stunned: me.stunned, transformAt: me.transformAt, attackAt: me.attackAt, skin: me.skin, emote: me.emote, escaped: me.escaped, ghost: me.ghost });

    // third-person camera
    const dist = local.building ? 4 : 6;
    const tx = local.x, ty = crouch ? 1.2 : 1.7, tz = local.z;
    const cx = tx + Math.sin(local.yaw) * Math.cos(local.pitch) * dist;
    const cz = tz + Math.cos(local.yaw) * Math.cos(local.pitch) * dist;
    const cy = ty + Math.sin(local.pitch) * dist + 0.4;
    camPos.current.set(cx, Math.max(0.6, cy), cz);
    camera.position.lerp(camPos.current, Math.min(1, dt * 14));
    camera.lookAt(tx, ty, tz);
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
    audio.setListener(camera.position, fwd);

    // heartbeat when a visible zombie is near (survivors only)
    let nearest = Infinity;
    if (!zombie) for (const p of net.players.values()) if (p.id !== myId && p.appearance === 'zombie' && !p.escaped) nearest = Math.min(nearest, Math.hypot(p.x - local.x, p.z - local.z));
    audio.updateHeartbeat(dt, nearest);
  });

  const meNet = net.players.get(myId);
  return <Character get={() => (net.players.has(myId) ? state.current : undefined)} name={name || 'You'} nameColor="#9fe8ff" showName={false} key={meNet ? 'me' : 'none'} />;
}

function RemotePlayer({ id }: { id: string }) {
  const st = useRef<CharState | undefined>(undefined);
  const stepT = useRef(Math.random());
  const growlT = useRef(3 + Math.random() * 6);
  const myRole = useGame((s) => s.snap?.self?.role);
  const p0 = net.players.get(id);
  const get = useMemo(() => () => st.current, []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const p = net.players.get(id); if (!p) { st.current = undefined; return; }
    const tx = p.p[0], tz = p.p[2];
    const ox = p.x, oz = p.z;
    if (Math.hypot(tx - p.x, tz - p.z) > 8) { p.x = tx; p.z = tz; } // teleport (spawn/reconnect)
    p.x += (tx - p.x) * Math.min(1, dt * 10); p.z += (tz - p.z) * Math.min(1, dt * 10);
    const inst = Math.hypot(p.x - ox, p.z - oz) / dt;
    p.speed += (inst - p.speed) * Math.min(1, dt * 8);
    st.current = { x: p.x, z: p.z, ry: p.ry, speed: p.speed, anim: p.anim, appearance: p.appearance, crouch: p.crouch, flashlight: p.flashlight, stunned: p.stunned, transformAt: p.transformAt, attackAt: p.attackAt, skin: p.skin, emote: p.emote, escaped: p.escaped, ghost: p.ghost };
    // positional footsteps & zombie noises
    stepT.current -= dt * (p.speed > 5 ? 1.6 : 1);
    if (p.speed > 0.8 && stepT.current <= 0 && !p.crouch && !p.escaped) { stepT.current = 0.42; audio.play(p.speed > 5 ? 'run' : 'footstep', { x: p.x, y: 0.2, z: p.z }, 0.8); }
    if (p.appearance === 'zombie' && !p.escaped) {
      growlT.current -= dt;
      if (growlT.current <= 0) { growlT.current = 4 + Math.random() * 7; audio.play(Math.random() < 0.5 ? 'growl' : 'breath', { x: p.x, y: 1.7, z: p.z }, 0.7); }
    }
  });
  if (!p0) return null;
  const nameColor = p0.appearance === 'zombie' ? '#ff5d5d' : myRole === 'zombie' && p0.role === 'zombie' ? '#ff9d5d' : '#f1f1f1';
  return <Character get={get} name={(p0.ghost ? '👻 ' : '') + p0.name + (p0.connected ? '' : ' (offline)')} nameColor={nameColor} light={useGame.getState().settings.quality === 'high'} />;
}

function Flashes() {
  const group = useRef<THREE.Group>(null!);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.6 }), []);
  const mesh = useRef<THREE.Mesh>(null!);
  useFrame(() => {
    const f = net.flashes[net.flashes.length - 1];
    if (!f) { mesh.current.visible = false; return; }
    const t = (performance.now() - f.t) / 500;
    if (t > 1) { net.flashes = []; mesh.current.visible = false; return; }
    mesh.current.visible = true; mesh.current.position.set(f.p[0], 1, f.p[2]); mesh.current.scale.setScalar(1 + t * 5); mat.opacity = 0.6 * (1 - t);
  });
  return <group ref={group}><mesh ref={mesh} material={mat}><sphereGeometry args={[1, 16, 12]} /></mesh></group>;
}

export function GameWorld() {
  const ids = useGame((s) => (s.snap?.players ?? []).map((p) => p.id).filter((id) => id !== s.playerId).join(','));
  const quality = useGame((s) => s.settings.quality);
  const finalMode = useGame((s) => !!s.snap?.finalMode);
  const { scene, gl } = useThree();
  useEffect(() => {
    scene.fog = new THREE.Fog(finalMode ? '#1c1014' : '#151c26', 22, quality === 'high' ? 95 : 70);
    scene.background = new THREE.Color(finalMode ? '#1c1014' : '#151c26');
  }, [scene, finalMode, quality]);
  useEffect(() => { gl.shadowMap.enabled = quality === 'high'; }, [gl, quality]);
  const moon = useRef<THREE.DirectionalLight>(null!);
  useFrame(() => {
    // shadow camera follows the player so a small shadow map stays sharp
    if (moon.current) { moon.current.position.set(local.x + 25, 45, local.z + 15); moon.current.target.position.set(local.x, 0, local.z); moon.current.target.updateMatrixWorld(); }
  });
  return (
    <>
      <hemisphereLight args={['#8fa0c8', '#2a2520', 1.7]} />
      <ambientLight intensity={0.35} />
      <directionalLight ref={moon} color="#b4c6ec" intensity={1.6} castShadow={quality === 'high'}
        shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-camera-left={-35} shadow-camera-right={35} shadow-camera-top={35} shadow-camera-bottom={-35} shadow-camera-far={120} shadow-bias={-0.0005} />
      <mesh position={[-80, 60, -90]}><sphereGeometry args={[5, 16, 16]} /><meshBasicMaterial color="#e8ecf5" fog={false} /></mesh>
      <Town quality={quality} />
      <Stations />
      <Reveals />
      <Flashes />
      <LocalPlayer />
      {ids.split(',').filter(Boolean).map((id) => <RemotePlayer key={id} id={id} />)}
    </>
  );
}
