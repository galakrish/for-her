"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { TranslationVerificationRecord } from "@/lib/three/phraseSource";

interface ExplorerCountry {
  isoAlpha2: string;
  isoAlpha3: string;
  country: string;
  languageCount: number;
  languages: Array<{
    languageCode: string;
    geoLanguageLabel: string;
    nativeName: string | null;
    displayTranslationStatus: string;
  }>;
}

interface CatalogueDrawerProps {
  open: boolean;
  onClose: () => void;
  verificationRecords: TranslationVerificationRecord[];
}

function statusClass(status: string): string {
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

export function CatalogueDrawer({
  open,
  onClose,
  verificationRecords,
}: CatalogueDrawerProps) {
  const [tab, setTab] = useState<"languages" | "countries">("languages");
  const [statusFilter, setStatusFilter] = useState<"all" | "translated" | "unavailable">("all");
  const [query, setQuery] = useState("");
  const [countries, setCountries] = useState<ExplorerCountry[]>([]);
  const [countryTotal, setCountryTotal] = useState(195);
  const [loadedCountryQuery, setLoadedCountryQuery] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || tab !== "countries") return;
    let cancelled = false;
    const trimmed = query.trim();
    const url = `/api/countries?limit=200${trimmed ? `&q=${encodeURIComponent(trimmed)}` : ""}`;
    fetch(url)
      .then((res) => res.json())
      .then(
        (data: {
          countries?: ExplorerCountry[];
          pagination?: { total: number };
        }) => {
          if (cancelled) return;
          setCountries(data.countries ?? []);
          setCountryTotal(data.pagination?.total ?? 0);
        }
      )
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadedCountryQuery(trimmed);
      });

    return () => {
      cancelled = true;
    };
  }, [open, tab, query]);

  const translatedTotal = useMemo(
    () => verificationRecords.filter((r) => Boolean(r.translatedPhrase)).length,
    [verificationRecords]
  );
  const unavailableTotal = verificationRecords.length - translatedTotal;

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return verificationRecords.filter((rec) => {
      if (statusFilter === "translated" && !rec.translatedPhrase) return false;
      if (statusFilter === "unavailable" && rec.translatedPhrase) return false;
      if (!q) return true;
      return [
        rec.languageName,
        rec.nativeName ?? "",
        rec.languageCode,
        rec.iso639_1 ?? "",
        rec.iso639_2 ?? "",
        rec.geoLanguageCode ?? "",
        rec.translatedPhrase ?? "",
        rec.translationProvider ?? "",
        ...rec.countries,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [verificationRecords, statusFilter, query]);

  const loadingCountries = open && tab === "countries" && loadedCountryQuery !== query.trim();

  if (!open) return null;

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Global language and translation explorer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel">
        <header className="drawer-header">
          <div>
            <h2 className="drawer-title">Translation Explorer</h2>
            <p className="drawer-subtitle">
              {translatedTotal} verified &ldquo;I love you&rdquo; translations in the typographic
              sun &middot; {unavailableTotal} honestly unavailable &middot;{" "}
              {verificationRecords.length} total languages from your Excel datasets.
            </p>
          </div>
          <button type="button" className="pill-btn" onClick={onClose} aria-label="Close explorer">
            Close
          </button>
        </header>

        <div className="drawer-controls">
          <div className="drawer-tabs">
            <button
              type="button"
              className={`mode-chip ${tab === "languages" ? "is-active" : ""}`}
              onClick={() => setTab("languages")}
            >
              Translations ({verificationRecords.length})
            </button>
            <button
              type="button"
              className={`mode-chip ${tab === "countries" ? "is-active" : ""}`}
              onClick={() => setTab("countries")}
            >
              Countries ({countryTotal})
            </button>
          </div>

          {tab === "languages" && (
            <div className="drawer-tabs" role="group" aria-label="Filter by translation status">
              <button
                type="button"
                className={`mode-chip is-compact ${statusFilter === "all" ? "is-active" : ""}`}
                onClick={() => setStatusFilter("all")}
              >
                All ({verificationRecords.length})
              </button>
              <button
                type="button"
                className={`mode-chip is-compact ${statusFilter === "translated" ? "is-active" : ""}`}
                onClick={() => setStatusFilter("translated")}
              >
                Translated ({translatedTotal})
              </button>
              <button
                type="button"
                className={`mode-chip is-compact ${statusFilter === "unavailable" ? "is-active" : ""}`}
                onClick={() => setStatusFilter("unavailable")}
              >
                Unavailable ({unavailableTotal})
              </button>
            </div>
          )}

          <input
            type="search"
            className="drawer-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              tab === "languages"
                ? "Search language, native name, code, country, or “I love you” phrase…"
                : "Search by country name or ISO code…"
            }
          />
        </div>

        <div className="drawer-body">
          {tab === "languages" ? (
            filteredRecords.length === 0 ? (
              <p style={{ color: "var(--text-muted)", fontSize: "0.86rem" }}>
                No languages match &ldquo;{query}&rdquo;.
              </p>
            ) : (
              filteredRecords.map((rec) => (
                <article key={rec.catalogId} className="catalogue-item">
                  <div className="catalogue-item-header">
                    <div>
                      <div className="catalogue-item-name">{rec.languageName}</div>
                      {rec.nativeName && (
                        <div
                          className="catalogue-item-native"
                          style={{ fontSize: "0.78rem", opacity: 0.8 }}
                          dir={rec.direction === "rtl" ? "rtl" : undefined}
                        >
                          {rec.nativeName}
                        </div>
                      )}
                    </div>
                    <span className={`status-badge ${statusClass(rec.translationStatus)}`}>
                      {rec.displayStatus}
                    </span>
                  </div>

                  {rec.translatedPhrase ? (
                    <p
                      className="result-phrase"
                      style={{ marginTop: "0.35rem", color: "var(--pearl-white)" }}
                      dir={rec.direction === "rtl" ? "rtl" : undefined}
                    >
                      {rec.translatedPhrase}
                    </p>
                  ) : (
                    <p className="result-phrase is-unavailable" style={{ marginTop: "0.35rem" }}>
                      Unavailable — no verified &ldquo;{rec.originalText}&rdquo; translation found
                      in configured providers or curated sources.
                    </p>
                  )}

                  <div className="catalogue-item-meta">
                    <span>
                      Code: <code>{rec.languageCode}</code>
                      {rec.iso639_2 && rec.iso639_2 !== rec.languageCode
                        ? ` / ${rec.iso639_2}`
                        : ""}
                    </span>
                    <span>
                      {rec.translationProvider ? (
                        <>
                          Source: {rec.translationProvider}
                          {rec.sourceCitation && /^https?:\/\//i.test(rec.sourceCitation) && (
                            <>
                              {" "}
                              <a
                                href={rec.sourceCitation}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  color: "var(--champagne-gold)",
                                  textDecoration: "underline",
                                }}
                              >
                                (cite)
                              </a>
                            </>
                          )}
                        </>
                      ) : (
                        "Provider: none available"
                      )}
                    </span>
                    {rec.placedOnFlower && (
                      <span style={{ color: "#a9dfc0" }}>&#10003; In sun</span>
                    )}
                    {rec.countryCount > 0 && <span>{rec.countryCount} country link(s)</span>}
                    {rec.verificationStatus === "provisional_unmatched" && (
                      <span style={{ color: "var(--champagne-gold)" }}>Provisional</span>
                    )}
                  </div>
                </article>
              ))
            )
          ) : loadingCountries ? (
            <p style={{ color: "var(--text-muted)", fontSize: "0.86rem" }}>Loading countries…</p>
          ) : (
            countries.map((country) => (
              <article key={`${country.isoAlpha2}-${country.country}`} className="catalogue-item">
                <div className="catalogue-item-header">
                  <div className="catalogue-item-name">{country.country}</div>
                  <span className="status-badge">
                    {country.isoAlpha2} / {country.isoAlpha3}
                  </span>
                </div>
                <div className="catalogue-item-meta">
                  {country.languages.map((l, idx) => (
                    <span key={`${l.languageCode}-${idx}`}>
                      {l.geoLanguageLabel} ({l.languageCode})
                      {l.nativeName ? ` — ${l.nativeName}` : ""}
                    </span>
                  ))}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
