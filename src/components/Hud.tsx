import type { HudState } from '../game/engine';
import { Minimap } from './GameMap';

interface HudProps {
  hud: HudState | null;
  solved: { p1: boolean; p2: boolean; p3: boolean };
  message: string | null;
  showFps: boolean;
  touch: boolean;
  locked: boolean;
  onMap: () => void;
  onPause: () => void;
}

function Bar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="w-36 md:w-44">
      <div className="mb-1 flex justify-between text-[11px] text-white/75">
        <span>{label}</span>
        <span>{Math.round(value)}%</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-black/60 ring-1 ring-white/10">
        <div className="h-full rounded-full transition-[width] duration-200" style={{ width: `${value}%`, background: color }} />
      </div>
    </div>
  );
}

export default function Hud({ hud, solved, message, showFps, touch, locked, onMap, onPause }: HudProps) {
  if (!hud) return null;
  const occ = hud.occlusion;
  const mm = String(Math.floor(hud.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(hud.time % 60)).padStart(2, '0');
  const unlocked = solved.p1 && solved.p2 && solved.p3;
  const steps = [
    { t: 'صندوق الألوان الموسيقي', done: solved.p1 },
    { t: 'الخزنة السرية (الكود في غرفة النوم)', done: solved.p2 },
    { t: 'لوح الأرقام المتحرك', done: solved.p3 },
    { t: 'اهرب من الباب الذهبي', done: false },
  ];

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none">
      <div className="danger-overlay" style={{ opacity: 0.1 + hud.danger * 0.75 }} />

      {/* top-left: chapter, score, time, objectives */}
      <div className="absolute left-3 top-3 w-60 space-y-2 md:left-5 md:top-5">
        <div className="panel rounded-2xl px-4 py-2.5">
          <div className="text-[11px] tracking-wide text-gold/80">الفصل {hud.level}</div>
          <div className="mt-0.5 flex items-center gap-4 text-sm">
            <span>
              النقاط <b className="text-gold">{hud.score}</b>
            </span>
            <span>
              الوقت <b className="font-mono">{mm}:{ss}</b>
            </span>
          </div>
        </div>
        <div className="panel hidden rounded-2xl px-4 py-3 text-sm md:block">
          <div className="mb-2 font-bold text-gold">🎯 المهام</div>
          <ul className="space-y-1.5">
            {steps.map((s, i) => (
              <li key={s.t} className={`flex items-start gap-2 ${s.done ? 'text-emerald-300' : 'text-white/85'}`}>
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-[11px]">
                  {s.done ? '✓' : i + 1}
                </span>
                <span className={s.done ? 'line-through opacity-70' : ''}>{s.t}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* top-right: lives, bars, batteries */}
      <div className="absolute right-3 top-3 flex flex-col items-end gap-2 md:right-5 md:top-5">
        <div className="panel flex items-center gap-1.5 rounded-2xl px-4 py-2 text-2xl">
          {[0, 1, 2].map((i) => (
            <span key={i} className={i < hud.lives ? 'heart text-red-500' : 'text-white/15'}>
              ♥
            </span>
          ))}
        </div>
        <div className="panel space-y-2.5 rounded-2xl px-4 py-3">
          <Bar label="🔦 البطارية" value={hud.battery} color="linear-gradient(90deg,#fde68a,#f59e0b)" />
          <Bar label="🏃 النفس" value={hud.stamina} color="linear-gradient(90deg,#86efac,#14b8a6)" />
          <div className="text-xs text-white/70">
            🔋 البطاريات المتبقية: <b>{hud.batteriesLeft}</b>
          </div>
        </div>
        {showFps && (
          <div className="rounded-lg border border-red-900/40 bg-black/60 px-2 py-1 font-mono text-[11px] text-emerald-300">
            {hud.fps} FPS {occ ? `· ${occ.visibleRooms}/${occ.totalRooms} غرف · ${occ.culledProps} مخفي · ${occ.activeLights} أضواء` : ''}
          </div>
        )}
      </div>

      {/* crosshair */}
      <div className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80 shadow-[0_0_8px_rgba(255,255,255,0.8)]" />

      {/* bottom: prompt & message */}
      <div className="absolute bottom-6 left-1/2 flex w-[min(92vw,560px)] -translate-x-1/2 flex-col items-center gap-2">
        {message && <div className="toast rounded-2xl px-5 py-2.5 text-center text-sm font-bold">{message}</div>}
        {hud.prompt && <div className="prompt rounded-full px-5 py-2 text-sm font-bold">{hud.prompt}</div>}
      </div>

      {/* pointer-lock hint (desktop, when the mouse is free) */}
      {!touch && !locked && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 rounded-full border border-white/20 bg-black/60 px-4 py-1.5 text-xs text-white/80">
          🖱️ اضغط على الشاشة لقفل المؤشر والنظر حولك
        </div>
      )}

      {/* minimap (desktop; on touch the 🗺 button opens the full map) */}
      {!touch && <Minimap hud={hud} solved={solved} unlocked={unlocked} onExpand={onMap} />}

      {/* pause button: usable when mouse is free; when pointer-locked, show the Esc shortcut */}
      {!touch && (locked ? (
        <div className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-white/15 bg-black/45 px-3 py-1 text-[11px] text-white/65 md:top-5">
          Esc للإيقاف
        </div>
      ) : (
        <button
          type="button"
          onClick={onPause}
          className="pointer-events-auto absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-red-900/40 bg-black/65 px-3 py-1 text-xs text-white/85 hover:bg-black/80 md:top-5"
        >
          ⏸ إيقاف
        </button>
      ))}
    </div>
  );
}
