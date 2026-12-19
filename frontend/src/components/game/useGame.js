import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RINGS, RING_PASS_RADIUS, DRONE_RADIUS, START_LIVES,
  RING_POINTS, CRASH_PENALTY, INVULNERABLE_MS, mineY, gameClock, generateLayout,
} from './course';

const BEST_KEY = 'neopilot.game.bestTime';

function loadBest() {
  try {
    const v = parseFloat(localStorage.getItem(BEST_KEY));
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

function freshRun(best, layout) {
  return {
    layout,               // random towers and mines for this course
    status: 'ready',       // ready | running | finished | over
    nextRing: 0,
    score: 0,
    lives: START_LIVES,
    startedAt: null,       // performance.now() when the run began
    finishTime: null,      // seconds, once finished
    best,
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
 */
export default function useGame({ active, droneData, onCrash, onGameOver }) {
  const run = useRef(null);
  if (run.current === null) run.current = freshRun(loadBest(), generateLayout());
  const lastDistance = useRef(0);
  const wasFlying = useRef(false);
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  const say = (text, kind) => {
    run.current.event = { text, kind, at: performance.now() };
  };

  const restart = useCallback(() => {
    // A reset puts the drone back on the pad with a new random course
    run.current = freshRun(run.current.best, generateLayout());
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
      run.current = freshRun(run.current.best, generateLayout());
      bump();
    }

    const g = run.current;
    const flying = !!droneData.is_flying;
    let changed = false;

    // Take-off starts a new run (unless one is already going)
    if (flying && !wasFlying.current && g.status !== 'running') {
      run.current = freshRun(g.best, g.layout);
      run.current.status = 'running';
      run.current.startedAt = performance.now();
      say('Go! Fly through ring 1', 'info');
      changed = true;
    }
    // Landing in the middle of a run ends it
    if (!flying && wasFlying.current && run.current.status === 'running') {
      run.current.status = 'ready';
      say('Landed. Take off to start a new run', 'info');
      changed = true;
    }
    wasFlying.current = flying;

    const r = run.current;
    if (r.status === 'running' && flying) {
      const p = droneData.position || {};
      const px = p.x || 0, py = p.y || 0, pz = p.z || 0;

      // ---- Rings ----
      const ring = RINGS[r.nextRing];
      if (ring && Math.hypot(px - ring.x, py - ring.y, pz - ring.z) < RING_PASS_RADIUS) {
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
          const isBest = r.best == null || t < r.best;
          if (isBest) {
            r.best = t;
            try { localStorage.setItem(BEST_KEY, String(t)); } catch { /* storage unavailable */ }
          }
          say(isBest ? 'New best time!' : 'Course complete!', 'win');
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

  return { game: run.current, restart };
}
