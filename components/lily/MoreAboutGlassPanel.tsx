"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AudioControlPanel } from "@/components/audio/AudioControlPanel";
import { KrishSignature } from "@/components/typography/KrishSignature";
import {
  CINEMATIC_CAMERA_SHOTS,
  type CameraShotId,
} from "@/lib/animation/cameraDirector";
import { STORY_CHAPTERS } from "@/lib/animation/seedToLilyTimeline";
import {
  QUALITY_PROFILES,
  type QualityMode,
  type ResolvedQualityTier,
} from "@/lib/performance/qualityManager";
import type { TranslationVerificationRecord } from "@/lib/three/phraseSource";

export interface StageExperienceStats {
  totalLanguages: number;
  technicalLanguages: number;
  provisionalLanguages: number;
  distinctCountries: number;
  totalAssociations: number;
  configuredProviderCount: number;
  translatedCount: number;
  unavailableCount: number;
  failedCount: number;
}

type PanelSectionId = "journey" | "explorer" | "about" | "catalogue";

interface MoreAboutGlassPanelProps {
  open: boolean;
  onClose: () => void;
  sceneIndex: number;
  activeShot: CameraShotId;
  tourPlaying: boolean;
  qualityMode: QualityMode;
  resolvedQualityTier: ResolvedQualityTier;
  observedFps: number | null;
  stats: StageExperienceStats;
  verificationRecords: TranslationVerificationRecord[];
  exportStatus: string | null;
  onJumpScene: (sceneIndex: number) => void;
  onSelectShot: (shotId: CameraShotId) => void;
  onToggleTour: () => void;
  onQualityModeChange: (mode: QualityMode) => void;
  onExportPng: () => void;
  onOpenCatalogueDrawer: () => void;
  onReplayIntro?: () => void;
}

/**
 * Single expandable glassmorphic secondary panel ("MORE / ABOUT") inside the
 * dedicated flower-screen experience. Organizes Journey, Flower Explorer, About,
 * and Language Catalogue (strictly read-only — NEVER opens the petal cloud!).
 */
