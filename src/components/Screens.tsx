import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, FPS_OPTIONS, QUALITY_PRESETS, isWeakDevice, type Quality, type Settings } from '../game/settings';

export const CHAPTER_TITLES = ['بيت الألعاب', 'قبو الضحكات', 'مرآة الدمية'];

const DUST = Array.from({ length: 22 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 0.7) % 9).toFixed(2),
  dur: (8 + (i % 7)).toFixed(1),
  size: 2 + (i % 3),
}));

function Shell({ children, dim = false }: { children: ReactNode; dim?: boolean }) {
  return (
    <div className={`absolute inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 ${dim ? 'bg-black/70' : 'menu-bg'}`}>
      {!dim && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="fog fog-1" />
          <div className="fog fog-2" />
          {DUST.map((d, i) => (
            <span
              key={i}
              className="dust absolute rounded-full bg-red-100/50"
              style={{
                left: `${d.left}%`,
                width: d.size,
                height: d.size,
                animationDelay: `${d.delay}s`,
                animationDuration: `${d.dur}s`,
              }}
            />
          ))}
        </div>
      )}
      <div className="relative z-10 my-auto w-full shrink-0">{children}</div>
    </div>
  );
}

function Eyes() {
  return (
    <>
      <div className="eyes eyes-left" />
      <div className="eyes eyes-right" />
    </>
  );
}

function Drips() {
  return (
    <div className="drips" aria-hidden="true">
      <span style={{ height: 26 }} />
      <span style={{ height: 40 }} />
      <span style={{ height: 18 }} />
      <span style={{ height: 32 }} />
      <span style={{ height: 14 }} />
    </div>
  );
}

