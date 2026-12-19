import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowUp, ArrowDown, ArrowLeft, ArrowRight, ChevronsUp, ChevronsDown,
  Hand, PlaneLanding, PlaneTakeoff, RotateCcw, AlertTriangle, Home, Undo2, Redo2,
} from 'lucide-react';
import { HeadingTape, VerticalTape, VerticalSpeedBar, AttitudeIndicator, PitchLadder, Radar } from './instruments';
import './hud.css';

/*
 * Game-style flight HUD overlaid on the 3D view. Purely presentational: it
 * reads the simulator telemetry the app already receives and derives the
 * rest (climb rate, flight trail, link rate, event callouts) client-side.
 */

const CYAN = '#22d3ee';
const AMBER = '#fbbf24';
const RED = '#fb7185';
const GREEN = '#4ade80';
const LABEL = 'rgba(165,243,252,0.62)';
const MIN_CONFIDENCE = 0.7;         // matches backend/config.yaml
const BATTERY_SECONDS = 600;        // simulator: a full battery lasts 10 min of flight
const FPV_FOV = 60;                 // vertical field of view of the 3D camera (App.jsx)

const COMMANDS = {
  go_forward: { label: 'FORWARD', hint: '1 finger', icon: ArrowUp },
  back: { label: 'BACK', hint: '2 fingers', icon: ArrowDown },
  left: { label: 'LEFT', hint: '3 fingers', icon: ArrowLeft },
  right: { label: 'RIGHT', hint: '4 fingers', icon: ArrowRight },
  turn_left: { label: 'TURN LEFT', hint: 'pinky', icon: Undo2 },
  turn_right: { label: 'TURN RIGHT', hint: 'rock sign', icon: Redo2 },
  up: { label: 'CLIMB', hint: 'thumbs up', icon: ChevronsUp },
  down: { label: 'DESCEND', hint: 'thumbs down', icon: ChevronsDown },
  stop: { label: 'HOVER', hint: 'open palm', icon: Hand },
  land: { label: 'LAND', hint: 'fist', icon: PlaneLanding },
  reset: { label: 'RESET', hint: 'OK sign', icon: RotateCcw },
};
const TAKEOFF = { label: 'TAKE OFF', hint: 'open palm', icon: PlaneTakeoff };

const SPEED_MODES = [
  { value: 0.5, label: 'SLOW' }, { value: 1, label: 'NORMAL' },
  { value: 1.75, label: 'FAST' }, { value: 2.5, label: 'TURBO' },
];
const speedModeLabel = (m) =>
  SPEED_MODES.reduce((best, s) => (Math.abs(s.value - m) < Math.abs(best.value - m) ? s : best)).label;

const CAMERA_LABELS = { default: 'FOLLOW', 'first-person': 'FPV', chase: 'CHASE', cinematic: 'ORBIT', 'top-down': 'TOP' };

