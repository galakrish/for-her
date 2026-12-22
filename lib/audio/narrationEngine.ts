"use client";

import { getSoundEngine } from "./soundEngine";

export interface NarrationLineSpec {
  id: string;
  sceneIndex: number | "dedication";
  text: string;
  delayMs: number;
}

/**
 * Exact poetic voiceover lines synchronized to the 9 Seed-to-Lily stages + Shravni dedication.
 * Original narration crafted for My Love Language — by Krish.
 */
export const NARRATION_SCRIPT: readonly NarrationLineSpec[] = [
  { id: "opening", sceneIndex: 1, text: "Every beautiful feeling begins somewhere.", delayMs: 450 },
  { id: "roots", sceneIndex: 2, text: "Even the deepest roots begin with something small.", delayMs: 350 },
  { id: "sprout", sceneIndex: 3, text: "Somewhere, a little feeling begins to grow.", delayMs: 380 },
  { id: "stem", sceneIndex: 4, text: "With time, it reaches towards the light.", delayMs: 380 },
  { id: "bud", sceneIndex: 5, text: "Some feelings are too beautiful to remain hidden.", delayMs: 380 },
  { id: "sun", sceneIndex: 6, text: "Across a thousand languages, one feeling can shine.", delayMs: 400 },
  { id: "awakening", sceneIndex: 7, text: "Different words. Different voices. One beautiful meaning.", delayMs: 350 },
  { id: "bloom", sceneIndex: 8, text: "And from a thousand expressions, one feeling blooms.", delayMs: 380 },
  { id: "reveal", sceneIndex: 9, text: "Different languages. Different words. One feeling. You.", delayMs: 420 },
  { id: "dedication", sceneIndex: "dedication", text: "You're my sunshine, Shravni.", delayMs: 700 },
] as const;

export interface NarrationStatusSnapshot {
  supported: boolean;
  voiceKind: "browser-male" | "browser-fallback" | "unavailable";
  selectedVoiceName: string | null;
  speaking: boolean;
  currentLineId: string | null;
  providerNote: string;
}

export interface PronunciationResult {
  ok: boolean;
  voiceName?: string;
  reason?: string;
}

const MALE_VOICE_HINTS = [
  "daniel",
  "george",
  "oliver",
  "arthur",
  "ryan",
  "guy",
  "andrew",
  "davis",
  "david",
  "mark",
  "matthew",
  "alex",
  "fred",
  "james",
  "thomas",
  "uk english male",
  "us english male",
  "christopher",
  "brian",
  "eric",
  "roger",
  "natural",
];

const FEMALE_EXCLUDE_HINTS = [
  "zira",
  "samantha",
  "victoria",
  "karen",
  "moira",
  "tessa",
  "fiona",
  "susan",
  "hazel",
  "sonia",
  "libby",
  "aria",
  "jenny",
  "emma",
  "ava",
  "female",
  "heera",
  "veena",
];

const ISO3_TO_BCP47: Record<string, string> = {
  eng: "en",
  fra: "fr",
  fre: "fr",
  spa: "es",
  deu: "de",
  ger: "de",
  ita: "it",
  por: "pt",
  rus: "ru",
  hin: "hi",
  mal: "ml",
  tam: "ta",
  tel: "te",
  kan: "kn",
  ben: "bn",
  guj: "gu",
  pan: "pa",
  mar: "mr",
  urd: "ur",
  ara: "ar",
  heb: "he",
  fas: "fa",
  per: "fa",
  jpn: "ja",
  kor: "ko",
  zho: "zh",
  chi: "zh",
  cmn: "zh",
  slk: "sk",
  slo: "sk",
  ces: "cs",
  cze: "cs",
  pol: "pl",
  nld: "nl",
  dut: "nl",
  swe: "sv",
  nor: "no",
  dan: "da",
  fin: "fi",
  ell: "el",
  gre: "el",
  tur: "tr",
  tha: "th",
  vie: "vi",
  ind: "id",
  msa: "ms",
  ukr: "uk",
  ron: "ro",
  rum: "ro",
  hun: "hu",
};

function scoreMaleEnglishVoice(v: SpeechSynthesisVoice): number {
  const lang = v.lang.toLowerCase();
  if (!lang.startsWith("en")) return -100;
  const name = v.name.toLowerCase();
  let score = lang.startsWith("en-gb") ? 18 : lang.startsWith("en-us") ? 12 : 8;
  if (MALE_VOICE_HINTS.some((h) => name.includes(h))) score += 40;
  if (name.includes("online") || name.includes("neural") || name.includes("natural")) score += 20;
  if (FEMALE_EXCLUDE_HINTS.some((f) => name.includes(f))) score -= 60;
  return score;
}

