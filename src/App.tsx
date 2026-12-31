import { useEffect, useMemo, useRef, useState } from 'react';
import { AudioManager } from './game/audio';
import { Controls } from './game/controls';
import { GameEngine, type EngineEvents, type HudState, type InteractKind } from './game/engine';
import { loadBest, loadSettings, saveBest, saveSettings, type Settings } from './game/settings';
import { makeCode } from './game/puzzles';
import Hud from './components/Hud';
import TouchControls from './components/TouchControls';
import PuzzleModal, { type PuzzleKind } from './components/Puzzles';
import { MapOverlay } from './components/GameMap';
import {
  LoadingPanel,
  LosePanel,
  MainMenu,
  PauseOverlay,
  SettingsPanel,
  StoryIntro,
  StoryPanel,
  WinPanel,
} from './components/Screens';

type Screen = 'menu' | 'story' | 'settings' | 'intro' | 'loading' | 'playing' | 'paused' | 'win' | 'lose';
type Solved = { p1: boolean; p2: boolean; p3: boolean };

const NO_SOLVED: Solved = { p1: false, p2: false, p3: false };
const TOUCH = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

export default function App() {
  const [screen, setScreen] = useState<Screen>('menu');
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [level, setLevel] = useState(1);
  const [solved, setSolved] = useState<Solved>(NO_SOLVED);
  const [puzzle, setPuzzle] = useState<PuzzleKind | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [code, setCode] = useState('0000');
  const [finish, setFinish] = useState({ score: 0, time: 0, level: 1 });
  const [best, setBest] = useState<number>(() => loadBest());
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controls = useMemo(() => new Controls(), []);
  const audio = useMemo(() => new AudioManager(), []);
  const engineRef = useRef<GameEngine | null>(null);
  const screenRef = useRef<Screen>('menu');
  const puzzleRef = useRef<PuzzleKind | null>(null);
  const mapRef = useRef(false);
  const solvedRef = useRef<Solved>(NO_SOLVED);
  const levelRef = useRef(1);
  const carryRef = useRef(0);
  const settingsReturnRef = useRef<Screen>('menu');
  const msgTimer = useRef<number>(0);
  // Guards the async pointerlockchange event so our own unlocks never trigger a false pause.
  const ignoreUnlockRef = useRef(false);
  const wasLockedRef = useRef(false);

  const goScreen = (s: Screen) => {
    screenRef.current = s;
    setScreen(s);
  };

  /** Release pointer lock without triggering the "player pressed Esc -> pause" handler. */
  const unlockWithoutPause = () => {
    if (document.pointerLockElement) {
      ignoreUnlockRef.current = true;
      controls.exitLock();
      window.setTimeout(() => {
        ignoreUnlockRef.current = false;
      }, 750);
    }
  };

  /** Input is active only in active gameplay with no puzzle or map overlay. */
  const deactivatePlayControls = () => {
    controls.setEnabled(false);
    controls.softReset();
  };

  /** Re-enable input synchronously and try to re-acquire pointer lock (with short retry). */
  const activatePlayControls = () => {
    controls.setEnabled(true);
    controls.softReset();
    if (!TOUCH && screenRef.current === 'playing' && puzzleRef.current === null && !mapRef.current) {
      controls.requestLockWithRetry(4);
    }
  };

  const openPuzzle = (p: PuzzleKind | null) => {
    puzzleRef.current = p;
    setPuzzle(p);
    if (p) {
      deactivatePlayControls();
      unlockWithoutPause();
      setMap(false);
    }
  };

  const setMap = (open: boolean) => {
    mapRef.current = open;
    setMapOpen(open);
    if (open) {
      deactivatePlayControls();
      unlockWithoutPause();
    } else if (screenRef.current === 'playing' && puzzleRef.current === null) {
      controls.setEnabled(true);
      controls.softReset();
      if (!TOUCH) controls.requestLockWithRetry(3);
    }
  };

  const showMessage = (t: string) => {
    setMessage(t);
    window.clearTimeout(msgTimer.current);
    msgTimer.current = window.setTimeout(() => setMessage(null), 2800);
  };

  // ----- game events (the engine keeps a stable reference, so we route through a ref) -----
  const finishChapter = () => {
    const eng = engineRef.current;
    if (!eng) return;
    const before = eng.getStats();
    eng.addScore(Math.max(0, Math.round(900 - before.time * 2))); // time bonus
    const st = eng.getStats();
    eng.setPaused(true);
    deactivatePlayControls();
    audio.stopAmbient();
    unlockWithoutPause();
    const prevBest = loadBest();
    if (st.score > prevBest) saveBest(st.score);
    setBest(Math.max(prevBest, st.score));
    setFinish({ score: st.score, time: st.time, level: levelRef.current });
    puzzleRef.current = null;
    setPuzzle(null);
    mapRef.current = false;
    setMapOpen(false);
    audio.success();
    goScreen('win');
  };

  const handleInteract = (kind: InteractKind) => {
    if (screenRef.current !== 'playing' || puzzleRef.current || mapRef.current) return;
    const s = solvedRef.current;
    if (kind === 'note') return openPuzzle('note');
    if (kind === 'p1') {
      if (s.p1) showMessage('✅ هذا اللغز تم حله بالفعل');
      else openPuzzle('p1');
      return;
    }
    if (kind === 'p2') {
      if (!s.p1) showMessage('🔒 حل صندوق الألوان الموسيقي أولاً');
      else if (s.p2) showMessage('✅ الخزنة مفتوحة بالفعل');
      else openPuzzle('p2');
      return;
    }
    if (kind === 'p3') {
      if (!s.p2) showMessage('🔒 افتح الخزنة السرية أولاً');
      else if (s.p3) showMessage('✅ تم حل هذا اللغز');
      else openPuzzle('p3');
      return;
    }
    if (kind === 'exit') {
      if (s.p1 && s.p2 && s.p3) finishChapter();
      else showMessage('🔒 الباب مقفل... حل الألغاز الثلاثة بالترتيب');
    }
  };

  const handleGameOver = () => {
    const st = engineRef.current?.getStats();
    engineRef.current?.setPaused(true);
    deactivatePlayControls();
    audio.stopAmbient();
    unlockWithoutPause();
    puzzleRef.current = null;
    setPuzzle(null);
    mapRef.current = false;
    setMapOpen(false);
    setFinish({ score: st?.score ?? 0, time: st?.time ?? 0, level: levelRef.current });
    goScreen('lose');
  };

  const handlersRef = useRef({ onInteract: handleInteract, onMessage: showMessage, onGameOver: handleGameOver });
  handlersRef.current = { onInteract: handleInteract, onMessage: showMessage, onGameOver: handleGameOver };

  const eventsRef = useRef<EngineEvents>({
    onHud: (h) => setHud(h),
    onInteract: (k) => handlersRef.current.onInteract(k),
    onMessage: (t) => handlersRef.current.onMessage(t),
    onGameOver: () => handlersRef.current.onGameOver(),
    onAutoDegrade: (patch) => setSettings((prev) => ({ ...prev, ...patch })),
  });

  // ----- puzzle results -----
  const handleSolved = (kind: PuzzleKind) => {
    if (kind === 'note') return;
    const next: Solved = { ...solvedRef.current, [kind]: true };
    solvedRef.current = next;
    setSolved(next);
    const pts = kind === 'p1' ? 500 : kind === 'p2' ? 700 : 900;
    engineRef.current?.addScore(pts);
    if (next.p1 && next.p2 && next.p3) {
      engineRef.current?.setExitUnlocked(true);
      showMessage('🚪 الباب الذهبي انفتح! اذهب إليه واضغط E');
    } else {
      showMessage(`✅ أحسنت! +${pts} نقطة`);
    }
    puzzleRef.current = null;
    setPuzzle(null);
    activatePlayControls(); // runs synchronously; does NOT depend on a stale user gesture
  };

  const closePuzzle = () => {
    puzzleRef.current = null;
    setPuzzle(null);
    activatePlayControls();
  };

  // ----- chapter flow -----
  const startChapter = async (lvl: number, carry: number) => {
    setError(null);
    deactivatePlayControls();
    goScreen('loading');
    try {
      await audio.init(settings);
      if (!engineRef.current) {
        const canvas = canvasRef.current;
        if (!canvas) throw new Error('canvas missing');
        engineRef.current = new GameEngine(canvas, controls, audio, settings, eventsRef.current);
      }
      await engineRef.current.init();
    } catch (e) {
      console.error(e);
      goScreen('menu');
      setError('تعذّر تشغيل الرسوميات ثلاثية الأبعاد على هذا المتصفح. جرّب متصفحاً آخر أو فعّل تسريع العتاد.');
      return;
    }
    const newCode = makeCode();
    levelRef.current = lvl;
    carryRef.current = carry;
    setLevel(lvl);
    setCode(newCode);
    solvedRef.current = NO_SOLVED;
    setSolved(NO_SOLVED);
    setMessage(null);
    puzzleRef.current = null;
    setPuzzle(null);
    mapRef.current = false;
    setMapOpen(false);
    engineRef.current.startLevel(lvl, carry, newCode);
    goScreen('playing');
    activatePlayControls();
    showMessage(`الفصل ${lvl}: ابحث عن الورقة الغامضة في غرفة النوم...`);
  };

  /** «ابدأ اللعب»: start audio in the click gesture, narrate the story, then start the game. */
  const beginAdventure = () => {
    setError(null);
    deactivatePlayControls();
    unlockWithoutPause();
    void audio.init(settings).then(() => {
      if (screenRef.current === 'intro') audio.startLoop('musicbox', 0.4);
    });
    goScreen('intro');
  };

  const backToMenu = () => {
    engineRef.current?.setPaused(true);
    deactivatePlayControls();
    audio.stopAmbient();
    unlockWithoutPause();
    puzzleRef.current = null;
    setPuzzle(null);
    mapRef.current = false;
    setMapOpen(false);
    setHud(null);
    setMessage(null);
    goScreen('menu');
  };

  const resume = () => {
    goScreen('playing');
    activatePlayControls();
  };

  const pauseGame = () => {
    mapRef.current = false;
    setMapOpen(false);
    goScreen('paused');
    deactivatePlayControls();
    unlockWithoutPause();
  };

  const openSettings = (from: Screen) => {
    settingsReturnRef.current = from;
    deactivatePlayControls();
    goScreen('settings');
  };

  const closeSettings = () => {
    const dest = settingsReturnRef.current;
    goScreen(dest);
    if (dest === 'paused') {
      controls.setEnabled(false);
    }
  };

  // ----- effects -----
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    controls.attach(canvas);
    controls.onLockChange = (isLocked) => {
      setLocked(isLocked);
      if (isLocked) {
        wasLockedRef.current = true;
        ignoreUnlockRef.current = false;
        return;
      }
      // Unlocked: if WE requested the unlock (puzzle/map/pause/menu), never auto-pause.
      if (ignoreUnlockRef.current) {
        ignoreUnlockRef.current = false;
        wasLockedRef.current = false;
        return;
      }
      const genuineEsc = wasLockedRef.current;
      wasLockedRef.current = false;
      if (genuineEsc && screenRef.current === 'playing' && puzzleRef.current === null && !mapRef.current) {
        pauseGame();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyM' && screenRef.current === 'playing' && puzzleRef.current === null) {
        setMap(!mapRef.current);
        return;
      }
      if (e.code !== 'Escape') return;
      if (screenRef.current === 'playing') {
        if (mapRef.current) setMap(false);
        else if (puzzleRef.current) closePuzzle();
        else pauseGame();
      } else if (screenRef.current === 'paused') {
        resume();
      } else if (screenRef.current === 'settings') {
        closeSettings();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      controls.detach();
      controls.onLockChange = null;
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controls]);

  // Keep engine pause + controls enabled in sync with React state (safety net alongside sync helpers).
  useEffect(() => {
    engineRef.current?.setPaused(screen !== 'playing' || puzzle !== null);
    controls.setEnabled(screen === 'playing' && puzzle === null && !mapOpen);
  }, [screen, puzzle, mapOpen, controls]);

  useEffect(() => {
    if (puzzle === 'p1' || screen === 'intro') audio.startLoop('musicbox', 0.4);
    else audio.stopLoop('musicbox', 0.3);
  }, [puzzle, screen, audio]);

  useEffect(() => {
    saveSettings(settings);
    audio.applySettings(settings);
    engineRef.current?.applySettings(settings);
  }, [settings, audio]);

  useEffect(() => () => engineRef.current?.dispose(), []);

  const solvedCount = (solved.p1 ? 1 : 0) + (solved.p2 ? 1 : 0) + (solved.p3 ? 1 : 0);
  const unlocked = solved.p1 && solved.p2 && solved.p3;

  return (
    <div dir="rtl" className="relative h-screen w-screen overflow-hidden bg-[#050208] text-white">
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full touch-none" />

      {screen === 'playing' && (
        <>
          <Hud
            hud={hud}
            solved={solved}
            message={message}
            showFps={settings.showFps}
            touch={TOUCH}
            locked={locked}
            onMap={() => setMap(true)}
            onPause={pauseGame}
          />
          {TOUCH && <TouchControls controls={controls} onPause={pauseGame} onMap={() => setMap(!mapRef.current)} />}
          {mapOpen && hud && <MapOverlay hud={hud} solved={solved} unlocked={unlocked} onClose={() => setMap(false)} />}
          {puzzle && (
            <PuzzleModal
              kind={puzzle}
              level={level}
              code={code}
              audio={audio}
              onSolved={handleSolved}
              onClose={closePuzzle}
            />
          )}
        </>
      )}

      {screen === 'menu' && (
        <MainMenu
          best={best}
          error={error}
          onPlay={beginAdventure}
          onStory={() => goScreen('story')}
          onSettings={() => openSettings('menu')}
        />
      )}
      {screen === 'story' && <StoryPanel onBack={() => goScreen('menu')} />}
      {screen === 'intro' && <StoryIntro onFinish={() => startChapter(1, 0)} />}
      {screen === 'settings' && (
        <SettingsPanel
          settings={settings}
          onChange={setSettings}
          onBack={closeSettings}
          onPerformanceMode={() => setSettings((prev) => ({ ...prev, quality: 'low', shadows: false, bloom: false, fpsLimit: 45 }))}
        />
      )}
      {screen === 'loading' && <LoadingPanel />}
      {screen === 'paused' && (
        <PauseOverlay onResume={resume} onSettings={() => openSettings('paused')} onMenu={backToMenu} />
      )}
      {screen === 'win' && (
        <WinPanel
          level={finish.level}
          score={finish.score}
          time={finish.time}
          best={best}
          onNext={() => startChapter(finish.level + 1, finish.score)}
          onMenu={backToMenu}
        />
      )}
      {screen === 'lose' && (
        <LosePanel
          level={finish.level}
          score={finish.score}
          onRetry={() => startChapter(levelRef.current, carryRef.current)}
          onMenu={backToMenu}
        />
      )}

      <span className="sr-only">الألغاز المحلولة: {solvedCount} من 3</span>
    </div>
  );
}