const pad2 = (n) => String(Math.floor(Math.max(0, n))).padStart(2, '0');
const clock = (s) => `${pad2(s / 60)}:${pad2(s % 60)}`;
const signed = (v, d = 1) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`;
const timeOfDay = (ts) => new Date(ts * 1000).toLocaleTimeString([], { hour12: false });

// ---------------------------------------------------------------------------
// Derived telemetry: vertical speed, radar trail, link update rate
// ---------------------------------------------------------------------------
// Worked out during render, once per new drone update. It used to run in an
// effect that called setState after every update (30 a second), forcing a
// second render each time; with the 3D scene busy those piled up and React
// warned "Maximum update depth exceeded".
function useDerivedTelemetry(droneData) {
  const mem = useRef({ alt: null, t: 0, vs: 0, trail: [], arrivals: [], data: null, result: null });
  const m = mem.current;
  // Same update seen again (a re-render, or StrictMode's double render): reuse
  if (m.data === droneData && m.result) return m.result;
  m.data = droneData;

  const now = performance.now();
  const alt = droneData.altitude || 0;
  if (m.alt !== null) {
    const dt = (now - m.t) / 1000;
    if (dt > 0.001) m.vs += ((alt - m.alt) / dt - m.vs) * Math.min(1, dt * 4);
  }
  m.alt = alt;
  m.t = now;

  const x = droneData.position?.x || 0;
  const z = droneData.position?.z || 0;
  if (!droneData.is_flying && !droneData.total_distance) m.trail = [];
  const last = m.trail[m.trail.length - 1];
  if (droneData.is_flying && (!last || Math.hypot(last.x - x, last.z - z) > 0.4)) {
    m.trail = [...m.trail.slice(-149), { x, z }];
  }

  m.arrivals = m.arrivals.filter((t0) => now - t0 < 1000);
  m.arrivals.push(now);
  m.result = { vs: Math.abs(m.vs) < 0.05 ? 0 : m.vs, trail: m.trail, linkHz: m.arrivals.length };
  return m.result;
}

// ---------------------------------------------------------------------------
// Big centre-screen event callouts
// ---------------------------------------------------------------------------
function useEventCallouts(droneData) {
  const [callout, setCallout] = useState(null);
  const prev = useRef(null);
  const flying = !!droneData.is_flying;
  const mult = droneData.speed_multiplier ?? 1;
  const dist = droneData.total_distance || 0;

  useEffect(() => {
    const p = prev.current;
    prev.current = { flying, mult, dist };
    if (!p) return;
    let next = null;
    if (p.dist > 0 && dist === 0) next = { title: 'SYSTEM RESET', sub: 'back on the home pad' };
    else if (!p.flying && flying) next = { title: 'TAKE OFF', sub: 'climbing to hover height' };
    else if (p.flying && !flying) next = { title: 'TOUCHDOWN', sub: 'landed safely' };
    else if (p.mult !== mult) next = { title: `${speedModeLabel(mult)} MODE`, sub: `speed set to ×${mult.toFixed(2)}` };
    if (next) setCallout({ ...next, id: performance.now() });
  }, [flying, mult, dist]);

  useEffect(() => {
    if (!callout) return undefined;
    const id = setTimeout(() => setCallout(null), 2300);
    return () => clearTimeout(id);
  }, [callout]);

  return callout;
}

// ---------------------------------------------------------------------------
// Panels
// ---------------------------------------------------------------------------
function historyLabel(entry, older) {
  if (entry.gesture === 'stop' && (!older || older.gesture === 'land' || older.gesture === 'reset')) return 'TAKE OFF';
  return COMMANDS[entry.gesture]?.label ?? entry.gesture.toUpperCase();
}

function GestureCallout({ gesture, isFlying, history }) {
  const name = gesture?.name;
  const confidence = gesture?.confidence ?? 0;
  const meta = name ? (name === 'stop' && !isFlying ? TAKEOFF : COMMANDS[name]) : null;
  const Icon = meta?.icon;
  const confident = confidence >= MIN_CONFIDENCE;
  const R = 25;
  const circumference = 2 * Math.PI * R;

  return (
    <div className="hud-panel" style={{ width: 290, padding: '12px 14px 10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ position: 'relative', width: 62, height: 62, flexShrink: 0 }}>
          <svg className="hud-svg" width={62} height={62} viewBox="0 0 62 62">
            <circle cx={31} cy={31} r={R} fill="rgba(4,16,26,0.6)" stroke="rgba(34,211,238,0.16)" strokeWidth={4} />
            {meta ? (
              <circle cx={31} cy={31} r={R} fill="none" stroke={confident ? CYAN : AMBER} strokeWidth={4} strokeLinecap="round"
                strokeDasharray={`${circumference * confidence} ${circumference}`} transform="rotate(-90 31 31)"
                style={{ transition: 'stroke-dasharray 0.25s ease' }} />
            ) : (
              <circle className="hud-idle-ring" cx={31} cy={31} r={R} fill="none" stroke="rgba(34,211,238,0.45)" strokeWidth={2} strokeDasharray="5 9" />
            )}
          </svg>
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
            {Icon ? <Icon size={24} color={confident ? '#e6fbff' : AMBER} strokeWidth={2.4} /> : <Hand size={22} color="rgba(165,243,252,0.4)" />}
          </div>
        </div>
        <div style={{ minWidth: 0 }}>
          <div className="hud-label">Gesture</div>
          <motion.div key={meta?.label ?? 'standby'} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.18 }} className="hud-glow"
              style={{ fontSize: 21, fontWeight: 800, letterSpacing: '0.08em', lineHeight: 1.15, color: meta ? '#e6fbff' : 'rgba(230,251,255,0.42)', whiteSpace: 'nowrap' }}>
              {meta ? meta.label : 'NO HAND'}
          </motion.div>
          <div className="hud-num" style={{ fontSize: 11, color: meta && !confident ? AMBER : LABEL, marginTop: 2 }}>
            {meta ? `${meta.hint} · ${Math.round(confidence * 100)}%` : 'show a hand to the camera'}
          </div>
          {meta && !confident && (
            <div className="hud-pulse" style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.22em', color: AMBER, marginTop: 2 }}>HOLD STEADY</div>
          )}
        </div>
      </div>

      {history.length > 0 && (
        <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid rgba(34,211,238,0.14)' }}>
          <div className="hud-label" style={{ marginBottom: 3 }}>Recent commands</div>
          <AnimatePresence initial={false}>
            {history.map((h, i) => (
              <motion.div key={`${h.timestamp}-${h.gesture}`} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1 - i * 0.18, x: 0 }}
                exit={{ opacity: 0 }} className="hud-num"
                style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, lineHeight: '18px' }}>
                <span style={{ color: 'rgba(165,243,252,0.5)' }}>{timeOfDay(h.timestamp)}</span>
                <span style={{ color: i === 0 ? CYAN : '#e6fbff', fontWeight: i === 0 ? 700 : 500 }}>› {h.label}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

function SignalBars({ level }) {
  return (
    <svg width={18} height={13} viewBox="0 0 18 13" style={{ display: 'block' }}>
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={i * 4.5} y={12 - (i + 1) * 3} width={3} height={(i + 1) * 3}
          fill={i < level ? (level <= 1 ? RED : CYAN) : 'rgba(34,211,238,0.18)'} />
      ))}
    </svg>
  );
}

function SystemsPanel({ droneData, isConnected, linkHz, cameraLabel }) {
  const flying = !!droneData.is_flying;
  const battery = droneData.battery_level ?? 100;
  const status = !isConnected
    ? { text: 'OFFLINE', color: RED }
    : flying ? { text: 'FLYING', color: CYAN } : { text: 'ON GROUND', color: '#94a3b8' };
  const battColor = battery < 20 ? RED : battery < 50 ? AMBER : GREEN;
  const litCells = Math.ceil(battery / 10);
  const signal = !isConnected ? 0 : linkHz >= 15 ? 4 : linkHz >= 8 ? 3 : linkHz >= 3 ? 2 : 1;
  const mult = droneData.speed_multiplier ?? 1;

  const Row = ({ label, children }) => (
    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
      <span className="hud-label">{label}</span>
      <span className="hud-num" style={{ fontSize: 13, color: '#e6fbff' }}>{children}</span>
    </div>
  );

  return (
    <div className="hud-panel" style={{ width: 268, padding: '11px 14px 12px', display: 'grid', gap: 7 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className={flying || !isConnected ? 'hud-pulse' : undefined}
            style={{ width: 8, height: 8, borderRadius: 2, background: status.color, boxShadow: `0 0 8px ${status.color}` }} />
          <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.2em', color: status.color }}>{status.text}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <SignalBars level={signal} />
        </div>
      </div>

      <div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <span className="hud-label">Battery</span>
          <span className="hud-num" style={{ fontSize: 11, color: LABEL }}>{flying ? `~${clock((battery / 100) * BATTERY_SECONDS)} left` : 'full charge'}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
          <div style={{ display: 'flex', gap: 2, flex: 1 }}>
            {Array.from({ length: 10 }, (_, i) => (
              <div key={i} className={battery < 20 && i === litCells - 1 ? 'hud-blink' : undefined}
                style={{ flex: 1, height: 9, transform: 'skewX(-18deg)', background: i < litCells ? battColor : 'rgba(148,163,184,0.15)', boxShadow: i < litCells ? `0 0 6px ${battColor}88` : 'none' }} />
            ))}
          </div>
          <span className="hud-num" style={{ fontSize: 15, fontWeight: 700, color: battColor, width: 44, textAlign: 'right' }}>{Math.round(battery)}%</span>
        </div>
      </div>

      <Row label="Flight time">{clock(droneData.flight_time || 0)}</Row>
      <Row label="Speed mode">
        <span style={{ color: mult > 1.5 ? AMBER : '#e6fbff' }}>{speedModeLabel(mult)}</span>
      </Row>
    </div>
  );
}

function Alerts({ isConnected, droneData }) {
  const flying = !!droneData.is_flying;
  const battery = droneData.battery_level ?? 100;
  let alert = null;
  if (!isConnected) alert = { tone: RED, title: 'BACKEND OFFLINE', sub: 'start the backend, retrying every 3 s', blink: true };
  else if (flying && battery < 10) alert = { tone: RED, title: 'CRITICAL BATTERY', sub: 'land immediately', blink: true };
  else if (flying && battery < 20) alert = { tone: AMBER, title: 'LOW BATTERY', sub: 'head home and land soon', blink: true };
  else if (!flying) alert = { tone: CYAN, title: 'READY FOR TAKEOFF', sub: 'show an open palm (or press Space) to take off', icon: PlaneTakeoff };

  return (
    <AnimatePresence>
      {alert && (
        <motion.div key={alert.title} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
          <div className={`hud-alert${alert.blink ? ' hud-pulse' : ''}`}
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 14px', border: `1px solid ${alert.tone}`, boxShadow: `0 0 18px ${alert.tone}40, inset 0 0 14px ${alert.tone}30` }}>
            {alert.icon ? <alert.icon size={14} color={alert.tone} /> : <AlertTriangle size={14} color={alert.tone} />}
            <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.28em', color: alert.tone }}>{alert.title}</span>
          </div>
          <span className="hud-label" style={{ fontSize: 9.5 }}>{alert.sub}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function EventCallout({ callout }) {
  return (
    <AnimatePresence>
      {callout && (
        <motion.div key={callout.id}
          initial={{ opacity: 0, scale: 1.12 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, y: -14 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          style={{ position: 'absolute', top: '33%', left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <motion.span initial={{ width: 0 }} animate={{ width: 46 }} transition={{ duration: 0.45 }}
              style={{ height: 2, background: `linear-gradient(90deg, transparent, ${CYAN})`, boxShadow: `0 0 8px ${CYAN}` }} />
            <motion.span initial={{ letterSpacing: '0.6em' }} animate={{ letterSpacing: '0.26em' }} transition={{ duration: 0.5, ease: 'easeOut' }}
              className="hud-glow" style={{ fontSize: 30, fontWeight: 900, color: '#e6fbff', whiteSpace: 'nowrap' }}>
              {callout.title}
            </motion.span>
            <motion.span initial={{ width: 0 }} animate={{ width: 46 }} transition={{ duration: 0.45 }}
              style={{ height: 2, background: `linear-gradient(270deg, transparent, ${CYAN})`, boxShadow: `0 0 8px ${CYAN}` }} />
          </div>
          <span className="hud-label" style={{ marginTop: 6 }}>{callout.sub}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
/** Size of the HUD's own box, i.e. the 3D view it overlays. */
function useElementSize(ref) {
  const [size, setSize] = useState({ width: 1000, height: 780 });
  useEffect(() => {
    if (!ref.current) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

const FlightHUD = ({ droneData, gesture, isConnected, cameraMode, cameraFollow }) => {
  const { vs, trail, linkHz } = useDerivedTelemetry(droneData);
  const callout = useEventCallouts(droneData);
  const rootRef = useRef(null);
  const { width: viewWidth, height: viewHeight } = useElementSize(rootRef);

  const pos = droneData.position || {};
  const rot = droneData.rotation || {};
  const pitch = rot.pitch || 0;
  const roll = rot.roll || 0;
  const fpv = cameraFollow && cameraMode === 'first-person';
  const cameraLabel = cameraFollow ? CAMERA_LABELS[cameraMode] ?? 'FOLLOW' : 'FREE';
  // Scale corner clusters to the view, and keep the tapes clear of them
  const scale = Math.max(0.7, Math.min(1.1, viewWidth / 1000, viewHeight / 780));
  const compact = viewHeight < 700;
  const tapeHeight = Math.round(Math.max(150, Math.min(270, viewHeight * 0.34)));
  const tapeOffset = Math.round(Math.min(330, viewWidth * 0.34));

  const raw = droneData.movement_history || [];
  const history = raw.slice(compact ? -2 : -4).map((h, i, arr) => ({
    ...h, label: historyLabel(h, i > 0 ? arr[i - 1] : raw[raw.length - arr.length + i - 1]),
  })).reverse();

  const homeDist = Math.hypot(pos.x || 0, pos.z || 0);

  return (
    <div className="hud-root" ref={rootRef}>
      <div className="hud-vignette" />
            {['tl', 'tr', 'bl', 'br'].map((c) => <div key={c} className={`hud-corner ${c}`} />)}

      {/* Heading */}
      <div style={{ position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)' }}>
        <HeadingTape heading={-(rot.yaw || 0)} width={Math.round(Math.min(440, viewWidth * 0.42))} />
      </div>

      {/* Status alert under the compass */}
      <div style={{ position: 'absolute', top: 80, left: '50%', transform: 'translateX(-50%)' }}>
        <Alerts isConnected={isConnected} droneData={droneData} />
      </div>

      {/* Gesture input + command log */}
      <div style={{ position: 'absolute', top: 16, left: 16, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        <GestureCallout gesture={gesture} isFlying={!!droneData.is_flying} history={history} />
      </div>

      {/* FPV recording indicator */}
      {fpv && (
        <div className="hud-num" style={{ position: 'absolute', top: 22, right: 26, display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <span className="hud-blink" style={{ width: 9, height: 9, borderRadius: '50%', background: '#ff3b3b', boxShadow: '0 0 8px #ff3b3b' }} />
          <span style={{ color: '#ffb4b4', letterSpacing: '0.15em' }}>REC {clock(droneData.flight_time || 0)}</span>
        </div>
      )}

      {/* Speed tape (left) */}
      <div style={{ position: 'absolute', top: '50%', left: `calc(50% - ${tapeOffset}px)`, transform: 'translateY(-50%)', textAlign: 'right' }}>
        <div className="hud-label" style={{ marginBottom: 4 }}>SPEED · m/s</div>
        <VerticalTape value={droneData.speed || 0} side="left" height={tapeHeight} span={20} minor={1} major={5} min={0} />
        <div className="hud-num" style={{ fontSize: 11, color: LABEL, marginTop: 4 }}>{((droneData.speed || 0) * 3.6).toFixed(0)} km/h</div>
      </div>

      {/* Altitude tape + vertical speed (right) */}
      <div style={{ position: 'absolute', top: '50%', right: `calc(50% - ${tapeOffset}px)`, transform: 'translateY(-50%)' }}>
        <div className="hud-label" style={{ marginBottom: 4 }}>ALTITUDE · m</div>
        <div style={{ display: 'flex', gap: 4 }}>
          <VerticalTape value={droneData.altitude || 0} side="right" height={tapeHeight} span={20} minor={1} major={5} min={0} groundBand />
          <VerticalSpeedBar value={vs} height={tapeHeight} />
        </div>
        <div className="hud-num" style={{ fontSize: 11, color: vs < -0.05 ? AMBER : LABEL, marginTop: 4 }}>CLIMB {signed(vs)} m/s</div>
      </div>

      {/* FPV: conformal pitch ladder. The FPV camera is gimbal-stabilised (no
          roll) and tilts down by atan(25·sin(pitch) / 48.8), see CameraRig in
          App.jsx, so the ladder follows the camera, not the airframe. */}
      {fpv && (
        <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}>
          <PitchLadder
            pitch={(Math.atan2(25 * Math.sin((pitch * Math.PI) / 180), 48.8) * 180) / Math.PI}
            roll={0}
            ppd={viewHeight / FPV_FOV}
            width={440}
            height={Math.round(Math.min(460, viewHeight * 0.6))}
          />
        </div>
      )}

      {/* Airframe attitude */}
      <div style={{ position: 'absolute', bottom: 14, left: '50%', transform: `translateX(-50%) scale(${scale})`, transformOrigin: 'bottom center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <AttitudeIndicator pitch={pitch} roll={roll} />
        <div className="hud-num" style={{ display: 'flex', gap: 14, fontSize: 11, color: LABEL, marginTop: -4 }}>
          <span>PITCH {signed(-pitch)}°</span>
          <span>ROLL {signed(-roll)}°</span>
        </div>
      </div>

      {/* Systems (bottom-left) */}
      <div style={{ position: 'absolute', bottom: 16, left: 16, transform: `scale(${scale})`, transformOrigin: 'bottom left' }}>
        <SystemsPanel droneData={droneData} isConnected={isConnected} linkHz={linkHz} cameraLabel={cameraLabel} />
      </div>

      {/* Radar (bottom-right) */}
      <div style={{ position: 'absolute', bottom: 14, right: 16, transform: `scale(${scale})`, transformOrigin: 'bottom right', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <Radar x={pos.x || 0} z={pos.z || 0} yaw={rot.yaw || 0} trail={trail} />
        <div className="hud-num" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: LABEL, marginTop: 2 }}>
          <Home size={12} color={LABEL} />
          <span>HOME</span>
          <span style={{ color: '#e6fbff' }}>{homeDist.toFixed(1)} m</span>
        </div>
      </div>

      <EventCallout callout={callout} />
    </div>
  );
};

export default FlightHUD;
