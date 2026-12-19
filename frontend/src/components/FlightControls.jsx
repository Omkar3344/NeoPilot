import React from 'react';
import { Keyboard, MousePointer2 } from 'lucide-react';

/*
 * Keyboard tab: the keys App.jsx maps to drone commands. Movement keys fly
 * while held and stop when released.
 */

const KEY_GROUPS = [
  {
    title: 'Move (hold the key)',
    rows: [
      { keys: ['W', '↑'], action: 'Forward' },
      { keys: ['S', '↓'], action: 'Back' },
      { keys: ['A', '←'], action: 'Left' },
      { keys: ['D', '→'], action: 'Right' },
      { keys: ['Q'], action: 'Turn left' },
      { keys: ['E'], action: 'Turn right' },
      { keys: ['Z'], action: 'Climb' },
      { keys: ['X'], action: 'Descend' },
    ],
  },
  {
    title: 'Flight',
    rows: [
      { keys: ['Space'], action: 'Take off / Hover' },
      { keys: ['L'], action: 'Land' },
    ],
  },
  {
    title: 'View',
    rows: [
      { keys: ['G'], action: 'Show or hide axis guides' },
    ],
  },
];

function Key({ children }) {
  return (
    <kbd className="inline-flex h-7 min-w-[28px] items-center justify-center rounded-md border border-white/10 border-b-2 bg-slate-800 px-2 font-sans text-xs font-semibold text-slate-200">
      {children}
    </kbd>
  );
}

const FlightControls = () => (
  <div className="p-4 space-y-4">
    <div className="flex gap-3 rounded-xl border border-white/5 bg-slate-900/50 px-3.5 py-3">
      <Keyboard className="mt-0.5 h-4 w-4 flex-shrink-0 text-cyan-300" />
      <p className="text-xs leading-relaxed text-slate-300">
        No camera handy? Fly with the keyboard. Gestures and keys work together, so you can switch any time.
      </p>
    </div>

    {KEY_GROUPS.map((group) => (
      <section key={group.title}>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{group.title}</h3>
        <div className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/5 bg-slate-900/50">
          {group.rows.map((row) => (
            <div key={row.action} className="flex items-center justify-between px-3.5 py-2">
              <span className="text-sm text-slate-200">{row.action}</span>
              <span className="flex items-center gap-1">
                {row.keys.map((k, i) => (
                  <React.Fragment key={k}>
                    {i > 0 && <span className="text-[10px] text-slate-500">or</span>}
                    <Key>{k}</Key>
                  </React.Fragment>
                ))}
              </span>
            </div>
          ))}
        </div>
      </section>
    ))}

    <div className="flex gap-3 rounded-xl border border-white/5 bg-slate-900/50 px-3.5 py-3">
      <MousePointer2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-slate-400" />
      <p className="text-xs leading-relaxed text-slate-400">
        Choose <span className="text-slate-200">Free</span> in the view menu to orbit the scene with your mouse. Scroll to zoom.
      </p>
    </div>
  </div>
);

export default FlightControls;
