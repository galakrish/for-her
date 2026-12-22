import { detectWritingSystemAndDirection } from "@/lib/language/script-metadata";
import {
  TRANSLATION_CLASSIFICATION_LABELS,
  type GlobalLanguageRecord,
  type ManualTranslationEntry,
} from "@/lib/language/catalog-types";
import {
  sanitizePhraseForPetalDisplay,
  type TypographicPhraseEntry,
} from "./unicodeFonts";

export interface LiveTranslationInput {
  targetCode: string;
  languageName: string;
  nativeName?: string | null;
  translatedText: string;
  originalText?: string | null;
  providerName?: string | null;
  classification?: string;
  displayClassification?: string;
  sourceCitation?: string | null;
}

export interface TranslationVerificationRecord {
  catalogId: string;
  languageName: string;
  nativeName: string | null;
  languageCode: string;
  iso639_1: string | null;
  iso639_2: string | null;
  geoLanguageCode: string | null;
  translatedPhrase: string | null;
  originalText: string;
  translationProvider: string | null;
  translationStatus: string;
  displayStatus: string;
  sourceCitation: string | null;
  direction: "ltr" | "rtl" | "ttb" | "unknown";
  scriptCode: string;
  countryCount: number;
  countries: string[];
  verificationStatus: string;
  notes: string | null;
  placedOnFlower: boolean;
}

function resolveDisplayCode(lang: GlobalLanguageRecord): string {
  return (
    lang.isoIdentifiers.iso639_1 ??
    lang.geoLanguageCode ??
    lang.isoIdentifiers.iso639_2 ??
    lang.id
  );
}

function findVerifiedEntryForLanguage(
  lang: GlobalLanguageRecord,
  manualEntries: ManualTranslationEntry[],
  sourcePhrase: string
): ManualTranslationEntry | null {
  const normPhrase = sourcePhrase.trim().toLowerCase();
  // 1. Exact catalogId match first (strictly preserves glc != glg, st != nso, etc.)
  const byCatalog = manualEntries.find(
    (e) =>
      e.sourceText.trim().toLowerCase() === normPhrase &&
      e.catalogId &&
      e.catalogId === lang.id
  );
  if (byCatalog) return byCatalog;

  // 2. Exact code match ONLY if entry has no conflicting catalogId
  const codes = new Set(
    [
      lang.isoIdentifiers.iso639_1,
      lang.isoIdentifiers.iso639_2,
      lang.geoLanguageCode,
    ]
      .filter((v): v is string => Boolean(v))
      .map((v) => v.toLowerCase())
  );
  return (
    manualEntries.find(
      (e) =>
        e.sourceText.trim().toLowerCase() === normPhrase &&
        !e.catalogId &&
        codes.has(e.targetCode.toLowerCase())
    ) ?? null
  );
}

/**
 * Builds flower typographic entries STRICTLY from verified "I love you" translations
 * matched to the imported Excel catalogue (183 technical + 33 provisional).
 * NEVER fills petals with language names or English fallbacks for unsupported languages.
 */
export function buildVerifiedIlyFlowerEntries(
  catalogue: GlobalLanguageRecord[],
  manualEntries: ManualTranslationEntry[],
  sourcePhrase = "I love you"
): TypographicPhraseEntry[] {
  const seenCatalogIds = new Set<string>();
  const entries: TypographicPhraseEntry[] = [];

  for (const lang of catalogue) {
    if (seenCatalogIds.has(lang.id)) continue;
    seenCatalogIds.add(lang.id);

    const matched = findVerifiedEntryForLanguage(lang, manualEntries, sourcePhrase);
    if (!matched) continue;

    const cleanPhrase = matched.translatedText.trim();
    if (!cleanPhrase) continue;

    const scriptMeta = detectWritingSystemAndDirection(cleanPhrase, false);
    const nativeDisplay = lang.nativeName
      ? sanitizePhraseForPetalDisplay(lang.nativeName, lang.officialName, lang.hasSourceAnomaly).text
      : null;

    entries.push({
      id: `verified:${lang.id}`,
      text: cleanPhrase,
      languageName: lang.officialName,
      code: resolveDisplayCode(lang),
      direction: scriptMeta.textDirection.value,
      scriptCode: scriptMeta.writingSystem.code,
      origin: "verified_translation",
      nativeName: nativeDisplay,
      originalText: sourcePhrase,
      translationProvider: matched.contributor ?? "Verified Reference Registry",
      translationStatus: matched.classification,
      displayTranslationStatus:
        TRANSLATION_CLASSIFICATION_LABELS[matched.classification] ?? matched.classification,
      sourceCitation: matched.sourceCitation,
    });
  }

  return entries;
}

/**
 * Produces one complete verification record for EVERY unique language in the
 * imported Excel datasets (all 216), transparently recording UNAVAILABLE entries
 * whenever no verified or live translation exists.
 */
