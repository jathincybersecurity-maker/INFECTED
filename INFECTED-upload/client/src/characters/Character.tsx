// Stylized procedural character (survivor + zombie). Replace the meshes inside <Rig> with a GLB later;
// the animation driver (useFrame) only needs the named joints.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { COSMETICS } from '../../../shared/map';
import type { Anim, Appearance } from '../../../shared/types';

export interface CharState {
  x: number; z: number; ry: number; speed: number; anim: Anim; appearance: Appearance;
  crouch: boolean; flashlight: boolean; stunned: boolean; transformAt: number; attackAt: number; skin: string; emote?: string; escaped: boolean; ghost?: boolean;
}

const skinColor = (id: string, zombie: boolean) =>
  (zombie ? COSMETICS.zombie.find((c) => c.id === id)?.color ?? '#6b8f4e' : COSMETICS.survivor.find((c) => c.id === id)?.color ?? '#3b6ea5');

export function Character({ get, name, nameColor, showName = true, light = true }: { get: () => CharState | undefined; name: string; nameColor?: string; showName?: boolean; light?: boolean }) {
  const root = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const torso = useRef<THREE.Mesh>(null!);
  const head = useRef<THREE.Mesh>(null!);
  const armL = useRef<THREE.Group>(null!), armR = useRef<THREE.Group>(null!);
  const legL = useRef<THREE.Group>(null!), legR = useRef<THREE.Group>(null!);
  const eyes = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const stars = useRef<THREE.Group>(null!);
  const spot = useRef<THREE.SpotLight>(null!);
  const beam = useRef<THREE.Mesh>(null!);
  const label = useRef<HTMLDivElement>(null!);
  const phase = useRef(0);
  const lastAppearance = useRef<Appearance>('survivor');

  const blink = useRef<THREE.Group>(null!);
  const mouth = useRef<THREE.Mesh>(null!);
  const hat = useRef<THREE.Mesh>(null!);
  const stitches = useRef<THREE.Group>(null!);
  const mats = useMemo(() => ({
    skin: new THREE.MeshStandardMaterial({ color: '#f1c7a0', roughness: 0.55 }),
    shirt: new THREE.MeshStandardMaterial({ color: '#3b6ea5', roughness: 0.6 }),
    pants: new THREE.MeshStandardMaterial({ color: '#2b2f3a', roughness: 0.8 }),
    shoe: new THREE.MeshStandardMaterial({ color: '#f2efe8', roughness: 0.5 }),
    hat: new THREE.MeshStandardMaterial({ color: '#ffd166', roughness: 0.7 }),
    pack: new THREE.MeshStandardMaterial({ color: '#7a4b2a', roughness: 0.8 }),
    pupil: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.2 }),
    shine: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    cheek: new THREE.MeshBasicMaterial({ color: '#ff8a8a', transparent: true, opacity: 0.45 }),
    mouth: new THREE.MeshBasicMaterial({ color: '#4a1f1f' }),
    stitch: new THREE.MeshBasicMaterial({ color: '#1d2a16' }),
    eye: new THREE.MeshStandardMaterial({ color: '#d7ff3a', emissive: '#a8ff00', emissiveIntensity: 2.5 }),
    ring: new THREE.MeshBasicMaterial({ color: '#7cff4f', transparent: true, opacity: 0, side: THREE.DoubleSide }),
    star: new THREE.MeshBasicMaterial({ color: '#ffe066' }),
    beam: new THREE.MeshBasicMaterial({ color: '#fff6d0', transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }),
  }), []);

  useFrame((_, dt) => {
    const s = get();
    if (!s || !root.current) return;
    root.current.visible = !s.escaped;
    if (s.escaped) return;
    root.current.position.set(s.x, 0, s.z);
    // smooth rotation
    let d = s.ry - root.current.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    root.current.rotation.y += d * Math.min(1, dt * 12);

    const zombie = s.appearance === 'zombie';
    const now = performance.now();
    const tf = (now - s.transformAt) / 1400; // 0..1 during transformation
    const transforming = tf >= 0 && tf < 1;
    // swap look halfway through the transformation so everyone sees the change at the same moment
    const showZombie = zombie && !(transforming && tf < 0.45);
    if (lastAppearance.current !== (showZombie ? 'zombie' : 'survivor')) lastAppearance.current = showZombie ? 'zombie' : 'survivor';
    const outfit = skinColor(s.skin, false);
    mats.skin.color.set(showZombie ? skinColor(s.skin, true) : '#f1c7a0');
    mats.shirt.color.set(showZombie ? '#5a4a3a' : outfit);
    mats.pants.color.set(showZombie ? '#2f2a22' : '#2b2f3a'); mats.shoe.color.set(showZombie ? '#4a4038' : '#f2efe8');
    mats.hat.color.set(showZombie ? '#3d3328' : new THREE.Color(outfit).offsetHSL(0.45, 0.1, 0.12).getStyle());
    eyes.current.visible = showZombie;
    const ghostA = s.ghost ? 0.3 : 1;
    if (mats.skin.opacity !== ghostA) for (const k of ['skin', 'shirt', 'pants', 'shoe', 'hat', 'pack', 'pupil'] as const) { mats[k].transparent = ghostA < 1; mats[k].opacity = ghostA; mats[k].needsUpdate = true; }
    if (s.ghost) body.current.position.y += Math.sin(now / 400) * 0.1 + 0.25;
    blink.current.visible = !showZombie;
    stitches.current.visible = showZombie;
    hat.current.visible = !showZombie;
    // blink every few seconds; zombie mouth hangs open
    blink.current.scale.y = (now % 3700) < 120 ? 0.1 : 1;
    mouth.current.scale.set(showZombie ? 1.6 : 1, showZombie ? 2.2 + Math.sin(now / 250) * 0.4 : 1, 1);

    const moving = s.speed > 0.4;
    const running = s.speed > 5;
    phase.current += dt * (running ? 11 : moving ? 7.5 : 1.5) * (zombie ? 0.9 : 1);
    const p = phase.current;
    const swing = moving ? (running ? 1.0 : 0.6) : 0;
    // squash & stretch bounce on each step
    const squash = moving ? 1 + Math.abs(Math.cos(p)) * 0.05 : 1 + Math.sin(now / 500) * 0.015;
    legL.current.rotation.x = Math.sin(p) * swing;
    legR.current.rotation.x = -Math.sin(p) * swing;
    let crouchY = 0;
    if (s.crouch) { crouchY = -0.35; legL.current.rotation.x = -0.9 + Math.sin(p) * swing * 0.4; legR.current.rotation.x = -0.9 - Math.sin(p) * swing * 0.4; }
    body.current.position.y = crouchY + (moving ? Math.abs(Math.sin(p)) * 0.06 : Math.sin(now / 600) * 0.015);

    if (showZombie) {
      // arms forward, hunched, lurching
      armL.current.rotation.set(-1.35 + Math.sin(p * 0.5) * 0.15, 0, 0.1);
      armR.current.rotation.set(-1.35 - Math.sin(p * 0.5) * 0.15, 0, -0.1);
      torso.current.rotation.x = 0.25; head.current.position.z = 0.12;
      head.current.rotation.z = Math.sin(now / 400) * 0.15;
      body.current.rotation.z = moving ? Math.sin(p) * 0.08 : 0;
    } else {
      armL.current.rotation.set(-Math.sin(p) * swing * 0.9, 0, 0.08);
      armR.current.rotation.set(Math.sin(p) * swing * 0.9, 0, -0.08);
      torso.current.rotation.x = s.crouch ? 0.35 : running ? 0.15 : 0;
      head.current.rotation.z = 0; head.current.position.z = 0;
      body.current.rotation.z = 0;
      if (s.flashlight) armR.current.rotation.set(-1.2, 0, 0);
    }
    // attack swipe
    const at = (now - s.attackAt) / 450;
    if (at >= 0 && at < 1) { const k = Math.sin(at * Math.PI); armL.current.rotation.x = -1.4 - k * 0.9; armR.current.rotation.x = -1.4 - k * 0.9; torso.current.rotation.x = 0.25 + k * 0.3; }
    // emotes
    if (s.emote && !showZombie) {
      if (s.emote === 'wave') armR.current.rotation.set(-2.8, 0, -0.3 + Math.sin(now / 120) * 0.4);
      if (s.emote === 'point') armR.current.rotation.set(-1.6, 0, 0);
      if (s.emote === 'dance') { armL.current.rotation.set(-2.6, 0, Math.sin(now / 150)); armR.current.rotation.set(-2.6, 0, -Math.sin(now / 150)); body.current.rotation.y = Math.sin(now / 200) * 0.5; }
      if (s.emote === 'shrug') { armL.current.rotation.set(0, 0, 0.9); armR.current.rotation.set(0, 0, -0.9); }
    } else body.current.rotation.y = 0;

    // transformation: shake, scale pulse, green ring
    if (transforming) {
      body.current.position.x = (Math.random() - 0.5) * 0.12;
      const sc = 1 + Math.sin(tf * Math.PI * 6) * 0.08;
      body.current.scale.set(sc, 1 + Math.sin(tf * Math.PI) * 0.15, sc);
      ring.current.visible = true;
      ring.current.scale.setScalar(0.5 + tf * 3);
      mats.ring.opacity = 1 - tf;
    } else { body.current.position.x = 0; body.current.scale.set(2 - squash, squash, 2 - squash); ring.current.visible = false; }

    // stunned stars
    stars.current.visible = s.stunned;
    if (s.stunned) { stars.current.rotation.y += dt * 4; body.current.rotation.z = Math.sin(now / 90) * 0.1; }

    // keep light count constant (toggling visibility forces shader recompiles) — only intensity changes
    if (spot.current) spot.current.intensity = s.flashlight ? 60 : 0;
    beam.current.visible = s.flashlight;
    if (label.current) label.current.style.opacity = s.crouch ? '0.25' : '1';
  });

  return (
    <group ref={root}>
      <group ref={body}>
        {/* legs: pivot at hip */}
        <group ref={legL} position={[-0.15, 0.78, 0]}>
          <mesh material={mats.pants} position={[0, -0.3, 0]} castShadow><capsuleGeometry args={[0.12, 0.32, 4, 10]} /></mesh>
          <mesh material={mats.shoe} position={[0, -0.66, 0.06]} castShadow><boxGeometry args={[0.24, 0.14, 0.36]} /></mesh>
        </group>
        <group ref={legR} position={[0.15, 0.78, 0]}>
          <mesh material={mats.pants} position={[0, -0.3, 0]} castShadow><capsuleGeometry args={[0.12, 0.32, 4, 10]} /></mesh>
          <mesh material={mats.shoe} position={[0, -0.66, 0.06]} castShadow><boxGeometry args={[0.24, 0.14, 0.36]} /></mesh>
        </group>
        {/* chubby hoodie torso + backpack */}
        <mesh ref={torso} material={mats.shirt} position={[0, 1.13, 0]} castShadow>
          <capsuleGeometry args={[0.31, 0.32, 6, 14]} />
          <mesh material={mats.pack} position={[0, 0.04, -0.32]} castShadow><boxGeometry args={[0.42, 0.46, 0.2]} /></mesh>
        </mesh>
        {/* big round head */}
        <mesh ref={head} material={mats.skin} position={[0, 1.78, 0]} castShadow>
          <sphereGeometry args={[0.37, 24, 18]} />
          <mesh ref={hat} material={mats.hat} position={[0, 0.08, 0]} scale={[1.04, 1, 1.04]}><sphereGeometry args={[0.37, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42]} /></mesh>
          <group ref={blink} position={[0, 0.0, 0.31]}>
            {[-1, 1].map((k) => (
              <group key={k} position={[k * 0.13, 0, 0]}>
                <mesh material={mats.pupil} scale={[1, 1.35, 0.6]}><sphereGeometry args={[0.065, 12, 10]} /></mesh>
                <mesh material={mats.shine} position={[0.02, 0.035, 0.035]}><sphereGeometry args={[0.018, 6, 6]} /></mesh>
                <mesh material={mats.cheek} position={[k * 0.06, -0.11, 0]} scale={[1, 0.6, 0.3]}><sphereGeometry args={[0.05, 8, 6]} /></mesh>
              </group>
            ))}
          </group>
          <mesh ref={mouth} material={mats.mouth} position={[0, -0.14, 0.34]} scale={[1, 1, 1]}><boxGeometry args={[0.09, 0.025, 0.02]} /></mesh>
          <group ref={eyes} position={[0, 0.02, 0.32]}>
            <mesh material={mats.eye} position={[-0.13, 0, 0]}><sphereGeometry args={[0.07, 10, 8]} /></mesh>
            <mesh material={mats.eye} position={[0.14, 0.03, 0]} scale={0.7}><sphereGeometry args={[0.07, 10, 8]} /></mesh>
          </group>
          <group ref={stitches} position={[0.05, 0.22, 0.29]} rotation={[-0.6, 0, 0.3]}>
            <mesh material={mats.stitch}><boxGeometry args={[0.26, 0.018, 0.01]} /></mesh>
            {[-0.09, -0.03, 0.03, 0.09].map((x) => <mesh key={x} material={mats.stitch} position={[x, 0, 0]}><boxGeometry args={[0.012, 0.07, 0.01]} /></mesh>)}
          </group>
        </mesh>
        {/* arms: pivot at shoulder */}
        <group ref={armL} position={[-0.4, 1.36, 0]}>
          <mesh material={mats.shirt} position={[0, -0.22, 0]} castShadow><capsuleGeometry args={[0.095, 0.3, 4, 8]} /></mesh>
          <mesh material={mats.skin} position={[0, -0.47, 0]}><sphereGeometry args={[0.1, 10, 8]} /></mesh>
        </group>
        <group ref={armR} position={[0.4, 1.36, 0]}>
          <mesh material={mats.shirt} position={[0, -0.22, 0]} castShadow><capsuleGeometry args={[0.095, 0.3, 4, 8]} /></mesh>
          <mesh material={mats.skin} position={[0, -0.47, 0]}><sphereGeometry args={[0.1, 10, 8]} /></mesh>
        </group>
      </group>
      {/* flashlight: spotlight from chest, pointing forward */}
      {light && <spotLight ref={spot} position={[0.3, 1.5, 0.3]} angle={0.45} penumbra={0.5} intensity={60} distance={26} color="#fff3d6"
        onUpdate={(l) => { l.target.position.set(0.3, 0.6, 8); l.add(l.target); }} />}
      <mesh ref={beam} material={mats.beam} position={[0.3, 1.2, 5]} rotation={[Math.PI / 2 + 0.08, 0, 0]} visible={false}><coneGeometry args={[2.2, 9, 16, 1, true]} /></mesh>
      <mesh ref={ring} material={mats.ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.1, 0]} visible={false}><ringGeometry args={[0.6, 0.8, 32]} /></mesh>
      <group ref={stars} position={[0, 2.35, 0]} visible={false}>
        {[0, 1, 2].map((i) => <mesh key={i} material={mats.star} position={[Math.cos(i * 2.1) * 0.35, 0, Math.sin(i * 2.1) * 0.35]}><octahedronGeometry args={[0.07]} /></mesh>)}
      </group>
      {showName && (
        <Html position={[0, 2.5, 0]} center distanceFactor={12} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
          <div ref={label} className="nametag" style={{ color: nameColor }}>{name}</div>
        </Html>
      )}
    </group>
  );
}
