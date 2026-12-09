// ABANDONED TOWN — built from modular primitives generated from shared/map.ts (same data the server collides against).
import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BUILDINGS, BUSHES, ESCAPE_GATE, ESCAPE_ZONE, LAMPS, MAP_HALF, PARK, PROPS, STATIC_COLLIDERS, TREES, buildingWalls, type Building, type Prop } from '../../../shared/map';
import { local, net } from '../game/netState';

function signTexture(text: string, bg = '#1b1b1b', fg = '#e8e2cf') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, 512, 96);
  g.fillStyle = fg; g.font = 'bold 54px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text.toUpperCase(), 256, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function BuildingMesh({ b }: { b: Building }) {
  const walls = useMemo(() => buildingWalls(b), [b]);
  const roof = useRef<THREE.Mesh>(null!);
  const wallMat = useMemo(() => new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.95 }), [b.color]);
  const roofMat = useMemo(() => new THREE.MeshStandardMaterial({ color: b.roof, roughness: 1, transparent: true }), [b.roof]);
  const sign = useMemo(() => (b.kind === 'house' || b.kind === 'tunnel' ? null : signTexture(b.name, b.kind === 'hospital' ? '#7a1d1d' : b.kind === 'police' ? '#1d2f5a' : '#2a2a2a')), [b]);
  useFrame((_, dt) => {
    // hide the roof of the building the local player is inside so the third-person camera can see
    const target = local.building === b.id ? 0 : 1;
    roofMat.opacity += (target - roofMat.opacity) * Math.min(1, dt * 8);
    roof.current.visible = roofMat.opacity > 0.03;
  });
  const windows = useMemo(() => {
    if (b.kind === 'tunnel') return [];
    const out: { p: [number, number, number]; ry: number; lit: boolean }[] = [];
    const n = Math.max(1, Math.floor(b.w / 4));
    for (let i = 0; i < n; i++) {
      const x = b.x - b.w / 2 + (i + 0.5) * (b.w / n);
      if (Math.abs(x - b.x) > 2.2 || !b.doors.includes('n')) out.push({ p: [x, 2.2, b.z - b.d / 2 - 0.27], ry: Math.PI, lit: Math.random() < 0.25 });
      if (Math.abs(x - b.x) > 2.2 || !b.doors.includes('s')) out.push({ p: [x, 2.2, b.z + b.d / 2 + 0.27], ry: 0, lit: Math.random() < 0.25 });
    }
    return out;
  }, [b]);
  return (
    <group>
      {walls.map((w, i) => (
        <mesh key={i} material={wallMat} position={[(w.minX + w.maxX) / 2, b.h / 2, (w.minZ + w.maxZ) / 2]} castShadow receiveShadow>
          <boxGeometry args={[w.maxX - w.minX, b.h, w.maxZ - w.minZ]} />
        </mesh>
      ))}
      {/* door lintels */}
      {b.doors.map((s) => {
        const horiz = s === 'n' || s === 's';
        const x = s === 'e' ? b.x + b.w / 2 : s === 'w' ? b.x - b.w / 2 : b.x;
        const z = s === 's' ? b.z + b.d / 2 : s === 'n' ? b.z - b.d / 2 : b.z;
        return <mesh key={s} material={wallMat} position={[x, b.h - (b.h - 2.6) / 2, z]}><boxGeometry args={[horiz ? 3.4 : 0.5, b.h - 2.6, horiz ? 0.5 : 3.4]} /></mesh>;
      })}
      <mesh position={[b.x, 0.02, b.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[b.w, b.d]} />
        <meshStandardMaterial color={b.kind === 'hospital' ? '#8d9294' : b.kind === 'tunnel' ? '#262624' : '#5b4c3e'} roughness={1} />
      </mesh>
      <mesh ref={roof} material={roofMat} position={[b.x, b.h + 0.15, b.z]} castShadow><boxGeometry args={[b.w + 0.6, 0.3, b.d + 0.6]} /></mesh>
      {windows.map((w, i) => (
        <mesh key={i} position={w.p} rotation={[0, w.ry, 0]}>
          <planeGeometry args={[1.4, 1.1]} />
          <meshStandardMaterial color={w.lit ? '#ffcf7a' : '#151a20'} emissive={w.lit ? '#ff9b2f' : '#000'} emissiveIntensity={w.lit ? 0.8 : 0} />
        </mesh>
      ))}
      {sign && (
        <mesh position={[b.x, b.h - 0.6, b.z + b.d / 2 + 0.3]}>
          <planeGeometry args={[Math.min(b.w - 1, 9), 1.4]} />
          <meshStandardMaterial map={sign} emissive="#ffffff" emissiveMap={sign} emissiveIntensity={0.35} />
        </mesh>
      )}
      <Interior b={b} />
    </group>
  );
}