export function buildTranslationVerificationRecords(
  catalogue: GlobalLanguageRecord[],
  manualEntries: ManualTranslationEntry[],
  liveTranslations?: LiveTranslationInput[],
  sourcePhrase = "I love you",
  placedEntryIds?: Set<string>
): TranslationVerificationRecord[] {
  const liveByCode = new Map<string, LiveTranslationInput>();
  for (const item of liveTranslations ?? []) {
    if (item.translatedText.trim()) {
      liveByCode.set(item.targetCode.toLowerCase().trim(), item);
    }
  }

  const seen = new Set<string>();
  const records: TranslationVerificationRecord[] = [];

  for (const lang of catalogue) {
    if (seen.has(lang.id)) continue;
    seen.add(lang.id);

    const displayCode = resolveDisplayCode(lang);
    const nativeDisplay = lang.nativeName
      ? sanitizePhraseForPetalDisplay(lang.nativeName, lang.officialName, lang.hasSourceAnomaly).text
      : null;

    const live =
      liveByCode.get(displayCode.toLowerCase()) ??
      (lang.isoIdentifiers.iso639_1
        ? liveByCode.get(lang.isoIdentifiers.iso639_1.toLowerCase())
        : undefined) ??
      (lang.geoLanguageCode ? liveByCode.get(lang.geoLanguageCode.toLowerCase()) : undefined);

    if (live) {
      const scriptMeta = detectWritingSystemAndDirection(live.translatedText, false);
      const liveId = `live:${live.targetCode.toLowerCase().trim()}`;
      records.push({
        catalogId: lang.id,
        languageName: lang.officialName,
        nativeName: nativeDisplay,
        languageCode: displayCode,
        iso639_1: lang.isoIdentifiers.iso639_1,
        iso639_2: lang.isoIdentifiers.iso639_2,
        geoLanguageCode: lang.geoLanguageCode,
        translatedPhrase: live.translatedText.trim(),
        originalText: live.originalText ?? sourcePhrase,
        translationProvider: live.providerName ?? "Configured Translation Provider",
        translationStatus: live.classification ?? "OFFICIAL",
        displayStatus: live.displayClassification ?? "OFFICIAL",
        sourceCitation: live.sourceCitation ?? null,
        direction: scriptMeta.textDirection.value,
        scriptCode: scriptMeta.writingSystem.code,
        countryCount: lang.countryCount,
        countries: lang.countryAssociations.map((c) => c.country),
        verificationStatus: lang.verificationStatus,
        notes: null,
        placedOnFlower: placedEntryIds ? placedEntryIds.has(liveId) : true,
      });
      continue;
    }

    const matched = findVerifiedEntryForLanguage(lang, manualEntries, sourcePhrase);
    if (matched) {
      const scriptMeta = detectWritingSystemAndDirection(matched.translatedText, false);
      const entryId = `verified:${lang.id}`;
      records.push({
        catalogId: lang.id,
        languageName: lang.officialName,
        nativeName: nativeDisplay,
        languageCode: displayCode,
        iso639_1: lang.isoIdentifiers.iso639_1,
        iso639_2: lang.isoIdentifiers.iso639_2,
        geoLanguageCode: lang.geoLanguageCode,
        translatedPhrase: matched.translatedText.trim(),
        originalText: matched.sourceText,
        translationProvider: matched.contributor ?? "Verified Reference Registry",
        translationStatus: matched.classification,
        displayStatus:
          TRANSLATION_CLASSIFICATION_LABELS[matched.classification] ?? matched.classification,
        sourceCitation: matched.sourceCitation,
        direction: scriptMeta.textDirection.value,
        scriptCode: scriptMeta.writingSystem.code,
        countryCount: lang.countryCount,
        countries: lang.countryAssociations.map((c) => c.country),
        verificationStatus: lang.verificationStatus,
        notes: matched.notes ?? null,
        placedOnFlower: placedEntryIds ? placedEntryIds.has(entryId) : true,
      });
      continue;
    }

    records.push({
      catalogId: lang.id,
      languageName: lang.officialName,
      nativeName: nativeDisplay,
      languageCode: displayCode,
      iso639_1: lang.isoIdentifiers.iso639_1,
      iso639_2: lang.isoIdentifiers.iso639_2,
      geoLanguageCode: lang.geoLanguageCode,
      translatedPhrase: null,
      originalText: sourcePhrase,
      translationProvider: null,
      translationStatus: "UNAVAILABLE",
      displayStatus: "UNAVAILABLE",
      sourceCitation: null,
      direction: lang.textDirection.value,
      scriptCode: lang.writingSystem.code,
      countryCount: lang.countryCount,
      countries: lang.countryAssociations.map((c) => c.country),
      verificationStatus: lang.verificationStatus,
      notes:
        lang.verificationStatus === "provisional_unmatched"
          ? "No verified written translation in configured providers or curated sources; provisional catalogue code preserved."
          : "No verified translation available from configured providers or curated reference sources.",
      placedOnFlower: false,
    });
  }

  return records;
}

export interface TranslationProgressSnapshot {
  active: boolean;
  percentComplete: number;
  processedTargets: number;
  totalTargets: number;
  statusText: string;
}

