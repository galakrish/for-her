"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CinematicIntro } from "@/components/animations/CinematicIntro";
import { CatalogueDrawer } from "@/components/language-explorer/CatalogueDrawer";
import {
  WordLilyStage,
  type WordLilyStageHandle,
} from "@/components/lily/WordLilyStage";
import { RomanticBackdrop } from "@/components/particles/RomanticBackdrop";
import { getNarrationEngine } from "@/lib/audio/narrationEngine";
import {
  detectInitialQualityTier,
  type QualityMode,
  type ResolvedQualityTier,
} from "@/lib/performance/qualityManager";
import {
  preloadSceneAssets,
  type PreloadedSceneAssets,
} from "@/lib/three/assetPreloader";
import type { TranslationVerificationRecord } from "@/lib/three/phraseSource";
import type { TypographicPhraseEntry } from "@/lib/three/unicodeFonts";

interface InitialStats {
  totalLanguages: number;
  technicalLanguages: number;
  provisionalLanguages: number;
  distinctCountries: number;
  totalAssociations: number;
  configuredProviderCount: number;
}

interface LoveLanguageExperienceProps {
  initialStats: InitialStats;
  initialFlowerEntries: TypographicPhraseEntry[];
  initialVerificationRecords: TranslationVerificationRecord[];
}

export function LoveLanguageExperience({
  initialStats,
  initialFlowerEntries,
  initialVerificationRecords,
}: LoveLanguageExperienceProps) {
  const stageHandleRef = useRef<WordLilyStageHandle | null>(null);
  const [showIntro, setShowIntro] = useState(true);
  const [introKey, setIntroKey] = useState(0);
  const [bloomCompleted, setBloomCompleted] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [placedEntryIds, setPlacedEntryIds] = useState<string[]>([]);
  const [qualityMode, setQualityMode] = useState<QualityMode>("auto");
  const [autoTier, setAutoTier] = useState<ResolvedQualityTier>("high");
  const [tierDetected, setTierDetected] = useState(false);
  const [preloadAttempt, setPreloadAttempt] = useState(0);
  const [preloadedAssets, setPreloadedAssets] = useState<PreloadedSceneAssets | null>(null);
  const [assetsError, setAssetsError] = useState<string | null>(null);

  useEffect(() => {
    getNarrationEngine().preloadVoices();
    const rafId = window.requestAnimationFrame(() => {
      setAutoTier(detectInitialQualityTier());
      setTierDetected(true);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      getNarrationEngine().cancelAll();
    };
  }, []);

  const resolvedQualityTier: ResolvedQualityTier =
    qualityMode === "auto" ? autoTier : qualityMode;

  // Background asset preloading runs IMMEDIATELY after tier detection during CinematicIntro!
  useEffect(() => {
    if (!tierDetected) return;
    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => setAssetsError(null));

    preloadSceneAssets({
      entries: initialFlowerEntries,
      sunRecords: initialVerificationRecords,
      tier: resolvedQualityTier,
    })
      .then((assets) => {
        if (!cancelled) setPreloadedAssets(assets);
      })
      .catch((err) => {
        if (!cancelled) {
          setAssetsError(
            err instanceof Error ? err.message : "Failed to prepare flower resources."
          );
        }
      });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [tierDetected, initialFlowerEntries, initialVerificationRecords, resolvedQualityTier, preloadAttempt]);

  const syncedVerificationRecords = useMemo<TranslationVerificationRecord[]>(() => {
    const placedSet = new Set(placedEntryIds);
    const hasPlacedReport = placedSet.size > 0;
    return initialVerificationRecords.map((rec) => {
      const liveId = `live:${rec.languageCode.toLowerCase()}`;
      const verifiedId = `verified:${rec.catalogId}`;
      const placed = rec.translatedPhrase
        ? hasPlacedReport
          ? placedSet.has(liveId) || placedSet.has(verifiedId)
          : true
        : false;
      return { ...rec, placedOnFlower: placed };
    });
  }, [initialVerificationRecords, placedEntryIds]);

  const unavailableCount = useMemo(
    () => syncedVerificationRecords.filter((r) => !r.translatedPhrase).length,
    [syncedVerificationRecords]
  );

  const handleEnterWorld = useCallback(() => {
    if (!preloadedAssets) return;
    setShowIntro(false);
    setBloomCompleted(false);
  }, [preloadedAssets]);

  const handleBloomStart = useCallback(() => {
    setBloomCompleted(false);
  }, []);

  const handleBloomComplete = useCallback(() => {
    setBloomCompleted(true);
  }, []);

  const handleReplayIntro = useCallback(() => {
    setIntroKey((k) => k + 1);
    setShowIntro(true);
    setBloomCompleted(false);
  }, []);

  return (
    <div className="mll-root is-fullscreen-experience">
      <RomanticBackdrop qualityTier={resolvedQualityTier} />

      {showIntro && (
        <CinematicIntro
          key={introKey}
          assetsReady={Boolean(preloadedAssets)}
          assetsError={assetsError}
          onRetryPreload={() => setPreloadAttempt((n) => n + 1)}
          onEnter={handleEnterWorld}
        />
      )}

      <main className={`fullscreen-flower-shell ${showIntro ? "is-hidden" : ""}`}>
        <WordLilyStage
          stageHandleRef={stageHandleRef}
          preloadedAssets={preloadedAssets}
          entries={initialFlowerEntries}
          sunRecords={initialVerificationRecords}
          verificationRecords={syncedVerificationRecords}
          stats={{
            ...initialStats,
            translatedCount: initialFlowerEntries.length,
            unavailableCount,
            failedCount: 0,
          }}
          phrase="I love you"
          isGenerating={false}
          startSequence={!showIntro}
          bloomCompleted={bloomCompleted}
          sourceMode="verified_translations"
          qualityMode={qualityMode}
          resolvedQualityTier={resolvedQualityTier}
          onQualityModeChange={setQualityMode}
          onAutoQualityChange={setAutoTier}
          onPlacedEntryIdsChange={setPlacedEntryIds}
          onBloomStart={handleBloomStart}
          onBloomComplete={handleBloomComplete}
          onOpenCatalogueDrawer={() => setDrawerOpen(true)}
          onReplayIntro={handleReplayIntro}
        />
      </main>

      <CatalogueDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        verificationRecords={syncedVerificationRecords}
      />
    </div>
  );
}
