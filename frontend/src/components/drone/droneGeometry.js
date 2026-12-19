/**
 * Procedural geometry for the NeoPilot drone.
 *
 * Everything is generated in code (no downloaded model) so the drone is an
 * original design, loads instantly and works offline. Units: the airframe is
 * ~3.3 units across props, nose pointing +Z, up +Y.
 */
import * as THREE from 'three';

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const sgnPow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);

// ---------------------------------------------------------------------------
// Fuselage: a superellipsoid (rounded box) sculpted into an aerodynamic pod:
// narrower, lower nose; fuller shoulders; slightly tucked tail.
// ---------------------------------------------------------------------------
export const FUSELAGE = { halfLength: 0.8, halfWidth: 0.4, halfHeight: 0.19 };

/** Map a point on the unit sphere onto the fuselage surface. */
export function fuselagePoint(x, y, z, out = new THREE.Vector3()) {
  const { halfLength, halfWidth, halfHeight } = FUSELAGE;
  const sx = sgnPow(x, 0.6);
  const sz = sgnPow(z, 0.62);
  const sy = sgnPow(y, 0.75);

  const width = 1 - 0.34 * smoothstep(0.1, 1, sz) - 0.12 * smoothstep(0.35, 1, -sz);
  const top = 1 - 0.42 * smoothstep(0.05, 1, sz) - 0.18 * smoothstep(0.45, 1, -sz);
  const bottom = 1 - 0.3 * smoothstep(0.2, 1, sz) - 0.12 * smoothstep(0.5, 1, -sz);

  out.set(
    sx * halfWidth * width,
    sy * halfHeight * (sy > 0 ? top : bottom) - 0.025 * smoothstep(0.45, 1, sz),
    sz * halfLength
  );
  return out;
}

