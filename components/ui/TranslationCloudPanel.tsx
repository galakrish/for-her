"use client";

import React from "react";

export interface TranslationDispatchStats {
  providerConfigured: boolean;
  providerLabel: string;
  translated: number;
  unavailable: number;
  failed: number;
  cacheHits: number;
  totalLanguages: number;
  totalCountries: number;
}

interface TranslationCloudPanelProps {
  visible: boolean;
  stats: TranslationDispatchStats;
  onExploreCatalogue: () => void;
}

/**
 * Ethereal misty floating cloud positioned above the bloomed lily, displaying
 * real live Translation Dispatch statistics (never secrets or fabricated values!).
 */
export function TranslationCloudPanel({
  visible,
  stats,
  onExploreCatalogue,
}: TranslationCloudPanelProps) {
  if (!visible) return null;

  return (
    <aside
      className="translation-cloud-wrap"
      aria-label="Translation Dispatch cloud information panel"
      aria-live="polite"
    >
      <div className="translation-cloud-aura" aria-hidden="true" />
      <div className="translation-cloud-body">
        <div className="translation-cloud-header">
          <span className="translation-cloud-title">TRANSLATION DISPATCH</span>
          <span
            className={`cloud-provider-pill ${
              stats.providerConfigured ? "is-configured" : "is-unconfigured"
            }`}
          >
            <span className="cloud-provider-dot" aria-hidden="true" />
            {stats.providerConfigured ? "Provider configured" : "No providers configured"}
          </span>
        </div>

        <div className="translation-cloud-stats">
          <div className="cloud-stat">
            <span className="cloud-stat-value">{stats.translated}</span>
            <span className="cloud-stat-label">Translated</span>
          </div>
          <div className="cloud-stat">
            <span className="cloud-stat-value">{stats.unavailable}</span>
            <span className="cloud-stat-label">Unavailable</span>
          </div>
          <div className="cloud-stat">
            <span className="cloud-stat-value">{stats.failed}</span>
            <span className="cloud-stat-label">Failed</span>
          </div>
          <div className="cloud-stat">
            <span className="cloud-stat-value">{stats.cacheHits}</span>
            <span className="cloud-stat-label">Cache Hits</span>
          </div>
        </div>

        <button
          type="button"
          className="cloud-catalogue-btn"
          onClick={onExploreCatalogue}
        >
          <span>Explore Catalogue</span>
          <span className="cloud-catalogue-count">
            {stats.totalLanguages} languages &middot; {stats.totalCountries} countries
          </span>
        </button>
      </div>
    </aside>
  );
}
