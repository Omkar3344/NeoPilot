import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  makeFuselageGeometry,
  fuselageAnchor,
  makeSeamCurve,
  makeRoundedBlock,
  makeArmGeometry,
  makeLathe,
  makeBladeGeometry,
} from './drone/droneGeometry';
import {
  carbonFiberTexture,
  motorBellTexture,
  glowTexture,
  rotorDiscTexture,
  contactShadowTexture,
  downwashTexture,
  brandingTexture,
} from './drone/droneTextures';

/*
 * NeoPilot N1: an original, procedurally modelled camera quadcopter.
 *
 * Nose points +Z, right is +X (matching the simulator's axes). Aviation-
 * standard lighting: red on the left arm, green on the right, white strobes
 * at the rear. Props alternate spin direction like a real quad X, spool up and
 * blur into discs, the landing legs fold away after take-off, and the 3-axis
 * gimbal counter-rotates so the camera stays level while the body banks.
 */

const ACCENT = '#22d3ee';
const PROP_RADIUS = 0.6;
const LANDED_HEIGHT = 0.5;      // body centre height when sitting on its legs
const LEGS_STOW_HEIGHT = 0.95;  // legs fold away above this height

// Quad-X layout. spin: +1 turns with +rotation.y. Diagonal pairs match.
const MOTORS = [
  { pos: [-1.0, 0.05, 0.84], root: [-0.27, 0.0, 0.4], spin: -1, front: true, nav: 'red' },
  { pos: [1.0, 0.05, 0.84], root: [0.27, 0.0, 0.4], spin: 1, front: true, nav: 'green' },
  { pos: [-1.0, 0.05, -0.82], root: [-0.27, 0.0, -0.36], spin: 1, front: false, nav: 'strobe' },
  { pos: [1.0, 0.05, -0.82], root: [0.27, 0.0, -0.36], spin: -1, front: false, nav: 'strobe' },
];

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));

