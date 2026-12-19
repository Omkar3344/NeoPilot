import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RINGS, DRONE_RADIUS, DIFFICULTIES,
  RING_POINTS, CRASH_PENALTY, INVULNERABLE_MS, mineY, gameClock, generateLayout,
} from './course';

const LEADERBOARD_KEY = 'neopilot.game.leaderboard';
const DIFFICULTY_KEY = 'neopilot.game.difficulty';
const OLD_BEST_KEY = 'neopilot.game.bestTime'; // single best time from before difficulties
const TOP_N = 5;
const GHOST_KEY = (d) => `neopilot.game.ghost.${d}`;
const COUNTDOWN_MS = 3000;
const GHOST_SAMPLE_S = 0.1; // keep one point every 100 ms

/** The saved best run for a difficulty: { time, points: [[t, x, y, z, yaw], ...] }. */
function loadGhost(d) {
  try {
    const g = JSON.parse(localStorage.getItem(GHOST_KEY(d)));
    return g && Array.isArray(g.points) && g.points.length > 1 ? g : null;
  } catch {
    return null;
  }
}

function saveGhost(d, time, path) {
  const points = [];
  let last = -Infinity;
  for (const p of path) {
    if (p[0] - last >= GHOST_SAMPLE_S) {
      points.push(p.map((v) => Math.round(v * 100) / 100));
      last = p[0];
    }
  }
  const ghost = { time, points };
  try { localStorage.setItem(GHOST_KEY(d), JSON.stringify(ghost)); } catch { /* storage unavailable */ }
  return ghost;
}

/** { easy: [{ time, score, date }], normal: [...], hard: [...] }, fastest first. */
function loadLeaderboard() {
  let board = {};
  try { board = JSON.parse(localStorage.getItem(LEADERBOARD_KEY)) || {}; } catch { board = {}; }
  for (const d of Object.keys(DIFFICULTIES)) if (!Array.isArray(board[d])) board[d] = [];
  // Carry an old single best time over into Normal
  try {
    const old = parseFloat(localStorage.getItem(OLD_BEST_KEY));
    if (Number.isFinite(old) && board.normal.length === 0) {
      board.normal.push({ time: old, score: null, date: null });
    }
    localStorage.removeItem(OLD_BEST_KEY);
  } catch { /* storage unavailable */ }
  return board;
}

function saveLeaderboard(board) {
  try { localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(board)); } catch { /* storage unavailable */ }
}

function loadDifficulty() {
  try {
    const d = localStorage.getItem(DIFFICULTY_KEY);
    return DIFFICULTIES[d] ? d : 'normal';
  } catch {
    return 'normal';
  }
}

function freshRun(difficulty, layout) {
  return {
    difficulty,
    layout,                // random towers and mines for this course
    status: 'ready',       // ready | countdown | running | finished | over
    countdownEnd: null,    // performance.now() when the countdown says GO
    lastCount: null,       // last number shown in the countdown
    path: [],              // [t, x, y, z, yaw] samples of this run, for the ghost
    nextRing: 0,
    score: 0,
    lives: DIFFICULTIES[difficulty].lives,
    startedAt: null,       // performance.now() when the run began
    finishTime: null,      // seconds, once finished
    rank: null,            // 0-based place on the leaderboard, if the run made it
    invulnerableUntil: 0,
    event: null,           // { text, kind, at }
  };
}

/**
 * Game rules for Game mode. Watches the drone position each time the backend
 * sends it and checks rings and obstacles.
 *
 * A run starts on take-off. Fly through the rings in order; hitting a tower
 * or mine costs a life and knocks the drone back. Landing mid-run ends it.
 * Finished runs go on a top-5 leaderboard per difficulty.
 */
