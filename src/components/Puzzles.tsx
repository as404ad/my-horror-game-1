import { useEffect, useRef, useState } from 'react';
import type { AudioManager } from '../game/audio';
import { SIMON_COLORS, isSolved, makeSimonSequence, makeSlidingBoard } from '../game/puzzles';

export type PuzzleKind = 'p1' | 'p2' | 'p3' | 'note';

interface PuzzleModalProps {
  kind: PuzzleKind;
  level: number;
  code: string;
  audio: AudioManager;
  onSolved: (k: PuzzleKind) => void;
  onClose: () => void;
}

const TITLES: Record<PuzzleKind, { title: string; hint: string }> = {
  p1: { title: '🎵 صندوق الألوان الموسيقي', hint: 'شاهد تسلسل الألوان ثم أعده بالترتيب نفسه' },
  p2: { title: '🔐 الخزنة السرية', hint: 'أدخل الكود المكتوب في الورقة التي وجدتها في غرفة النوم' },
  p3: { title: '🧩 لوح الأرقام المتحرك', hint: 'رتّب الأرقام من 1 إلى 8 والفراغ في الآخر' },
  note: { title: '📜 الورقة الغامضة', hint: 'رسالة من العم ضحكة' },
};

export default function PuzzleModal({ kind, level, code, audio, onSolved, onClose }: PuzzleModalProps) {
  const t = TITLES[kind];
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
      <div className="panel relative w-full max-w-md rounded-3xl p-6 text-center">
        <button
          type="button"
          onClick={onClose}
          className="absolute left-4 top-3 text-2xl text-white/60 hover:text-white"
          aria-label="إغلاق"
        >
          ✕
        </button>
        <h2 className="glow-gold text-2xl font-black text-gold">{t.title}</h2>
        <p className="mt-1 text-sm text-white/65">{t.hint}</p>
        <div className="mt-5">
          {kind === 'note' && <NoteView code={code} onClose={onClose} />}
          {kind === 'p1' && <SimonPuzzle length={3 + level} audio={audio} onDone={() => onSolved('p1')} />}
          {kind === 'p2' && <Keypad code={code} audio={audio} onDone={() => onSolved('p2')} />}
          {kind === 'p3' && <SlidingPuzzle moves={18 + (level - 1) * 12} audio={audio} onDone={() => onSolved('p3')} />}
        </div>
      </div>
    </div>
  );
}

function NoteView({ code, onClose }: { code: string; onClose: () => void }) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#e8d9b5] p-4 text-[#3a1a10]">
        <p className="text-sm">يا ريان الصغير... الخزنة تنتظرك. الكود السري للخزنة هو:</p>
        <div className="mt-3 flex justify-center gap-2">
          {code.split('').map((d, i) => (
            <span key={i} className="flex h-14 w-12 items-center justify-center rounded-lg border-2 border-[#3a1a10] text-3xl font-black">
              {d}
            </span>
          ))}
        </div>
        <p className="mt-3 text-xs opacity-80">ولا تنظر خلفك... الدمى تحب الهمس.</p>
      </div>
      <button type="button" onClick={onClose} className="btn-primary w-full rounded-2xl py-3 font-bold">
        حسناً، فهمت
      </button>
    </div>
  );
}