function MenuButton({
  children,
  onClick,
  primary = false,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${primary ? 'btn-primary' : 'btn-ghost'} w-full rounded-2xl px-6 py-3.5 text-lg font-bold transition-transform hover:scale-[1.02] active:scale-[0.98]`}
    >
      {children}
    </button>
  );
}

export function LoadingPanel() {
  return (
    <Shell dim>
      <div className="panel mx-auto max-w-sm rounded-3xl p-8 text-center">
        <div className="spinner mx-auto h-14 w-14 rounded-full" />
        <p className="mt-5 text-lg font-bold text-red-200">جارٍ إيقاظ بيت الدمى...</p>
        <p className="mt-2 text-sm text-white/50">نحمّل المجسمات والأصوات المخيفة... لا تطفئ النور</p>
      </div>
    </Shell>
  );
}

export function MainMenu({
  best,
  onPlay,
  onStory,
  onSettings,
  error,
}: {
  best: number;
  onPlay: () => void;
  onStory: () => void;
  onSettings: () => void;
  error: string | null;
}) {
  return (
    <Shell>
      <div className="relative mx-auto max-w-xl text-center">
        <Eyes />
        <div className="mb-2 text-xs tracking-[0.4em] text-red-300/70">LULLABY HOUSE · رعب للأطفال الشجعان</div>
        <h1 className="title-horror flicker text-5xl font-black leading-tight sm:text-6xl">بيتُ الدُّمى المَسكون</h1>
        <Drips />
        <p className="mt-5 text-white/70">حلّ ألغاز الدمية الثلاثة... قبل أن تسمع ضحكتك وتجعلك لعبتها الجديدة</p>
        <div className="mx-auto mt-8 flex max-w-sm flex-col gap-3">
          <MenuButton primary onClick={onPlay}>
            🩸 ابدأ اللعب · الفصل الأول
          </MenuButton>
          <MenuButton onClick={onStory}>📖 القصة</MenuButton>
          <MenuButton onClick={onSettings}>⚙️ الإعدادات</MenuButton>
        </div>
        {error && <p className="mt-4 text-sm text-red-300">{error}</p>}
        <p className="mt-6 text-sm text-white/50">
          أعلى نتيجة: <b className="text-red-300">{best}</b>
        </p>
        <p className="mx-auto mt-4 max-w-md text-xs leading-relaxed text-white/40">
          الكمبيوتر: WASD للحركة · الماوس للنظر · E للتفاعل · F للمصباح · M للخريطة · Shift للجري · Esc للإيقاف
          <br />
          الجوال: الجويستيك للحركة · السحب يميناً للنظر · الأزرار للتفاعل والمصباح والجري
        </p>
      </div>
    </Shell>
  );
}

/** Cinematic story narration that plays right after pressing «ابدأ اللعب». */
const STORY_LINES = [
  'في ليلةٍ عاصفة... استيقظ «ريان» ذو السبع سنوات على لحنٍ خافت يتسلل من غرفة الألعاب.',
  'اختفى دبّه المحبوب «بودي»... ومكانه وجد ورقةً مكتوبةً بخطٍّ طفوليٍّ مرتجف:',
  '«العب معي... حلّ ألغازي الثلاثة بالترتيب، وإلا ستبقى هنا لعبتي الجديدة... إلى الأبد!»',
  'هذا بيت صانع الألعاب «العم ضحكة»... الذي صار دميةً تسرق ضحكات الأطفال وتطاردها في الظلام.',
  'الألغاز: صندوق الألوان الموسيقي، ثم الخزنة السرية (الكود في ورقة غرفة النوم)، ثم لوح الأرقام.',
  'بعدها يُفتح الباب الذهبي... اهرب قبل أن تصل إليك الضحكة. مصباحك يشلّها لحظات، فاجمع البطاريات!',
];

export function StoryIntro({ onFinish }: { onFinish: () => void }) {
  const [idx, setIdx] = useState(0);
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onFinish();
  };

  useEffect(() => {
    if (idx >= STORY_LINES.length) {
      const t = window.setTimeout(finish, 1200);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => setIdx((i) => i + 1), 3900);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  return (
    <div className="absolute inset-0 z-50 overflow-hidden bg-[#050208]" onClick={() => idx < STORY_LINES.length && setIdx((i) => i + 1)}>
      <div className="pointer-events-none absolute inset-0">
        <div className="blood-moon" />
        <div className="fog fog-1" />
        <div className="fog fog-2" />
        <Eyes />
      </div>
      <button type="button" onClick={finish} className="btn-ghost absolute left-4 top-4 z-20 rounded-xl px-4 py-2 text-sm font-bold">
        ⏭ تخطي
      </button>
      <div className="relative z-10 flex h-full flex-col items-center justify-center px-6 text-center">
        <div className="mb-6 text-xs tracking-[0.4em] text-red-300/60">الفصل الأول · بيت الألعاب</div>
        <div className="flex min-h-40 w-full max-w-2xl items-center justify-center">
          {idx < STORY_LINES.length && (
            <p key={idx} className="storyline text-xl font-bold leading-10 text-[#ead9c2] sm:text-2xl">
              {STORY_LINES[idx]}
            </p>
          )}
        </div>
        <div className="mt-8 flex gap-2">
          {STORY_LINES.map((_, i) => (
            <span key={i} className={`h-1.5 w-8 rounded-full transition-colors ${i <= idx ? 'bg-red-500' : 'bg-white/15'}`} />
          ))}
        </div>
        <p className="mt-4 text-xs text-white/40">اضغط في أي مكان للتالي</p>
      </div>
    </div>
  );
}

export function StoryPanel({ onBack }: { onBack: () => void }) {
  const paras = [
    'في ليلة عاصفة، استيقظ ريان ذو السبع سنوات على لحنٍ خافت يصدر من صندوق موسيقى قديم في غرفة الألعاب، ومن دون أن يشغّله أحد.',
    'اختفى دبّه المفضل «بودي»، ومكانه وجد ورقة مكتوبة بخطٍّ طفولي مرتجف: «العب معي... ولا تخرج قبل أن تحل الألغاز الثلاثة، وإلا ستصبح لعبتي الجديدة!»',
    'هذا البيت بناه صانع الألعاب «العم ضحكة» قبل مئة عام. كان يصنع أجمل الدمى، لكنه حين فقد ابنته الصغيرة، بدأ يسرق ضحكات الأطفال ليعيدها إليها... فتحوّل هو نفسه إلى دمية ضاحكة لا تنام أبداً.',
    'مهمتك: حل ثلاثة ألغاز بالترتيب — صندوق الألوان، ثم الخزنة السرية (الكود في الورقة بغرفة النوم)، ثم لوح الأرقام — ثم اهرب من الباب الذهبي.',
    'احذر: الضحكة تسمعك وتقترب في الظلام، وضوء المصباح وحده يوقفها لحظات. اجمع البطاريات لتبقى النور، فكلما ارتقيت للفصول التالية صارت الضحكة أسرع وأذكى.',
  ];
  return (
    <Shell>
      <div className="panel mx-auto max-w-2xl rounded-3xl p-7">
        <h2 className="text-3xl font-black text-red-200 glow-red">📖 القصة: بيت الدمى المسكون</h2>
        <div className="mt-5 space-y-4 text-[15px] leading-8 text-white/85">
          {paras.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
        <div className="mt-6 rounded-2xl border border-red-900/40 bg-black/30 p-4 text-sm text-white/75">
          <div className="mb-1 font-bold text-red-200">🧩 الألغاز الثلاثة</div>
          <ol className="list-decimal space-y-1 pr-5">
            <li>صندوق الألوان الموسيقي: أعد تسلسل الألوان كما عزفها الصندوق.</li>
            <li>الخزنة السرية: الكود السري مكتوب في الورقة الموجودة على الكومدينو.</li>
            <li>لوح الأرقام: رتّب الأرقام من 1 إلى 8 والفراغ في الآخر.</li>
          </ol>
        </div>
        <div className="mt-6">
          <MenuButton onClick={onBack}>⬅ رجوع</MenuButton>
        </div>
      </div>
    </Shell>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between py-2">
      <span className="text-sm text-white/85">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        onClick={() => onChange(!value)}
        className={`relative h-7 rounded-full transition-colors ${value ? 'bg-red-600/90' : 'bg-white/15'}`}
        style={{ width: 52 }}
      >
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${value ? 'right-1' : 'right-[27px]'}`} />
      </button>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="py-2">
      <div className="flex justify-between text-sm text-white/85">
        <span>{label}</span>
        <span className="font-mono text-red-300">{display}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full" />
    </div>
  );
}

