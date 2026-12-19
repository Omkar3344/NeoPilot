/*
 * SVG flight instruments for the NeoPilot HUD.
 *
 * Simulator conventions (backend/drone_simulator.py): pitch > 0 = nose down
 * (moving forward), roll < 0 = right side down (moving right), yaw rotates the
 * nose from +Z toward +X. Instruments convert to the usual pilot conventions.
 */
import React from 'react';

const C = '#22d3ee';
const SOFT = 'rgba(34,211,238,0.55)';
const FAINT = 'rgba(34,211,238,0.22)';
const TEXT = '#e6fbff';
const AMBER = '#fbbf24';

const wrap360 = (d) => ((d % 360) + 360) % 360;

// ---------------------------------------------------------------------------
// Heading tape (top centre)
// ---------------------------------------------------------------------------
const CARDINALS = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };

export function HeadingTape({ heading = 0, width = 440 }) {
  const h = wrap360(heading);
  const span = 100;
  const ppd = width / span;
  const cx = width / 2;
  const items = [];
  const start = Math.floor((h - span / 2) / 5) * 5;
  for (let d = start; d <= h + span / 2; d += 5) {
    const x = cx + (d - h) * ppd;
    const n = wrap360(d);
    const major = n % 15 === 0;
    items.push(<line key={`t${d}`} x1={x} x2={x} y1={major ? 15 : 21} y2={28} stroke={major ? C : SOFT} strokeWidth={major ? 1.5 : 1} />);
    if (n % 30 === 0) {
      const card = CARDINALS[n];
      items.push(
        <text key={`l${d}`} x={x} y={10} textAnchor="middle" fontSize={card ? 12 : 10} fontWeight={card ? 700 : 500} fill={card ? TEXT : SOFT}>
          {card || String(n / 10).padStart(2, '0')}
        </text>
      );
    }
  }
  return (
    <svg className="hud-svg" width={width} height={62} viewBox={`0 0 ${width} 62`}>
      <defs>
        <linearGradient id="hdg-fade" x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.18" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.82" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="hdg-mask"><rect width={width} height={30} fill="url(#hdg-fade)" /></mask>
      </defs>
      <g mask="url(#hdg-mask)">
        <line x1={0} x2={width} y1={28} y2={28} stroke={FAINT} />
        {items}
      </g>
      <polygon points={`${cx - 6},38 ${cx + 6},38 ${cx},31`} fill={C} />
      <rect x={cx - 30} y={40} width={60} height={20} fill="rgba(4,16,26,0.75)" stroke={C} />
      <text x={cx} y={55} textAnchor="middle" fontSize={14} fontWeight={700} fill={TEXT}>
        {String(Math.round(h) % 360).padStart(3, '0')}°
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Vertical tape (speed on the left, altitude on the right)
// ---------------------------------------------------------------------------
export function VerticalTape({
  value = 0, side = 'left', span = 20, minor = 1, major = 5, height = 260,
  min = null, decimals = 1, groundBand = false,
}) {
  const width = 92;
  const ppu = height / span;
  const cy = height / 2;
  const right = side === 'left'; // ticks face the screen centre
  const tickX = right ? width - 2 : 2;
  const dir = right ? -1 : 1;
  const items = [];
  const start = Math.floor((value - span / 2) / minor) * minor;
  for (let v = start; v <= value + span / 2 + 1e-6; v += minor) {
    const vv = Math.round(v / minor) * minor;
    if (min !== null && vv < min) continue;
    const y = cy - (vv - value) * ppu;
    const isMajor = Math.abs(vv % major) < 1e-6;
    items.push(
      <line key={`t${vv}`} x1={tickX} x2={tickX + dir * (isMajor ? 16 : 8)} y1={y} y2={y} stroke={isMajor ? C : SOFT} strokeWidth={isMajor ? 1.5 : 1} />
    );
    if (isMajor) {
      items.push(
        <text key={`l${vv}`} x={tickX + dir * 22} y={y + 4} textAnchor={right ? 'end' : 'start'} fontSize={11} fill={SOFT}>
          {vv}
        </text>
      );
    }
  }
  const groundY = min !== null ? cy - (min - value) * ppu : null;
  // Readout box with a pointer aimed at the tape's index line
  const box = right
    ? `M4,${cy - 14} H${width - 14} L${width - 2},${cy} L${width - 14},${cy + 14} H4 Z`
    : `M${width - 4},${cy - 14} H14 L2,${cy} L14,${cy + 14} H${width - 4} Z`;
  const boxCenter = right ? (4 + width - 14) / 2 : (14 + width - 4) / 2;

  return (
    <svg className="hud-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <defs>
        <linearGradient id={`tape-fade-${side}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.15" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.85" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id={`tape-mask-${side}`}><rect width={width} height={height} fill={`url(#tape-fade-${side})`} /></mask>
        <pattern id="ground-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="8" stroke={AMBER} strokeOpacity="0.45" strokeWidth="2" />
        </pattern>
      </defs>
      <g mask={`url(#tape-mask-${side})`}>
        <line x1={tickX} x2={tickX} y1={0} y2={height} stroke={FAINT} />
        {groundBand && groundY !== null && groundY < height && (
          <rect x={right ? width - 20 : 2} y={Math.max(0, groundY)} width={18} height={height - Math.max(0, groundY)} fill="url(#ground-hatch)" />
        )}
        {items}
      </g>
      <path d={box} fill="rgba(4,16,26,0.85)" stroke={C} strokeWidth={1.5} />
      <text x={boxCenter} y={cy + 6} textAnchor="middle" fontSize={17} fontWeight={700} fill={TEXT}>
        {Math.max(min ?? -Infinity, value).toFixed(decimals)}
      </text>
    </svg>
  );
}

/** Vertical-speed bar shown beside the altitude tape. */
export function VerticalSpeedBar({ value = 0, height = 260, limit = 4 }) {
  const cy = height / 2;
  const scale = (height / 2 - 18) / limit;
  const v = Math.max(-limit, Math.min(limit, value));
  const len = Math.abs(v) * scale;
  const color = v >= 0 ? '#22d3ee' : AMBER;
  return (
    <svg className="hud-svg" width={22} height={height} viewBox={`0 0 22 ${height}`}>
      {[-limit, -limit / 2, 0, limit / 2, limit].map((m) => (
        <line key={m} x1={2} x2={m === 0 ? 14 : 8} y1={cy - m * scale} y2={cy - m * scale} stroke={m === 0 ? C : SOFT} />
      ))}
      <rect x={10} y={v >= 0 ? cy - len : cy} width={5} height={Math.max(1, len)} fill={color} />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Attitude: compact ball (third-person) and full pitch ladder (FPV)
// ---------------------------------------------------------------------------
function horizonTransform(pitch, roll, ppd, cx, cy) {
  // roll (sim) < 0 when banking right -> horizon rotates counter-clockwise
  // pitch (sim) > 0 = nose down -> horizon moves up
  return `rotate(${roll} ${cx} ${cy}) translate(0 ${-pitch * ppd})`;
}

function RollScale({ cx, cy, r, roll }) {
  const marks = [-45, -30, -20, -10, 0, 10, 20, 30, 45];
  return (
    <g>
      {marks.map((m) => {
        const a = ((m - 90) * Math.PI) / 180;
        const inner = r - (m % 30 === 0 ? 10 : 6);
        return (
          <line key={m} x1={cx + Math.cos(a) * inner} y1={cy + Math.sin(a) * inner} x2={cx + Math.cos(a) * r} y2={cy + Math.sin(a) * r}
            stroke={m === 0 ? TEXT : SOFT} strokeWidth={m === 0 ? 2 : 1} />
        );
      })}
      {/* Bank pointer follows the horizon */}
      <g transform={`rotate(${roll} ${cx} ${cy})`}>
        <polygon points={`${cx},${cy - r + 12} ${cx - 5},${cy - r + 20} ${cx + 5},${cy - r + 20}`} fill={C} />
      </g>
    </g>
  );
}

export function AttitudeIndicator({ pitch = 0, roll = 0, size = 136 }) {
  const c = size / 2;
  const r = c - 4;
  const ppd = 2.2;
  return (
    <svg className="hud-svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <defs>
        <clipPath id="att-clip"><circle cx={c} cy={c} r={r - 14} /></clipPath>
      </defs>
      <circle cx={c} cy={c} r={r - 14} fill="rgba(4,16,26,0.55)" stroke={FAINT} />
      <g clipPath="url(#att-clip)">
        <g transform={horizonTransform(pitch, roll, ppd, c, c)}>
          <rect x={-size} y={c} width={size * 3} height={size * 2} fill="rgba(251,191,36,0.10)" />
          <rect x={-size} y={c - size * 2} width={size * 3} height={size * 2} fill="rgba(34,211,238,0.10)" />
          <line x1={-size} x2={size * 2} y1={c} y2={c} stroke={C} strokeWidth={1.5} />
          {[-20, -10, 10, 20].map((a) => (
            <line key={a} x1={c - (Math.abs(a) === 10 ? 12 : 20)} x2={c + (Math.abs(a) === 10 ? 12 : 20)}
              y1={c - a * ppd} y2={c - a * ppd} stroke={SOFT} strokeDasharray={a < 0 ? '3 3' : undefined} />
          ))}
        </g>
      </g>
      <RollScale cx={c} cy={c} r={r} roll={roll} />
      {/* Fixed aircraft symbol */}
      <path d={`M${c - 30},${c} H${c - 12} L${c - 6},${c + 6} L${c},${c} L${c + 6},${c + 6} L${c + 12},${c} H${c + 30}`}
        fill="none" stroke={AMBER} strokeWidth={2.2} strokeLinejoin="round" />
      <circle cx={c} cy={c} r={1.8} fill={AMBER} />
    </svg>
  );
}

/**
 * Conformal pitch ladder for FPV: drawn at the camera's own scale (ppd =
 * pixels per degree of the 3D view) so its horizon lies on the scene horizon.
 */
export function PitchLadder({ pitch = 0, roll = 0, width = 460, height = 330, ppd = 9 }) {
  const cx = width / 2;
  const cy = height / 2;
  const rungs = [];
  for (let a = -40; a <= 40; a += 5) {
    if (a === 0) continue;
    const y = cy - a * ppd;
    const half = a % 10 === 0 ? 70 : 42;
    const dash = a < 0 ? '7 5' : undefined;
    const lip = a > 0 ? 7 : -7;
    rungs.push(
      <g key={a}>
        <polyline points={`${cx - half},${y + lip} ${cx - half},${y} ${cx - 24},${y}`} fill="none" stroke={SOFT} strokeWidth={1.3} strokeDasharray={dash} />
        <polyline points={`${cx + 24},${y} ${cx + half},${y} ${cx + half},${y + lip}`} fill="none" stroke={SOFT} strokeWidth={1.3} strokeDasharray={dash} />
        {a % 10 === 0 && (
          <>
            <text x={cx - half - 8} y={y + 4} textAnchor="end" fontSize={11} fill={SOFT}>{a}</text>
            <text x={cx + half + 8} y={y + 4} textAnchor="start" fontSize={11} fill={SOFT}>{a}</text>
          </>
        )}
      </g>
    );
  }
  return (
    <svg className="hud-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <defs>
        <clipPath id="ladder-clip"><rect x={0} y={24} width={width} height={height - 48} /></clipPath>
      </defs>
      <g clipPath="url(#ladder-clip)">
        <g transform={horizonTransform(pitch, roll, ppd, cx, cy)}>
          <line x1={-width} x2={cx - 40} y1={cy} y2={cy} stroke={C} strokeWidth={2} />
          <line x1={cx + 40} x2={width * 2} y1={cy} y2={cy} stroke={C} strokeWidth={2} />
          {rungs}
        </g>
      </g>
      {/* Boresight */}
      <path d={`M${cx - 34},${cy} H${cx - 14} L${cx - 7},${cy + 8} L${cx},${cy} L${cx + 7},${cy + 8} L${cx + 14},${cy} H${cx + 34}`}
        fill="none" stroke={AMBER} strokeWidth={2.4} strokeLinejoin="round" />
      <circle cx={cx} cy={cy} r={2.2} fill={AMBER} />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Radar mini-map: centred on the drone, heading-up, home + flight trail
// ---------------------------------------------------------------------------
const RANGES = [10, 25, 50, 100, 250, 500, 1000];

export function Radar({ x = 0, z = 0, yaw = 0, trail = [], size = 184 }) {
  const c = size / 2;
  const R = c - 8;
  const homeDist = Math.hypot(x, z);
  const range = RANGES.find((r) => homeDist * 1.2 <= r) ?? RANGES[RANGES.length - 1];
  const s = R / range;
  const yr = (yaw * Math.PI) / 180;
  const project = (wx, wz) => {
    const dx = wx - x;
    const dz = wz - z;
    const fwd = dx * Math.sin(yr) + dz * Math.cos(yr);
    // The drone's right is -X at yaw 0 (matches the simulator's strafe)
    const rgt = -dx * Math.cos(yr) + dz * Math.sin(yr);
    return [c + rgt * s, c - fwd * s];
  };
  let [hx, hy] = project(0, 0);
  const off = Math.hypot(hx - c, hy - c);
  const homeClamped = off > R - 6;
  if (homeClamped) {
    hx = c + ((hx - c) / off) * (R - 6);
    hy = c + ((hy - c) / off) * (R - 6);
  }
  const trailPts = trail.map((p) => project(p.x, p.z)).filter(([px, py]) => Math.hypot(px - c, py - c) < R);

  return (
    <div style={{ position: 'relative', width: size, height: size }}>
      <div style={{ position: 'absolute', inset: 8, borderRadius: '50%', overflow: 'hidden', background: 'radial-gradient(circle, rgba(6,26,38,0.7), rgba(4,14,24,0.55))' }}>
        <div className="hud-sweep" />
      </div>
      <svg className="hud-svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ position: 'absolute', inset: 0 }}>
        <circle cx={c} cy={c} r={R} fill="none" stroke={SOFT} strokeWidth={1.5} />
        {[1 / 3, 2 / 3].map((f) => <circle key={f} cx={c} cy={c} r={R * f} fill="none" stroke={FAINT} />)}
        <line x1={c - R} x2={c + R} y1={c} y2={c} stroke={FAINT} />
        <line x1={c} x2={c} y1={c - R} y2={c + R} stroke={FAINT} />
        {Array.from({ length: 36 }, (_, i) => {
          const a = (i * 10 * Math.PI) / 180;
          const len = i % 9 === 0 ? 8 : 4;
          return <line key={i} x1={c + Math.sin(a) * R} y1={c - Math.cos(a) * R} x2={c + Math.sin(a) * (R - len)} y2={c - Math.cos(a) * (R - len)} stroke={SOFT} />;
        })}
        <text x={c} y={c - R + 20} textAnchor="middle" fontSize={9} fill={SOFT}>FWD</text>
        <text x={c + R * (2 / 3) * 0.72 + 3} y={c - R * (2 / 3) * 0.72} fontSize={8.5} fill={SOFT}>{Math.round((range * 2) / 3)}m</text>
        {trailPts.length > 1 && (
          <polyline points={trailPts.map((p) => p.join(',')).join(' ')} fill="none" stroke={C} strokeOpacity={0.55} strokeWidth={1.5} strokeDasharray="2 3" />
        )}
        {/* Home */}
        <g transform={`translate(${hx} ${hy})`}>
          <rect x={-7} y={-7} width={14} height={14} fill="rgba(4,16,26,0.9)" stroke={homeClamped ? AMBER : TEXT} strokeWidth={1.2} />
          <text x={0} y={4} textAnchor="middle" fontSize={10} fontWeight={700} fill={homeClamped ? AMBER : TEXT}>H</text>
        </g>
        {/* Drone */}
        <polygon points={`${c},${c - 9} ${c + 7},${c + 7} ${c},${c + 3} ${c - 7},${c + 7}`} fill={C} stroke="#04101a" strokeWidth={1} />
      </svg>
    </div>
  );
}