function normalizeSearchToken(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Dynamically searches all 216 catalogue verification records by English name,
 * native name (any script), ISO/geo code, country, or translated "I love you" phrase.
 * Supports partial, case-insensitive, and diacritic-insensitive matches.
 */
export function filterLanguageSearchRecords(
  records: TranslationVerificationRecord[],
  rawQuery: string
): TranslationVerificationRecord[] {
  const q = normalizeSearchToken(rawQuery);
  if (!q) return records;

  return records
    .map((rec) => {
      const nameNorm = normalizeSearchToken(rec.languageName);
      const nativeNorm = normalizeSearchToken(rec.nativeName ?? "");
      const codeNorm = normalizeSearchToken(rec.languageCode);
      const iso1Norm = normalizeSearchToken(rec.iso639_1 ?? "");
      const iso2Norm = normalizeSearchToken(rec.iso639_2 ?? "");
      const geoNorm = normalizeSearchToken(rec.geoLanguageCode ?? "");
      const phraseNorm = normalizeSearchToken(rec.translatedPhrase ?? "");
      const countryHit = rec.countries.some((c) => normalizeSearchToken(c).includes(q));

      let rank = 0;
      if (nameNorm === q || nativeNorm === q || codeNorm === q || iso1Norm === q) rank = 100;
      else if (nameNorm.startsWith(q) || nativeNorm.startsWith(q)) rank = 80;
      else if (iso2Norm === q || geoNorm === q) rank = 75;
      else if (nameNorm.includes(q) || nativeNorm.includes(q)) rank = 60;
      else if (phraseNorm.includes(q)) rank = 45;
      else if (codeNorm.includes(q) || iso1Norm.includes(q) || iso2Norm.includes(q) || geoNorm.includes(q)) rank = 35;
      else if (countryHit) rank = 20;

      if (rank === 0) return null;
      // Slightly prefer languages with a verified translation when tied
      if (rec.translatedPhrase) rank += 2;
      return { rec, rank };
    })
    .filter((item): item is { rec: TranslationVerificationRecord; rank: number } => item !== null)
    .sort((a, b) => b.rank - a.rank || a.rec.languageName.localeCompare(b.rec.languageName))
    .map((item) => item.rec);
}

/**
 * Legacy helper preserved for catalogue script inspection tests ONLY —
 * NEVER used to fill the 3D lily petals!
 */
export function buildCataloguePreviewEntries(
  catalogue: GlobalLanguageRecord[]
): TypographicPhraseEntry[] {
  const seen = new Set<string>();
  const entries: TypographicPhraseEntry[] = [];

  for (const lang of catalogue) {
    if (seen.has(lang.id)) continue;
    seen.add(lang.id);

    const rawDisplay = lang.nativeName ?? lang.officialName;
    const sanitized = sanitizePhraseForPetalDisplay(
      rawDisplay,
      lang.officialName,
      lang.hasSourceAnomaly
    );

    entries.push({
      id: lang.id,
      text: sanitized.text,
      languageName: lang.officialName,
      code: resolveDisplayCode(lang),
      direction: lang.textDirection.value,
      scriptCode: lang.writingSystem.code,
      origin: "catalogue_script_preview",
      nativeName: lang.nativeName,
      originalText: null,
      translationProvider:
        lang.dataSource.origin === "tech_workbook"
          ? "Part 1 Technical Workbook (Script Preview)"
          : lang.dataSource.origin === "geo_workbook_provisional"
            ? "Part 1 Geo Workbook (Provisional Script Preview)"
            : "Extension Registry",
      translationStatus: lang.translationAvailability.status,
      displayTranslationStatus: lang.translationAvailability.displayStatus,
    });
  }

  return entries;
}

/**
 * Converts every unique successfully generated live translation into a flower entry.
 * Deduplicates strictly by target language code so repeated visual instances are never
 * double-counted as separate languages.
 */
export function buildLiveTranslationEntries(
  translations: LiveTranslationInput[]
): TypographicPhraseEntry[] {
  const seen = new Set<string>();
  const entries: TypographicPhraseEntry[] = [];

  for (const item of translations) {
    const trimmed = item.translatedText.trim();
    if (!trimmed) continue;
    const key = item.targetCode.toLowerCase().trim();
    if (seen.has(key)) continue;
    seen.add(key);

    const scriptMeta = detectWritingSystemAndDirection(trimmed, false);
    const sanitized = sanitizePhraseForPetalDisplay(trimmed, "", false);
    if (!sanitized.text) continue;

    entries.push({
      id: `live:${key}`,
      text: sanitized.text,
      languageName: item.languageName,
      code: item.targetCode,
      direction: scriptMeta.textDirection.value,
      scriptCode: scriptMeta.writingSystem.code,
      origin: "live_translation",
      nativeName: item.nativeName ?? null,
      originalText: item.originalText ?? null,
      translationProvider: item.providerName ?? "Configured Translation Provider",
      translationStatus: item.classification ?? "OFFICIAL",
      displayTranslationStatus: item.displayClassification ?? "OFFICIAL",
      sourceCitation: item.sourceCitation ?? null,
    });
  }

  return entries;
}
