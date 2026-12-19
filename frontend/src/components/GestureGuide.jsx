import React from 'react';
import { Lightbulb } from 'lucide-react';
import { GESTURES } from './gestures';

/*
 * Gestures tab: every gesture as a card. The one the camera currently sees is
 * highlighted, so a new pilot can check they are making the right shape.
 */

function GestureCard({ g, active, isFlying }) {
  const name = g.command === 'stop' ? (isFlying ? 'Hover' : 'Take off') : g.name;
  return (
    <div
      className={`relative rounded-xl border px-3 py-3 text-center transition-colors ${
        active ? 'border-cyan-400/60 bg-cyan-400/15 shadow-[0_0_0_3px_rgba(34,211,238,0.12)]' : 'border-white/5 bg-slate-900/50'
      }`}
    >
      {active && (
        <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_6px_#67e8f9]" />
      )}
      <div className="text-2xl leading-none" aria-hidden>{g.emoji}</div>
      <div className={`mt-2 text-[13px] font-semibold ${active ? 'text-cyan-100' : 'text-slate-100'}`}>{name}</div>
      <div className="mt-0.5 text-[11px] leading-snug text-slate-400">{g.how}</div>
    </div>
  );
}

const GestureGuide = ({ activeGesture, isFlying }) => {
  const basics = GESTURES.filter((g) => g.group === 'basics');
  const moves = GESTURES.filter((g) => g.group === 'move');

  return (
    <div className="p-4 space-y-5">
      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Start, stop and reset</h3>
        <div className="grid grid-cols-3 gap-2">
          {basics.map((g) => <GestureCard key={g.command} g={g} active={activeGesture === g.command} isFlying={isFlying} />)}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Move while flying</h3>
        <div className="grid grid-cols-3 gap-2">
          {moves.map((g) => <GestureCard key={g.command} g={g} active={activeGesture === g.command} isFlying={isFlying} />)}
        </div>
      </section>

      <div className="flex gap-3 rounded-xl border border-white/5 bg-slate-900/50 px-3.5 py-3">
        <Lightbulb className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-300" />
        <ul className="space-y-1 text-xs leading-relaxed text-slate-300">
          <li>Hold each pose for about a second until the card lights up.</li>
          <li>Your hand can be anywhere in the camera view, palm facing the camera.</li>
          <li>Moving is just counting fingers: 1 forward, 2 back, 3 left, 4 right.</li>
          <li>To turn, raise your pinky: pinky alone turns left, pinky plus index (rock sign) turns right.</li>
          <li>Good, even lighting makes detection much more reliable.</li>
        </ul>
      </div>
    </div>
  );
};

export default GestureGuide;
