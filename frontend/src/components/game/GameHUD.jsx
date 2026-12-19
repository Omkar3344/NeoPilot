import React, { useEffect, useRef, useState } from 'react';
import { Heart, Trophy, Timer, Target, RotateCcw } from 'lucide-react';
import { RINGS, DIFFICULTIES, DIFFICULTY_ORDER } from './course';

function fmt(seconds) {
  if (seconds == null) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

/**
 * Run clock. While running it writes the time straight into the DOM each
 * animation frame, so the ticking clock doesn't re-render React 60 times a
 * second on top of the drone updates.
 */
function RunClock({ game }) {
  const ref = useRef(null);
  const { status, startedAt, finishTime } = game;
  useEffect(() => {
    if (status !== 'running' || !startedAt) return undefined;
    let id;
    const loop = () => {
      if (ref.current) ref.current.textContent = fmt((performance.now() - startedAt) / 1000);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [status, startedAt]);
  const still = status === 'finished' ? finishTime : null;
  return <span ref={ref}>{fmt(still)}</span>;
}

const EVENT_STYLE = {
  info: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-100',
  ring: 'border-emerald-400/40 bg-emerald-500/20 text-emerald-100',
  crash: 'border-rose-400/50 bg-rose-600/25 text-rose-100',
  over: 'border-rose-400/50 bg-rose-600/25 text-rose-100',
  win: 'border-amber-300/50 bg-amber-500/20 text-amber-100',
};

/**
 * Whole-course map, forward (+Z) up. The drone's right is -X, so X is
 * mirrored to keep left and right matching the screen. The course is long
 * and narrow, so sideways distances are stretched to stay readable.
 */
const MAP_W = 200;
const MAP_H = 120;
const MAP_PAD = 8;
const Z_MIN = -8;
const Z_MAX = 208;
const Z_SCALE = (MAP_H - MAP_PAD * 2) / (Z_MAX - Z_MIN);
const X_SCALE = (MAP_W / 2 - MAP_PAD) / 32;
const toMap = (x, z) => [MAP_W / 2 - x * X_SCALE, MAP_H - MAP_PAD - (z - Z_MIN) * Z_SCALE];

function CourseMap({ game, drone }) {
  const pos = drone?.position || {};
  const [dx, dy] = toMap(pos.x || 0, pos.z || 0);
  const yawRad = ((drone?.rotation?.yaw || 0) * Math.PI) / 180;
  // Heading on the map: forward is (sin yaw, cos yaw) in world X/Z
  const hx = -Math.sin(yawRad) * X_SCALE;
  const hy = -Math.cos(yawRad) * Z_SCALE;
  const hl = Math.hypot(hx, hy) || 1;
  return (
    <svg width={MAP_W} height={MAP_H} className="block">
      <rect x="0.5" y="0.5" width={MAP_W - 1} height={MAP_H - 1} rx="8" fill="rgba(2,6,23,0.55)" stroke="rgba(255,255,255,0.08)" />
      {/* Route line through the rings */}
      <polyline
        points={[[0, 0], ...RINGS.map((r) => [r.x, r.z])].map(([x, z]) => toMap(x, z).join(',')).join(' ')}
        fill="none" stroke="rgba(148,163,184,0.25)" strokeDasharray="3 3"
      />
      {game.layout.towers.map((t, i) => {
        const [x, y] = toMap(t.x, t.z);
        return <circle key={`t${i}`} cx={x} cy={y} r={2.2} fill="#ef4444" opacity="0.85" />;
      })}
      {game.layout.mines.map((m, i) => {
        const [x, y] = toMap(m.x, m.z);
        return <circle key={`m${i}`} cx={x} cy={y} r={1.6} fill="#f97316" opacity="0.8" />;
      })}
      {RINGS.map((r, i) => {
        const [x, y] = toMap(r.x, r.z);
        const done = i < game.nextRing;
        const next = i === game.nextRing;
        return (
          <g key={`r${i}`}>
            {next && <circle cx={x} cy={y} r={7} fill="none" stroke="#22d3ee" strokeWidth="1.5" className="animate-pulse" />}
            <circle cx={x} cy={y} r={4} fill={done ? '#22c55e' : next ? '#22d3ee' : '#f59e0b'} opacity={done ? 0.6 : 1} />
          </g>
        );
      })}
      {/* Home pad */}
      <rect x={MAP_W / 2 - 3} y={toMap(0, 0)[1] - 3} width="6" height="6" fill="none" stroke="#facc15" strokeWidth="1.2" />
      {/* Drone: dot + heading tick */}
      <line x1={dx} y1={dy} x2={dx + (hx / hl) * 9} y2={dy + (hy / hl) * 9} stroke="#ffffff" strokeWidth="1.5" />
      <circle cx={dx} cy={dy} r={3.5} fill="#ffffff" stroke="#0ea5e9" strokeWidth="1.5" />
    </svg>
  );
}

/** Top-5 fastest times for the current difficulty. */
function Leaderboard({ entries, highlight }) {
  if (!entries.length) {
    return <div className="text-xs text-slate-500">No finished runs yet. Be the first!</div>;
  }
  return (
    <ol className="space-y-1 text-sm">
      {entries.map((e, i) => (
        <li
          key={`${e.time}-${i}`}
          className={`flex items-center justify-between rounded-md px-2 py-1 tabular-nums ${
            i === highlight ? 'bg-amber-400/20 text-amber-100' : 'bg-white/5 text-slate-200'
          }`}
        >
          <span className="w-5 text-left font-semibold text-slate-400">{i + 1}.</span>
          <span className="flex-1 text-left font-semibold">{fmt(e.time)}</span>
          <span className="text-xs text-slate-400">{e.score != null ? `${e.score} pts` : ''}</span>
        </li>
      ))}
    </ol>
  );
}

export default function GameHUD({ game, drone, ghost, leaderboard = [], onPlayAgain, onDifficulty }) {
  const [, refresh] = useState(0);
  const preset = DIFFICULTIES[game.difficulty];
  const best = leaderboard[0]?.time ?? null;
  const canChangeDifficulty = !['running', 'countdown'].includes(game.status);

  // Fade messages out after a couple of seconds
  const event = game.event;
  const eventAge = event ? performance.now() - event.at : Infinity;
  useEffect(() => {
    if (!event) return undefined;
    const id = setTimeout(() => refresh((n) => n + 1), 2600);
    return () => clearTimeout(id);
  }, [event]);
  const isCount = event?.kind === 'count' || event?.kind === 'go';
  const showEvent = event && !isCount && eventAge < 2500 && game.status !== 'finished' && game.status !== 'over';
  const showCount = isCount && eventAge < 950;
  // Re-render to fade the countdown number out
  useEffect(() => {
    if (!isCount) return undefined;
    const id = setTimeout(() => refresh((n) => n + 1), 960);
    return () => clearTimeout(id);
  }, [event, isCount]);
  const crashFlash = event?.kind === 'crash' && eventAge < 600;

  return (
    <>
      {/* Red flash when the drone hits something */}
      {crashFlash && (
        <div
          key={event.at}
          className="pointer-events-none absolute inset-0 z-20 animate-[pulse_0.6s_ease-out_1]"
          style={{ boxShadow: 'inset 0 0 160px 40px rgba(239,68,68,0.55)' }}
        />
      )}

      {/* Score panel */}
      <div className="absolute right-4 top-4 z-20 w-56 rounded-xl border border-white/10 bg-slate-950/70 p-3 text-white shadow-xl backdrop-blur-md">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-300">Game mode</span>
          <span className="text-lg font-bold tabular-nums">{game.score}</span>
        </div>
        {/* Difficulty: locked while a run is in progress */}
        <div
          className="mb-2.5 flex rounded-lg bg-slate-900/80 p-0.5 ring-1 ring-white/5"
          title={canChangeDifficulty ? 'Difficulty (starts a new course)' : 'Land or finish the run to change difficulty'}
        >
          {DIFFICULTY_ORDER.map((d) => (
            <button
              key={d}
              disabled={!canChangeDifficulty}
              onClick={() => onDifficulty?.(d)}
              className={`flex-1 rounded-md py-1 text-[11px] font-semibold ${
                d === game.difficulty
                  ? 'bg-slate-700/80 text-white ring-1 ring-white/10'
                  : 'text-slate-400 enabled:hover:text-slate-200 disabled:opacity-40'
              }`}
            >
              {DIFFICULTIES[d].label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-y-1.5 text-xs text-slate-300">
          <span className="flex items-center gap-1.5"><Target className="h-3.5 w-3.5 text-emerald-300" /> Rings</span>
          <span className="text-right font-semibold tabular-nums text-white">
            {Math.min(game.nextRing, RINGS.length)}/{RINGS.length}
          </span>
          <span className="flex items-center gap-1.5"><Timer className="h-3.5 w-3.5 text-cyan-300" /> Time</span>
          <span className="text-right font-semibold tabular-nums text-white"><RunClock game={game} /></span>
          <span className="flex items-center gap-1.5"><Trophy className="h-3.5 w-3.5 text-amber-300" /> Best</span>
          <span className="text-right font-semibold tabular-nums text-white">{fmt(best)}</span>
          <span className="flex items-center gap-1.5"><Heart className="h-3.5 w-3.5 text-rose-300" /> Lives</span>
          <span className="flex justify-end gap-0.5">
            {Array.from({ length: preset.lives }, (_, i) => (
              <Heart
                key={i}
                className={`h-3.5 w-3.5 ${i < game.lives ? 'fill-rose-500 text-rose-500' : 'text-slate-600'}`}
              />
            ))}
          </span>
        </div>
        {/* Course map */}
        <div className="-mx-0.5 mt-2.5">
          <CourseMap game={game} drone={drone} />
          {ghost && (
            <div className="mt-1 flex items-center gap-1 text-[10px] text-violet-300">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
              Racing your best {preset.label} ghost ({fmt(ghost.time)})
            </div>
          )}
        </div>
      </div>

      {/* 3-2-1-GO countdown */}
      {showCount && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <div
            key={event.at}
            className={`animate-[ping_0.9s_ease-out_1] text-8xl font-black drop-shadow-[0_0_24px_rgba(34,211,238,0.6)] ${
              event.kind === 'go' ? 'text-emerald-300' : 'text-cyan-200'
            }`}
            style={{ animationFillMode: 'forwards' }}
          >
            {event.text}
          </div>
        </div>
      )}

      {/* How to play, before the first take-off */}
      {game.status === 'ready' && !showEvent && (
        <div className="pointer-events-none absolute bottom-40 left-1/2 z-20 w-[420px] -translate-x-1/2 rounded-xl border border-cyan-400/20 bg-slate-950/75 px-4 py-3 text-center text-sm text-slate-200 backdrop-blur-md">
          <div className="mb-1 font-semibold text-cyan-200">Ring run</div>
          Take off to start the clock. Fly through all {RINGS.length} glowing rings in order,
          and dodge the striped towers and floating mines. You have {preset.lives} lives on {preset.label}.
        </div>
      )}

      {/* Short messages: ring passed, crash, etc. */}
      {showEvent && (
        <div className="pointer-events-none absolute left-1/2 top-[30%] z-20 -translate-x-1/2">
          <div className={`rounded-full border px-5 py-2 text-sm font-semibold shadow-lg backdrop-blur-md ${EVENT_STYLE[event.kind] || EVENT_STYLE.info}`}>
            {event.text}
          </div>
        </div>
      )}

      {/* Results */}
      {(game.status === 'finished' || game.status === 'over') && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/30">
          <div className="w-[340px] rounded-2xl border border-white/10 bg-slate-950/90 p-6 text-center text-white shadow-2xl backdrop-blur-md">
            <div className={`text-2xl font-bold ${game.status === 'finished' ? 'text-amber-300' : 'text-rose-300'}`}>
              {game.status === 'finished' ? 'Course complete!' : 'Game over'}
            </div>
            <div className="mt-1 text-xs uppercase tracking-wider text-slate-400">{preset.label}</div>
            {game.rank === 0 && (
              <div className="mt-1 text-sm font-semibold text-emerald-300">New best time!</div>
            )}
            {game.rank > 0 && (
              <div className="mt-1 text-sm font-semibold text-emerald-300">#{game.rank + 1} on the leaderboard</div>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-lg bg-white/5 p-2">
                <div className="text-xs text-slate-400">Score</div>
                <div className="text-xl font-bold tabular-nums">{game.score}</div>
              </div>
              <div className="rounded-lg bg-white/5 p-2">
                <div className="text-xs text-slate-400">{game.status === 'finished' ? 'Time' : 'Rings'}</div>
                <div className="text-xl font-bold tabular-nums">
                  {game.status === 'finished' ? fmt(game.finishTime) : `${game.nextRing}/${RINGS.length}`}
                </div>
              </div>
            </div>
            <div className="mt-4 text-left">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <Trophy className="h-3.5 w-3.5" /> Top {preset.label} times
              </div>
              <Leaderboard entries={leaderboard} highlight={game.rank} />
            </div>
            <button
              onClick={onPlayAgain}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <RotateCcw className="h-4 w-4" /> Fly again
            </button>
            <div className="mt-2 text-xs text-slate-400">Puts the drone back on the pad. Then take off to start.</div>
          </div>
        </div>
      )}
    </>
  );
}
