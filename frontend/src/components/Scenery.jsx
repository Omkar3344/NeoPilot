import React, { useMemo } from 'react';
import { Instances, Instance, Clouds, Cloud } from '@react-three/drei';
import * as THREE from 'three';
import { inCourseCorridor } from './game/course';

// Small deterministic PRNG so the world looks the same every run
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Scatter points in a ring (avoids a central clearing so the drone has room)
function scatter(count, innerRadius, outerRadius, rand) {
  const items = [];
  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = innerRadius + rand() * (outerRadius - innerRadius);
    items.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      scale: 0.7 + rand() * 1.1,
      rot: rand() * Math.PI * 2,
      t: rand(),
    });
  }
  return items;
}

const GREENS = ['#3f6b2b', '#4a7c2f', '#5a8a3a', '#356024', '#619a45'];

// A field of low-poly conifer trees (trunk + foliage) rendered via instancing
function Trees({ rand, clearCourse }) {
  const trees = useMemo(
    () => scatter(140, 22, 340, rand).filter((t) => !(clearCourse && inCourseCorridor(t.x, t.z))),
    [rand, clearCourse]
  );

  return (
    <group>
      {/* Trunks */}
      <Instances limit={trees.length} castShadow receiveShadow>
        <cylinderGeometry args={[0.18, 0.28, 1.6, 6]} />
        <meshStandardMaterial color="#5b3a21" roughness={0.9} />
        {trees.map((t, i) => (
          <Instance
            key={`trunk-${i}`}
            position={[t.x, 0.8 * t.scale, t.z]}
            scale={[t.scale, t.scale, t.scale]}
          />
        ))}
      </Instances>

      {/* Foliage cones */}
      <Instances limit={trees.length} castShadow receiveShadow>
        <coneGeometry args={[1.1, 3.0, 7]} />
        <meshStandardMaterial roughness={0.85} />
        {trees.map((t, i) => (
          <Instance
            key={`foliage-${i}`}
            position={[t.x, (1.6 + 1.4) * t.scale, t.z]}
            scale={[t.scale, t.scale, t.scale]}
            rotation={[0, t.rot, 0]}
            color={GREENS[Math.floor(t.t * GREENS.length)]}
          />
        ))}
      </Instances>
    </group>
  );
}

// Scattered boulders for ground detail
function Rocks({ rand, clearCourse }) {
  const rocks = useMemo(
    () => scatter(70, 18, 320, rand).filter((r) => !(clearCourse && inCourseCorridor(r.x, r.z))),
    [rand, clearCourse]
  );
  return (
    <Instances limit={rocks.length} castShadow receiveShadow>
      <icosahedronGeometry args={[0.6, 0]} />
      <meshStandardMaterial color="#7d7468" roughness={1.0} flatShading />
      {rocks.map((r, i) => (
        <Instance
          key={`rock-${i}`}
          position={[r.x, 0.2 * r.scale, r.z]}
          scale={[r.scale * 1.2, r.scale * 0.8, r.scale]}
          rotation={[r.t * 3, r.rot, r.t * 2]}
        />
      ))}
    </Instances>
  );
}

// A ring of distant mountains forming the horizon
function Mountains({ rand }) {
  const peaks = useMemo(() => {
    const arr = [];
    const count = 26;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + rand() * 0.1;
      const radius = 620 + rand() * 160;
      const height = 90 + rand() * 130;
      arr.push({
        x: Math.cos(angle) * radius,
        z: Math.sin(angle) * radius,
        height,
        base: height * (0.75 + rand() * 0.4),
        shade: 0.32 + rand() * 0.18,
      });
    }
    return arr;
  }, [rand]);

  return (
    <group>
      {peaks.map((p, i) => (
        <mesh key={`mtn-${i}`} position={[p.x, p.height / 2 - 5, p.z]}>
          <coneGeometry args={[p.base, p.height, 5]} />
          <meshStandardMaterial
            color={new THREE.Color(p.shade * 0.9, p.shade, p.shade * 1.1)}
            roughness={1.0}
            flatShading
          />
        </mesh>
      ))}
    </group>
  );
}

// Circular landing pad at the origin so the drone has a clear reference point
function LandingPad() {
  return (
    <group position={[0, 0.02, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[6, 48]} />
        <meshStandardMaterial color="#2b2f36" roughness={0.7} metalness={0.1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[4.3, 4.8, 48]} />
        <meshStandardMaterial
          color="#f5c542"
          emissive="#f5c542"
          emissiveIntensity={0.3}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* "H" mark */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-1.1, 0.02, 0]}>
        <planeGeometry args={[0.5, 3]} />
        <meshStandardMaterial color="#f5c542" emissive="#f5c542" emissiveIntensity={0.25} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[1.1, 0.02, 0]}>
        <planeGeometry args={[0.5, 3]} />
        <meshStandardMaterial color="#f5c542" emissive="#f5c542" emissiveIntensity={0.25} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <planeGeometry args={[1.7, 0.5]} />
        <meshStandardMaterial color="#f5c542" emissive="#f5c542" emissiveIntensity={0.25} />
      </mesh>
    </group>
  );
}

/**
 * Full realistic outdoor environment: grassy ground, distant mountains,
 * scattered trees & rocks, drifting clouds and a landing pad. Kept lightweight
 * via instancing so it runs alongside the webcam/gesture pipeline.
 */
// Speckled grass texture drawn once on a canvas, tiled across the ground
function useGrassTexture() {
  return useMemo(() => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#4a7c2f';
    ctx.fillRect(0, 0, size, size);
    const rand = mulberry32(4242);
    for (let i = 0; i < 14000; i++) {
      const hue = 85 + rand() * 30;
      const sat = 30 + rand() * 25;
      const light = 20 + rand() * 18;
      ctx.fillStyle = `hsl(${hue}, ${sat}%, ${light}%)`;
      ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 1.5, 2 + rand() * 3);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(700, 700);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);
}

export default function Scenery({ clearCourse = false }) {
  const rand = useMemo(() => mulberry32(1337), []);
  const grass = useGrassTexture();

  return (
    <group>
      {/* Grassy ground */}
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[4000, 4000]} />
        <meshStandardMaterial map={grass} roughness={0.98} metalness={0.0} />
      </mesh>

      {/* Subtle darker undergrowth patch under the tree line for depth */}
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]}>
        <ringGeometry args={[60, 360, 64]} />
        <meshStandardMaterial color="#3d6626" roughness={1.0} transparent opacity={0.55} />
      </mesh>

      <LandingPad />
      <Mountains rand={rand} />
      <Trees rand={rand} clearCourse={clearCourse} />
      <Rocks rand={rand} clearCourse={clearCourse} />

      {/* Drifting clouds high above */}
      <Clouds material={THREE.MeshBasicMaterial} position={[0, 90, 0]}>
        <Cloud seed={1} bounds={[260, 20, 260]} volume={70} color="#ffffff" opacity={0.55} speed={0.15} segments={30} />
        <Cloud seed={7} bounds={[220, 18, 220]} volume={55} color="#f3ecff" opacity={0.4} speed={0.1} position={[120, 20, -80]} segments={24} />
      </Clouds>
    </group>
  );
}