function useDroneAssets() {
  const assets = useMemo(() => {
    const tex = {
      carbon: carbonFiberTexture([3, 22]),
      bellFront: motorBellTexture(ACCENT),
      bellRear: motorBellTexture('#94a3b8'),
      glow: glowTexture(),
      discFront: rotorDiscTexture(ACCENT),
      discRear: rotorDiscTexture('#e5e7eb'),
      shadow: contactShadowTexture(),
      downwash: downwashTexture(),
      brand: brandingTexture(),
    };

    const geo = {
      shellTop: makeFuselageGeometry('top'),
      shellBottom: makeFuselageGeometry('bottom'),
      visor: makeFuselageGeometry('visor'),
      rearVisor: makeFuselageGeometry('rearVisor'),
      seam: new THREE.TubeGeometry(makeSeamCurve(0, Math.PI * 2, 160, 1.002), 160, 0.006, 6, true),
      stripRight: new THREE.TubeGeometry(makeSeamCurve(Math.PI - 1.1, Math.PI + 0.95, 80, 1.008), 80, 0.0065, 8, false),
      stripLeft: new THREE.TubeGeometry(makeSeamCurve(1.1, -0.95, 80, 1.008), 80, 0.0065, 8, false),
      arms: MOTORS.map((m) => makeArmGeometry(new THREE.Vector3(...m.root), new THREE.Vector3(...m.pos))),
      pod: makeLathe([[0, -0.095], [0.05, -0.092], [0.09, -0.075], [0.112, -0.045], [0.118, 0], [0.116, 0.035], [0.106, 0.048], [0, 0.05]]),
      stator: makeLathe([[0, 0.05], [0.1, 0.05], [0.1, 0.066], [0.09, 0.07], [0, 0.07]]),
      bell: makeLathe([[0.093, 0.07], [0.097, 0.078], [0.097, 0.092], [0.097, 0.106], [0.097, 0.12], [0.097, 0.134], [0.097, 0.148], [0.092, 0.156], [0.07, 0.16], [0, 0.162]]),
      spinner: makeLathe([[0.04, 0], [0.042, 0.012], [0.034, 0.026], [0.018, 0.036], [0, 0.039]], 32),
      bladeFront: [-1, 1].map((spin) => makeBladeGeometry({ radius: PROP_RADIUS, spin, tipColor: ACCENT })),
      bladeRear: [-1, 1].map((spin) => makeBladeGeometry({ radius: PROP_RADIUS, spin, tipColor: '#e5e7eb' })),
      disc: new THREE.CircleGeometry(PROP_RADIUS, 64),
      leg: makeLathe([[0, 0.014], [0.03, 0.004], [0.032, -0.03], [0.026, -0.2], [0.018, -0.4], [0, -0.41]], 24),
      foot: makeRoundedBlock(0.034, 0.016, 0.034, 0.45, [24, 12]),
      battery: makeRoundedBlock(0.2, 0.06, 0.29, 0.28),
      ridge: makeRoundedBlock(0.16, 0.006, 0.008, 0.4, [24, 12]),
      batteryLed: makeRoundedBlock(0.011, 0.006, 0.004, 0.4, [16, 8]),
      brandPlane: new THREE.PlaneGeometry(0.3, 0.075),
      gpsDome: makeLathe([[0.07, 0], [0.068, 0.012], [0.05, 0.026], [0.025, 0.033], [0, 0.035]], 40),
      sensorRing: makeLathe([[0.026, -0.002], [0.026, 0.004], [0.019, 0.006], [0.019, 0.0]], 32),
      sensorGlass: new THREE.SphereGeometry(0.019, 24, 12, 0, Math.PI * 2, 0, 0.7),
      led: new THREE.SphereGeometry(0.016, 16, 10),
      // Gimbal
      damper: makeRoundedBlock(0.09, 0.012, 0.065, 0.3, [32, 16]),
      yawMotor: makeLathe([[0, -0.012], [0.042, -0.012], [0.045, -0.02], [0.045, -0.048], [0.04, -0.055], [0, -0.055]], 32),
      yokeBar: makeRoundedBlock(0.07, 0.012, 0.022, 0.35, [24, 12]),
      yokeArm: makeRoundedBlock(0.012, 0.07, 0.026, 0.35, [16, 24]),
      head: makeRoundedBlock(0.105, 0.078, 0.085, 0.3),
      pitchMotor: makeLathe([[0, 0], [0.04, 0], [0.042, 0.008], [0.042, 0.022], [0.036, 0.028], [0, 0.028]], 32),
      lensBarrel: makeLathe([[0.062, -0.01], [0.064, 0.01], [0.064, 0.03], [0.058, 0.038], [0.047, 0.04], [0.044, 0.034]], 48),
      lensGlass: new THREE.SphereGeometry(0.05, 40, 16, 0, Math.PI * 2, 0, 0.62),
      tinyLed: new THREE.SphereGeometry(0.008, 12, 8),
      ground: new THREE.PlaneGeometry(1, 1),
    };

    const physical = (p) => new THREE.MeshPhysicalMaterial(p);
    const emissive = (color, intensity = 2) =>
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, toneMapped: false });
    const sprite = (color) =>
      new THREE.SpriteMaterial({ map: tex.glow, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });

    const mat = {
      // Gunmetal metallic paint under a glossy clear coat
      paint: physical({ color: '#3d444f', metalness: 0.5, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.05 }),
      // Satin black polymer underside
      underside: physical({ color: '#14161a', metalness: 0.15, roughness: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.4 }),
      carbon: physical({ map: tex.carbon, metalness: 0.3, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.03 }),
      glass: physical({ color: '#05070b', metalness: 0.2, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 }),
      lens: physical({
        color: '#0a1020', metalness: 0.1, roughness: 0.02, clearcoat: 1,
        iridescence: 1, iridescenceIOR: 1.45, iridescenceThicknessRange: [250, 700],
      }),
      anodized: physical({ color: '#2b3038', metalness: 0.85, roughness: 0.32 }),
      chrome: physical({ color: '#dfe4ea', metalness: 1, roughness: 0.1 }),
      bellFront: physical({ map: tex.bellFront, metalness: 0.9, roughness: 0.28 }),
      bellRear: physical({ map: tex.bellRear, metalness: 0.9, roughness: 0.28 }),
      rubber: physical({ color: '#0b0c0e', roughness: 0.92 }),
      battery: physical({ color: '#262b33', metalness: 0.35, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
      brand: new THREE.MeshBasicMaterial({ map: tex.brand, transparent: true, depthWrite: false, toneMapped: false }),
      bladeFront: physical({ vertexColors: true, metalness: 0.1, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.1, side: THREE.DoubleSide, transparent: true }),
      bladeRear: physical({ vertexColors: true, metalness: 0.1, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.1, side: THREE.DoubleSide, transparent: true }),
      discFront: new THREE.MeshBasicMaterial({ map: tex.discFront, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
      discRear: new THREE.MeshBasicMaterial({ map: tex.discRear, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
      accent: emissive(ACCENT, 1.2),
      navRed: emissive('#ff2d2d'),
      navGreen: emissive('#22ff88'),
      strobe: emissive('#ffffff', 0),
      batteryOn: emissive('#e2fbe8', 1.6),
      batteryLow: emissive('#ff3b3b', 1.6),
      batteryOff: physical({ color: '#1c2026', roughness: 0.4 }),
      rec: emissive('#ff2020', 0),
      groundShadow: new THREE.MeshBasicMaterial({ map: tex.shadow, transparent: true, depthWrite: false, opacity: 0.6 }),
      downwash: [0, 1].map(() => new THREE.MeshBasicMaterial({ map: tex.downwash, color: '#cbd5e1', transparent: true, depthWrite: false, opacity: 0 })),
      glowRed: sprite('#ff2d2d'),
      glowGreen: sprite('#22ff88'),
      glowStrobe: sprite('#ffffff'),
      glowAccent: sprite(ACCENT),
      glowRec: sprite('#ff2020'),
    };

    // Anchor points on the sculpted shell for sensors and the GPS dome
    const anchors = {
      frontEyes: [-0.3, 0.3].map((d) => fuselageAnchor(Math.PI / 2 + d, Math.PI / 2 - 0.06, 0.002)),
      rearEyes: [-0.2, 0.2].map((d) => fuselageAnchor(-Math.PI / 2 + d, Math.PI / 2 - 0.02, 0.002)),
      bottomEyes: [-0.35, 0.35].map((d) => fuselageAnchor(-Math.PI / 2 + d, Math.PI - 0.55, 0.001)),
      gps: fuselageAnchor(Math.PI / 2, 0.55, -0.004),
    };

    return { tex, geo, mat, anchors };
  }, []);

  // Free GPU memory if the drone is unmounted (e.g. switching to FPV view)
  useEffect(() => () => {
    const disposeAll = (obj) => Object.values(obj).forEach((v) =>
      Array.isArray(v) ? v.forEach((x) => x?.dispose?.()) : v?.dispose?.());
    disposeAll(assets.tex);
    disposeAll(assets.geo);
    disposeAll(assets.mat);
  }, [assets]);

  return assets;
}

/** A small round sensor window (ring + dark glass) facing along `normal`. */
function SensorEye({ anchor, geo, mat }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.position.copy(anchor.position);
    ref.current.lookAt(anchor.position.clone().add(anchor.normal));
  }, [anchor]);
  return (
    <group ref={ref}>
      <group rotation={[Math.PI / 2, 0, 0]}>
        <mesh geometry={geo.sensorRing} material={mat.chrome} />
        <mesh geometry={geo.sensorGlass} material={mat.lens} position={[0, -0.006, 0]} />
      </group>
    </group>
  );
}

const DroneModel = ({ position, rotation, isFlying, batteryLevel = 100 }) => {
  const { geo, mat, anchors } = useDroneAssets();

  const rootRef = useRef();
  const bodyRef = useRef();
  const gimbalHeadRef = useRef();
  const propRefs = useRef([]);
  const legRefs = useRef([]);
  const shadowRef = useRef();
  const downwashRefs = useRef([]);
  const strobeSprites = useRef([]);
  const recSprite = useRef();
  const accentSprites = useRef([]);

  const state = useRef({
    pos: new THREE.Vector3(0, LANDED_HEIGHT, 0),
    pitch: 0, roll: 0, yaw: 0,
    rpm: 0, legs: 0, initialised: false,
  });

  // Battery gauge: 4 LEDs, like a real smart battery
  const litLeds = Math.max(0, Math.min(4, Math.ceil(batteryLevel / 25)));
  const batteryLow = batteryLevel < 25;

  useFrame((frame, rawDelta) => {
    const s = state.current;
    const dt = Math.min(rawDelta, 0.05);
    const t = frame.clock.elapsedTime;

    // ---- Motors: spool up / wind down ----------------------------------
    const rpmTarget = isFlying ? 1 : 0;
    s.rpm += Math.sign(rpmTarget - s.rpm) * Math.min(Math.abs(rpmTarget - s.rpm), (isFlying ? 1.2 : 0.45) * dt);

    // ---- Target pose from the simulator --------------------------------
    // The simulator jumps straight to hover height on take-off; hold the
    // drone on its legs until the rotors have spooled up, then let it climb.
    const liftGate = isFlying ? smoothstep(0.3, 0.8, s.rpm) : 0;
    const flightY = Math.max(position.y || 0, LANDED_HEIGHT);
    const targetY = LANDED_HEIGHT + (flightY - LANDED_HEIGHT) * liftGate;
    const target = new THREE.Vector3(position.x || 0, targetY, position.z || 0);
    if (!s.initialised || s.pos.distanceTo(target) > 5) {
      s.pos.copy(target); // first frame or a reset: snap instead of gliding
      s.initialised = true;
    } else {
      s.pos.x = damp(s.pos.x, target.x, 7, dt);
      s.pos.y = damp(s.pos.y, target.y, 5, dt);
      s.pos.z = damp(s.pos.z, target.z, 7, dt);
    }
    const toRad = Math.PI / 180;
    s.pitch = damp(s.pitch, (rotation.pitch || 0) * toRad, 6, dt);
    // Sim roll < 0 = banking right. The drone's right side is -X, which a
    // positive rotation about the nose (+Z) axis lowers, hence the minus.
    s.roll = damp(s.roll, -(rotation.roll || 0) * toRad, 6, dt);
    s.yaw = damp(s.yaw, (rotation.yaw || 0) * toRad, 6, dt);

    const airborne = smoothstep(LANDED_HEIGHT + 0.02, LANDED_HEIGHT + 0.6, s.pos.y);

    // ---- Body: position, attitude and a living hover wobble ------------
    const wobble = airborne * s.rpm;
    rootRef.current.position.set(
      s.pos.x,
      s.pos.y + wobble * (Math.sin(t * 1.7) * 0.016 + Math.sin(t * 3.3 + 1.3) * 0.005),
      s.pos.z
    );
    rootRef.current.rotation.y = s.yaw;
    bodyRef.current.rotation.set(
      s.pitch + wobble * Math.sin(t * 2.3) * 0.007,
      0,
      s.roll + wobble * Math.sin(t * 1.9 + 2) * 0.008
    );

    // Gimbal keeps the camera level against body pitch/roll
    if (gimbalHeadRef.current) {
      gimbalHeadRef.current.rotation.set(-bodyRef.current.rotation.x + 0.12, 0, -bodyRef.current.rotation.z);
    }

    // ---- Props: spin, fade blades into a blurred disc -------------------
    const omega = s.rpm > 0.001 ? (0.15 + 0.85 * s.rpm) * 40 : 0;
    propRefs.current.forEach((prop, i) => {
      if (prop) prop.rotation.y += MOTORS[i].spin * omega * (1 + i * 0.013) * dt;
    });
    const blur = smoothstep(0.35, 0.85, s.rpm);
    mat.bladeFront.opacity = mat.bladeRear.opacity = 1 - 0.86 * blur;
    mat.discFront.opacity = mat.discRear.opacity = blur * 0.7;

    // ---- Landing gear folds away once clear of the ground --------------
    const legsTarget = isFlying && s.pos.y > LEGS_STOW_HEIGHT ? 1 : 0;
    s.legs = damp(s.legs, legsTarget, legsTarget ? 2.5 : 5, dt);
    const legAngle = THREE.MathUtils.lerp(0.17, -1.45, s.legs);
    legRefs.current.forEach((leg) => { if (leg) leg.rotation.z = legAngle; });

    // ---- Lights ---------------------------------------------------------
    const armed = smoothstep(0.02, 0.3, s.rpm);
    const navLevel = 0.5 + 2.5 * armed;
    mat.navRed.emissiveIntensity = mat.navGreen.emissiveIntensity = navLevel;
    mat.glowRed.opacity = mat.glowGreen.opacity = 0.25 + 0.65 * armed;

    // Aviation-style double flash every 1.4 s on the rear strobes
    const phase = t % 1.4;
    const flash = armed > 0.5 && (phase < 0.05 || (phase > 0.16 && phase < 0.21)) ? 1 : 0;
    mat.strobe.emissiveIntensity = 0.15 + flash * 6;
    strobeSprites.current.forEach((sp) => {
      if (!sp) return;
      sp.material.opacity = flash;
      sp.scale.setScalar(0.25 + flash * 0.35);
    });

    const breathe = 0.5 + 0.5 * Math.sin(t * 2.2);
    mat.accent.emissiveIntensity = 0.5 + armed * (1.2 + 0.5 * breathe);
    accentSprites.current.forEach((sp) => { if (sp) sp.material.opacity = 0.1 + armed * 0.3; });

    // Recording LED on the gimbal camera blinks while flying
    const rec = armed > 0.5 && t % 1 < 0.5 ? 1 : 0;
    mat.rec.emissiveIntensity = rec * 4;
    if (recSprite.current) recSprite.current.material.opacity = rec * 0.9;

    // Low battery: the last LED blinks red
    mat.batteryLow.emissiveIntensity = batteryLow ? (t % 0.8 < 0.4 ? 2.5 : 0.1) : 1.6;

    // ---- Ground effects: contact shadow + rotor downwash ripples ---------
    const height = s.pos.y;
    if (shadowRef.current) {
      shadowRef.current.position.set(s.pos.x, 0.012, s.pos.z);
      shadowRef.current.scale.setScalar(2.4 + height * 0.35);
      mat.groundShadow.opacity = 0.08 + 0.62 * Math.exp(-(height - LANDED_HEIGHT) * 0.35);
    }
    const proximity = (1 - smoothstep(1.0, 5.0, height)) * blur;
    downwashRefs.current.forEach((ring, i) => {
      if (!ring) return;
      const p = (t * 0.85 + i * 0.5) % 1;
      ring.position.set(s.pos.x, 0.014 + i * 0.001, s.pos.z);
      ring.scale.setScalar(1.2 + p * 3.2);
      mat.downwash[i].opacity = (1 - p) * p * 4 * 0.16 * proximity;
    });
  });

  const motorTop = 0.162;

  return (
    <>
      <group ref={rootRef}>
        <group ref={bodyRef}>
          {/* ---------------- Fuselage ---------------- */}
          <mesh geometry={geo.shellTop} material={mat.paint} castShadow receiveShadow />
          <mesh geometry={geo.shellBottom} material={mat.underside} castShadow receiveShadow />
          <mesh geometry={geo.seam} material={mat.rubber} />
          <mesh geometry={geo.stripRight} material={mat.accent} />
          <mesh geometry={geo.stripLeft} material={mat.accent} />
          {/* Glow where the side light strips are brightest */}
          {[[0.36, 0.0, 0.12], [-0.36, 0.0, 0.12]].map((p, i) => (
            <sprite key={`ag-${i}`} ref={(el) => (accentSprites.current[i] = el)} material={mat.glowAccent} position={p} scale={[0.5, 0.12, 1]} />
          ))}

          {/* Black glass sensor visors, front and rear */}
          <mesh geometry={geo.visor} material={mat.glass} />
          <mesh geometry={geo.rearVisor} material={mat.glass} />
          {anchors.frontEyes.map((a, i) => <SensorEye key={`fe-${i}`} anchor={a} geo={geo} mat={mat} />)}
          {anchors.rearEyes.map((a, i) => <SensorEye key={`re-${i}`} anchor={a} geo={geo} mat={mat} />)}
          {anchors.bottomEyes.map((a, i) => <SensorEye key={`be-${i}`} anchor={a} geo={geo} mat={mat} />)}

          {/* GPS dome */}
          <mesh geometry={geo.gpsDome} material={mat.paint} position={anchors.gps.position} castShadow />

          {/* ---------------- Smart battery (top, rear) ---------------- */}
          <group position={[0, 0.152, -0.31]}>
            <mesh geometry={geo.battery} material={mat.battery} castShadow receiveShadow />
            {[0, 1, 2, 3, 4].map((i) => (
              <mesh key={`ridge-${i}`} geometry={geo.ridge} material={mat.rubber} position={[0, 0.061, -0.2 - i * 0.02]} />
            ))}
            <mesh geometry={geo.brandPlane} material={mat.brand} position={[0, 0.0612, 0.08]} rotation={[-Math.PI / 2, 0, Math.PI]} />
            {[0, 1, 2, 3].map((i) => {
              const lit = i < litLeds;
              const material = !lit ? mat.batteryOff : batteryLow && i === 0 ? mat.batteryLow : mat.batteryOn;
              return <mesh key={`bl-${i}`} geometry={geo.batteryLed} material={material} position={[-0.045 + i * 0.03, 0.01, -0.291]} />;
            })}
          </group>

          {/* ---------------- Arms, motors, props, legs ---------------- */}
          {MOTORS.map((m, i) => {
            const outward = Math.atan2(-(m.pos[2] - m.root[2]), m.pos[0] - m.root[0]);
            const navMat = m.nav === 'red' ? mat.navRed : m.nav === 'green' ? mat.navGreen : mat.strobe;
            const glowMat = m.nav === 'red' ? mat.glowRed : m.nav === 'green' ? mat.glowGreen : mat.glowStrobe;
            const blades = m.front ? geo.bladeFront : geo.bladeRear;
            const bladeGeo = blades[m.spin > 0 ? 1 : 0];
            return (
              <group key={`motor-${i}`}>
                <mesh geometry={geo.arms[i]} material={mat.carbon} castShadow receiveShadow />
                <group position={m.pos}>
                  {/* Motor nacelle */}
                  <mesh geometry={geo.pod} material={mat.paint} castShadow receiveShadow />
                  {/* Brushless outrunner: stator, bell with cooling slots */}
                  <mesh geometry={geo.stator} material={mat.anodized} castShadow />
                  <mesh geometry={geo.bell} material={m.front ? mat.bellFront : mat.bellRear} castShadow />

                  {/* Nav light on the nacelle: forward-facing at the front, aft at the rear */}
                  <group position={[0, -0.03, m.front ? 0.112 : -0.112]}>
                    <mesh geometry={geo.led} material={navMat} />
                    <sprite
                      ref={(el) => { if (m.nav === 'strobe') strobeSprites.current[i - 2] = el; }}
                      material={glowMat}
                      scale={m.nav === 'strobe' ? [0.25, 0.25, 1] : [0.32, 0.32, 1]}
                    />
                  </group>

                  {/* Spinning rotor: hub + three twisted blades */}
                  <group ref={(el) => (propRefs.current[i] = el)} position={[0, motorTop, 0]} rotation={[0, i * 0.7, 0]}>
                    <mesh geometry={geo.spinner} material={mat.chrome} castShadow />
                    {[0, 1, 2].map((b) => (
                      <mesh
                        key={`blade-${b}`}
                        geometry={bladeGeo}
                        material={m.front ? mat.bladeFront : mat.bladeRear}
                        position={[0, 0.014, 0]}
                        rotation={[0, (b * Math.PI * 2) / 3, 0]}
                      />
                    ))}
                  </group>
                  {/* Motion-blur disc that fades in at speed */}
                  <mesh
                    geometry={geo.disc}
                    material={m.front ? mat.discFront : mat.discRear}
                    position={[0, motorTop + 0.016, 0]}
                    rotation={[-Math.PI / 2, 0, 0]}
                    renderOrder={2}
                  />

                  {/* Retractable landing leg (hinged at the nacelle base) */}
                  <group position={[0, -0.09, 0]} rotation={[0, outward, 0]}>
                    <group ref={(el) => (legRefs.current[i] = el)} rotation={[0, 0, 0.17]}>
                      <mesh geometry={geo.leg} material={mat.anodized} castShadow />
                      <mesh geometry={geo.foot} material={mat.rubber} position={[0, -0.418, 0]} rotation={[0, 0, -0.17]} castShadow />
                    </group>
                  </group>
                </group>
              </group>
            );
          })}

          {/* ---------------- 3-axis gimbal camera ---------------- */}
          <group position={[0, -0.135, 0.56]}>
            <mesh geometry={geo.damper} material={mat.underside} />
            <mesh geometry={geo.yawMotor} material={mat.anodized} castShadow />
            <mesh geometry={geo.yokeBar} material={mat.anodized} position={[0.06, -0.062, 0.03]} castShadow />
            <mesh geometry={geo.yokeArm} material={mat.anodized} position={[0.128, -0.118, 0.05]} castShadow />
            <group ref={gimbalHeadRef} position={[0, -0.15, 0.07]}>
              <mesh geometry={geo.head} material={mat.battery} castShadow />
              <mesh geometry={geo.pitchMotor} material={mat.anodized} position={[0.104, 0, 0]} rotation={[0, 0, -Math.PI / 2]} />
              <group position={[0, -0.004, 0.08]} rotation={[Math.PI / 2, 0, 0]}>
                <mesh geometry={geo.lensBarrel} material={mat.chrome} />
                <mesh geometry={geo.lensGlass} material={mat.lens} position={[0, 0.006, 0]} />
              </group>
              <group position={[0.07, 0.05, 0.072]}>
                <mesh geometry={geo.tinyLed} material={mat.rec} />
                <sprite ref={recSprite} material={mat.glowRec} scale={[0.09, 0.09, 1]} />
              </group>
            </group>
          </group>
        </group>
      </group>

      {/* Ground contact shadow and downwash ripples (stay flat on the ground) */}
      <mesh ref={shadowRef} geometry={geo.ground} material={mat.groundShadow} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} />
      {[0, 1].map((i) => (
        <mesh
          key={`dw-${i}`}
          ref={(el) => (downwashRefs.current[i] = el)}
          geometry={geo.ground}
          material={mat.downwash[i]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={1}
        />
      ))}
    </>
  );
};

export default DroneModel;
