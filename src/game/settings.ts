export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface Settings {
  quality: Quality;
  fpsLimit: number; // 0 = unlimited
  masterVolume: number; // 0..1
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
  lookSpeed: number; // camera rotation speed multiplier
  moveSpeed: number; // walking speed multiplier
  shadows: boolean;
  bloom: boolean;
  occlusion: boolean;
  showFps: boolean;
  invertY: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 'medium',
  fpsLimit: 60,
  masterVolume: 0.9,
  musicVolume: 0.6,
  sfxVolume: 0.9,
  muted: false,
  lookSpeed: 1,
  moveSpeed: 1,
  shadows: false,
  bloom: false,
  occlusion: true,
  showFps: false,
  invertY: false,
};

export const QUALITY_PRESETS: Record<
  Quality,
  { label: string; pixelRatio: number; shadowSize: number; samples: number; softShadows: boolean }
> = {
  low: { label: 'منخفضة', pixelRatio: 0.75, shadowSize: 256, samples: 0, softShadows: false },
  medium: { label: 'متوسطة', pixelRatio: 1, shadowSize: 512, samples: 0, softShadows: false },
  high: { label: 'عالية', pixelRatio: 1.25, shadowSize: 1024, samples: 2, softShadows: true },
  ultra: { label: 'فائقة', pixelRatio: 1.5, shadowSize: 1024, samples: 4, softShadows: true },
};

export const FPS_OPTIONS: { value: number; label: string }[] = [
  { value: 30, label: '30' },
  { value: 45, label: '45' },
  { value: 60, label: '60' },
  { value: 120, label: '120' },
  { value: 0, label: 'غير محدود' },
];

const SETTINGS_KEY = 'lullaby-house:settings:v2';
const LEGACY_KEY = 'lullaby-house:settings:v1';
const BEST_KEY = 'lullaby-house:best:v1';

/** Heuristic for weak/mobile devices so the game stays smooth out of the box. */
export function isWeakDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency ?? 8;
  const memory = nav.deviceMemory ?? 8;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent || '');
  return cores <= 4 || memory <= 4 || mobile;
}

export function recommendedSettings(): Settings {
  if (isWeakDevice()) {
    return { ...DEFAULT_SETTINGS, quality: 'low', fpsLimit: 45, shadows: false, bloom: false, occlusion: true };
  }
  return { ...DEFAULT_SETTINGS };
}

export function performanceSettings(): Settings {
  return { ...DEFAULT_SETTINGS, quality: 'low', fpsLimit: 45, shadows: false, bloom: false, occlusion: true, showFps: true };
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Settings>;
      // Keep occlusion on by default; merge over device-appropriate defaults.
      const base = isWeakDevice() ? recommendedSettings() : DEFAULT_SETTINGS;
      const merged = { ...base, ...parsed };
      // If an old v1 preset had shadows/bloom on at medium on a weak device, soften it.
      if (isWeakDevice() && parsed.quality !== 'low') {
        merged.quality = 'low';
        merged.shadows = false;
        merged.bloom = false;
        merged.fpsLimit = 45;
      }
      return merged;
    }
  } catch {
    /* ignore corrupt storage */
  }
  return recommendedSettings();
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

export function loadBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function saveBest(n: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(n));
  } catch {
    /* storage unavailable */
  }
}