export default function useGame({ active, droneData, onCrash, onGameOver }) {
  const run = useRef(null);
  const board = useRef(null);
  if (board.current === null) board.current = loadLeaderboard();
  if (run.current === null) {
    const d = loadDifficulty();
    run.current = freshRun(d, generateLayout(d));
  }
  const ghosts = useRef({});
  const ghostFor = (d) => {
    if (!(d in ghosts.current)) ghosts.current[d] = loadGhost(d);
    return ghosts.current[d];
  };
  const lastDistance = useRef(0);
  const wasFlying = useRef(false);
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  const say = (text, kind) => {
    run.current.event = { text, kind, at: performance.now() };
  };

  const restart = useCallback(() => {
    // A reset puts the drone back on the pad with a new random course
    const d = run.current.difficulty;
    run.current = freshRun(d, generateLayout(d));
    bump();
  }, []);

  const setDifficulty = useCallback((d) => {
    if (!DIFFICULTIES[d] || ['running', 'countdown'].includes(run.current.status)) return;
    try { localStorage.setItem(DIFFICULTY_KEY, d); } catch { /* storage unavailable */ }
    run.current = freshRun(d, generateLayout(d));
    bump();
  }, []);

  useEffect(() => {
    if (!active) {
      wasFlying.current = !!droneData.is_flying;
      return;
    }
    // A reset from anywhere (Reset button, OK-sign gesture) zeroes the
    // distance flown: treat it as a fresh start with a new layout.
    const dist = droneData.total_distance || 0;
    const wasReset = lastDistance.current > 0 && dist === 0;
    lastDistance.current = dist;
    if (wasReset) {
      const d = run.current.difficulty;
      run.current = freshRun(d, generateLayout(d));
      bump();
    }

    const g = run.current;
    const flying = !!droneData.is_flying;
    let changed = false;

    // Take-off starts a 3-2-1 countdown, then the run (unless one is going)
    if (flying && !wasFlying.current && !['running', 'countdown'].includes(g.status)) {
      run.current = freshRun(g.difficulty, g.layout);
      run.current.status = 'countdown';
      run.current.countdownEnd = performance.now() + COUNTDOWN_MS;
      changed = true;
    }
    // Countdown: show 3, 2, 1, then GO and start the clock
    const c = run.current;
    if (c.status === 'countdown') {
      const left = c.countdownEnd - performance.now();
      if (left <= 0) {
        c.status = 'running';
        c.startedAt = performance.now();
        say('GO!', 'go');
        changed = true;
      } else {
        const n = Math.ceil(left / 1000);
        if (n !== c.lastCount) {
          c.lastCount = n;
          say(String(n), 'count');
          changed = true;
        }
      }
    }
    // Landing in the middle of a run (or the countdown) ends it
    if (!flying && wasFlying.current && ['running', 'countdown'].includes(run.current.status)) {
      run.current.status = 'ready';
      say('Landed. Take off to start a new run', 'info');
      changed = true;
    }
    wasFlying.current = flying;

    const r = run.current;
    const preset = DIFFICULTIES[r.difficulty];
    if (r.status === 'running' && flying) {
      const p = droneData.position || {};
      const px = p.x || 0, py = p.y || 0, pz = p.z || 0;
      r.path.push([(performance.now() - r.startedAt) / 1000, px, py, pz, droneData.rotation?.yaw || 0]);

      // ---- Rings ----
      const ring = RINGS[r.nextRing];
      if (ring && Math.hypot(px - ring.x, py - ring.y, pz - ring.z) < preset.passRadius) {
        r.nextRing += 1;
        r.score += RING_POINTS;
        changed = true;
        if (r.nextRing >= RINGS.length) {
          const t = (performance.now() - r.startedAt) / 1000;
          const timeBonus = Math.max(0, Math.round(600 - t * 6));
          const lifeBonus = r.lives * 150;
          r.score += timeBonus + lifeBonus;
          r.finishTime = t;
          r.status = 'finished';

          // Leaderboard: fastest times first, keep the top 5
          const list = board.current[r.difficulty];
          const entry = { time: t, score: r.score, date: new Date().toISOString() };
          list.push(entry);
          list.sort((a, b) => a.time - b.time);
          list.splice(TOP_N);
          const rank = list.indexOf(entry);
          r.rank = rank >= 0 ? rank : null;
          saveLeaderboard(board.current);
          // The fastest run becomes the ghost to race next time
          const ghost = ghostFor(r.difficulty);
          if (!ghost || t < ghost.time) ghosts.current[r.difficulty] = saveGhost(r.difficulty, t, r.path);

          say(rank === 0 ? 'New best time!' : 'Course complete!', 'win');
        } else {
          say(`Ring ${r.nextRing}/${RINGS.length}  +${RING_POINTS}`, 'ring');
        }
      }

      // ---- Obstacles ----
      const now = performance.now();
      if (r.status === 'running' && now > r.invulnerableUntil) {
        let hit = null;
        for (const t of r.layout.towers) {
          const dx = px - t.x, dz = pz - t.z;
          const d = Math.hypot(dx, dz);
          if (d < t.radius + DRONE_RADIUS && py < t.height + DRONE_RADIUS) {
            hit = { what: 'tower', x: dx / (d || 1), y: 0, z: dz / (d || 1) };
            break;
          }
        }
        if (!hit) {
          const time = gameClock();
          for (const m of r.layout.mines) {
            const my = mineY(m, time);
            const dx = px - m.x, dy = py - my, dz = pz - m.z;
            const d = Math.hypot(dx, dy, dz);
            if (d < m.radius + DRONE_RADIUS) {
              hit = { what: 'mine', x: dx / (d || 1), y: dy / (d || 1), z: dz / (d || 1) };
              break;
            }
          }
        }
        if (hit) {
          r.lives -= 1;
          r.score = Math.max(0, r.score - CRASH_PENALTY);
          r.invulnerableUntil = now + INVULNERABLE_MS;
          changed = true;
          onCrash?.(hit);
          if (r.lives <= 0) {
            r.status = 'over';
            say('Out of lives. Game over', 'over');
            onGameOver?.();
          } else {
            say(hit.what === 'mine' ? 'Hit a mine!  -1 life' : 'Crashed into a tower!  -1 life', 'crash');
          }
        }
      }
    }

    if (changed) bump();
    // onCrash / onGameOver are stable enough; we only react to new drone data
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [droneData, active]);

  return {
    game: run.current,
    leaderboard: board.current[run.current.difficulty],
    ghost: ghostFor(run.current.difficulty),
    restart,
    setDifficulty,
  };
}
