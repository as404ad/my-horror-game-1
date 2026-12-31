import { useEffect, useRef } from 'react';
import type { HudState } from '../game/engine';
import { CELL, H, W, grid, worldOf } from '../game/level';

export interface SolvedFlags {
  p1: boolean;
  p2: boolean;
  p3: boolean;
}

interface DrawData {
  px: number;
  pz: number;
  yaw: number;
  monsters: { x: number; z: number; chasing: boolean }[];
  batteries: { x: number; z: number }[];
  solved: SolvedFlags;
  unlocked: boolean;
}

const ROOM_LABELS: { t: string; x: number; z: number }[] = [
  { t: 'غرفة النوم', ...pos(4, 3.5) },
  { t: 'غرفة الألعاب', ...pos(12, 3.5) },
  { t: 'بيت الدمى', ...pos(20, 3.5) },
  { t: 'الممر', ...pos(12, 9) },
  { t: 'المطبخ', ...pos(4, 14.5) },
  { t: 'العلّية', ...pos(12, 14.5) },
  { t: 'المخرج', ...pos(20, 14.5) },
];

function pos(cx: number, cz: number): { x: number; z: number } {
  const [x, z] = worldOf(cx, cz);
  return { x, z };
}

// world positions of the interactive objects (match engine placements)
const POIS = {
  note: { x: 5.65, z: 2.85 },
  p1: { x: 31.25, z: 6.25 },
  p2: { x: 2.85, z: 33.75 },
  p3: { x: 31.25, z: 44.9 },
  exit: { x: 59.8, z: 38.75 },
};

