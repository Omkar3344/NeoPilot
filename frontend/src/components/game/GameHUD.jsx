import React, { useEffect, useRef, useState } from 'react';
import { Heart, Trophy, Timer, Target, RotateCcw } from 'lucide-react';
import { RINGS, START_LIVES } from './course';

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

export default function GameHUD({ game, onPlayAgain }) {
  const [, refresh] = useState(0);

  // Fade messages out after a couple of seconds
  const event = game.event;
  const eventAge = event ? performance.now() - event.at : Infinity;
  useEffect(() => {
    if (!event) return undefined;
    const id = setTimeout(() => refresh((n) => n + 1), 2600);
    return () => clearTimeout(id);
  }, [event]);
  const showEvent = event && eventAge < 2500 && game.status !== 'finished' && game.status !== 'over';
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
      <div className="pointer-events-none absolute right-4 top-4 z-20 w-56 rounded-xl border border-white/10 bg-slate-950/70 p-3 text-white shadow-xl backdrop-blur-md">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-300">Game mode</span>
          <span className="text-lg font-bold tabular-nums">{game.score}</span>
        </div>
        <div className="grid grid-cols-2 gap-y-1.5 text-xs text-slate-300">
          <span className="flex items-center gap-1.5"><Target className="h-3.5 w-3.5 text-emerald-300" /> Rings</span>
          <span className="text-right font-semibold tabular-nums text-white">
            {Math.min(game.nextRing, RINGS.length)}/{RINGS.length}
          </span>
          <span className="flex items-center gap-1.5"><Timer className="h-3.5 w-3.5 text-cyan-300" /> Time</span>
          <span className="text-right font-semibold tabular-nums text-white"><RunClock game={game} /></span>
          <span className="flex items-center gap-1.5"><Trophy className="h-3.5 w-3.5 text-amber-300" /> Best</span>
          <span className="text-right font-semibold tabular-nums text-white">{fmt(game.best)}</span>
          <span className="flex items-center gap-1.5"><Heart className="h-3.5 w-3.5 text-rose-300" /> Lives</span>
          <span className="flex justify-end gap-0.5">
            {Array.from({ length: START_LIVES }, (_, i) => (
              <Heart
                key={i}
                className={`h-3.5 w-3.5 ${i < game.lives ? 'fill-rose-500 text-rose-500' : 'text-slate-600'}`}
              />
            ))}
          </span>
        </div>
      </div>

      {/* How to play, before the first take-off */}
      {game.status === 'ready' && !showEvent && (
        <div className="pointer-events-none absolute bottom-40 left-1/2 z-20 w-[420px] -translate-x-1/2 rounded-xl border border-cyan-400/20 bg-slate-950/75 px-4 py-3 text-center text-sm text-slate-200 backdrop-blur-md">
          <div className="mb-1 font-semibold text-cyan-200">Ring run</div>
          Take off to start the clock. Fly through all {RINGS.length} glowing rings in order,
          and dodge the striped towers and floating mines. You have {START_LIVES} lives.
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
            {game.event?.kind === 'win' && game.event.text === 'New best time!' && (
              <div className="mt-1 text-sm font-semibold text-emerald-300">New best time!</div>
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
