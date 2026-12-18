import React from 'react';
import { Environment, Lightformer } from '@react-three/drei';

/**
 * Procedural "photo studio" reflections for the grid (non-realistic) scene.
 *
 * Metals, glossy paint and lens glass only look real when they have something
 * to reflect. The realistic mode gets that from its HDR sky; this builds a
 * comparable soft-box rig from glowing panels, rendered once into a small
 * cube map. Nothing is downloaded, so it also works offline. It only feeds
 * reflections and ambient light: the background stays as it is.
 */
const StudioEnvironment = () => (
  <Environment resolution={256} frames={1}>
    <group rotation={[-Math.PI / 3, 0, 0]}>
      {/* Large overhead key soft-box */}
      <Lightformer form="rect" intensity={1.6} color="#ffffff" position={[0, 6, -2]} rotation={[Math.PI / 2, 0, 0]} scale={[12, 4, 1]} />
      {/* Long strip lights that draw crisp highlights along curved panels */}
      <Lightformer form="rect" intensity={3} color="#e0f2fe" position={[-6, 1, -1]} rotation={[0, Math.PI / 2, 0]} scale={[10, 0.6, 1]} />
      <Lightformer form="rect" intensity={3} color="#e0f2fe" position={[6, 1, -1]} rotation={[0, -Math.PI / 2, 0]} scale={[10, 0.6, 1]} />
      {/* Cool cyan and violet rim fills to match the UI palette */}
      <Lightformer form="ring" intensity={1.6} color="#22d3ee" position={[-4, -2, 6]} scale={3} />
      <Lightformer form="rect" intensity={0.6} color="#8b5cf6" position={[5, -1, 5]} scale={[4, 4, 1]} />
      {/* Dim floor bounce so undersides aren't pitch black */}
      <Lightformer form="rect" intensity={0.35} color="#64748b" position={[0, -6, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[20, 20, 1]} />
    </group>
  </Environment>
);

export default StudioEnvironment;