function SimonPuzzle({ length, audio, onDone }: { length: number; audio: AudioManager; onDone: () => void }) {
  const [seq] = useState(() => makeSimonSequence(length));
  const [phase, setPhase] = useState<'show' | 'input' | 'done'>('show');
  const [round, setRound] = useState(0);
  const [lit, setLit] = useState<number | null>(null);
  const [pos, setPos] = useState(0);
  const [status, setStatus] = useState('👀 شاهد الترتيب جيداً...');
  const doneRef = useRef(false);

  useEffect(() => {
    if (phase !== 'show') return;
    const timers: number[] = [];
    seq.forEach((c, i) => {
      timers.push(
        window.setTimeout(() => {
          setLit(c);
          audio.playTone(SIMON_COLORS[c].freq, 0.4);
        }, 700 + i * 750)
      );
      timers.push(window.setTimeout(() => setLit(null), 700 + i * 750 + 420));
    });
    timers.push(
      window.setTimeout(() => {
        setPhase('input');
        setPos(0);
        setStatus('🎯 دورك! أعد الترتيب');
      }, 700 + seq.length * 750 + 200)
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [phase, round, seq, audio]);

  const press = (i: number) => {
    if (phase !== 'input' || doneRef.current) return;
    audio.playTone(SIMON_COLORS[i].freq, 0.3);
    setLit(i);
    window.setTimeout(() => setLit((v) => (v === i ? null : v)), 240);
    if (i === seq[pos]) {
      const np = pos + 1;
      setPos(np);
      if (np === seq.length) {
        doneRef.current = true;
        setPhase('done');
        setStatus('🎉 أحسنت! الصندوق يعزف لحنه الأخير...');
        audio.success();
        window.setTimeout(onDone, 1100);
      }
    } else {
      audio.error();
      setStatus('❌ خطأ! شاهد الترتيب مرة أخرى');
      setPos(0);
      setPhase('show');
      setRound((r) => r + 1);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        {SIMON_COLORS.map((c, i) => (
          <button
            key={c.key}
            type="button"
            onClick={() => press(i)}
            className="aspect-square rounded-3xl border-4 border-black/40 transition-all duration-150"
            style={{
              background: c.color,
              opacity: lit === i ? 1 : 0.45,
              transform: lit === i ? 'scale(1.04)' : 'scale(1)',
              boxShadow: lit === i ? `0 0 40px ${c.color}` : 'none',
            }}
            aria-label={c.name}
          />
        ))}
      </div>
      <p className="text-sm font-bold text-white/90">{status}</p>
      <p className="text-xs text-white/50">
        التقدّم: {pos} / {seq.length}
      </p>
    </div>
  );
}

function Keypad({ code, audio, onDone }: { code: string; audio: AudioManager; onDone: () => void }) {
  const [entry, setEntry] = useState('');
  const [state, setState] = useState<'idle' | 'wrong' | 'ok'>('idle');
  const entryRef = useRef('');
  const busy = useRef(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const commit = (next: string) => {
    entryRef.current = next;
    setEntry(next);
  };

  const press = (d: string) => {
    if (busy.current) return;
    if (d === 'DEL') {
      commit(entryRef.current.slice(0, -1));
      audio.click();
      return;
    }
    if (entryRef.current.length >= 4) return;
    const next = entryRef.current + d;
    commit(next);
    audio.click();
    if (next.length === 4) {
      busy.current = true;
      if (next === code) {
        setState('ok');
        audio.success();
        window.setTimeout(() => doneRef.current(), 900);
      } else {
        setState('wrong');
        audio.error();
        window.setTimeout(() => {
          commit('');
          setState('idle');
          busy.current = false;
        }, 800);
      }
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('DEL');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'DEL', '0'];
  return (
    <div className="space-y-4">
      <div className={`flex justify-center gap-2 ${state === 'wrong' ? 'shake' : ''}`}>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={`flex h-16 w-14 items-center justify-center rounded-xl border-2 text-3xl font-black ${
              state === 'ok' ? 'border-emerald-400 text-emerald-300' : state === 'wrong' ? 'border-red-500 text-red-400' : 'border-gold/50 text-gold'
            } bg-black/50`}
          >
            {entry[i] ?? ''}
          </span>
        ))}
      </div>
      <p className="text-sm font-bold">
        {state === 'ok' ? '🔓 الخزنة انفتحت!' : state === 'wrong' ? '❌ كود خاطئ، حاول مرة أخرى' : 'أدخل الكود (4 أرقام)'}
      </p>
      <div className="mx-auto grid max-w-[260px] grid-cols-3 gap-2">
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => press(k)}
            className="keypad-btn h-14 rounded-xl text-xl font-black"
          >
            {k === 'DEL' ? '⌫' : k}
          </button>
        ))}
      </div>
    </div>
  );
}

function SlidingPuzzle({ moves, audio, onDone }: { moves: number; audio: AudioManager; onDone: () => void }) {
  const [board, setBoard] = useState(() => makeSlidingBoard(moves));
  const doneRef = useRef(false);
  const blank = board.indexOf(0);

  const slide = (i: number) => {
    if (doneRef.current) return;
    const r = Math.floor(i / 3);
    const c = i % 3;
    const br = Math.floor(blank / 3);
    const bc = blank % 3;
    if (Math.abs(r - br) + Math.abs(c - bc) !== 1) return;
    const nb = [...board];
    nb[blank] = board[i];
    nb[i] = 0;
    audio.click();
    setBoard(nb);
    if (isSolved(nb)) {
      doneRef.current = true;
      audio.success();
      window.setTimeout(onDone, 800);
    }
  };

  return (
    <div className="space-y-4">
      <div className="mx-auto grid w-72 grid-cols-3 gap-2">
        {board.map((v, i) =>
          v ? (
            <button
              key={i}
              type="button"
              onClick={() => slide(i)}
              className="tile aspect-square rounded-xl text-3xl font-black"
            >
              {v}
            </button>
          ) : (
            <div key={i} className="aspect-square rounded-xl border border-white/10 bg-black/60" />
          )
        )}
      </div>
      <p className="text-sm text-white/75">اضغط على رقم بجوار الفراغ لتحريكه</p>
    </div>
  );
}