function drawHouse(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  d: DrawData,
  opts: { labels: boolean; big: boolean }
): void {
  const pad = opts.big ? 18 : 6;
  const mapW = W * CELL;
  const mapH = H * CELL;
  const s = Math.min((w - pad * 2) / mapW, (h - pad * 2) / mapH);
  const ox = (w - mapW * s) / 2;
  const oz = (h - mapH * s) / 2;
  const X = (wx: number) => ox + wx * s;
  const Z = (wz: number) => oz + wz * s;
  const t = performance.now() / 1000;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(10,5,8,0.92)';
  ctx.fillRect(0, 0, w, h);

  // floor & walls
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const x = X(c * CELL);
      const z = Z(r * CELL);
      if (grid[r][c] === '.') {
        ctx.fillStyle = '#331a26';
        ctx.fillRect(x, z, CELL * s + 0.5, CELL * s + 0.5);
      } else {
        ctx.fillStyle = '#160a10';
        ctx.fillRect(x, z, CELL * s + 0.5, CELL * s + 0.5);
      }
    }
  }

  // points of interest
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const glyph = (txt: string, x: number, z: number, dim: boolean) => {
    ctx.globalAlpha = dim ? 0.28 : 1;
    ctx.font = `${opts.big ? 18 : 11}px Cairo, sans-serif`;
    ctx.fillText(txt, X(x), Z(z));
    ctx.globalAlpha = 1;
  };
  glyph('🎵', POIS.p1.x, POIS.p1.z, d.solved.p1);
  glyph('🔐', POIS.p2.x, POIS.p2.z, d.solved.p2);
  glyph('🧩', POIS.p3.x, POIS.p3.z, d.solved.p3);
  glyph('📜', POIS.note.x, POIS.note.z, false);
  glyph('🚪', POIS.exit.x, POIS.exit.z, !d.unlocked);

  // batteries
  ctx.fillStyle = '#ffd23b';
  for (const b of d.batteries) {
    ctx.beginPath();
    ctx.arc(X(b.x), Z(b.z), opts.big ? 4 : 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // room labels (big map only)
  if (opts.labels) {
    ctx.fillStyle = 'rgba(234,217,194,0.55)';
    ctx.font = '700 13px Cairo, sans-serif';
    for (const r of ROOM_LABELS) ctx.fillText(r.t, X(r.x), Z(r.z) - 12);
  }

  // monsters (only seen when close or hunting you)
  for (const m of d.monsters) {
    const pulse = 3.5 + Math.sin(t * 6) * 1.2;
    ctx.fillStyle = m.chasing ? '#ff2b3d' : '#b3222f';
    ctx.beginPath();
    ctx.arc(X(m.x), Z(m.z), (opts.big ? 2 : 1) * pulse, 0, Math.PI * 2);
    ctx.fill();
    if (opts.big) {
      ctx.fillStyle = 'rgba(255,80,90,0.9)';
      ctx.font = '700 11px Cairo, sans-serif';
      ctx.fillText(m.chasing ? 'تهجم!' : 'قريب', X(m.x), Z(m.z) - 12);
    }
  }

  // player arrow
  const px = X(d.px);
  const pz = Z(d.pz);
  const sz = opts.big ? 9 : 6;
  ctx.save();
  ctx.translate(px, pz);
  ctx.rotate(-d.yaw);
  ctx.fillStyle = '#ead9c2';
  ctx.strokeStyle = '#8f1020';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -sz);
  ctx.lineTo(sz * 0.65, sz * 0.8);
  ctx.lineTo(0, sz * 0.35);
  ctx.lineTo(-sz * 0.65, sz * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // frame
  ctx.strokeStyle = 'rgba(255,77,94,0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(ox, oz, mapW * s, mapH * s);
}

export function Minimap({ hud, solved, unlocked, onExpand }: { hud: HudState; solved: SolvedFlags; unlocked: boolean; onExpand: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const data = useRef<DrawData | null>(null);
  data.current = hud
    ? { ...hud.map, solved, unlocked }
    : null;

  useEffect(() => {
    const id = window.setInterval(() => {
      const canvas = ref.current;
      const d = data.current;
      if (!canvas || !d) return;
      const ctx = canvas.getContext('2d');
      if (ctx) drawHouse(ctx, canvas.width, canvas.height, d, { labels: false, big: false });
    }, 220);
    return () => window.clearInterval(id);
  }, []);

  return (
    <button
      type="button"
      onClick={onExpand}
      title="الخريطة (M)"
      className="minimap pointer-events-auto absolute bottom-3 left-3 overflow-hidden rounded-2xl border border-red-900/60 bg-black/60 shadow-lg md:bottom-5 md:left-5"
    >
      <canvas ref={ref} width={188} height={146} className="block" />
      <span className="absolute right-2 top-1 text-[10px] font-bold text-red-200/80">الخريطة · M</span>
    </button>
  );
}

export function MapOverlay({ hud, solved, unlocked, onClose }: { hud: HudState; solved: SolvedFlags; unlocked: boolean; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const data = useRef<DrawData | null>(null);
  data.current = hud ? { ...hud.map, solved, unlocked } : null;

  useEffect(() => {
    const id = window.setInterval(() => {
      const canvas = ref.current;
      const d = data.current;
      if (!canvas || !d) return;
      const ctx = canvas.getContext('2d');
      if (ctx) drawHouse(ctx, canvas.width, canvas.height, d, { labels: true, big: true });
    }, 220);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <div className="panel w-full max-w-2xl rounded-3xl p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black text-red-200 glow-red">🗺️ خريطة بيت الدمى</h2>
          <button type="button" onClick={onClose} className="btn-ghost rounded-xl px-4 py-1.5 text-sm font-bold">
            إغلاق (M)
          </button>
        </div>
        <canvas ref={ref} width={620} height={470} className="mt-3 w-full rounded-2xl border border-red-900/50" />
        <div className="mt-3 flex flex-wrap justify-center gap-3 text-xs text-red-100/80">
          <span>⯅ أنت</span>
          <span>🔴 الضحكة</span>
          <span>🟡 بطارية</span>
          <span>🎵 الصندوق</span>
          <span>🔐 الخزنة</span>
          <span>🧩 اللوح</span>
          <span>📜 الورقة</span>
          <span>🚪 المخرج</span>
        </div>
        <p className="mt-2 text-center text-xs text-red-200/50">اللعبة تستمر أثناء قراءة الخريطة... الضحكة لا تنتظر!</p>
      </div>
    </div>
  );
}
