"use client";

import React, { Component, useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { CameraShotId } from "@/lib/animation/cameraDirector";
import { getNarrationEngine } from "@/lib/audio/narrationEngine";
import { getSoundEngine } from "@/lib/audio/soundEngine";
import {
  detectWebGLSupport,
  type QualityMode,
  type ResolvedQualityTier,
} from "@/lib/performance/qualityManager";
import type { PreloadedSceneAssets } from "@/lib/three/assetPreloader";
import type { TranslationVerificationRecord } from "@/lib/three/phraseSource";
import type { TypographyAllocationReport } from "@/lib/three/typographyAtlas";
import type { TypographicPhraseEntry } from "@/lib/three/unicodeFonts";
import {
  dispatchHeartBurstFromElement,
  PinkHeartBursts,
} from "@/components/particles/PinkHeartBursts";
import { FlowerLanguageSearch } from "./FlowerLanguageSearch";
import {
  MoreAboutGlassPanel,
  type StageExperienceStats,
} from "./MoreAboutGlassPanel";
import { StaticLilyFallback } from "./StaticLilyFallback";
import type {
  BloomCommand,
  CameraRequest,
  HoveredPetalPhrase,
  LanguageSelectCommand,
  ZoomCommand,
} from "./WordLilyScene";

// ZERO loading overlays inside the flower experience!
const LazyWordLilyScene = dynamic(
  () => import("./WordLilyScene").then((m) => m.WordLilyScene),
  { ssr: false, loading: () => null }
);

export interface WordLilyStageHandle {
  replayBloom: () => void;
  exportPng: () => void;
}

interface WordLilyStageProps {
  stageHandleRef?: React.RefObject<WordLilyStageHandle | null>;
  preloadedAssets: PreloadedSceneAssets | null;
  entries: TypographicPhraseEntry[];
  sunRecords: TranslationVerificationRecord[];
  verificationRecords: TranslationVerificationRecord[];
  stats: StageExperienceStats;
  phrase: string;
  isGenerating: boolean;
  startSequence: boolean;
  bloomCompleted: boolean;
  sourceMode: "live_translations" | "verified_translations" | "catalogue_script_preview";
  qualityMode: QualityMode;
  resolvedQualityTier: ResolvedQualityTier;
  onQualityModeChange: (mode: QualityMode) => void;
  onAutoQualityChange: (tier: ResolvedQualityTier) => void;
  onPlacedEntryIdsChange?: (ids: string[]) => void;
  onBloomStart?: () => void;
  onBloomComplete?: () => void;
  onOpenCatalogueDrawer: () => void;
  onReplayIntro?: () => void;
}

class SceneErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export function WordLilyStage({
  stageHandleRef,
  preloadedAssets,
  entries,
  sunRecords,
  verificationRecords,
  stats,
  phrase,
  isGenerating,
  startSequence,
  bloomCompleted,
  sourceMode,
  qualityMode,
  resolvedQualityTier,
  onQualityModeChange,
  onAutoQualityChange,
  onPlacedEntryIdsChange,
  onBloomStart,
  onBloomComplete,
  onOpenCatalogueDrawer,
  onReplayIntro,
}: WordLilyStageProps) {
  const canvasFrameRef = useRef<HTMLDivElement>(null);
  const exporterRef = useRef<
    (() => Promise<{ filename: string; width: number; height: number }>) | null
  >(null);

  const [webglAvailable, setWebglAvailable] = useState(true);
  const [contextLost, setContextLost] = useState(false);
  const [cameraRequest, setCameraRequest] = useState<CameraRequest>({
    shotId: "full_reveal",
    nonce: 0,
  });
  const [zoomCommand, setZoomCommand] = useState<ZoomCommand>({ direction: "in", nonce: 0 });
  const [activeShot, setActiveShot] = useState<CameraShotId>("full_reveal");
  const [tourPlaying, setTourPlaying] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [paused, setPaused] = useState(false);
  const [bloomCommand, setBloomCommand] = useState<BloomCommand>({ type: "replay", nonce: 0 });
  const [sceneIndex, setSceneIndex] = useState(1);
  const [poeticCue, setPoeticCue] = useState<string | null>(null);
  const [hoveredPhrase, setHoveredPhrase] = useState<HoveredPetalPhrase | null>(null);
  const [selectedCatalogId, setSelectedCatalogId] = useState<string | null>(null);
  const [languageSelectCommand, setLanguageSelectCommand] = useState<LanguageSelectCommand>({
    catalogId: null,
    nonce: 0,
  });
  const [moreOpen, setMoreOpen] = useState(false);
  const [isCanvasFullscreen, setIsCanvasFullscreen] = useState(false);
  const [report, setReport] = useState<TypographyAllocationReport | null>(null);
  const [observedFps, setObservedFps] = useState<number | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setWebglAvailable(detectWebGLSupport());
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setAutoRotate(false);
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    const unsub = getSoundEngine().subscribe((snap) => {
      setSoundEnabled(snap.enabled && !snap.muted);
    });
    return unsub;
  }, []);

  const handleExportPng = useCallback(async () => {
    if (!exporterRef.current) return;
    try {
      setExportStatus("Exporting…");
      getSoundEngine().playSparkle();
      const info = await exporterRef.current();
      setExportStatus(`Saved ${info.filename}`);
      window.setTimeout(() => setExportStatus(null), 3500);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : "Export failed.");
    }
  }, []);

  const handleReplayBloom = useCallback(() => {
    getNarrationEngine().cancelAll();
    getSoundEngine().playSparkle();
    setMoreOpen(false);
    setHoveredPhrase(null);
    setSelectedCatalogId(null);
    setPaused(false);
    setTourPlaying(false);
    setSceneIndex(1);
    setPoeticCue(null);
    onBloomStart?.();
    setBloomCommand((prev) => ({ type: "replay", nonce: prev.nonce + 1 }));
  }, [onBloomStart]);

  useEffect(() => {
    if (!stageHandleRef) return;
    stageHandleRef.current = {
      replayBloom: handleReplayBloom,
      exportPng: () => {
        void handleExportPng();
      },
    };
    return () => {
      stageHandleRef.current = null;
    };
  }, [stageHandleRef, handleReplayBloom, handleExportPng]);

  const handleRegisterExporter = useCallback(
    (fn: () => Promise<{ filename: string; width: number; height: number }>) => {
      exporterRef.current = fn;
    },
    []
  );

  const handleSceneChange = useCallback((nextScene: number) => {
    setSceneIndex(nextScene);
    const sfx = getSoundEngine();
    if (nextScene === 1) sfx.playSparkle();
    else if (nextScene === 2) sfx.playTranslationPulse();
    else if (nextScene === 3) sfx.playBloomChime();
    else if (nextScene === 5) sfx.playSparkle();
    else if (nextScene === 6) {
      sfx.playWordWhoosh();
      sfx.playSunShimmer();
    } else if (nextScene === 7) sfx.playPetalForm();
    else if (nextScene === 8) sfx.playBloomChime();
    else if (nextScene === 9) sfx.playFinalReveal();
    // Synchronized deep baritone voiceover (speaks only if sound & narration are enabled)
    getNarrationEngine().speakScene(nextScene);
  }, []);

  const handleReportChange = useCallback((next: TypographyAllocationReport) => {
    setReport(next);
  }, []);

  const handleUserInteract = useCallback(() => setTourPlaying(false), []);
  const handleTourComplete = useCallback(() => setTourPlaying(false), []);

  const handleSelectShot = (shotId: CameraShotId) => {
    getSoundEngine().playCameraWhoosh();
    setTourPlaying(false);
    setActiveShot(shotId);
    setCameraRequest((prev) => ({ shotId, nonce: prev.nonce + 1 }));
  };

  const handleJumpScene = (idx: number) => {
    setPaused(false);
    setTourPlaying(false);
    setMoreOpen(false);
    setBloomCommand((prev) => ({ type: "jump", sceneIndex: idx, nonce: prev.nonce + 1 }));
  };

  const handleZoom = (direction: "in" | "out") => {
    getSoundEngine().playCameraWhoosh();
    setZoomCommand((prev) => ({ direction, nonce: prev.nonce + 1 }));
  };

  const handleToggleSound = async () => {
    const sfx = getSoundEngine();
    const snap = sfx.getSnapshot();
    if (!snap.enabled) {
      await sfx.unlockAndEnable();
      sfx.playSparkle();
    } else {
      getNarrationEngine().cancelAll();
      await sfx.toggleSound();
    }
  };

  const handleToggleFullscreen = async () => {
    const el = canvasFrameRef.current;
    if (!isCanvasFullscreen) {
      setIsCanvasFullscreen(true);
      try {
        if (el && el.requestFullscreen && !document.fullscreenElement) {
          await el.requestFullscreen();
        }
      } catch {
        // CSS fullscreen fallback on flower container only
      }
    } else {
      setIsCanvasFullscreen(false);
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        }
      } catch {
        // Ignore
      }
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsCanvasFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const showFallback = !webglAvailable || contextLost;
  const showGlassChrome = startSequence && bloomCompleted;
  const liveTranslatedCount = report?.guaranteedUniquePlacedCount ?? stats.translatedCount;

  return (
    <section
      ref={canvasFrameRef}
      className={`flower-viewer-viewport ${isCanvasFullscreen ? "is-canvas-fullscreen" : ""}`}
      aria-label="Interactive multilingual lily and distant decorative language sun"
    >
      <div className="word-lily-halo" aria-hidden="true" />

      <div className={`word-lily-canvas-wrap ${startSequence && !bloomCompleted ? "is-cinematic-locked" : ""}`}>
        <SceneErrorBoundary
          fallback={
            <StaticLilyFallback
              entries={entries}
              phrase={phrase}
              sourceMode={sourceMode}
              reason="Static fallback shown because WebGL encountered a rendering error"
            />
          }
        >
          {showFallback ? (
            <StaticLilyFallback
              entries={entries}
              phrase={phrase}
              sourceMode={sourceMode}
              reason={
                contextLost
                  ? "WebGL context was lost"
                  : "WebGL is unavailable on this browser/device"
              }
            />
          ) : preloadedAssets ? (
            <LazyWordLilyScene
              preloadedAssets={preloadedAssets}
              entries={entries}
              sunRecords={sunRecords}
              isGenerating={isGenerating}
              startSequence={startSequence}
              bloomCompleted={bloomCompleted}
              paused={paused}
              qualityMode={qualityMode}
              resolvedQualityTier={resolvedQualityTier}
              cameraRequest={cameraRequest}
              zoomCommand={zoomCommand}
              languageSelectCommand={languageSelectCommand}
              tourPlaying={tourPlaying}
              autoRotate={autoRotate}
              bloomCommand={bloomCommand}
              onAutoQualityChange={onAutoQualityChange}
              onFpsSample={setObservedFps}
              onSceneChange={handleSceneChange}
              onPoeticCueChange={setPoeticCue}
              onBloomComplete={onBloomComplete}
              onShotChange={setActiveShot}
              onTourComplete={handleTourComplete}
              onUserInteract={handleUserInteract}
              onHoveredPhraseChange={setHoveredPhrase}
              onSelectedCatalogIdChange={setSelectedCatalogId}
              onReportChange={handleReportChange}
              onPlacedEntryIdsChange={onPlacedEntryIdsChange}
              onRegisterExporter={handleRegisterExporter}
              onWebGLContextLost={() => setContextLost(true)}
            />
          ) : null}
        </SceneErrorBoundary>

        {/* Delicate floating pink hearts on clicks/taps (pointer-events: none!) */}
        <PinkHeartBursts />

        {/* Poetic story cues ONLY during the cinematic sequence */}
        {startSequence && !bloomCompleted && poeticCue && (
          <div key={poeticCue} className="immersive-poetic-overlay" aria-live="polite">
            <p className="immersive-poetic-text">{poeticCue}</p>
          </div>
        )}

        {/* PRIMARY FLOATING GLASS TOOLBAR — strictly the 8 essential controls!
            Resides INSIDE canvasFrameRef so flower-only Fullscreen keeps every control usable! */}
        <nav
          className={`glass-primary-toolbar ${showGlassChrome ? "is-visible" : ""}`}
          aria-label="Flower experience controls"
          aria-hidden={!showGlassChrome}
        >
          <button
            type="button"
            className="glass-ctrl-btn"
            onClick={(e) => {
              dispatchHeartBurstFromElement(e.currentTarget, 4);
              setPaused((v) => !v);
            }}
            tabIndex={showGlassChrome ? 0 : -1}
            title={paused ? "Resume animation" : "Pause animation"}
          >
            <span aria-hidden="true">{paused ? "▶" : "❚❚"}</span>
            <span className="glass-ctrl-label">{paused ? "Play" : "Pause"}</span>
          </button>

          <button
            type="button"
            className="glass-ctrl-btn"
            onClick={(e) => {
              dispatchHeartBurstFromElement(e.currentTarget, 6);
              handleReplayBloom();
            }}
            disabled={showFallback}
            tabIndex={showGlassChrome ? 0 : -1}
            title="Replay seed-to-lily animation"
          >
            <span aria-hidden="true">&#8635;</span>
            <span className="glass-ctrl-label">Replay</span>
          </button>

          <button
            type="button"
            className={`glass-ctrl-btn ${autoRotate ? "is-active" : ""}`}
            onClick={(e) => {
              dispatchHeartBurstFromElement(e.currentTarget, 4);
              setAutoRotate((v) => !v);
            }}
            tabIndex={showGlassChrome ? 0 : -1}
            title="Toggle automatic camera orbit"
          >
            <span aria-hidden="true">&#9678;</span>
            <span className="glass-ctrl-label">Orbit</span>
          </button>

          <span className="glass-ctrl-divider" aria-hidden="true" />

          <button
            type="button"
            className="glass-ctrl-btn is-icon"
            onClick={() => handleZoom("in")}
            tabIndex={showGlassChrome ? 0 : -1}
            aria-label="Zoom in"
            title="Zoom in"
          >
            +
          </button>

          <button
            type="button"
            className="glass-ctrl-btn is-icon"
            onClick={() => handleZoom("out")}
            tabIndex={showGlassChrome ? 0 : -1}
            aria-label="Zoom out"
            title="Zoom out"
          >
            &minus;
          </button>

          <span className="glass-ctrl-divider" aria-hidden="true" />

          <button
            type="button"
            className={`glass-ctrl-btn ${soundEnabled ? "is-active" : ""}`}
            onClick={(e) => {
              dispatchHeartBurstFromElement(e.currentTarget, 4);
              void handleToggleSound();
            }}
            tabIndex={showGlassChrome ? 0 : -1}
            aria-label={soundEnabled ? "Mute sound" : "Enable sound"}
            title="Toggle sound"
          >
            <span aria-hidden="true">{soundEnabled ? "♪" : "♩"}</span>
            <span className="glass-ctrl-label">Sound</span>
          </button>

          <button
            type="button"
            className={`glass-ctrl-btn ${isCanvasFullscreen ? "is-active" : ""}`}
            onClick={(e) => {
              dispatchHeartBurstFromElement(e.currentTarget, 4);
              void handleToggleFullscreen();
            }}
            tabIndex={showGlassChrome ? 0 : -1}
            aria-label={
              isCanvasFullscreen ? "Exit fullscreen flower" : "Fullscreen flower experience"
            }
            title={isCanvasFullscreen ? "Exit Fullscreen" : "Fullscreen"}
          >
            <span aria-hidden="true">{isCanvasFullscreen ? "⤡" : "⤢"}</span>
            <span className="glass-ctrl-label">
              {isCanvasFullscreen ? "Exit" : "Fullscreen"}
            </span>
          </button>

          <button
            type="button"
            data-more-toggle="true"
            className={`glass-ctrl-btn is-accent ${moreOpen ? "is-active" : ""}`}
            onClick={(e) => {
              dispatchHeartBurstFromElement(e.currentTarget, 5);
              setMoreOpen((v) => !v);
            }}
            aria-expanded={moreOpen}
            tabIndex={showGlassChrome ? 0 : -1}
          >
            <span className="glass-ctrl-label">More / About</span>
          </button>
        </nav>

        {/* Shared glassmorphic language search bar inside the movable flower screen! */}
        <FlowerLanguageSearch
          visible={showGlassChrome}
          records={verificationRecords}
          selectedCatalogId={selectedCatalogId}
          onSelectRecord={(rec) => {
            setMoreOpen(false);
            setSelectedCatalogId(rec.catalogId);
            setLanguageSelectCommand((prev) => ({
              catalogId: rec.catalogId,
              nonce: prev.nonce + 1,
            }));
          }}
          onClearSelection={() => {
            setSelectedCatalogId(null);
            setLanguageSelectCommand((prev) => ({
              catalogId: null,
              nonce: prev.nonce + 1,
            }));
          }}
        />

        {/* Subtle single floating glass status pill — honest live counts */}
        <div
          className={`glass-status-pill ${showGlassChrome ? "is-visible" : ""}`}
          aria-live="polite"
        >
          <span className="glass-status-dot" aria-hidden="true" />
          <span>
            {liveTranslatedCount} translated expressions on the lily petals &middot;{" "}
            {stats.unavailableCount} unavailable
          </span>
        </div>

        {/* Delicate floating hover micro-pill ONLY when pointer hovers an actual petal word */}
        {hoveredPhrase && showGlassChrome && (
          <div className="glass-hover-pill" aria-hidden="true">
            <span className="glass-hover-phrase">{hoveredPhrase.text}</span>
            <span className="glass-hover-meta">
              {hoveredPhrase.languageName} &middot;{" "}
              {hoveredPhrase.side === "front" ? "Front" : "Back"}
            </span>
          </div>
        )}

        {/* Single expandable MORE / ABOUT glass panel (inside fullscreen container too!) */}
        {showGlassChrome && (
          <MoreAboutGlassPanel
            open={moreOpen}
            onClose={() => setMoreOpen(false)}
            sceneIndex={sceneIndex}
            activeShot={activeShot}
            tourPlaying={tourPlaying}
            qualityMode={qualityMode}
            resolvedQualityTier={resolvedQualityTier}
            observedFps={observedFps}
            stats={{
              ...stats,
              translatedCount: liveTranslatedCount,
            }}
            verificationRecords={verificationRecords}
            exportStatus={exportStatus}
            onJumpScene={handleJumpScene}
            onSelectShot={handleSelectShot}
            onToggleTour={() => {
              getSoundEngine().playCameraWhoosh();
              setTourPlaying((v) => !v);
            }}
            onQualityModeChange={onQualityModeChange}
            onExportPng={() => void handleExportPng()}
            onOpenCatalogueDrawer={onOpenCatalogueDrawer}
            onReplayIntro={onReplayIntro}
          />
        )}
      </div>
    </section>
  );
}
