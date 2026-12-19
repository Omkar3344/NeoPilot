import React from 'react';
import { Battery, Gauge, ArrowUpFromLine, Timer, Route, Home, Plane, PlaneLanding } from 'lucide-react';

/*
 * Flight tab of the sidebar. Telemetry arrives ~30 times a second, so values
 * are shown with a fixed number of decimals in tabular figures and are never
 * re-mounted or re-animated per update (that is what made them flicker).
 */

const num = (v, d = 1) => (Number.isFinite(v) ? v : 0).toFixed(d);
const clock = (s = 0) => {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

function Stat({ icon: Icon, label, value, unit, tone = 'text-slate-100' }) {
  return (
    <div className="rounded-xl bg-slate-900/50 border border-white/5 px-3.5 py-3">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <div className="mt-1 flex items-baseline gap-1 tabular-nums">
        <span className={`text-xl font-semibold ${tone}`}>{value}</span>
        {unit && <span className="text-xs text-slate-500">{unit}</span>}
      </div>
    </div>
  );
}

function Readout({ label, value, unit }) {
  return (
    <div className="flex-1 text-center">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-0.5 text-sm font-medium text-slate-200 tabular-nums">
        {value}
        <span className="text-slate-500">{unit}</span>
      </div>
    </div>
  );
}

const TelemetryPanel = ({ droneData }) => {
  const flying = !!droneData.is_flying;
  const battery = Math.max(0, Math.min(100, droneData.battery_level ?? 100));
  const batteryTone = battery > 50 ? 'bg-emerald-400' : battery > 20 ? 'bg-amber-400' : 'bg-rose-500';
  const batteryText = battery > 50 ? 'text-emerald-300' : battery > 20 ? 'text-amber-300' : 'text-rose-300';
  const pos = droneData.position || { x: 0, y: 0, z: 0 };
  const rot = droneData.rotation || { pitch: 0, yaw: 0, roll: 0 };
  const homeDist = Math.hypot(pos.x || 0, pos.z || 0);
  // Compass heading: turning right increases it (the simulator's yaw is the
  // opposite, counter-clockwise turn)
  const heading = (((-(rot.yaw || 0)) % 360) + 360) % 360;

  return (
    <div className="p-4 space-y-4">
      {/* Status */}
      <div
        className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${
          flying ? 'border-cyan-400/30 bg-cyan-400/10' : 'border-white/5 bg-slate-900/50'
        }`}
      >
        <div className={`grid h-9 w-9 place-items-center rounded-lg ${flying ? 'bg-cyan-400/20 text-cyan-300' : 'bg-slate-700/60 text-slate-400'}`}>
          {flying ? <Plane className="h-5 w-5" /> : <PlaneLanding className="h-5 w-5" />}
        </div>
        <div className="flex-1">
          <div className={`text-sm font-semibold ${flying ? 'text-cyan-200' : 'text-slate-200'}`}>
            {flying ? 'Flying' : 'On the ground'}
          </div>
          <div className="text-xs text-slate-400">
            {flying ? 'Show a fist to land, open palm to hover' : 'Show an open palm to take off'}
          </div>
        </div>
      </div>

      {/* Battery */}
      <div className="rounded-xl bg-slate-900/50 border border-white/5 px-3.5 py-3">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
          <span className="flex items-center gap-1.5"><Battery className="h-3.5 w-3.5" /> Battery</span>
          <span className={`text-sm font-semibold tabular-nums ${batteryText}`}>{Math.round(battery)}%</span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-700/70">
          <div className={`h-full rounded-full ${batteryTone}`} style={{ width: `${battery}%`, transition: 'width 0.6s ease' }} />
        </div>
      </div>

      {/* Key numbers */}
      <div className="grid grid-cols-2 gap-2.5">
        <Stat icon={Gauge} label="Speed" value={num(droneData.speed)} unit="m/s" />
        <Stat icon={ArrowUpFromLine} label="Altitude" value={num(droneData.altitude)} unit="m" />
        <Stat icon={Timer} label="Flight time" value={clock(droneData.flight_time)} />
        <Stat icon={Route} label="Distance flown" value={num(droneData.total_distance)} unit="m" />
      </div>

      {/* Position & orientation */}
      <div className="rounded-xl bg-slate-900/50 border border-white/5 px-3.5 py-3 space-y-3">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
          <span>Position</span>
          <span className="flex items-center gap-1 tabular-nums"><Home className="h-3 w-3" /> {num(homeDist)} m from home</span>
        </div>
        <div className="flex">
          <Readout label="X" value={num(pos.x)} unit=" m" />
          <Readout label="Y" value={num(pos.y)} unit=" m" />
          <Readout label="Z" value={num(pos.z)} unit=" m" />
        </div>
        <div className="h-px bg-white/5" />
        <div className="text-[11px] font-medium text-slate-400">Orientation</div>
        <div className="flex">
          <Readout label="Heading" value={String(Math.round(heading) % 360).padStart(3, '0')} unit="°" />
          <Readout label="Pitch" value={num(rot.pitch)} unit="°" />
          <Readout label="Roll" value={num(rot.roll)} unit="°" />
        </div>
      </div>
    </div>
  );
};

export default TelemetryPanel;
