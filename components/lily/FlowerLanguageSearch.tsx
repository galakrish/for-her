"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { dispatchHeartBurstFromElement } from "@/components/particles/PinkHeartBursts";
import { getSoundEngine } from "@/lib/audio/soundEngine";
import type { TranslationVerificationRecord } from "@/lib/three/phraseSource";

interface FlowerLanguageSearchProps {
  visible: boolean;
  records: TranslationVerificationRecord[];
  selectedCatalogId: string | null;
  onSelectRecord: (record: TranslationVerificationRecord) => void;
  onClearSelection: () => void;
}

function normalizeToken(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Shared glassmorphic language search bar inside the movable flower experience (PART 16).
 * Uses the complete 216-language catalogue dynamically. Selecting an available language
 * flies the camera smoothly along a curved arc directly to that exact phrase on the lily
 * petals; selecting an unavailable language displays an honest notice without moving.
 */
export function FlowerLanguageSearch({
  visible,
  records,
  selectedCatalogId,
  onSelectRecord,
  onClearSelection,
}: FlowerLanguageSearchProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [unavailableNotice, setUnavailableNotice] = useState<string | null>(null);

  const selectedRecord = useMemo(
    () => records.find((r) => r.catalogId === selectedCatalogId) ?? null,
    [records, selectedCatalogId]
  );

  // Sync displayed search input whenever a petal phrase is clicked directly on the 3D lily!
  useEffect(() => {
    if (!selectedRecord) return;
    const rafId = window.requestAnimationFrame(() => {
      setQuery(selectedRecord.languageName);
      setUnavailableNotice(null);
      setOpen(false);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [selectedRecord]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const matches = useMemo(() => {
    const raw = query.trim();
    const q = normalizeToken(raw);
    const filtered = !q
      ? records
      : records.filter((rec) => {
          const eng = normalizeToken(rec.languageName);
          const nat = rec.nativeName ? normalizeToken(rec.nativeName) : "";
          const natRaw = rec.nativeName?.toLowerCase() ?? "";
          const code = normalizeToken(rec.languageCode);
          const iso1 = rec.iso639_1 ? normalizeToken(rec.iso639_1) : "";
          const iso2 = rec.iso639_2 ? normalizeToken(rec.iso639_2) : "";
          const geo = rec.geoLanguageCode ? normalizeToken(rec.geoLanguageCode) : "";
          return (
            eng.includes(q) ||
            nat.includes(q) ||
            natRaw.includes(raw.toLowerCase()) ||
            code.includes(q) ||
            iso1.includes(q) ||
            iso2.includes(q) ||
            geo.includes(q)
          );
        });
    // Place available translations first while preserving alphabetical order within groups
    return [...filtered].sort((a, b) => {
      const avA = a.translatedPhrase ? 0 : 1;
      const avB = b.translatedPhrase ? 0 : 1;
      if (avA !== avB) return avA - avB;
      return a.languageName.localeCompare(b.languageName);
    });
  }, [records, query]);

  const handleChoose = (rec: TranslationVerificationRecord, el?: Element | null) => {
    setOpen(false);
    setQuery(rec.languageName);
    if (!rec.translatedPhrase) {
      setUnavailableNotice(
        `No verified translation of “I love you” is available for ${rec.languageName} yet.`
      );
      return;
    }
    setUnavailableNotice(null);
    getSoundEngine().playLanguageSelect();
    dispatchHeartBurstFromElement(el ?? wrapRef.current, 7);
    onSelectRecord(rec);
  };

  const handleClear = () => {
    setQuery("");
    setUnavailableNotice(null);
    setActiveIndex(0);
    setOpen(false);
    onClearSelection();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }
    if (matches.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % Math.min(matches.length, 40));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const cap = Math.min(matches.length, 40);
      setActiveIndex((i) => (i - 1 + cap) % cap);
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      const target = matches[Math.min(activeIndex, matches.length - 1)];
      if (target) handleChoose(target);
    }
  };

  return (
    <div
      ref={wrapRef}
      className={`flower-lang-search ${visible ? "is-visible" : ""}`}
      aria-hidden={!visible}
    >
      <label htmlFor="flower-language-search-input" className="flower-lang-heading">
        FIND YOUR LANGUAGE
      </label>

      <div className="flower-lang-input-row">
        <span className="flower-lang-icon" aria-hidden="true">
          &#9906;
        </span>
        <input
          id="flower-language-search-input"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls="flower-language-results"
          aria-autocomplete="list"
          className="flower-lang-input"
          value={query}
          placeholder="Search for a language..."
          tabIndex={visible ? 0 : -1}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
            setUnavailableNotice(null);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
        {(query || selectedCatalogId) && (
          <button
            type="button"
            className="flower-lang-clear"
            onClick={handleClear}
            aria-label="Clear selected language"
            tabIndex={visible ? 0 : -1}
          >
            &times;
          </button>
        )}
      </div>

      {unavailableNotice && (
        <p className="flower-lang-unavailable" role="status" aria-live="polite">
          {unavailableNotice}
        </p>
      )}

      {open && visible && (
        <ul
          id="flower-language-results"
          className="flower-lang-dropdown"
          role="listbox"
          aria-label="Language search results"
        >
          {matches.length === 0 ? (
            <li className="flower-lang-empty">No languages match &ldquo;{query}&rdquo;.</li>
          ) : (
            matches.slice(0, 40).map((rec, idx) => {
              const isAvailable = Boolean(rec.translatedPhrase);
              const isSelected = rec.catalogId === selectedCatalogId;
              return (
                <li
                  key={rec.catalogId}
                  role="option"
                  aria-selected={isSelected}
                  className={`flower-lang-option ${idx === activeIndex ? "is-highlighted" : ""} ${
                    isSelected ? "is-selected" : ""
                  }`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleChoose(rec, e.currentTarget);
                  }}
                >
                  <div className="flower-lang-opt-names">
                    <span className="flower-lang-opt-eng">{rec.languageName}</span>
                    {rec.nativeName && (
                      <span
                        className="flower-lang-opt-native"
                        dir={rec.direction === "rtl" ? "rtl" : undefined}
                      >
                        {rec.nativeName}
                      </span>
                    )}
                  </div>
                  <span
                    className={`flower-lang-opt-badge ${isAvailable ? "is-ok" : "is-na"}`}
                  >
                    {isAvailable ? "On petal" : "Unavailable"}
                  </span>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