export function MoreAboutGlassPanel({
  open,
  onClose,
  sceneIndex,
  activeShot,
  tourPlaying,
  qualityMode,
  resolvedQualityTier,
  observedFps,
  stats,
  verificationRecords,
  exportStatus,
  onJumpScene,
  onSelectShot,
  onToggleTour,
  onQualityModeChange,
  onExportPng,
  onOpenCatalogueDrawer,
  onReplayIntro,
}: MoreAboutGlassPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [section, setSection] = useState<PanelSectionId>("journey");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("[data-more-toggle]")) return;
      if (panelRef.current && !panelRef.current.contains(target)) {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open, onClose]);

  const filteredCatalogue = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = !q
      ? verificationRecords
      : verificationRecords.filter((rec) => {
          return (
            rec.languageName.toLowerCase().includes(q) ||
            (rec.nativeName?.toLowerCase().includes(q) ?? false) ||
            rec.languageCode.toLowerCase().includes(q) ||
            (rec.translatedPhrase?.toLowerCase().includes(q) ?? false) ||
            rec.countries.some((c) => c.toLowerCase().includes(q))
          );
        });
    return list.slice(0, 48);
  }, [verificationRecords, query]);

  const profile = QUALITY_PROFILES[resolvedQualityTier];

  return (
    <aside
      ref={panelRef}
      className={`more-glass-panel ${open ? "is-open" : ""}`}
      role="dialog"
      aria-label="More navigation and project information"
      aria-hidden={!open}
    >
      <div className="more-glass-header">
        <div>
          <span className="more-glass-eyebrow">MY LOVE LANGUAGE</span>
          <h2 className="more-glass-title">Explore &amp; About</h2>
        </div>
        <button
          type="button"
          className="glass-icon-close"
          onClick={onClose}
          aria-label="Close More and About panel"
        >
          &times;
        </button>
      </div>

      <div className="more-section-tabs" role="tablist" aria-label="Panel sections">
        {(
          [
            { id: "journey", label: "Journey" },
            { id: "explorer", label: "Explorer" },
            { id: "about", label: "About" },
            { id: "catalogue", label: "Catalogue" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={section === tab.id}
            className={`more-tab-chip ${section === tab.id ? "is-active" : ""}`}
            onClick={() => setSection(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="more-glass-scroll">
        {section === "journey" && (
          <div className="more-section-block">
            <p className="more-section-lead">
              Explore the Journey — jump smoothly to any moment of the seed-to-lily story.
            </p>
            <div className="more-grid-list">
              {STORY_CHAPTERS.map((ch) => (
                <button
                  key={ch.index}
                  type="button"
                  className={`more-item-btn ${sceneIndex === ch.index ? "is-active" : ""}`}
                  onClick={() => onJumpScene(ch.index)}
                >
                  <span className="more-item-title">{ch.title}</span>
                  {ch.caption && <span className="more-item-sub">&ldquo;{ch.caption}&rdquo;</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        {section === "explorer" && (
          <div className="more-section-block">
            <p className="more-section-lead">
              Flower Explorer — camera viewing presets only (never restarts the bloom).
            </p>
            <div className="more-grid-list is-two-col">
              {CINEMATIC_CAMERA_SHOTS.filter((s) => s.id !== "typography_macro").map((shot) => (
                <button
                  key={shot.id}
                  type="button"
                  className={`more-item-btn ${activeShot === shot.id ? "is-active" : ""}`}
                  onClick={() => onSelectShot(shot.id)}
                >
                  <span className="more-item-title">{shot.label}</span>
                </button>
              ))}
              <button
                type="button"
                className={`more-item-btn ${tourPlaying ? "is-active" : ""}`}
                onClick={onToggleTour}
              >
                <span className="more-item-title">
                  {tourPlaying ? "Stop Camera Tour" : "Guided Tour"}
                </span>
              </button>
            </div>
          </div>
        )}

        {section === "about" && (
          <div className="more-section-block more-about-prose">
            <div className="more-dedication-box">
              <p className="more-poem">
                Different languages.
                <br />
                Different words.
                <br />
                One feeling.
                <br />
                <strong>You.</strong>
              </p>
              <p className="more-about-p">
                &ldquo;Even if I translated these words into every language in the world, they
                would still never be enough to explain how special you are.&rdquo;
              </p>
              <KrishSignature size="sm" animate={open} delay={0.1} />
            </div>

            <h3>The Multilingual Flower</h3>
            <p>
              Every one of the six sculpted lily petals carries verified native-script translations
              of <em>&ldquo;I love you&rdquo;</em> printed on both front and mirrored back surfaces
              so phrases stay readable from every angle. Only those petal expressions are
              interactive—click or tap any phrase to summon its floating information cloud.
            </p>

            <h3>The Distant Heart Language Sun</h3>
            <p>
              Floating high behind the lily, the celestial heart sun is a purely decorative
              language-name display featuring all {stats.totalLanguages} catalogue language names
              along nested heart contours and radiant rays. It honors the diversity of human
              languages while leaving interaction exclusively to the love expressions on the flower
              itself.
            </p>

            <h3>Planetary Roots</h3>
            <p>
              Beneath the enchanted garden island, eight branching roots spell{" "}
              <strong>Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus,</strong> and{" "}
              <strong>Neptune</strong>—grounding one feeling across the entire universe.
            </p>

            <h3>Language Catalogue &amp; Providers</h3>
            <p>
              Combined from both supplied Excel workbooks: {stats.technicalLanguages} technical
              records and {stats.provisionalLanguages} preserved provisional records across{" "}
              {stats.distinctCountries} countries ({stats.totalAssociations} associations).{" "}
              {stats.configuredProviderCount > 0
                ? `${stats.configuredProviderCount} live translation provider(s) active.`
                : "No live cloud provider keys are configured, so the lily displays verified native-script translations and marks missing entries honestly as unavailable."}
            </p>

            <div className="more-stat-chips">
              <div>
                <strong>{stats.translatedCount}</strong>
                <span>On petals</span>
              </div>
              <div>
                <strong>{stats.unavailableCount}</strong>
                <span>Unavailable</span>
              </div>
              <div>
                <strong>{stats.failedCount}</strong>
                <span>Failed</span>
              </div>
              <div>
                <strong>{stats.distinctCountries}</strong>
                <span>Countries</span>
              </div>
            </div>

            <p className="more-credits">
              Created with love by Krish &middot; <em>Lily of a Thousand Words</em>.
            </p>
          </div>
        )}

        {section === "catalogue" && (
          <div className="more-section-block">
            <div className="more-stat-chips is-compact">
              <div>
                <strong>{stats.totalLanguages}</strong>
                <span>Catalogue</span>
              </div>
              <div>
                <strong>{stats.translatedCount}</strong>
                <span>Translated</span>
              </div>
              <div>
                <strong>{stats.unavailableCount}</strong>
                <span>Unavailable</span>
              </div>
              <div>
                <strong>{stats.failedCount}</strong>
                <span>Failed</span>
              </div>
              <div>
                <strong>{stats.totalAssociations}</strong>
                <span>Links</span>
              </div>
            </div>

            <input
              type="search"
              className="more-cat-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search catalogue (read-only)…"
              aria-label="Search language catalogue"
            />
            <p className="more-cat-note">
              Catalogue preview is read-only. Click or tap a translated phrase directly on the lily
              petals to open its floating cloud.
            </p>

            <div className="more-cat-list">
              {filteredCatalogue.length === 0 ? (
                <p className="more-cat-empty">No languages match &ldquo;{query}&rdquo;.</p>
              ) : (
                filteredCatalogue.map((rec) => (
                  <div key={rec.catalogId} className="more-cat-row">
                    <div className="more-cat-row-top">
                      <strong>{rec.languageName}</strong>
                      <code>{rec.languageCode}</code>
                    </div>
                    {rec.nativeName && (
                      <span
                        className="more-cat-native"
                        dir={rec.direction === "rtl" ? "rtl" : undefined}
                      >
                        {rec.nativeName}
                      </span>
                    )}
                    <span
                      className={`more-cat-phrase ${rec.translatedPhrase ? "" : "is-missing"}`}
                      dir={rec.direction === "rtl" ? "rtl" : undefined}
                    >
                      {rec.translatedPhrase ?? "UNAVAILABLE"}
                    </span>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              className="more-cta-btn"
              onClick={() => {
                onClose();
                onOpenCatalogueDrawer();
              }}
            >
              Open Full Language Explorer ({stats.totalLanguages})
            </button>
          </div>
        )}
      </div>

      <div className="more-glass-footer">
        <div className="more-util-row">
          <select
            className="more-quality-select"
            value={qualityMode}
            onChange={(e) => onQualityModeChange(e.target.value as QualityMode)}
            aria-label="Rendering quality mode"
          >
            <option value="auto">
              Auto ({profile.label}
              {observedFps ? ` · ${observedFps} fps` : ""})
            </option>
            <option value="high">Ultra HD</option>
            <option value="medium">High HD</option>
            <option value="low">Balanced</option>
          </select>

          <button type="button" className="more-util-btn" onClick={onExportPng}>
            {exportStatus ? "Saved!" : "Export PNG"}
          </button>

          {onReplayIntro && (
            <button type="button" className="more-util-btn" onClick={onReplayIntro}>
              Intro
            </button>
          )}
        </div>
        <div className="more-audio-row">
          <AudioControlPanel />
        </div>
      </div>
    </aside>
  );
}
