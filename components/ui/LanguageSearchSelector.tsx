"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { getSoundEngine } from "@/lib/audio/soundEngine";
import {
  filterLanguageSearchRecords,
  type LiveTranslationInput,
  type TranslationProgressSnapshot,
  type TranslationVerificationRecord,
} from "@/lib/three/phraseSource";

interface LanguageSearchSelectorProps {
  records: TranslationVerificationRecord[];
  selectedCatalogId: string | null;
  onSelectLanguage: (record: TranslationVerificationRecord) => void;
  onClearSelection: () => void;
  onLiveTranslationResolved: (live: LiveTranslationInput, catalogId: string) => void;
  onTranslationProgress: (progress: TranslationProgressSnapshot) => void;
  onOpenExplorer: () => void;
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

export function LanguageSearchSelector({
  records,
  selectedCatalogId,
  onSelectLanguage,
  onClearSelection,
  onLiveTranslationResolved,
  onTranslationProgress,
  onOpenExplorer,
}: LanguageSearchSelectorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const liveCacheRef = useRef<Map<string, LiveTranslationInput | null>>(new Map());
  const listId = useId();

  const [query, setQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [lookingUpCode, setLookingUpCode] = useState<string | null>(null);
  const [unsupportedNotice, setUnsupportedNotice] = useState<{
    languageName: string;
    nativeName: string | null;
    code: string;
    message: string;
  } | null>(null);

  const selectedRecord = useMemo(
    () => records.find((r) => r.catalogId === selectedCatalogId) ?? null,
    [records, selectedCatalogId]
  );

  const matches = useMemo(
    () => filterLanguageSearchRecords(records, query).slice(0, 60),
    [records, query]
  );

  // Close dropdown cleanly on outside tap/click
  useEffect(() => {
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown, { passive: true });
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, []);

  const chooseRecord = async (rec: TranslationVerificationRecord) => {
    getSoundEngine().playTypingClick();
    setDropdownOpen(false);
    setQuery(rec.nativeName ? `${rec.languageName} — ${rec.nativeName}` : rec.languageName);
    setUnsupportedNotice(null);

    // 1. If already translated (verified curated OR live cached), highlight directly with ZERO API call!
    if (rec.translatedPhrase) {
      onSelectLanguage(rec);
      return;
    }

    // 2. Check in-memory client cache before calling backend
    const cacheKey = rec.catalogId;
    if (liveCacheRef.current.has(cacheKey)) {
      const cached = liveCacheRef.current.get(cacheKey);
      if (cached) {
        onLiveTranslationResolved(cached, rec.catalogId);
        return;
      }
      setUnsupportedNotice({
        languageName: rec.languageName,
        nativeName: rec.nativeName,
        code: rec.languageCode,
        message:
          "No configured translation provider or verified reference source currently supports “I love you” in this language. No translation was invented.",
      });
      onSelectLanguage(rec);
      return;
    }

    // 3. Query backend translation engine dynamically for "I love you"
    setLookingUpCode(rec.languageCode);
    onTranslationProgress({
      active: true,
      percentComplete: 35,
      processedTargets: 0,
      totalTargets: 1,
      statusText: `Checking “I love you” translation for ${rec.languageName}…`,
    });

    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "I love you",
          sourceLanguage: "en",
          mode: "manual_selection",
          targetLanguages: [rec.languageCode],
        }),
      });

      if (!res.ok) {
        liveCacheRef.current.set(cacheKey, null);
        setUnsupportedNotice({
          languageName: rec.languageName,
          nativeName: rec.nativeName,
          code: rec.languageCode,
          message:
            "This language could not be translated with the currently configured providers.",
        });
        onSelectLanguage(rec);
        return;
      }

      const data = (await res.json()) as { job?: { jobId: string; status: string } };
      const jobId = data.job?.jobId;
      if (!jobId) {
        liveCacheRef.current.set(cacheKey, null);
        setUnsupportedNotice({
          languageName: rec.languageName,
          nativeName: rec.nativeName,
          code: rec.languageCode,
          message:
            "No configured translation provider supports this language right now.",
        });
        onSelectLanguage(rec);
        return;
      }

      const terminal = new Set(["completed", "partial", "failed", "no_providers_configured"]);
      let status = data.job?.status ?? "queued";
      let attempts = 0;
      while (!terminal.has(status) && attempts < 24) {
        await new Promise((r) => setTimeout(r, 260));
        attempts++;
        const pollRes = await fetch(`/api/translate/jobs/${jobId}`);
        if (!pollRes.ok) break;
        const pollData = (await pollRes.json()) as { job?: { status: string } };
        if (pollData.job?.status) status = pollData.job.status;
      }

      const resultsRes = await fetch(`/api/translate/jobs/${jobId}/results?limit=10`);
      if (resultsRes.ok) {
        const resultsData = (await resultsRes.json()) as {
          results?: Array<{
            targetCode: string;
            languageName: string;
            nativeName: string | null;
            translatedText: string | null;
            providerName: string | null;
            classification: string;
            displayClassification: string;
            sourceCitation?: string | null;
            status: string;
          }>;
        };
        const hit = resultsData.results?.find(
          (r) =>
            r.status === "succeeded" &&
            typeof r.translatedText === "string" &&
            r.translatedText.trim().length > 0
        );
        if (hit && hit.translatedText) {
          const liveItem: LiveTranslationInput = {
            targetCode: hit.targetCode,
            languageName: rec.languageName,
            nativeName: rec.nativeName,
            translatedText: hit.translatedText,
            originalText: "I love you",
            providerName: hit.providerName,
            classification: hit.classification,
            displayClassification: hit.displayClassification,
            sourceCitation: hit.sourceCitation ?? null,
          };
          liveCacheRef.current.set(cacheKey, liveItem);
          onLiveTranslationResolved(liveItem, rec.catalogId);
          return;
        }
      }

      // Honestly record unsupported without inventing a translation!
      liveCacheRef.current.set(cacheKey, null);
      setUnsupportedNotice({
        languageName: rec.languageName,
        nativeName: rec.nativeName,
        code: rec.languageCode,
        message:
          status === "no_providers_configured"
            ? "No verified translation is stored for this language and no cloud translation provider is configured (.env.local). No translation was invented."
            : "This language is not currently supported by the configured translation provider(s). No translation was invented.",
      });
      onSelectLanguage(rec);
    } catch {
      setUnsupportedNotice({
        languageName: rec.languageName,
        nativeName: rec.nativeName,
        code: rec.languageCode,
        message: "Unable to reach the translation service right now. Please try again.",
      });
    } finally {
      setLookingUpCode(null);
      onTranslationProgress({
        active: false,
        percentComplete: 100,
        processedTargets: 0,
        totalTargets: 0,
        statusText: "",
      });
    }
  };

  const handleClear = () => {
    setQuery("");
    setUnsupportedNotice(null);
    setDropdownOpen(false);
    setActiveIndex(0);
    onClearSelection();
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setDropdownOpen(true);
      setActiveIndex(0);
      e.preventDefault();
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (matches.length ? (prev + 1) % matches.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        matches.length ? (prev - 1 + matches.length) % matches.length : 0
      );
    } else if (e.key === "Enter" && dropdownOpen && matches[activeIndex]) {
      e.preventDefault();
      void chooseRecord(matches[activeIndex]);
    } else if (e.key === "Escape") {
      setDropdownOpen(false);
    }
  };

  const translatedCount = useMemo(
    () => records.filter((r) => Boolean(r.translatedPhrase)).length,
    [records]
  );

  return (
    <section
      ref={containerRef}
      className="composer-card language-search-card"
      aria-label="Searchable language selector"
    >
      <h2 className="composer-heading">Which language should my love speak?</h2>
      <p className="language-search-core-phrase">
        {records.length} language names in the distant sun &middot; {translatedCount} &ldquo;I love
        you&rdquo; expressions woven on both sides of the lily petals
      </p>

      <div className="language-search-box">
        <span className="language-search-icon" aria-hidden="true">
          &#10022;
        </span>
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={dropdownOpen}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            dropdownOpen && matches[activeIndex]
              ? `${listId}-opt-${activeIndex}`
              : undefined
          }
          aria-label="Search for a language"
          className="language-search-input"
          value={query}
          onFocus={() => setDropdownOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setDropdownOpen(true);
            setActiveIndex(0);
            getSoundEngine().playTypingClick();
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search for a language..."
          autoComplete="off"
        />
        {(query || selectedRecord) && (
          <button
            type="button"
            className="language-search-clear-icon"
            onClick={handleClear}
            aria-label="Clear selected language"
          >
            &times;
          </button>
        )}

        {dropdownOpen && (
          <div className="language-dropdown" id={listId} role="listbox" aria-label="Matching languages">
            {matches.length === 0 ? (
              <div className="language-dropdown-empty" role="status">
                No matching language found for &ldquo;{query.trim()}&rdquo; in your{" "}
                {records.length}-language catalogue.
              </div>
            ) : (
              matches.map((rec, idx) => {
                const isActive = idx === activeIndex;
                const isSelected = rec.catalogId === selectedCatalogId;
                return (
                  <button
                    key={rec.catalogId}
                    id={`${listId}-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`language-option ${isActive ? "is-active" : ""} ${
                      isSelected ? "is-selected" : ""
                    }`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => void chooseRecord(rec)}
                  >
                    <span className="language-option-label">
                      <span className="language-option-en">{rec.languageName}</span>
                      {rec.nativeName && (
                        <>
                          <span className="language-option-dash" aria-hidden="true">
                            &mdash;
                          </span>
                          <span
                            className="language-option-native"
                            dir={rec.direction === "rtl" ? "rtl" : undefined}
                          >
                            {rec.nativeName}
                          </span>
                        </>
                      )}
                    </span>
                    <span className="language-option-meta">
                      <code>{rec.languageCode}</code>
                      <span className={`status-badge ${statusClass(rec.translationStatus)}`}>
                        {rec.translatedPhrase ? "On Petals" : "Unavailable"}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      {lookingUpCode && (
        <p className="language-search-status" aria-live="polite">
          Checking translation providers for &ldquo;{lookingUpCode}&rdquo;&hellip;
        </p>
      )}

      {selectedRecord && selectedRecord.translatedPhrase && (
        <div className="selected-language-banner" aria-live="polite">
          <div className="selected-language-head">
            <span className="selected-language-name">
              {selectedRecord.languageName}
              {selectedRecord.nativeName && (
                <>
                  {" "}
                  &mdash;{" "}
                  <span dir={selectedRecord.direction === "rtl" ? "rtl" : undefined}>
                    {selectedRecord.nativeName}
                  </span>
                </>
              )}
            </span>
            <span className={`status-badge ${statusClass(selectedRecord.translationStatus)}`}>
              {selectedRecord.displayStatus}
            </span>
          </div>

          <p
            className="selected-language-phrase"
            dir={selectedRecord.direction === "rtl" ? "rtl" : undefined}
          >
            {selectedRecord.translatedPhrase}
          </p>

          <div className="selected-language-footer">
            <span>
              Summoned in the 3D discovery cloud &amp; distant sun
              {selectedRecord.translationProvider
                ? ` · ${selectedRecord.translationProvider}`
                : ""}
              {selectedRecord.sourceCitation &&
                /^https?:\/\//i.test(selectedRecord.sourceCitation) && (
                  <>
                    {" "}
                    <a
                      href={selectedRecord.sourceCitation}
                      target="_blank"
                      rel="noreferrer"
                      className="selected-language-cite"
                    >
                      (source)
                    </a>
                  </>
                )}
            </span>
            <button type="button" className="mode-chip is-compact" onClick={handleClear}>
              Show Full Lily
            </button>
          </div>
        </div>
      )}

      {unsupportedNotice && (
        <div className="selected-language-banner is-unsupported" role="status" aria-live="polite">
          <div className="selected-language-head">
            <span className="selected-language-name">
              {unsupportedNotice.languageName}
              {unsupportedNotice.nativeName && ` — ${unsupportedNotice.nativeName}`} (
              {unsupportedNotice.code})
            </span>
            <span className="status-badge is-unavailable">UNAVAILABLE</span>
          </div>
          <p className="selected-language-note">{unsupportedNotice.message}</p>
          <div className="selected-language-footer">
            <button type="button" className="mode-chip is-compact" onClick={onOpenExplorer}>
              Open Translation Explorer
            </button>
            <button type="button" className="mode-chip is-compact" onClick={handleClear}>
              Show Full Lily
            </button>
          </div>
        </div>
      )}

      {!selectedRecord && !unsupportedNotice && (
        <p className="composer-support-line">
          Search or click any language in the distant sun to summon its discovery cloud.
        </p>
      )}
    </section>
  );
}