/** Decorative interiors — low furniture, good for hiding behind. */
function Interior({ b }: { b: Building }) {
  const items: { p: [number, number, number]; s: [number, number, number]; c: string }[] = [];
  if (b.kind === 'hospital') for (let i = 0; i < 4; i++) items.push({ p: [b.x - 8 + i * 4, 0.35, b.z - 5.5], s: [2, 0.7, 1], c: '#d8dde0' });
  if (b.kind === 'grocery') for (let i = 0; i < 3; i++) items.push({ p: [b.x - 4 + i * 4, 0.8, b.z], s: [0.8, 1.6, 6], c: '#7d5a3c' });
  if (b.kind === 'police') { items.push({ p: [b.x - 3, 0.45, b.z], s: [3, 0.9, 1.2], c: '#4b3d33' }); items.push({ p: [b.x + 5, 1, b.z - 4], s: [0.8, 2, 3], c: '#3a3f47' }); }
  if (b.kind === 'garage') { items.push({ p: [b.x + 4, 0.6, b.z - 2], s: [1.2, 1.2, 4], c: '#565a5e' }); }
  if (b.kind === 'house') { items.push({ p: [b.x - b.w / 2 + 1.2, 0.4, b.z + b.d / 2 - 1.5], s: [1.6, 0.8, 1], c: '#6a4b3a' }); }
  return <>{items.map((it, i) => <mesh key={i} position={it.p} castShadow receiveShadow><boxGeometry args={it.s} /><meshStandardMaterial color={it.c} roughness={0.9} /></mesh>)}</>;
}

function PropMesh({ p }: { p: Prop }) {
  const c = p.color ?? '#7a6a4f';
  if (p.kind === 'car' || p.kind === 'bus') {
    const long = p.d > p.w;
    return (
      <group position={[p.x, 0, p.z]} rotation={[0, p.ry ?? 0, 0]}>
        <mesh position={[0, p.h * 0.35, 0]} castShadow receiveShadow><boxGeometry args={[p.w, p.h * 0.5, p.d]} /><meshStandardMaterial color={c} roughness={0.6} metalness={0.3} /></mesh>
        <mesh position={[0, p.h * 0.78, 0]} castShadow><boxGeometry args={long ? [p.w * 0.9, p.h * 0.4, p.d * 0.55] : [p.w * 0.55, p.h * 0.4, p.d * 0.9]} /><meshStandardMaterial color="#1c232b" roughness={0.3} metalness={0.5} /></mesh>
      </group>
    );
  }
  return <mesh position={[p.x, p.h / 2, p.z]} castShadow receiveShadow><boxGeometry args={[p.w, p.h, p.d]} /><meshStandardMaterial color={p.kind === 'barrier' ? '#b48a2a' : c} roughness={0.9} /></mesh>;
}

function Instanced({ positions, geom, mat, y, scale = 1 }: { positions: [number, number][]; geom: THREE.BufferGeometry; mat: THREE.Material; y: number; scale?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    positions.forEach(([x, z], i) => { const s = scale * (0.85 + ((i * 37) % 10) / 30); m.compose(new THREE.Vector3(x, y * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)); ref.current.setMatrixAt(i, m); });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [positions, y, scale]);
  return <instancedMesh ref={ref} args={[geom, mat, positions.length]} castShadow receiveShadow />;
}

