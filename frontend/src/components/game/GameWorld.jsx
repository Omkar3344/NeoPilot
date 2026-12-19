import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RINGS, RING_RADIUS, mineY, gameClock } from './course';

const RING_COLORS = {
  done: '#22c55e',
  next: '#22d3ee',
  later: '#f59e0b',
  finish: '#facc15',
};

function Ring({ ring, index, state }) {
  const mesh = useRef();
  const mat = useRef();
  const isFinish = index === RINGS.length - 1;
  const color = state === 'next' ? RING_COLORS.next
    : state === 'done' ? RING_COLORS.done
    : isFinish ? RING_COLORS.finish : RING_COLORS.later;

  useFrame(({ clock }) => {
    if (!mesh.current || !mat.current) return;
    const t = clock.elapsedTime;
    if (state === 'next') {
      mat.current.emissiveIntensity = 1.6 + Math.sin(t * 5) * 0.7;
      mesh.current.rotation.z = t * 0.6;
    } else {
      mat.current.emissiveIntensity = state === 'done' ? 0.25 : 0.55;
    }
  });

  return (
    <group position={[ring.x, ring.y, ring.z]}>
      {/* Torus faces +Z, the direction of travel */}
      <mesh ref={mesh} castShadow>
        <torusGeometry args={[RING_RADIUS, 0.28, 16, 64]} />
        <meshStandardMaterial
          ref={mat}
          color={color}
          emissive={color}
          emissiveIntensity={0.6}
          metalness={0.3}
          roughness={0.35}
          transparent
          opacity={state === 'done' ? 0.35 : 1}
        />
      </mesh>
      {/* Ring number marker below */}
      <mesh position={[0, -RING_RADIUS - 0.6, 0]}>
        <sphereGeometry args={[0.22, 12, 12]} />
        <meshBasicMaterial color={color} />
      </mesh>
      {/* Support pole down to the ground for depth cues */}
      <mesh position={[0, -(ring.y + RING_RADIUS) / 2 - 0.3, 0]}>
        <cylinderGeometry args={[0.06, 0.06, Math.max(0.01, ring.y - RING_RADIUS - 0.6), 6]} />
        <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.4} />
      </mesh>
    </group>
  );
}