function deformSphere(geometry, fn) {
  const pos = geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    fn(v.x, v.y, v.z, v);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Upper shell, lower shell, or a surface patch (visor) of the fuselage. */
export function makeFuselageGeometry(part = 'top') {
  const ranges = {
    top: [0, Math.PI * 2, 0, Math.PI / 2],
    bottom: [0, Math.PI * 2, Math.PI / 2, Math.PI / 2],
    // Wrap-around black glass "face" on the nose
    visor: [Math.PI / 2 - 0.68, 1.36, Math.PI / 2 - 0.2, 0.3],
    // Smaller glass strip at the tail for the rear sensors
    rearVisor: [-Math.PI / 2 - 0.42, 0.84, Math.PI / 2 - 0.12, 0.2],
  }[part];
  const segments = part === 'top' || part === 'bottom' ? [128, 48] : [48, 12];
  const geo = new THREE.SphereGeometry(1, segments[0], segments[1], ...ranges);
  const inflate = part === 'visor' || part === 'rearVisor' ? 1.012 : 1;
  const insetBottom = part === 'bottom' ? 0.985 : 1;
  return deformSphere(geo, (x, y, z, out) => {
    fuselagePoint(x, y, z, out);
    out.x *= inflate * insetBottom;
    out.z *= inflate * insetBottom;
    if (inflate !== 1) out.y *= 1.04;
    return out;
  });
}

/** Point + outward normal on the fuselage at sphere angles (phi, theta). */
export function fuselageAnchor(phi, theta, lift = 0) {
  const s = (p, t) => [-Math.cos(p) * Math.sin(t), Math.cos(t), Math.sin(p) * Math.sin(t)];
  const p = fuselagePoint(...s(phi, theta));
  const a = fuselagePoint(...s(phi + 0.01, theta));
  const b = fuselagePoint(...s(phi, theta + 0.01));
  const normal = new THREE.Vector3().crossVectors(b.clone().sub(p), a.clone().sub(p)).normalize();
  if (normal.dot(p) < 0) normal.negate();
  return { position: p.addScaledVector(normal, lift), normal };
}

/** Curve along the shell seam, between two phi angles (radians). */
export function makeSeamCurve(phiFrom, phiTo, samples = 96, scale = 1.004) {
  const points = [];
  for (let i = 0; i <= samples; i++) {
    const phi = phiFrom + (phiTo - phiFrom) * (i / samples);
    const p = fuselagePoint(-Math.cos(phi), 0, Math.sin(phi));
    points.push(new THREE.Vector3(p.x * scale, p.y, p.z * scale));
  }
  return new THREE.CatmullRomCurve3(points, Math.abs(phiTo - phiFrom) >= Math.PI * 2 - 1e-6);
}

// ---------------------------------------------------------------------------
// Rounded "pebble" blocks (battery, camera head, gimbal parts)
// ---------------------------------------------------------------------------
export function makeRoundedBlock(hx, hy, hz, exponent = 0.35, detail = [48, 32]) {
  const geo = new THREE.SphereGeometry(1, detail[0], detail[1]);
  return deformSphere(geo, (x, y, z, out) =>
    out.set(sgnPow(x, exponent) * hx, sgnPow(y, exponent) * hy, sgnPow(z, exponent) * hz));
}

// ---------------------------------------------------------------------------
// Arms: tapered, slightly flattened aerofoil-section booms from body to motor
// ---------------------------------------------------------------------------
export function makeArmGeometry(root, tip, { rootWidth = 0.075, tipWidth = 0.05, rootDepth = 0.055, tipDepth = 0.04 } = {}) {
  const dir = new THREE.Vector3().subVectors(tip, root);
  const halfLen = dir.length() / 2;
  dir.normalize();

  // Built along +Y, so sphere UVs run around (u) and along (v) the arm:
  // that lets the carbon-fibre weave wrap the boom naturally.
  const geo = new THREE.SphereGeometry(1, 32, 48);
  deformSphere(geo, (x, y, z, out) => {
    const t = (y + 1) / 2; // 0 at root, 1 at tip
    const w = THREE.MathUtils.lerp(rootWidth, tipWidth, t);
    const d = THREE.MathUtils.lerp(rootDepth, tipDepth, t);
    return out.set(sgnPow(x, 0.75) * w, sgnPow(y, 0.35) * halfLen, sgnPow(z, 0.8) * d);
  });

  const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
  const vertical = new THREE.Vector3().crossVectors(side, dir).normalize();
  const basis = new THREE.Matrix4().makeBasis(side, dir, vertical);
  geo.applyMatrix4(basis);
  geo.translate((root.x + tip.x) / 2, (root.y + tip.y) / 2, (root.z + tip.z) / 2);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Lathe helper for round parts (motor pods, motor bells, lens, dome, feet)
// ---------------------------------------------------------------------------
export function makeLathe(profile, segments = 48) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Propeller blade: twisted, tapered, swept, with an elliptical tip
// ---------------------------------------------------------------------------
/**
 * @param spin +1 for a prop that turns with +rotation.y, -1 for the opposite.
 *   The leading edge is always the edge moving into the air, and it is raised
 *   so the blade "bites" downward like a real prop.
 * @param tipColor colour of the stripe painted near the tip (vertex colours)
 */
export function makeBladeGeometry({
  radius = 0.6,
  hubRadius = 0.045,
  spin = 1,
  pitch = 0.3,
  baseColor = '#1f2329',
  tipColor = '#e5e7eb',
} = {}) {
  const stations = 28;
  const ring = 14;
  const positions = [];
  const colors = [];
  const base = new THREE.Color(baseColor);
  const stripe = new THREE.Color(tipColor);

  for (let i = 0; i <= stations; i++) {
    const u = i / stations;
    const s = 1 - Math.pow(1 - u, 1.35); // denser stations near the tip
    const r = hubRadius + (radius - hubRadius) * s;

    let chord = 0.062 + 0.055 * Math.sin(Math.PI * Math.min(1, s / 0.95) * 0.62);
    if (s > 0.8) chord *= Math.sqrt(Math.max(0.0025, 1 - Math.pow((s - 0.8) / 0.2, 2)));
    const thickness = chord * (0.14 - 0.07 * s);
    const twist = Math.atan(pitch / (2 * Math.PI * r));
    const sweep = 0.05 * Math.pow(s, 2.2); // tip swept back toward the trailing edge
    const camber = chord * 0.035;
    const color = s > 0.86 && s < 0.93 ? stripe : base;

    for (let k = 0; k < ring; k++) {
      const a = (k / ring) * Math.PI * 2;
      const xc = 0.5 * Math.cos(a); // +0.5 = leading edge
      // Fuller near the leading edge, thin toward the trailing edge
      const yc = 0.5 * Math.sin(a) * thickness * (1 + 0.45 * Math.cos(a)) + camber * (1 - 4 * xc * xc);
      const zc = -xc * chord + sweep;
      // Twist about the span axis: leading edge (zc < 0) rises
      const y = yc * Math.cos(twist) - zc * Math.sin(twist);
      const z = yc * Math.sin(twist) + zc * Math.cos(twist);
      positions.push(r, y, spin > 0 ? z : -z);
      colors.push(color.r, color.g, color.b);
    }
  }

  const indices = [];
  for (let i = 0; i < stations; i++) {
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k;
      const b = i * ring + ((k + 1) % ring);
      const c = (i + 1) * ring + k;
      const d = (i + 1) * ring + ((k + 1) % ring);
      if (spin > 0) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