function normalizeBcp47(code: string): string {
  const low = code.toLowerCase().trim();
  return ISO3_TO_BCP47[low] ?? low.split("-")[0];
}

/**
 * Browser-safe deep warm baritone narration + optional per-language pronunciation engine.
 * Honestly reports active voice availability and ducks background music while speaking.
 * Cloud neural TTS credentials are NOT configured in this workspace; optional server TTS
 * configuration slots are documented in `.env.example`.
 */
export class LoveLanguageNarrationEngine {
  private voices: SpeechSynthesisVoice[] = [];
  private listeners = new Set<(snap: NarrationStatusSnapshot) => void>();
  private delayTimer: ReturnType<typeof setTimeout> | null = null;
  private chainTimer: ReturnType<typeof setTimeout> | null = null;
  private preloaded = false;
  private status: NarrationStatusSnapshot = {
    supported: false,
    voiceKind: "unavailable",
    selectedVoiceName: null,
    speaking: false,
    currentLineId: null,
    providerNote: "Checking browser voices…",
  };

  public getSnapshot(): NarrationStatusSnapshot {
    return { ...this.status };
  }

  public subscribe(listener: (snap: NarrationStatusSnapshot) => void): () => void {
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

  private refreshVoices(): void {
    if (typeof window === "undefined" || typeof window.speechSynthesis === "undefined") {
      this.status = {
        supported: false,
        voiceKind: "unavailable",
        selectedVoiceName: null,
        speaking: false,
        currentLineId: null,
        providerNote: "Speech synthesis is unavailable in this browser.",
      };
      this.emit();
      return;
    }

    const list = window.speechSynthesis.getVoices();
    this.voices = list;

    let best: SpeechSynthesisVoice | null = null;
    let bestScore = -999;
    for (const v of list) {
      const s = scoreMaleEnglishVoice(v);
      if (s > bestScore) {
        bestScore = s;
        best = v;
      }
    }

    const voiceKind =
      best && bestScore >= 35
        ? "browser-male"
        : best
          ? "browser-fallback"
          : "unavailable";

    this.status = {
      ...this.status,
      supported: true,
      voiceKind,
      selectedVoiceName: best?.name ?? null,
      providerNote:
        voiceKind === "browser-male"
          ? `Deep browser voice ready: ${best?.name}`
          : voiceKind === "browser-fallback"
            ? `Using fallback voice (${best?.name}) — no male baritone voice detected`
            : "No English voice loaded yet (optional server TTS documented in .env.example).",
    };
    this.emit();
  }

  public preloadVoices(): void {
    if (typeof window === "undefined" || typeof window.speechSynthesis === "undefined") {
      this.refreshVoices();
      return;
    }
    this.refreshVoices();
    if (this.preloaded) return;
    this.preloaded = true;
    const synth = window.speechSynthesis;
    const handleChanged = () => this.refreshVoices();
    if (typeof synth.addEventListener === "function") {
      synth.addEventListener("voiceschanged", handleChanged);
    } else {
      synth.onvoiceschanged = handleChanged;
    }
  }

  private pickBestEnglishVoice(): SpeechSynthesisVoice | null {
    if (this.voices.length === 0 && typeof window !== "undefined" && window.speechSynthesis) {
      this.voices = window.speechSynthesis.getVoices();
    }
    let best: SpeechSynthesisVoice | null = null;
    let bestScore = -999;
    for (const v of this.voices) {
      const s = scoreMaleEnglishVoice(v);
      if (s > bestScore) {
        bestScore = s;
        best = v;
      }
    }
    return best;
  }

  private findVoiceForLanguage(code: string): SpeechSynthesisVoice | null {
    if (this.voices.length === 0 && typeof window !== "undefined" && window.speechSynthesis) {
      this.voices = window.speechSynthesis.getVoices();
    }
    const target = normalizeBcp47(code);
    if (!target) return null;
    const exact = this.voices.find((v) => v.lang.toLowerCase() === code.toLowerCase());
    if (exact) return exact;
    return (
      this.voices.find((v) => v.lang.toLowerCase().startsWith(`${target}-`)) ??
      this.voices.find((v) => v.lang.toLowerCase() === target) ??
      null
    );
  }

  public cancelAll(): void {
    if (this.delayTimer) {
      clearTimeout(this.delayTimer);
      this.delayTimer = null;
    }
    if (this.chainTimer) {
      clearTimeout(this.chainTimer);
      this.chainTimer = null;
    }
    if (typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined") {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Safe no-op
      }
    }
    this.status.speaking = false;
    this.status.currentLineId = null;
    getSoundEngine().setNarrationDuck(false);
    this.emit();
  }

