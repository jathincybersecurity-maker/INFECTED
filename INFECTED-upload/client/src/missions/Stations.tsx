import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../store/useGame';
import type { ObjectiveType } from '../../../shared/types';

const COLORS: Record<ObjectiveType, string> = { power: '#ffd23f', keys: '#f4a261', radio: '#4cc9f0', fuel: '#e63946', comms: '#80ffdb', gate: '#c77dff', vehicle: '#90be6d' };
const ITEM_COLORS = { stun: '#4cc9f0', medkit: '#ff4d6d', detector: '#b5e48c' };

function Station({ pos, color, done, progress }: { pos: [number, number, number]; color: string; done: boolean; progress: number }) {
  const marker = useRef<THREE.Mesh>(null!);
  useFrame(() => { if (marker.current) { marker.current.rotation.y += 0.02; marker.current.position.y = 2.2 + Math.sin(performance.now() / 400) * 0.15; } });
  return (
    <group position={pos}>
      <mesh position={[0, 0.6, 0]} castShadow><boxGeometry args={[0.8, 1.2, 0.6]} /><meshStandardMaterial color={done ? '#3a3a3a' : '#2b2f33'} metalness={0.4} /></mesh>
      <mesh position={[0, 1.0, 0.31]}><planeGeometry args={[0.5, 0.25]} /><meshBasicMaterial color={done ? '#2bff88' : color} /></mesh>
      {!done && <mesh ref={marker} position={[0, 2.2, 0]}><octahedronGeometry args={[0.28]} /><meshBasicMaterial color={color} /></mesh>}
      {!done && progress > 0 && (
        <mesh position={[0, 1.5, 0]} rotation={[0, 0, 0]}><boxGeometry args={[progress * 1.2, 0.1, 0.1]} /><meshBasicMaterial color="#2bff88" /></mesh>
      )}
      <pointLight position={[0, 1.6, 0]} color={color} intensity={done ? 0 : 3} distance={5} />
    </group>
  );
}

export function Stations() {
  const snap = useGame((s) => s.snap);
  const isZombie = useGame((s) => s.snap?.self?.role === 'zombie' && !s.snap?.self?.isPatientZero);
  if (!snap) return null;
  return (
    <group>
      {snap.objectives.flatMap((o) => o.stations.map((s) => <Station key={s.id} pos={s.pos} color={COLORS[o.type]} done={s.done} progress={s.progress} />))}
      {!isZombie && snap.pickups.filter((p) => p.active).map((p) => (
        <group key={p.id} position={p.pos}>
          <mesh position={[0, 0.35, 0]} rotation={[0, performance.now() / 1000, 0]} castShadow><boxGeometry args={[0.45, 0.3, 0.45]} /><meshStandardMaterial color={ITEM_COLORS[p.item]} emissive={ITEM_COLORS[p.item]} emissiveIntensity={0.5} /></mesh>
        </group>
      ))}
    </group>
  );
}

/** Reveal markers (zombie sense / howl / hints for zombies, detector pings for survivors). */
export function Reveals() {
  const reveals = useGame((s) => s.snap?.reveals ?? []);
  return (
    <group>
      {reveals.map((r, i) => (
        <group key={r.id + r.kind + i} position={[r.p[0], 0, r.p[2]]}>
          <mesh position={[0, 1.2, 0]}><cylinderGeometry args={[0.5, 0.5, 2.6, 12, 1, true]} /><meshBasicMaterial color={r.kind === 'detector' ? '#b5e48c' : r.kind === 'hint' ? '#ffb703' : '#ff3355'} transparent opacity={0.35} depthTest={false} side={THREE.DoubleSide} /></mesh>
          <mesh position={[0, 3.2, 0]}><octahedronGeometry args={[0.3]} /><meshBasicMaterial color={r.kind === 'detector' ? '#b5e48c' : '#ff3355'} depthTest={false} /></mesh>
        </group>
      ))}
    </group>
  );
}
