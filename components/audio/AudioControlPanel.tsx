"use client";

import React, { useEffect, useState } from "react";
import {
  getNarrationEngine,
  type NarrationStatusSnapshot,
} from "@/lib/audio/narrationEngine";
import { getSoundEngine, type AudioStateSnapshot } from "@/lib/audio/soundEngine";

export function AudioControlPanel() {
  const [open, setOpen] = useState(false);
  const [audio, setAudio] = useState<AudioStateSnapshot>({
    enabled: false,
    muted: false,
    musicEnabled: true,
    narrationEnabled: true,
    musicVolume: 0.3,
    effectsVolume: 0.56,
    narrationVolume: 0.92,
    ducked: false,
    unlocked: false,
  });
  const [narration, setNarration] = useState<NarrationStatusSnapshot>({
    supported: false,
    voiceKind: "unavailable",
    selectedVoiceName: null,
    speaking: false,
    currentLineId: null,
    providerNote: "Checking browser voices…",
  });

  useEffect(() => {
    const unsubAudio = getSoundEngine().subscribe(setAudio);
    const nar = getNarrationEngine();
    nar.preloadVoices();
    const unsubNar = nar.subscribe(setNarration);
    return () => {
      unsubAudio();
      unsubNar();
    };
  }, []);

  const engine = getSoundEngine();

  return (
    <div className="audio-control-wrap">
      <button
        type="button"
        className={`pill-btn ${audio.enabled && !audio.muted ? "is-gold" : ""}`}
        onClick={() => {
          if (audio.enabled && !audio.muted) {
            getNarrationEngine().cancelAll();
          }
          void engine.toggleSound();
        }}
        aria-pressed={audio.enabled && !audio.muted}
      >
        {audio.enabled && !audio.muted ? "Sound On" : "Sound Off"}
      </button>

      <button
        type="button"
        className="pill-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Audio mixer settings"
      >
        Audio
      </button>

      {open && (
        <div className="audio-popover" role="dialog" aria-label="Sound, music, and narration controls">
          <div className="audio-popover-row">
            <span className="audio-label">Master Mute</span>
            <button
              type="button"
              className={`mode-chip is-compact ${audio.muted ? "is-active" : ""}`}
              onClick={() => {
                const next = !audio.muted;
                if (next) getNarrationEngine().cancelAll();
                engine.setMuted(next);
              }}
            >
              {audio.muted ? "Muted" : "Unmuted"}
            </button>
          </div>

          <div className="audio-popover-row">
            <span className="audio-label">Ambient Music</span>
            <button
              type="button"
              className={`mode-chip is-compact ${audio.musicEnabled ? "is-active" : ""}`}
              onClick={() => engine.setMusicEnabled(!audio.musicEnabled)}
            >
              {audio.musicEnabled ? "On" : "Off"}
            </button>
          </div>

          <div className="audio-popover-row">
            <span className="audio-label">Voice Narration</span>
            <button
              type="button"
              className={`mode-chip is-compact ${audio.narrationEnabled ? "is-active" : ""}`}
              onClick={() => {
                const next = !audio.narrationEnabled;
                if (!next) getNarrationEngine().cancelAll();
                engine.setNarrationEnabled(next);
              }}
            >
              {audio.narrationEnabled ? "On" : "Off"}
            </button>
          </div>

          <label className="audio-slider-row">
            <span className="audio-label">
              Music Volume ({Math.round(audio.musicVolume * 100)}%)
              {audio.ducked ? " · softened" : ""}
            </span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={audio.musicVolume}
              onChange={(e) => engine.setMusicVolume(Number(e.target.value))}
            />
          </label>

          <label className="audio-slider-row">
            <span className="audio-label">
              Narration Volume ({Math.round(audio.narrationVolume * 100)}%)
            </span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={audio.narrationVolume}
              onChange={(e) => engine.setNarrationVolume(Number(e.target.value))}
            />
          </label>

          <label className="audio-slider-row">
            <span className="audio-label">
              Effects Volume ({Math.round(audio.effectsVolume * 100)}%)
            </span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={audio.effectsVolume}
              onChange={(e) => engine.setEffectsVolume(Number(e.target.value))}
            />
          </label>

          <p className="audio-hint">{narration.providerNote}</p>
        </div>
      )}
    </div>
  );
}