  /** Speaks the poetic line for a scene (1..9), chaining Shravni's dedication right after Scene 9. */
  public speakScene(sceneIndex: number): void {
    if (typeof window === "undefined" || typeof window.speechSynthesis === "undefined") return;
    const audio = getSoundEngine().getSnapshot();
    if (!audio.enabled || audio.muted || !audio.narrationEnabled) return;

    const line = NARRATION_SCRIPT.find((l) => l.sceneIndex === sceneIndex);
    if (!line) return;

    this.cancelAll();
    this.delayTimer = setTimeout(() => {
      this.speakNarrationSpec(line, sceneIndex === 9);
    }, line.delayMs);
  }

  private speakNarrationSpec(spec: NarrationLineSpec, chainDedication: boolean): void {
    const audio = getSoundEngine().getSnapshot();
    if (!audio.enabled || audio.muted || !audio.narrationEnabled) return;
    if (typeof window === "undefined" || typeof window.speechSynthesis === "undefined") return;

    const voice = this.pickBestEnglishVoice();
    const utt = new SpeechSynthesisUtterance(spec.text);
    if (voice) {
      utt.voice = voice;
      utt.lang = voice.lang;
    } else {
      utt.lang = "en-GB";
    }
    // Deep, warm, unhurried baritone cadence (never cartoonish or overly dramatic)
    utt.pitch = 0.82;
    utt.rate = 0.85;
    utt.volume = Math.max(0.05, Math.min(1, audio.narrationVolume));

    utt.onstart = () => {
      this.status.speaking = true;
      this.status.currentLineId = spec.id;
      getSoundEngine().setNarrationDuck(true);
      this.emit();
    };

    const finish = () => {
      if (chainDedication) {
        const ded = NARRATION_SCRIPT.find((l) => l.sceneIndex === "dedication");
        if (ded) {
          this.chainTimer = setTimeout(() => {
            this.speakNarrationSpec(ded, false);
          }, ded.delayMs);
          return;
        }
      }
      this.status.speaking = false;
      this.status.currentLineId = null;
      getSoundEngine().setNarrationDuck(false);
      this.emit();
    };

    utt.onend = finish;
    utt.onerror = () => {
      this.status.speaking = false;
      this.status.currentLineId = null;
      getSoundEngine().setNarrationDuck(false);
      this.emit();
    };

    try {
      window.speechSynthesis.speak(utt);
    } catch {
      getSoundEngine().setNarrationDuck(false);
    }
  }

  /**
   * Optional pronunciation for a selected petal translation ("I love you" in that language).
   * Honestly refuses to invent audio or read the English language name when no compatible
   * voice for that target language is installed on the visitor's browser/OS.
   */
  public speakTranslation(
    translatedPhrase: string,
    languageCode: string,
    languageName: string
  ): PronunciationResult {
    if (typeof window === "undefined" || typeof window.speechSynthesis === "undefined") {
      return { ok: false, reason: "Speech synthesis is unavailable in this browser." };
    }
    const audio = getSoundEngine().getSnapshot();
    const matchedVoice = this.findVoiceForLanguage(languageCode);
    if (!matchedVoice) {
      return {
        ok: false,
        reason: `No ${languageName} voice is installed on this browser/device.`,
      };
    }

    this.cancelAll();
    const utt = new SpeechSynthesisUtterance(translatedPhrase);
    utt.voice = matchedVoice;
    utt.lang = matchedVoice.lang;
    utt.rate = 0.9;
    utt.pitch = 0.95;
    utt.volume = Math.max(0.1, Math.min(1, audio.narrationVolume));

    utt.onstart = () => {
      this.status.speaking = true;
      this.status.currentLineId = `pronunciation:${languageCode}`;
      getSoundEngine().setNarrationDuck(true);
      this.emit();
    };
    const clear = () => {
      this.status.speaking = false;
      this.status.currentLineId = null;
      getSoundEngine().setNarrationDuck(false);
      this.emit();
    };
    utt.onend = clear;
    utt.onerror = clear;

    try {
      window.speechSynthesis.speak(utt);
      return { ok: true, voiceName: matchedVoice.name };
    } catch {
      getSoundEngine().setNarrationDuck(false);
      return { ok: false, reason: `Unable to play ${languageName} audio on this browser.` };
    }
  }
}

const globalNarrationRef = globalThis as typeof globalThis & {
  __mllNarrationEngine?: LoveLanguageNarrationEngine;
};

export function getNarrationEngine(): LoveLanguageNarrationEngine {
  if (!globalNarrationRef.__mllNarrationEngine) {
    globalNarrationRef.__mllNarrationEngine = new LoveLanguageNarrationEngine();
  }
  return globalNarrationRef.__mllNarrationEngine;
}