function Gate() {
  const gate = useRef<THREE.Mesh>(null!);
  const beacon = useRef<THREE.PointLight>(null!);
  useFrame((_, dt) => {
    const open = !!net.lastSnap?.escapeOpen;
    const targetY = open ? -2.6 : 1.5;
    gate.current.position.y += (targetY - gate.current.position.y) * Math.min(1, dt * 2);
    beacon.current.intensity = open ? 20 + Math.sin(performance.now() / 150) * 15 : 0;
  });
  const g = ESCAPE_GATE;
  return (
    <group>
      <mesh ref={gate} position={[(g.minX + g.maxX) / 2, 1.5, 0]} castShadow><boxGeometry args={[0.6, 3, g.maxZ - g.minZ]} /><meshStandardMaterial color="#8a2b2b" metalness={0.6} roughness={0.4} /></mesh>
      {/* escape truck */}
      <group position={[ESCAPE_ZONE.x + 1, 0, ESCAPE_ZONE.z]}>
        <mesh position={[0, 1, 0]} castShadow><boxGeometry args={[3, 2, 6]} /><meshStandardMaterial color="#4c5a3a" /></mesh>
        <mesh position={[0, 1.3, -3.6]} castShadow><boxGeometry args={[2.8, 1.6, 1.6]} /><meshStandardMaterial color="#3e4a2f" /></mesh>
        <pointLight ref={beacon} position={[0, 2.6, -3]} color="#ff3b1f" distance={20} intensity={0} />
      </group>
      <mesh position={[ESCAPE_ZONE.x, 0.03, ESCAPE_ZONE.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[ESCAPE_ZONE.w, ESCAPE_ZONE.d]} /><meshBasicMaterial color="#2bff88" transparent opacity={0.12} />
      </mesh>
    </group>
  );
}

export function Town({ quality }: { quality: 'low' | 'high' }) {
  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.25, 0.35, 3, 6).translate(0, 0, 0), []);
  const leafGeo = useMemo(() => new THREE.ConeGeometry(2, 4.5, 7).translate(0, 3.5, 0), []);
  const bushGeo = useMemo(() => new THREE.IcosahedronGeometry(1.1, 0), []);
  const mats = useMemo(() => ({
    trunk: new THREE.MeshStandardMaterial({ color: '#3b2a1e', roughness: 1 }),
    leaf: new THREE.MeshStandardMaterial({ color: '#1f3a24', roughness: 1, flatShading: true }),
    bush: new THREE.MeshStandardMaterial({ color: '#244a2a', roughness: 1, flatShading: true }),
  }), []);
  const fences = useMemo(() => STATIC_COLLIDERS.filter((b) => b.minX >= 50 && b.h === 3), []);
  const lit = quality === 'high' ? LAMPS : LAMPS.slice(0, 3);
  return (
    <group>
      {/* ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[MAP_HALF * 2 + 40, MAP_HALF * 2 + 40]} /><meshStandardMaterial color="#232a1f" roughness={1} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[PARK.x, 0.01, PARK.z]} receiveShadow><planeGeometry args={[PARK.w, PARK.d]} /><meshStandardMaterial color="#2c3a24" roughness={1} /></mesh>
      {/* roads */}
      {[[0, 0, MAP_HALF * 2, 9], [0, 0, 9, MAP_HALF * 2], [30, -24, 8, 8], [-34, -16, 6, 16], [32, 16, 6, 14]].map(([x, z, w, d], i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.015 + i * 0.001, z]} receiveShadow><planeGeometry args={[w, d]} /><meshStandardMaterial color="#2b2b2e" roughness={0.95} /></mesh>
      ))}
      {Array.from({ length: 24 }, (_, i) => -57 + i * 5).map((x) => <mesh key={'lx' + x} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.03, 0]}><planeGeometry args={[2, 0.2]} /><meshBasicMaterial color="#8c8462" /></mesh>)}
      {Array.from({ length: 24 }, (_, i) => -57 + i * 5).map((z) => <mesh key={'lz' + z} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, z]}><planeGeometry args={[0.2, 2]} /><meshBasicMaterial color="#8c8462" /></mesh>)}

      {BUILDINGS.map((b) => <BuildingMesh key={b.id} b={b} />)}
      {PROPS.map((p, i) => <PropMesh key={i} p={p} />)}
      <Instanced positions={TREES} geom={trunkGeo} mat={mats.trunk} y={1.5} />
      <Instanced positions={TREES} geom={leafGeo} mat={mats.leaf} y={0} />
      <Instanced positions={BUSHES} geom={bushGeo} mat={mats.bush} y={0.7} />

      {/* perimeter walls + escape compound fence */}
      {STATIC_COLLIDERS.filter((b) => b.h === 4 && (b.maxX - b.minX > 100 || b.maxZ - b.minZ > 100)).map((b, i) => (
        <mesh key={'p' + i} position={[(b.minX + b.maxX) / 2, 2, (b.minZ + b.maxZ) / 2]}><boxGeometry args={[b.maxX - b.minX, 4, b.maxZ - b.minZ]} /><meshStandardMaterial color="#3d3a36" roughness={1} /></mesh>
      ))}
      {fences.map((b, i) => (
        <mesh key={'f' + i} position={[(b.minX + b.maxX) / 2, 1.5, (b.minZ + b.maxZ) / 2]} castShadow><boxGeometry args={[b.maxX - b.minX, 3, b.maxZ - b.minZ]} /><meshStandardMaterial color="#56595c" metalness={0.5} roughness={0.6} /></mesh>
      ))}
      <Gate />

      {/* street lamps */}
      {LAMPS.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 2.5, 0]}><cylinderGeometry args={[0.08, 0.1, 5, 6]} /><meshStandardMaterial color="#2a2a2a" /></mesh>
          <mesh position={[0, 5, 0]}><sphereGeometry args={[0.25, 8, 8]} /><meshStandardMaterial color="#ffd68a" emissive="#ffb347" emissiveIntensity={i % 4 === 3 ? 0.2 : 2} /></mesh>
        </group>
      ))}
      {lit.filter((_, i) => i % 4 !== 3).map(([x, z], i) => <pointLight key={i} position={[x, 4.6, z]} color="#ffb867" intensity={30} distance={16} decay={1.6} />)}
      {/* tunnel emergency lights */}
      {quality === 'high' && [18, 30, 42].map((z) => <pointLight key={z} position={[-52, 2.4, z]} color="#ff2d2d" intensity={6} distance={9} />)}
    </group>
  );
}
