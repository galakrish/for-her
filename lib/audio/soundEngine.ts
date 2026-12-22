"use client";

export interface AudioStateSnapshot {
  enabled: boolean;
  muted: boolean;
  musicEnabled: boolean;
  narrationEnabled: boolean;
  musicVolume: number; // 0..1
  effectsVolume: number; // 0..1
  narrationVolume: number; // 0..1
  ducked: boolean;
  unlocked: boolean;
}

// Original romantic harmonic progression (warm Fmaj9 -> Dm9 -> Bbmaj7 -> C6/9)
const F_MAJOR_CHORDS: number[][] = [
  [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
  [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
  [116.54, 174.61, 220.0, 293.66, 349.23], // Bbmaj7
  [130.81, 196.0, 220.0, 293.66, 329.63], // C6/9
];

// Original gentle piano / music-box motifs (no copyrighted melodies)
const PIANO_ARPEGGIOS: number[][] = [
  [349.23, 440.0, 523.25, 659.25],
  [293.66, 440.0, 523.25, 587.33],
  [349.23, 440.0, 587.33, 698.46],
  [392.0, 440.0, 523.25, 659.25],
];

const MUSIC_BOX_NOTES = [659.25, 783.99, 880.0, 1046.5, 880.0, 698.46, 783.99, 523.25];

/**
 * Original Web Audio API romantic soundscape & interaction SFX engine (PART 17):
 * - Warm sustained string pads, gentle felt piano chords, and sparse music-box bells
 * - Coordinated sounds for language selection, petal clicks, heart bursts, clouds,
 *   growth sequence, and celestial heart-sun reveals
 * - Strict browser autoplay respect, smooth fade-in/out, zero duplicate timers on Replay.
 */
export class LoveLanguageSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private chordStep = 0;
  private lastTypingAt = 0;
  private lastSparkleAt = 0;
  private lastHeartAt = 0;
  private lastCloudAt = 0;
  private listeners = new Set<(snap: AudioStateSnapshot) => void>();

  private state: AudioStateSnapshot = {
    enabled: false,
    muted: false,
    musicEnabled: true,
    narrationEnabled: true,
    musicVolume: 0.3,
    effectsVolume: 0.56,
    narrationVolume: 0.92,
    ducked: false,
    unlocked: false,
  };

  public getSnapshot(): AudioStateSnapshot {
    return { ...this.state };
  }

  public subscribe(listener: (snap: AudioStateSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      try {
        this.ctx = new AudioCtor();
        this.masterGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();

        this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
        this.musicGain.connect(this.masterGain);
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.applyGainLevels();
        this.noiseBuffer = this.createSoftNoiseBuffer(this.ctx);
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  private createSoftNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.015) * 0.65;
    }
    return buffer;
  }

  private applyGainLevels(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const active = this.state.enabled && !this.state.muted;
    const masterTarget = active ? 1 : 0.0001;
    const duckFactor = this.state.ducked ? 0.28 : 1.0;
    const musicTarget = this.state.musicEnabled
      ? Math.max(0.0001, this.state.musicVolume * duckFactor)
      : 0.0001;
    this.masterGain.gain.setTargetAtTime(masterTarget, now, active ? 0.18 : 0.09);
    this.musicGain.gain.setTargetAtTime(musicTarget, now, this.state.ducked ? 0.24 : 0.42);
    this.sfxGain.gain.setTargetAtTime(Math.max(0.0001, this.state.effectsVolume), now, 0.06);
  }

  public setNarrationEnabled(enabled: boolean): void {
    this.state.narrationEnabled = enabled;
    if (!enabled) this.state.ducked = false;
    this.applyGainLevels();
    this.emit();
  }

  public setNarrationVolume(volume: number): void {
    this.state.narrationVolume = Math.max(0, Math.min(1, volume));
    this.emit();
  }

  /** Smoothly lowers ambient music while voice narration or pronunciation plays. */
  public setNarrationDuck(ducked: boolean): void {
    if (this.state.ducked === ducked) return;
    this.state.ducked = ducked;
    this.applyGainLevels();
    this.emit();
  }

  /** Must be called inside a user gesture handler to satisfy browser autoplay rules. */
  public async unlockAndEnable(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      this.state.unlocked = ctx.state === "running";
      this.state.enabled = true;
      this.state.muted = false;
      this.applyGainLevels();
      if (this.state.musicEnabled) {
        this.startAmbientMusic();
      }
      this.emit();
      return this.state.unlocked;
    } catch {
      return false;
    }
  }

  public async toggleSound(): Promise<void> {
    if (!this.state.enabled) {
      await this.unlockAndEnable();
      this.playSparkle();
      return;
    }
    this.state.enabled = false;
    this.stopAmbientMusic();
    this.applyGainLevels();
    this.emit();
  }

  public setMuted(muted: boolean): void {
    this.state.muted = muted;
    this.applyGainLevels();
    if (muted) {
      this.stopAmbientMusic();
    } else if (this.state.enabled && this.state.musicEnabled) {
      this.startAmbientMusic();
    }
    this.emit();
  }

  public setMusicEnabled(enabled: boolean): void {
    this.state.musicEnabled = enabled;
    this.applyGainLevels();
    if (enabled && this.state.enabled && !this.state.muted) {
      this.startAmbientMusic();
    } else {
      this.stopAmbientMusic();
    }
    this.emit();
  }

  public setMusicVolume(volume: number): void {
    this.state.musicVolume = Math.max(0, Math.min(1, volume));
    this.applyGainLevels();
    this.emit();
  }

  public setEffectsVolume(volume: number): void {
    this.state.effectsVolume = Math.max(0, Math.min(1, volume));
    this.applyGainLevels();
    this.emit();
  }

  private canPlaySfx(): boolean {
    return (
      this.state.enabled &&
      !this.state.muted &&
      this.ctx !== null &&
      this.sfxGain !== null &&
      this.ctx.state === "running"
    );
  }

  private playTone(params: {
    freq: number;
    type?: OscillatorType;
    duration: number;
    delay?: number;
    gain: number;
    attack?: number;
    bus?: GainNode;
    detune?: number;
    lowpassHz?: number;
  }): void {
    const ctx = this.ctx;
    const bus = params.bus ?? this.sfxGain;
    if (!ctx || !bus) return;

    const start = ctx.currentTime + (params.delay ?? 0);
    const attack = params.attack ?? 0.015;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = params.type ?? "sine";
    osc.frequency.setValueAtTime(params.freq, start);
    if (params.detune) osc.detune.setValueAtTime(params.detune, start);

    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, params.gain), start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, start + params.duration);

    if (params.lowpassHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(params.lowpassHz, start);
      osc.connect(filter);
      filter.connect(env);
    } else {
      osc.connect(env);
    }

    env.connect(bus);
    osc.start(start);
    osc.stop(start + params.duration + 0.06);
  }

  private playNoiseSweep(params: {
    duration: number;
    fromFreq: number;
    toFreq: number;
    gain: number;
    q?: number;
  }): void {
    if (!this.canPlaySfx() || !this.ctx || !this.noiseBuffer || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.setValueAtTime(params.q ?? 2.2, now);
    filter.frequency.setValueAtTime(params.fromFreq, now);
    filter.frequency.exponentialRampToValueAtTime(params.toFreq, now + params.duration);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(params.gain, now + params.duration * 0.3);
    env.gain.exponentialRampToValueAtTime(0.0001, now + params.duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);
    src.start(now);
    src.stop(now + params.duration + 0.06);
  }

  // Opening magical harp/chime
  public playOpeningChime(): void {
    if (!this.canPlaySfx()) return;
    const notes = [523.25, 659.25, 698.46, 880.0, 1046.5];
    notes.forEach((f, i) => {
      this.playTone({ freq: f, type: "sine", duration: 2.5, delay: i * 0.14, gain: 0.08, attack: 0.025 });
      this.playTone({ freq: f * 2, type: "triangle", duration: 1.4, delay: i * 0.14 + 0.02, gain: 0.02, attack: 0.015, lowpassHz: 3200 });
    });
  }

  // Soft felt tick for typing
  public playTypingClick(): void {
    if (!this.canPlaySfx()) return;
    const now = performance.now();
    if (now - this.lastTypingAt < 48) return;
    this.lastTypingAt = now;
    const base = 740 + Math.random() * 140;
    this.playTone({ freq: base, type: "triangle", duration: 0.055, gain: 0.022, attack: 0.004, lowpassHz: 2200 });
  }

  // Delicate chime + sparkle when choosing a language from search
  public playLanguageSelect(): void {
    if (!this.canPlaySfx()) return;
    this.playTone({ freq: 587.33, type: "sine", duration: 1.25, gain: 0.068, attack: 0.012 });
    this.playTone({ freq: 880.0, type: "triangle", duration: 1.35, delay: 0.07, gain: 0.036, attack: 0.018, lowpassHz: 2600 });
    this.playTone({ freq: 1174.66, type: "sine", duration: 1.15, delay: 0.14, gain: 0.028, attack: 0.02 });
  }

  // Warm bell tone + magical shimmer when selecting a petal phrase
  public playPetalSelect(): void {
    if (!this.canPlaySfx()) return;
    this.playTone({ freq: 523.25, type: "sine", duration: 1.6, gain: 0.072, attack: 0.016 });
    this.playTone({ freq: 783.99, type: "sine", duration: 1.45, delay: 0.06, gain: 0.045, attack: 0.02 });
    this.playTone({ freq: 1046.5, type: "triangle", duration: 1.2, delay: 0.12, gain: 0.022, attack: 0.025, lowpassHz: 3000 });
    this.playNoiseSweep({ duration: 0.65, fromFreq: 1200, toFreq: 2600, gain: 0.018, q: 3.4 });
  }

  // Gentle sparkling airy accent for pink heart bursts (throttled)
  public playHeartBurst(): void {
    if (!this.canPlaySfx()) return;
    const now = performance.now();
    if (now - this.lastHeartAt < 180) return;
    this.lastHeartAt = now;
    const base = MUSIC_BOX_NOTES[Math.floor(Math.random() * MUSIC_BOX_NOTES.length)];
    this.playTone({ freq: base * 1.5, type: "sine", duration: 0.58, gain: 0.022, attack: 0.01 });
    this.playNoiseSweep({ duration: 0.36, fromFreq: 1800, toFreq: 3200, gain: 0.011, q: 4.0 });
  }

  // Soft rising chime when information cloud forms
  public playCloudOpen(): void {
    if (!this.canPlaySfx()) return;
    const now = performance.now();
    if (now - this.lastCloudAt < 160) return;
    this.lastCloudAt = now;
    this.playTone({ freq: 440.0, type: "sine", duration: 0.95, gain: 0.036, attack: 0.08 });
    this.playTone({ freq: 659.25, type: "sine", duration: 1.05, delay: 0.09, gain: 0.032, attack: 0.09 });
  }

  // Gentle descending tone when information cloud dissolves
  public playCloudClose(): void {
    if (!this.canPlaySfx()) return;
    const now = performance.now();
    if (now - this.lastCloudAt < 160) return;
    this.lastCloudAt = now;
    this.playTone({ freq: 523.25, type: "sine", duration: 0.65, gain: 0.028, attack: 0.03 });
    this.playTone({ freq: 392.0, type: "sine", duration: 0.85, delay: 0.08, gain: 0.024, attack: 0.04 });
  }

  // Soft celestial shimmer for heart-shaped sun reveal
  public playSunShimmer(): void {
    if (!this.canPlaySfx()) return;
    [523.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      this.playTone({ freq: f, type: "sine", duration: 2.8, delay: i * 0.13, gain: 0.034, attack: 0.25 });
    });
  }

  public playGenerateClick(): void {
    if (!this.canPlaySfx()) return;
    this.playTone({ freq: 440, type: "sine", duration: 0.45, gain: 0.09, attack: 0.008 });
    this.playTone({ freq: 880, type: "triangle", duration: 0.55, delay: 0.05, gain: 0.045, attack: 0.012, lowpassHz: 2600 });
  }

  public playTranslationPulse(): void {
    if (!this.canPlaySfx()) return;
    this.playTone({ freq: 349.23, type: "sine", duration: 0.9, gain: 0.042, attack: 0.28 });
    this.playTone({ freq: 523.25, type: "sine", duration: 1.1, delay: 0.16, gain: 0.035, attack: 0.32 });
  }

  public playWordWhoosh(): void {
    this.playNoiseSweep({ duration: 1.35, fromFreq: 260, toFreq: 1450, gain: 0.052, q: 1.9 });
  }

  public playSparkle(): void {
    if (!this.canPlaySfx()) return;
    const now = performance.now();
    if (now - this.lastSparkleAt < 120) return;
    this.lastSparkleAt = now;
    const freq = MUSIC_BOX_NOTES[Math.floor(Math.random() * MUSIC_BOX_NOTES.length)] * 1.25;
    this.playTone({ freq, type: "sine", duration: 0.65, gain: 0.032, attack: 0.006 });
  }

  public playPetalForm(): void {
    if (!this.canPlaySfx()) return;
    this.playNoiseSweep({ duration: 1.1, fromFreq: 680, toFreq: 1950, gain: 0.036, q: 3.1 });
    this.playTone({ freq: 349.23, type: "sine", duration: 1.6, gain: 0.048, attack: 0.22 });
    this.playTone({ freq: 523.25, type: "sine", duration: 1.6, delay: 0.12, gain: 0.038, attack: 0.22 });
  }

  public playBloomChime(): void {
    if (!this.canPlaySfx()) return;
    const arpeggio = [349.23, 440, 523.25, 659.25, 783.99, 1046.5];
    arpeggio.forEach((f, i) => {
      this.playTone({ freq: f, type: "sine", duration: 2.2, delay: i * 0.11, gain: 0.068, attack: 0.025 });
    });
  }

  public playCameraWhoosh(): void {
    this.playNoiseSweep({ duration: 0.65, fromFreq: 220, toFreq: 900, gain: 0.028, q: 1.6 });
  }

  public playFinalReveal(): void {
    if (!this.canPlaySfx()) return;
    const chord = [174.61, 261.63, 329.63, 440.0, 523.25, 659.25, 783.99];
    chord.forEach((f, i) => {
      this.playTone({
        freq: f,
        type: i < 2 ? "triangle" : "sine",
        duration: 4.5,
        delay: i * 0.09,
        gain: i < 2 ? 0.048 : 0.058,
        attack: 0.18,
        lowpassHz: i < 2 ? 1200 : undefined,
      });
    });
  }

  private playAmbientChord(): void {
    if (!this.ctx || !this.musicGain || !this.state.enabled || this.state.muted || !this.state.musicEnabled) {
      return;
    }
    if (this.ctx.state !== "running") return;

    const idx = this.chordStep % F_MAJOR_CHORDS.length;
    const chord = F_MAJOR_CHORDS[idx];
    const arp = PIANO_ARPEGGIOS[idx];
    this.chordStep++;

    // 1. Warm sustained string pad swell
    chord.forEach((freq, i) => {
      this.playTone({
        freq,
        type: i < 2 ? "triangle" : "sine",
        duration: 5.9,
        delay: i * 0.15,
        gain: i === 0 ? 0.052 : 0.026,
        attack: 1.85,
        bus: this.musicGain!,
        detune: i % 2 === 0 ? -5 : 5,
        lowpassHz: 1100,
      });
    });

    // 2. Gentle felt-piano broken chord notes
    arp.forEach((freq, i) => {
      this.playTone({
        freq,
        type: "triangle",
        duration: 2.9,
        delay: 0.35 + i * 0.92,
        gain: 0.03,
        attack: 0.035,
        bus: this.musicGain!,
        lowpassHz: 1650,
      });
    });

    // 3. Delicate music-box bell shimmer floating above the harmony
    const bellNote = MUSIC_BOX_NOTES[(this.chordStep * 2 - 1) % MUSIC_BOX_NOTES.length];
    this.playTone({
      freq: bellNote,
      type: "sine",
      duration: 3.1,
      delay: 2.4,
      gain: 0.024,
      attack: 0.02,
      bus: this.musicGain!,
    });
  }

  public startAmbientMusic(): void {
    if (this.musicTimer) return;
    if (!this.state.enabled || this.state.muted || !this.state.musicEnabled) return;
    this.playAmbientChord();
    this.musicTimer = setInterval(() => {
      this.playAmbientChord();
    }, 5400);
  }

  public stopAmbientMusic(): void {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public dispose(): void {
    this.stopAmbientMusic();
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}

const globalAudioRef = globalThis as typeof globalThis & {
  __mllSoundEngine?: LoveLanguageSoundEngine;
};

export function getSoundEngine(): LoveLanguageSoundEngine {
  if (!globalAudioRef.__mllSoundEngine) {
    globalAudioRef.__mllSoundEngine = new LoveLanguageSoundEngine();
  }
  return globalAudioRef.__mllSoundEngine;
}
