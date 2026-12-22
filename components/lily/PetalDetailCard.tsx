"use client";

import React from "react";
import type { PlacedPhraseSpot } from "@/lib/three/typographyAtlas";
import type { TypographicPhraseEntry } from "@/lib/three/unicodeFonts";

export interface SelectedPetalWordState {
  petalId: string;
  petalLabel: string;
  spot: PlacedPhraseSpot;
  entry: TypographicPhraseEntry;
  spotIndexOnPetal: number;
  totalSpotsOnPetal: number;
}

interface PetalDetailCardProps {
  selection: SelectedPetalWordState | null;
  onPrev: () => void;
  onNext: () => void;
  onFocusWord: () => void;
  onClose: () => void;
}

function statusClass(status?: string): string {
  switch (status) {
    case "OFFICIAL":
      return "is-official";
    case "EXPERIMENTAL":
      return "is-experimental";
    case "COMMUNITY_VERIFIED":
      return "is-community";
    case "MANUAL":
      return "is-manual";
    default:
      return "is-unavailable";
  }
}

export function PetalDetailCard({
  selection,
  onPrev,
  onNext,
  onFocusWord,
  onClose,
}: PetalDetailCardProps) {
  if (!selection) return null;
  const { entry, spot, petalLabel, spotIndexOnPetal, totalSpotsOnPetal } = selection;
  const hasTranslation =
    entry.origin === "live_translation" || entry.origin === "verified_translation";

  return (
    <aside
      className="petal-detail-card"
      role="region"
      aria-label={`Selected word on ${petalLabel}`}
    >
      <div className="petal-detail-head">
        <div>
          <span className="petal-detail-eyebrow">
            {petalLabel} · Spot {spotIndexOnPetal + 1}/{totalSpotsOnPetal}
          </span>
          <h3 className="petal-detail-lang">{entry.languageName}</h3>
        </div>
        <button
          type="button"
          className="mode-chip is-compact"
          onClick={onClose}
          aria-label="Close petal word inspector"
        >
          ×
        </button>
      </div>

      <dl className="petal-detail-grid">
        <div>
          <dt>Native Name</dt>
          <dd dir={entry.direction === "rtl" ? "rtl" : undefined}>
            {entry.nativeName ?? "Not supplied in source workbook"}
          </dd>
        </div>

        <div>
          <dt>Language Code</dt>
          <dd>
            <code>{entry.code}</code>
          </dd>
        </div>

        <div>
          <dt>Original Text</dt>
          <dd>{hasTranslation ? entry.originalText ?? "I love you" : "—"}</dd>
        </div>

        <div>
          <dt>Translation</dt>
          <dd
            className="petal-detail-translation"
            dir={entry.direction === "rtl" ? "rtl" : undefined}
          >
            {hasTranslation ? entry.text : "UNAVAILABLE"}
          </dd>
        </div>

        <div>
          <dt>Provider / Source</dt>
          <dd>
            {entry.translationProvider ?? "Unknown"}
            {entry.sourceCitation && /^https?:\/\//i.test(entry.sourceCitation) && (
              <>
                {" "}
                <a
                  href={entry.sourceCitation}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: "var(--champagne-gold)", textDecoration: "underline" }}
                >
                  (source)
                </a>
              </>
            )}
          </dd>
        </div>

        <div>
          <dt>Status</dt>
          <dd>
            <span className={`status-badge ${statusClass(entry.translationStatus)}`}>
              {entry.displayTranslationStatus ?? "UNAVAILABLE"}
            </span>
          </dd>
        </div>

        <div>
          <dt>Exact Sun Position</dt>
          <dd>
            Radius {(spot.u * 100).toFixed(0)}% · Angle {(spot.v * 360).toFixed(0)}&deg;
          </dd>
        </div>
      </dl>

      <div className="petal-detail-actions">
        <button type="button" className="mode-chip is-compact" onClick={onPrev}>
          ← Prev Word
        </button>
        <button type="button" className="mode-chip is-compact" onClick={onNext}>
          Next Word →
        </button>
        <button type="button" className="mode-chip is-compact is-active" onClick={onFocusWord}>
          Focus Spot
        </button>
      </div>
    </aside>
  );
}
