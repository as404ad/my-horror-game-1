import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Controls } from '../game/controls';

interface Props {
  controls: Controls;
  onPause: () => void;
  onMap: () => void;
}

const RADIUS = 56;

// On-screen controls for phones and tablets: left = joystick, right = look, bottom-right = buttons.
export default function TouchControls({ controls, onPause, onMap }: Props) {
  const [stick, setStick] = useState({ active: false, ox: 0, oy: 0, x: 0, y: 0 });
  const joy = useRef({ id: -1, ox: 0, oy: 0 });
  const look = useRef({ id: -1, x: 0, y: 0 });

  const joyDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    joy.current = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    setStick({ active: true, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
  };
  const joyMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joy.current.id) return;
    let dx = e.clientX - joy.current.ox;
    let dy = e.clientY - joy.current.oy;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    controls.moveX = dx / RADIUS;
    controls.moveY = -dy / RADIUS;
    setStick((s) => ({ ...s, x: dx, y: dy }));
  };
  const joyUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joy.current.id) return;
    joy.current.id = -1;
    controls.moveX = 0;
    controls.moveY = 0;
    setStick({ active: false, ox: 0, oy: 0, x: 0, y: 0 });
  };

  const lookDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    look.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const lookMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== look.current.id) return;
    controls.lookX += e.clientX - look.current.x;
    controls.lookY += e.clientY - look.current.y;
    look.current.x = e.clientX;
    look.current.y = e.clientY;
  };
  const lookUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== look.current.id) return;
    look.current.id = -1;
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-30 touch-none select-none">
      {/* look zone (right side) */}
      <div
        className="pointer-events-auto absolute inset-y-0 right-0 w-[60%] touch-none"
        onPointerDown={lookDown}
        onPointerMove={lookMove}
        onPointerUp={lookUp}
        onPointerCancel={lookUp}
      />
      {/* joystick zone (left bottom) */}
      <div
        className="pointer-events-auto absolute bottom-0 left-0 h-[60%] w-[40%] touch-none"
        onPointerDown={joyDown}
        onPointerMove={joyMove}
        onPointerUp={joyUp}
        onPointerCancel={joyUp}
      >
        {!stick.active && (
          <div className="absolute bottom-10 left-10 h-28 w-28 rounded-full border-2 border-white/25 bg-black/30" />
        )}
      </div>
      {stick.active && (
        <>
          <div
            className="pointer-events-none absolute rounded-full border-2 border-white/30 bg-black/25"
            style={{ left: stick.ox - RADIUS, top: stick.oy - RADIUS, width: RADIUS * 2, height: RADIUS * 2 }}
          />
          <div
            className="pointer-events-none absolute rounded-full bg-white/70 shadow-lg"
            style={{ left: stick.ox + stick.x - 22, top: stick.oy + stick.y - 22, width: 44, height: 44 }}
          />
        </>
      )}

      {/* pause */}
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          onPause();
        }}
        className="pointer-events-auto absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-white/25 bg-black/55 px-4 py-1.5 text-xs text-white/85"
      >
        ⏸ إيقاف
      </button>

      {/* action buttons */}
      <div className="pointer-events-auto absolute bottom-6 right-5 flex items-end gap-3">
        <button
          type="button"
          className="touch-btn h-14 w-14 text-sm"
          onPointerDown={(e) => {
            e.preventDefault();
            onMap();
          }}
        >
          🗺️<span className="block text-[10px]">الخريطة</span>
        </button>
        <button
          type="button"
          className="touch-btn h-16 w-16 text-sm"
          onPointerDown={(e) => {
            e.preventDefault();
            controls.runHeld = true;
          }}
          onPointerUp={() => (controls.runHeld = false)}
          onPointerCancel={() => (controls.runHeld = false)}
          onPointerLeave={() => (controls.runHeld = false)}
        >
          🏃<span className="block text-[10px]">جري</span>
        </button>
        <button
          type="button"
          className="touch-btn h-16 w-16 text-sm"
          onPointerDown={(e) => {
            e.preventDefault();
            controls.pendingFlash = true;
          }}
        >
          🔦<span className="block text-[10px]">المصباح</span>
        </button>
        <button
          type="button"
          className="touch-btn touch-btn-primary h-20 w-20 text-base"
          onPointerDown={(e) => {
            e.preventDefault();
            controls.pendingInteract = true;
          }}
        >
          ✋<span className="block text-[11px]">تفاعل</span>
        </button>
      </div>
    </div>
  );
}
