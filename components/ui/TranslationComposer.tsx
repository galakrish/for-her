"use client";

import React, { useEffect, useState } from "react";
import { getSoundEngine } from "@/lib/audio/soundEngine";
import type { TranslationMode } from "@/lib/language/catalog-types";

interface ModeOption {
  value: TranslationMode;
  label: string;
}

const MODE_OPTIONS: ModeOption[] = [
  { value: "all_available", label: "All Available Languages" },
  { value: "official_only", label: "Official Support Only" },
  { value: "include_experimental", label: "Include Experimental Languages" },
  { value: "manual_selection", label: "Manual Language Selection" },
];

interface PickerLanguage {
  id: string;
  officialName: string;
  nativeName: string | null;
  geoLanguageCode: string | null;
  isoIdentifiers: {
    iso639_1: string | null;
    iso639_2: string | null;
  };
}

interface JobSummary {
  jobId: string;
  status: string;
  message: string;
  progress: {
    totalTargets: number;
    processedTargets: number;
    succeededTargets: number;
    unavailableTargets: number;
    failedTargets: number;
    skippedTargets: number;
    cacheHits: number;
    providerOnlyTargetsIncluded: number;
    percentComplete: number;
  };
}

interface JobResultItem {
  targetCode: string;
  languageName: string;
  nativeName: string | null;
  classification: string;
  displayClassification: string;
  translatedText: string | null;
  status: string;
  error: string | null;
  providerName: string | null;
  sourceCitation?: string | null;
}

export interface TranslationProgressSnapshot {
  active: boolean;
  percentComplete: number;
  processedTargets: number;
  totalTargets: number;
  statusText: string;
}

interface TranslationComposerProps {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onPhraseChange?: (phrase: string) => void;
  onGeneratingChange: (generating: boolean) => void;
  onTranslationProgress?: (progress: TranslationProgressSnapshot) => void;
  onTranslatedCountChange: (count: number) => void;
  onLiveTranslations?: (
    translations: Array<{
      targetCode: string;
      languageName: string;
      nativeName: string | null;
      translatedText: string;
      originalText: string;
      providerName: string | null;
      classification: string;
      displayClassification: string;
      sourceCitation?: string | null;
    }>
  ) => void;
  onOpenCatalogue: () => void;
}