function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={`rounded-xl border px-3 py-1.5 text-sm font-bold transition-colors ${
            o.value === value ? 'border-red-500 bg-red-900/40 text-red-200' : 'border-white/15 bg-black/30 text-white/70 hover:border-white/35'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5 rounded-2xl border border-red-900/30 bg-black/25 p-4">
      <h3 className="mb-2 font-bold text-red-200">{title}</h3>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function SettingsPanel({
  settings,
  onChange,
  onBack,
  onPerformanceMode,
}: {
  settings: Settings;
  onChange: (s: Settings) => void;
  onBack: () => void;
  onPerformanceMode: () => void;
}) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...settings, [k]: v });
  const qualityOptions = (Object.keys(QUALITY_PRESETS) as Quality[]).map((q) => ({ value: q, label: QUALITY_PRESETS[q].label }));
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const weak = isWeakDevice();

  return (
    <Shell dim>
      <div className="panel mx-auto max-w-2xl rounded-3xl p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-black text-red-200 glow-red">⚙️ الإعدادات</h2>
          <button type="button" onClick={onBack} className="btn-ghost rounded-xl px-4 py-2 text-sm font-bold">
            رجوع ⬅
          </button>
        </div>

        {weak && (
          <div className="mt-4 rounded-xl border border-amber-700/40 bg-amber-950/35 px-3 py-2 text-xs text-amber-200">
            💡 تم اكتشاف جهاز متوسط/ضعيف — فعّلنا الجودة المنخفضة تلقائياً للحفاظ على سلاسة اللعب.
          </div>
        )}

        <Section title="🖼️ الجودة والأداء">
          <button
            type="button"
            onClick={onPerformanceMode}
            className="w-full rounded-xl border border-emerald-600/45 bg-emerald-950/40 px-4 py-2 text-sm font-bold text-emerald-200 transition-colors hover:bg-emerald-900/50"
          >
            ⚡ وضع الأداء السريع (للأجهزة الضعيفة: 45 FPS · بدون ظلال · بدون Bloom)
          </button>
          <div className="space-y-2">
            <div className="text-sm text-white/85">جودة الرسوميات</div>
            <Segmented options={qualityOptions} value={settings.quality} onChange={(v) => set('quality', v)} />
          </div>
          <div className="space-y-2">
            <div className="text-sm text-white/85">معدل الفريمات (FPS)</div>
            <Segmented options={FPS_OPTIONS} value={settings.fpsLimit} onChange={(v) => set('fpsLimit', v)} />
          </div>
          <Toggle label="الظلال الواقعية (مصباح الكشاف)" value={settings.shadows} onChange={(v) => set('shadows', v)} />
          <Toggle label="الإضاءة والوهج (Bloom)" value={settings.bloom} onChange={(v) => set('bloom', v)} />
          <Toggle label="إخفاء الغرف غير المرئية (Occlusion Culling)" value={settings.occlusion} onChange={(v) => set('occlusion', v)} />
          <Toggle label="عرض عداد الفريمات وإحصاءات التحسين" value={settings.showFps} onChange={(v) => set('showFps', v)} />
        </Section>

        <Section title="🎮 الكاميرا والتحكم">
          <Slider label="سرعة الكاميرا (الالتفات)" value={settings.lookSpeed} min={0.3} max={3} step={0.1} display={`${settings.lookSpeed.toFixed(1)}x`} onChange={(v) => set('lookSpeed', v)} />
          <Slider label="سرعة الحركة" value={settings.moveSpeed} min={0.6} max={1.6} step={0.1} display={`${settings.moveSpeed.toFixed(1)}x`} onChange={(v) => set('moveSpeed', v)} />
          <Toggle label="عكس محور Y (النظر للأعلى/الأسفل)" value={settings.invertY} onChange={(v) => set('invertY', v)} />
        </Section>

        <Section title="🔊 الصوت">
          <Slider label="الصوت الرئيسي" value={settings.masterVolume} min={0} max={1} step={0.05} display={pct(settings.masterVolume)} onChange={(v) => set('masterVolume', v)} />
          <Slider label="الموسيقى والأجواء" value={settings.musicVolume} min={0} max={1} step={0.05} display={pct(settings.musicVolume)} onChange={(v) => set('musicVolume', v)} />
          <Slider label="المؤثرات الصوتية" value={settings.sfxVolume} min={0} max={1} step={0.05} display={pct(settings.sfxVolume)} onChange={(v) => set('sfxVolume', v)} />
          <Toggle label="كتم كل الأصوات" value={settings.muted} onChange={(v) => set('muted', v)} />
        </Section>

        <div className="mt-6 flex flex-wrap justify-between gap-3">
          <button type="button" onClick={() => onChange({ ...DEFAULT_SETTINGS })} className="btn-ghost rounded-xl px-4 py-2 text-sm">
            استعادة الافتراضي
          </button>
          <button type="button" onClick={onBack} className="btn-primary rounded-xl px-6 py-2 font-bold">
            حفظ ورجوع
          </button>
        </div>
      </div>
    </Shell>
  );
}

export function PauseOverlay({
  onResume,
  onSettings,
  onMenu,
}: {
  onResume: () => void;
  onSettings: () => void;
  onMenu: () => void;
}) {
  return (
    <Shell dim>
      <div className="panel mx-auto max-w-sm rounded-3xl p-7 text-center">
        <h2 className="text-3xl font-black text-red-200 glow-red">⏸ متوقف مؤقتاً</h2>
        <p className="mt-2 text-sm text-white/65">الضحكة تنتظرك في الظلام... هل أنت مستعد؟</p>
        <div className="mt-6 flex flex-col gap-3">
          <MenuButton primary onClick={onResume}>
            ▶ متابعة
          </MenuButton>
          <MenuButton onClick={onSettings}>⚙️ الإعدادات</MenuButton>
          <MenuButton onClick={onMenu}>🏠 القائمة الرئيسية</MenuButton>
        </div>
        <p className="mt-5 text-xs leading-6 text-white/40">
          WASD حركة · E تفاعل · F مصباح · M خريطة · Shift جري
        </p>
      </div>
    </Shell>
  );
}

export function WinPanel({
  level,
  score,
  time,
  best,
  onNext,
  onMenu,
}: {
  level: number;
  score: number;
  time: number;
  best: number;
  onNext: () => void;
  onMenu: () => void;
}) {
  const mm = String(Math.floor(time / 60)).padStart(2, '0');
  const ss = String(Math.floor(time % 60)).padStart(2, '0');
  return (
    <Shell>
      <div className="panel mx-auto max-w-lg rounded-3xl p-7 text-center">
        <div className="text-5xl">🚪✨</div>
        <h2 className="glow-gold mt-3 text-3xl font-black text-emerald-300">انتهى الفصل {level}!</h2>
        <p className="mt-1 text-lg font-bold text-red-200">{CHAPTER_TITLES[level - 1] ?? 'بيت الدمى'}</p>
        <p className="mt-4 text-white/80 leading-7">
          خرجت من بيت الدمى بعد أن حللت الألغاز الثلاثة بالترتيب. لكن صوت صندوق الموسيقى ما زال يلاحقك من خلف الباب...
        </p>
        <div className="mt-5 grid grid-cols-3 gap-3 text-sm">
          <Stat label="النقاط" value={String(score)} />
          <Stat label="الوقت" value={`${mm}:${ss}`} />
          <Stat label="أعلى نتيجة" value={String(best)} />
        </div>
        <div className="mt-6 flex flex-col gap-3">
          <MenuButton primary onClick={onNext}>
            ▶ الفصل التالي (أصعب)
          </MenuButton>
          <MenuButton onClick={onMenu}>🏠 القائمة الرئيسية</MenuButton>
        </div>
        <p className="mt-4 text-xs text-white/45">الفصل القادم: {CHAPTER_TITLES[level] ?? 'المزيد من الرعب'} — المزيد من الدمى والضحكات.</p>
      </div>
    </Shell>
  );
}

export function LosePanel({
  level,
  score,
  onRetry,
  onMenu,
}: {
  level: number;
  score: number;
  onRetry: () => void;
  onMenu: () => void;
}) {
  return (
    <Shell>
      <div className="panel mx-auto max-w-md rounded-3xl p-7 text-center">
        <div className="text-5xl">💀</div>
        <h2 className="glow-red mt-3 text-3xl font-black text-red-300">أمسكت بك الضحكة!</h2>
        <p className="mt-3 leading-7 text-white/80">
          الدمية لا تنام أبداً... لكن الشجاعة تكفي للمحاولة مرة أخرى. ركّز على الصوت، وأضئ المصباح في الوقت المناسب.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
          <Stat label="الفصل" value={String(level)} />
          <Stat label="النقاط" value={String(score)} />
        </div>
        <div className="mt-6 flex flex-col gap-3">
          <MenuButton primary onClick={onRetry}>
            🔁 حاول مرة أخرى
          </MenuButton>
          <MenuButton onClick={onMenu}>🏠 القائمة الرئيسية</MenuButton>
        </div>
      </div>
    </Shell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-red-900/40 bg-black/30 px-3 py-2">
      <div className="text-[11px] text-white/55">{label}</div>
      <div className="font-mono text-lg font-black text-red-200">{value}</div>
    </div>
  );
}
