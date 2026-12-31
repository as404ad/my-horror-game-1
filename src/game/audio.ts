import type { Settings } from './settings';

// Sounds downloaded from Freesound (CC0 previews) and placed in /public/sounds.
export type SoundKey = 'footsteps' | 'heartbeat' | 'drone' | 'musicbox' | 'door' | 'growl' | 'scream' | 'whisper' | 'sting';

const FILES: Record<SoundKey, string> = {
  footsteps: 'sounds/footsteps.mp3',
  heartbeat: 'sounds/heartbeat.mp3',
  drone: 'sounds/drone.mp3',
  musicbox: 'sounds/musicbox.mp3',
  door: 'sounds/door.mp3',
  growl: 'sounds/growl.mp3',
  scream: 'sounds/scream.mp3',
  whisper: 'sounds/whisper.mp3',
  sting: 'sounds/sting.mp3',
};

interface LoopHandle {
  src: AudioBufferSourceNode;
  gain: GainNode;
}

function detectOnsets(buf: AudioBuffer): number[] {
  // Finds the moments where a footstep starts, so each step plays a clean slice of the recording.
  const data = buf.getChannelData(0);
  const win = Math.max(1, Math.floor(buf.sampleRate * 0.01));
  const env: number[] = [];
  for (let i = 0; i + win < data.length; i += win) {
    let s = 0;
    for (let j = 0; j < win; j++) s += data[i + j] * data[i + j];
    env.push(Math.sqrt(s / win));
  }
  let max = 0;
  for (const v of env) if (v > max) max = v;
  if (max <= 0) return [];
  const onsets: number[] = [];
  let last = -1;
  for (let i = 1; i < env.length - 1; i++) {
    const v = env[i] / max;
    if (v > 0.22 && v >= env[i - 1] / max && v >= env[i + 1] / max) {
      const t = i * 0.01;
      if (t - last > 0.25) {
        onsets.push(Math.max(0, t - 0.01));
        last = t;
      }
    }
  }
  return onsets;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noise: AudioBuffer | null = null;
  private buffers: Partial<Record<SoundKey, AudioBuffer>> = {};
  private onsets: number[] = [];
  private loops = new Map<SoundKey, LoopHandle>();
  private loading: Promise<void> | null = null;

  get ready(): boolean {
    return !!this.ctx;
  }

  async init(settings: Settings): Promise<void> {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.musicBus = ctx.createGain();
      this.sfxBus = ctx.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      this.master.connect(ctx.destination);
      const len = ctx.sampleRate;
      const noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = noise;
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.applySettings(settings);
    if (!this.loading) this.loading = this.loadAll();
    await this.loading;
  }

  private async loadAll(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    const base = import.meta.env.BASE_URL;
    const entries = Object.entries(FILES) as [SoundKey, string][];
    await Promise.all(
      entries.map(async ([key, file]) => {
        try {
          const res = await fetch(base + file);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.arrayBuffer();
          const buf = await ctx.decodeAudioData(data);
          this.buffers[key] = buf;
          if (key === 'footsteps') this.onsets = detectOnsets(buf);
        } catch (e) {
          console.warn('Sound failed to load:', key, e);
        }
      })
    );
  }

  applySettings(s: Settings): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.masterVolume, t, 0.05);
    this.musicBus.gain.setTargetAtTime(s.musicVolume, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(s.sfxVolume, t, 0.05);
  }

  // ---------- footsteps & one-shots ----------

  playStep(running: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.noise) return;
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(running ? 0.9 : 0.6, t);
    out.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    out.connect(this.sfxBus);
    const buf = this.buffers.footsteps;
    const src = ctx.createBufferSource();
    if (!buf) {
      // synthetic fallback: filtered noise thud
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 520;
      src.buffer = this.noise;
      src.connect(f).connect(out);
      src.start(t, Math.random() * 0.5, 0.25);
      return;
    }
    src.buffer = buf;
    src.playbackRate.value = 0.92 + Math.random() * 0.16;
    const off = this.onsets.length
      ? this.onsets[Math.floor(Math.random() * this.onsets.length)]
      : Math.random() * Math.max(0, buf.duration - 0.6);
    src.connect(out);
    src.start(t, off, 0.6);
  }

  playOneShot(key: SoundKey, vol = 1, rate = 1, pan = 0): void {
    const ctx = this.ctx;
    const buf = this.buffers[key];
    if (!ctx || !buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(g).connect(p).connect(this.sfxBus);
    src.start();
  }

  /** Positional sound (monsters, doors) using HRTF panning and distance attenuation. */
  playSpatial(key: SoundKey, pos: { x: number; y: number; z: number }, vol = 1): void {
    const ctx = this.ctx;
    const buf = this.buffers[key];
    if (!ctx || !buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 2;
    panner.rolloffFactor = 1.1;
    panner.maxDistance = 60;
    panner.positionX.value = pos.x;
    panner.positionY.value = pos.y;
    panner.positionZ.value = pos.z;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(panner).connect(this.sfxBus);
    src.start();
  }

  setListener(p: { x: number; y: number; z: number }, f: { x: number; y: number; z: number }): void {
    const l = this.ctx?.listener;
    if (!l) return;
    l.positionX.value = p.x;
    l.positionY.value = p.y;
    l.positionZ.value = p.z;
    l.forwardX.value = f.x;
    l.forwardY.value = f.y;
    l.forwardZ.value = f.z;
    l.upX.value = 0;
    l.upY.value = 1;
    l.upZ.value = 0;
  }

  // ---------- loops (ambient drone, heartbeat, music box) ----------

  startLoop(key: SoundKey, vol = 1): void {
    const ctx = this.ctx;
    const buf = this.buffers[key];
    if (!ctx || !buf) return;
    if (this.loops.has(key)) {
      this.setLoopVolume(key, vol);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain).connect(key === 'heartbeat' ? this.sfxBus : this.musicBus);
    src.start();
    this.loops.set(key, { src, gain });
    this.setLoopVolume(key, vol);
  }

  setLoopVolume(key: SoundKey, vol: number): void {
    const h = this.loops.get(key);
    if (!h || !this.ctx) return;
    h.gain.gain.setTargetAtTime(Math.max(0, vol), this.ctx.currentTime, 0.2);
  }

  setLoopRate(key: SoundKey, rate: number): void {
    const h = this.loops.get(key);
    if (!h || !this.ctx) return;
    h.src.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.3);
  }

  stopLoop(key: SoundKey, fade = 0.4): void {
    const h = this.loops.get(key);
    if (!h || !this.ctx) return;
    const t = this.ctx.currentTime;
    h.gain.gain.setTargetAtTime(0, t, fade / 3);
    h.src.stop(t + fade + 0.1);
    this.loops.delete(key);
  }

  startAmbient(): void {
    this.startLoop('drone', 0.32);
    this.startLoop('heartbeat', 0);
  }

  stopAmbient(): void {
    this.stopLoop('drone');
    this.stopLoop('heartbeat');
    this.stopLoop('musicbox');
  }

  /** danger 0..1 -> heartbeat gets louder and faster */
  setHeartbeat(danger: number): void {
    if (!this.loops.has('heartbeat')) return;
    this.setLoopVolume('heartbeat', Math.pow(danger, 1.3) * 0.9);
    this.setLoopRate('heartbeat', 0.9 + danger * 0.6);
  }

  // ---------- synthesized effects ----------

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noiseBurst(dur: number, vol: number, freq: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  playTone(freq: number, dur = 0.35): void {
    this.tone(freq, dur, 'triangle', 0.35);
  }

  click(): void {
    this.noiseBurst(0.035, 0.25, 2400);
  }

  hiss(): void {
    this.noiseBurst(0.6, 0.2, 4200);
  }

  chime(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.25, i * 0.09));
  }

  success(): void {
    [392, 523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, 0.9, 'triangle', 0.3, i * 0.12));
  }

  error(): void {
    this.tone(160, 0.35, 'sawtooth', 0.2);
    this.tone(120, 0.4, 'square', 0.1, 0.08);
  }
}