/** A tall light beam over the next ring so it can be spotted from far away. */
function Beacon({ ring }) {
  const ref = useRef();
  useFrame(({ clock }) => {
    if (ref.current) ref.current.material.opacity = 0.16 + Math.sin(clock.elapsedTime * 3) * 0.06;
  });
  if (!ring) return null;
  return (
    <mesh ref={ref} position={[ring.x, ring.y + RING_RADIUS + 30, ring.z]}>
      <cylinderGeometry args={[0.5, 1.4, 60, 16, 1, true]} />
      <meshBasicMaterial
        color={RING_COLORS.next}
        transparent
        opacity={0.18}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

/** Striped radio tower with a blinking red light on top. */
function Tower({ tower }) {
  const light = useRef();
  const bands = 6;
  const bandH = tower.height / bands;
  useFrame(({ clock }) => {
    if (light.current) {
      light.current.material.color.set(Math.sin(clock.elapsedTime * 4) > 0 ? '#ff2d2d' : '#4a0a0a');
    }
  });
  return (
    <group position={[tower.x, 0, tower.z]}>
      {Array.from({ length: bands }, (_, i) => (
        <mesh key={i} position={[0, bandH * (i + 0.5), 0]} castShadow receiveShadow>
          <cylinderGeometry args={[tower.radius * (1 - i * 0.04), tower.radius * (1 - (i - 1) * 0.04), bandH, 20]} />
          <meshStandardMaterial color={i % 2 ? '#f8fafc' : '#dc2626'} roughness={0.6} metalness={0.1} />
        </mesh>
      ))}
      {/* Concrete base */}
      <mesh position={[0, 0.25, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[tower.radius * 1.6, tower.radius * 1.8, 0.5, 20]} />
        <meshStandardMaterial color="#6b7280" roughness={0.95} />
      </mesh>
      <mesh ref={light} position={[0, tower.height + 0.35, 0]}>
        <sphereGeometry args={[0.35, 12, 12]} />
        <meshBasicMaterial color="#ff2d2d" toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Floating spiked mine that bobs up and down. */
function Mine({ mine }) {
  const group = useRef();
  const core = useRef();
  const spikes = useMemo(() => {
    const dirs = [];
    const g = new THREE.IcosahedronGeometry(1, 0);
    const pos = g.attributes.position;
    const seen = new Set();
    for (let i = 0; i < pos.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(pos, i).normalize();
      const key = v.toArray().map((n) => n.toFixed(2)).join(',');
      if (!seen.has(key)) { seen.add(key); dirs.push(v); }
    }
    g.dispose();
    return dirs;
  }, []);

  useFrame(({ clock }) => {
    if (!group.current) return;
    group.current.position.y = mineY(mine, gameClock());
    group.current.rotation.y = clock.elapsedTime * 0.8;
    if (core.current) core.current.material.emissiveIntensity = 1.2 + Math.sin(clock.elapsedTime * 6) * 0.8;
  });

  return (
    <group ref={group} position={[mine.x, mine.baseY, mine.z]}>
      <mesh ref={core} castShadow>
        <sphereGeometry args={[mine.radius * 0.75, 24, 24]} />
        <meshStandardMaterial color="#1f2937" emissive="#ef4444" emissiveIntensity={1} metalness={0.7} roughness={0.3} />
      </mesh>
      {spikes.map((d, i) => (
        <mesh
          key={i}
          position={d.clone().multiplyScalar(mine.radius * 0.85)}
          quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)}
          castShadow
        >
          <coneGeometry args={[0.12, 0.45, 8]} />
          <meshStandardMaterial color="#9ca3af" metalness={0.8} roughness={0.25} />
        </mesh>
      ))}
    </group>
  );
}

/** Arrow floating ahead of the drone, pointing at the next ring. */
function GuideArrow({ dronePosition, target }) {
  const ref = useRef();
  const smoothed = useRef(new THREE.Vector3());
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  useFrame((_, delta) => {
    if (!ref.current) return;
    ref.current.visible = !!target;
    if (!target) return;
    const [x, y, z] = dronePosition;
    smoothed.current.lerp(new THREE.Vector3(x, y, z), 1 - Math.exp(-10 * Math.min(delta, 0.05)));
    const dir = new THREE.Vector3(target.x, target.y, target.z).sub(smoothed.current);
    const dist = dir.length();
    dir.normalize();
    ref.current.position.copy(smoothed.current).addScaledVector(dir, 2.2).add(new THREE.Vector3(0, 1.1, 0));
    ref.current.quaternion.setFromUnitVectors(up, dir);
    ref.current.visible = dist > RING_RADIUS + 2;
  });
  return (
    <mesh ref={ref}>
      <coneGeometry args={[0.22, 0.7, 12]} />
      <meshBasicMaterial color="#22d3ee" toneMapped={false} transparent opacity={0.9} />
    </mesh>
  );
}

/** Start/finish line painted next to the landing pad. */
function StartLine() {
  return (
    <group position={[0, 0.03, 8]}>
      {Array.from({ length: 16 }, (_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[-7.5 + i, 0, 0]}>
          <planeGeometry args={[1, 1]} />
          <meshStandardMaterial color={i % 2 ? '#111827' : '#f8fafc'} roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

export default function GameWorld({ game, dronePosition }) {
  const next = game.status === 'running' || game.status === 'ready' ? RINGS[game.nextRing] : null;
  return (
    <group>
      <StartLine />
      {RINGS.map((ring, i) => (
        <Ring
          key={i}
          ring={ring}
          index={i}
          state={i < game.nextRing ? 'done' : i === game.nextRing ? 'next' : 'later'}
        />
      ))}
      <Beacon ring={next} />
      {game.layout.towers.map((t, i) => <Tower key={`${game.layout.seed}-t${i}`} tower={t} />)}
      {game.layout.mines.map((m, i) => <Mine key={`${game.layout.seed}-m${i}`} mine={m} />)}
      {game.status === 'running' && <GuideArrow dronePosition={dronePosition} target={next} />}
    </group>
  );
}
