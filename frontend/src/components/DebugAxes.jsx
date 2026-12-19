import React, { Suspense } from 'react';
import { Text } from '@react-three/drei';

/**
 * Developer guides: coloured X/Y/Z axis arrows and direction labels at the
 * origin. Useful when checking movement directions, but they clutter the
 * game view, so the app shows them only when toggled on (header button or G).
 *
 * Note: drei's <Text> downloads its font from a CDN, so these labels need a
 * network connection. They sit in their own Suspense boundary so the rest of
 * the scene keeps rendering while the font loads (or if it never does).
 */
const DebugAxes = () => (
  <group>
    {/* Axis Indicators - 3D Arrows */}
    {/* X-axis (Red) - the drone's left is +X, its right is -X */}
    <mesh position={[15, 0.1, 0]} rotation={[0, 0, -Math.PI / 2]}>
      <coneGeometry args={[0.3, 1, 8]} />
      <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.5} />
    </mesh>
    <mesh position={[7.5, 0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.08, 0.08, 15, 16]} />
      <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.3} />
    </mesh>
    
    {/* Z-axis (Blue) - Forward/Back */}
    <mesh position={[0, 0.1, 15]} rotation={[0, 0, 0]}>
      <coneGeometry args={[0.3, 1, 8]} />
      <meshStandardMaterial color="#3b82f6" emissive="#3b82f6" emissiveIntensity={0.5} />
    </mesh>
    <mesh position={[0, 0.05, 7.5]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[0.08, 0.08, 15, 16]} />
      <meshStandardMaterial color="#3b82f6" emissive="#3b82f6" emissiveIntensity={0.3} />
    </mesh>
    
    {/* Y-axis (Green) - Altitude */}
    <mesh position={[0, 15, 0]} rotation={[0, 0, 0]}>
      <coneGeometry args={[0.3, 1, 8]} />
      <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={0.5} />
    </mesh>
    <mesh position={[0, 7.5, 0]}>
      <cylinderGeometry args={[0.08, 0.08, 15, 16]} />
      <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={0.3} />
    </mesh>
    
    {/* Labels face -Z so they read correctly from the cameras behind the drone.
        Coordinate System Labels - own Suspense so a slow/failed font fetch
        never blanks the whole Canvas */}
    <Suspense fallback={null}>
    <Text
      position={[16, 1, 0]}
      rotation={[0, Math.PI, 0]}
      fontSize={1.5}
      color="#ef4444"
      anchorX="center"
      anchorY="middle"
      outlineWidth={0.1}
      outlineColor="#000000"
    >
      LEFT (+X)
    </Text>
    <Text
      position={[-16, 1, 0]}
      rotation={[0, Math.PI, 0]}
      fontSize={1.5}
      color="#ef4444"
      anchorX="center"
      anchorY="middle"
      outlineWidth={0.1}
      outlineColor="#000000"
    >
      RIGHT (-X)
    </Text>
    <Text
      position={[0, 1, 16]}
      rotation={[0, Math.PI, 0]}
      fontSize={1.5}
      color="#3b82f6"
      anchorX="center"
      anchorY="middle"
      outlineWidth={0.1}
      outlineColor="#000000"
    >
      FORWARD (+Z)
    </Text>
    <Text
      position={[0, 1, -16]}
      rotation={[0, Math.PI, 0]}
      fontSize={1.5}
      color="#3b82f6"
      anchorX="center"
      anchorY="middle"
      outlineWidth={0.1}
      outlineColor="#000000"
    >
      BACK (-Z)
    </Text>
    <Text
      position={[0, 16, 0]}
      rotation={[0, Math.PI, 0]}
      fontSize={1.5}
      color="#10b981"
      anchorX="center"
      anchorY="middle"
      outlineWidth={0.1}
      outlineColor="#000000"
    >
      UP (+Y)
    </Text>
    <Text
      position={[-13, 0.3, -13]}
      rotation={[-Math.PI / 2, 0, 0]}
      fontSize={2}
      color="#60a5fa"
      anchorX="center"
      anchorY="middle"
      outlineWidth={0.15}
      outlineColor="#000000"
      opacity={0.7}
    >
      NEOPILOT
    </Text>
    </Suspense>
  </group>
);

export default DebugAxes;