function badgeClass(classification: string): string {
  switch (classification) {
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

export function TranslationComposer({
  inputRef,
  onPhraseChange,
  onGeneratingChange,
  onTranslationProgress,
  onTranslatedCountChange,
  onLiveTranslations,
  onOpenCatalogue,
}: TranslationComposerProps) {
  const [text, setText] = useState("I love you");
  const [mode, setMode] = useState<TranslationMode>("all_available");
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerLanguages, setPickerLanguages] = useState<PickerLanguage[]>([]);
  const [selectedCodes, setSelectedCodes] = useState<string[]>(["fr", "es", "hi", "ja", "ar"]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [job, setJob] = useState<JobSummary | null>(null);
  const [results, setResults] = useState<JobResultItem[]>([]);

  useEffect(() => {
    if (mode !== "manual_selection" || pickerLanguages.length > 0) return;
    fetch("/api/languages?limit=250")
      .then((res) => res.json())
      .then((data: { languages?: PickerLanguage[] }) => {
        if (Array.isArray(data.languages)) {
          setPickerLanguages(data.languages);
        }
      })
      .catch(() => undefined);
  }, [mode, pickerLanguages.length]);

  const filteredPicker = pickerLanguages.filter((lang) => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return true;
    return [
      lang.officialName,
      lang.nativeName ?? "",
      lang.isoIdentifiers.iso639_1 ?? "",
      lang.isoIdentifiers.iso639_2 ?? "",
      lang.geoLanguageCode ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  const toggleCode = (code: string) => {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmed = text.trim();
    if (!trimmed) {
      setFormError("Please enter a feeling or phrase to share.");
      return;
    }
    if (mode === "manual_selection" && selectedCodes.length === 0) {
      setFormError("Please select at least one target language.");
      return;
    }

    setIsSubmitting(true);
    onGeneratingChange(true);
    onTranslationProgress?.({
      active: true,
      percentComplete: 5,
      processedTargets: 0,
      totalTargets: 0,
      statusText: "Dispatching translation job…",
    });
    setResults([]);
    getSoundEngine().playGenerateClick();
    getSoundEngine().playTranslationPulse();

    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          sourceLanguage: "en",
          mode,
          ...(mode === "manual_selection" ? { targetLanguages: selectedCodes } : {}),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        job?: JobSummary;
      };

      if (!res.ok || !data.job) {
        setFormError(data.error ?? "Unable to start translation request.");
        return;
      }

      let currentJob = data.job;
      setJob(currentJob);
      onTranslationProgress?.({
        active: true,
        percentComplete: currentJob.progress.percentComplete,
        processedTargets: currentJob.progress.processedTargets,
        totalTargets: currentJob.progress.totalTargets,
        statusText: `Translating ${currentJob.progress.processedTargets}/${currentJob.progress.totalTargets || "?"}…`,
      });

      // Poll until terminal state (up to ~30s)
      const terminal = new Set(["completed", "partial", "failed", "no_providers_configured"]);
      let attempts = 0;
      while (!terminal.has(currentJob.status) && attempts < 60) {
        await new Promise((r) => setTimeout(r, 350));
        attempts++;
        const pollRes = await fetch(`/api/translate/jobs/${currentJob.jobId}`);
        if (!pollRes.ok) break;
        const pollData = (await pollRes.json()) as { job?: JobSummary };
        if (pollData.job) {
          currentJob = pollData.job;
          setJob(currentJob);
          onTranslationProgress?.({
            active: !terminal.has(currentJob.status),
            percentComplete: currentJob.progress.percentComplete,
            processedTargets: currentJob.progress.processedTargets,
            totalTargets: currentJob.progress.totalTargets,
            statusText: `Translating ${currentJob.progress.processedTargets}/${currentJob.progress.totalTargets || "?"} (${currentJob.progress.percentComplete}%)`,
          });
        }
      }

      const resultsRes = await fetch(`/api/translate/jobs/${currentJob.jobId}/results?limit=500`);
      if (resultsRes.ok) {
        const resultsData = (await resultsRes.json()) as {
          results?: JobResultItem[];
          job?: JobSummary;
        };
        if (resultsData.job) setJob(resultsData.job);
        const list = resultsData.results ?? [];
        setResults(list);
        const succeeded = list
          .filter(
            (r): r is JobResultItem & { translatedText: string } =>
              r.status === "succeeded" &&
              typeof r.translatedText === "string" &&
              r.translatedText.trim().length > 0
          )
          .map((r) => ({
            targetCode: r.targetCode,
            languageName: r.languageName,
            nativeName: r.nativeName,
            translatedText: r.translatedText,
            originalText: trimmed,
            providerName: r.providerName,
            classification: r.classification,
            displayClassification: r.displayClassification,
            sourceCitation: r.sourceCitation ?? null,
          }));
        onTranslatedCountChange(succeeded.length);
        if (succeeded.length > 0) {
          onLiveTranslations?.(succeeded);
        }
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Network error while translating.");
    } finally {
      setIsSubmitting(false);
      onGeneratingChange(false);
      onTranslationProgress?.({
        active: false,
        percentComplete: 100,
        processedTargets: 0,
        totalTargets: 0,
        statusText: "",
      });
    }
  };

  return (
    <>
      <form className="composer-card" onSubmit={handleSubmit} aria-label="Translation composer">
        <h2 className="composer-heading">What would you like to tell the world?</h2>

        <div className="composer-input-wrap">
          <label htmlFor="love-phrase-input" className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0,0,0,0)" }}>
            Message to translate
          </label>
          <input
            ref={inputRef}
            id="love-phrase-input"
            type="text"
            className="composer-input"
            value={text}
            maxLength={2000}
            onChange={(e) => {
              setText(e.target.value);
              onPhraseChange?.(e.target.value);
              getSoundEngine().playTypingClick();
            }}
            placeholder="I love you"
          />
        </div>

        <div className="composer-modes-row" role="radiogroup" aria-label="Translation mode">
          {MODE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={mode === opt.value}
              className={`mode-chip ${mode === opt.value ? "is-active" : ""}`}
              onClick={() => setMode(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {mode === "manual_selection" && (
          <div className="manual-picker">
            <input
              type="search"
              className="manual-picker-search"
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder={`Search 216 catalogue languages (${selectedCodes.length} selected)…`}
            />
            <div className="manual-picker-grid">
              {filteredPicker.slice(0, 60).map((lang) => {
                const code =
                  lang.isoIdentifiers.iso639_1 ??
                  lang.geoLanguageCode ??
                  lang.isoIdentifiers.iso639_2 ??
                  lang.id;
                const active = selectedCodes.includes(code);
                return (
                  <button
                    key={lang.id}
                    type="button"
                    className={`manual-lang-chip ${active ? "is-selected" : ""}`}
                    onClick={() => toggleCode(code)}
                  >
                    {lang.officialName} ({code})
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button type="submit" className="generate-flower-btn" disabled={isSubmitting}>
          {isSubmitting ? "GATHERING LANGUAGES…" : "TURN MY WORDS INTO A FLOWER"}
        </button>

        <p className="composer-support-line">One feeling. Countless languages.</p>

        {formError && (
          <p className="composer-error" role="alert">
            {formError}
          </p>
        )}
      </form>

      {job && (
        <section className="job-panel" aria-live="polite" aria-label="Translation status">
          <div className="job-panel-header">
            <h3 className="job-panel-title">Translation Dispatch</h3>
            <span
              className={`status-badge ${
                job.status === "completed"
                  ? "is-official"
                  : job.status === "no_providers_configured"
                    ? "is-warn"
                    : "is-unavailable"
              }`}
            >
              {job.status.replace(/_/g, " ")}
            </span>
          </div>

          <p className="job-message">{job.message}</p>

          <div className="job-stats-row">
            <div className="job-stat-box">
              <div className="job-stat-value">{job.progress.succeededTargets}</div>
              <div className="job-stat-label">Translated</div>
            </div>
            <div className="job-stat-box">
              <div className="job-stat-value">{job.progress.unavailableTargets}</div>
              <div className="job-stat-label">Unavailable</div>
            </div>
            <div className="job-stat-box">
              <div className="job-stat-value">{job.progress.failedTargets}</div>
              <div className="job-stat-label">Failed</div>
            </div>
            <div className="job-stat-box">
              <div className="job-stat-value">{job.progress.cacheHits}</div>
              <div className="job-stat-label">Cache Hits</div>
            </div>
          </div>

          {job.status === "no_providers_configured" && (
            <button type="button" className="pill-btn is-gold" onClick={onOpenCatalogue}>
              Explore All 216 Catalogue Languages &amp; 195 Countries
            </button>
          )}

          {results.length > 0 && (
            <div className="results-grid" style={{ marginTop: "1rem" }}>
              {results.map((item) => (
                <article key={`${item.targetCode}-${item.providerName ?? "none"}`} className="result-card">
                  <div className="result-card-top">
                    <span>
                      {item.languageName} ({item.targetCode})
                    </span>
                    <span className={`status-badge ${badgeClass(item.classification)}`}>
                      {item.displayClassification}
                    </span>
                  </div>
                  <p className={`result-phrase ${item.translatedText ? "" : "is-unavailable"}`}>
                    {item.translatedText ?? item.error ?? "No translation available."}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
