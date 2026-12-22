import extensionRegistryData from "../../data/languages/extensions.json";
import manualTranslationsData from "../../data/languages/manual-translations.json";
import countryLanguageMapData from "../../data/generated/country-language-map.json";
import languageCatalogData from "../../data/generated/language-catalog.json";
import {
  GLOBAL_CATALOG_SCOPE_DISCLAIMER,
  TRANSLATION_CLASSIFICATION_LABELS,
  type ExtensionLanguageEntry,
  type ExtensionRegistryFile,
  type GlobalCountryLanguageLink,
  type GlobalCountryRecord,
  type GlobalLanguageRecord,
  type LanguageCategory,
  type ManualTranslationEntry,
  type ManualTranslationsFile,
  type ProviderLanguageAvailability,
  type TextDirectionValue,
  type TranslationClassification,
} from "./catalog-types";
import {
  detectWritingSystemAndDirection,
  inferLanguageCategory,
} from "./script-metadata";
import type {
  CountryLanguageMapFile,
  LanguageCatalogFile,
} from "./types";

const ALLOWED_EXTENSION_CATEGORIES = new Set<string>([
  "regional",
  "indigenous",
  "endangered",
  "extinct",
  "ancient",
  "historical",
  "constructed",
  "sign",
  "dialect",
]);

function normalizeSearchToken(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function validateExtensionEntries(raw: unknown): {
  valid: ExtensionLanguageEntry[];
  rejected: Array<{ index: number; reason: string }>;
} {
  const registry = raw as Partial<ExtensionRegistryFile> | null;
  if (!registry || !Array.isArray(registry.entries)) {
    return {
      valid: [],
      rejected: [{ index: -1, reason: "extensions.json must contain an entries array." }],
    };
  }

  const valid: ExtensionLanguageEntry[] = [];
  const rejected: Array<{ index: number; reason: string }> = [];
  const seenIds = new Set<string>();

  registry.entries.forEach((entry, index) => {
    if (!entry || typeof entry !== "object") {
      rejected.push({ index, reason: "Entry is not an object." });
      return;
    }
    if (!entry.id || typeof entry.id !== "string" || !entry.id.trim()) {
      rejected.push({ index, reason: "Missing non-empty id." });
      return;
    }
    if (seenIds.has(entry.id)) {
      rejected.push({ index, reason: `Duplicate extension id "${entry.id}".` });
      return;
    }
    if (!entry.officialName || typeof entry.officialName !== "string" || !entry.officialName.trim()) {
      rejected.push({ index, reason: `Entry "${entry.id}" missing officialName.` });
      return;
    }
    if (!entry.sourceCitation || typeof entry.sourceCitation !== "string" || !entry.sourceCitation.trim()) {
      rejected.push({ index, reason: `Entry "${entry.id}" missing required sourceCitation.` });
      return;
    }
    if (!ALLOWED_EXTENSION_CATEGORIES.has(entry.languageCategory)) {
      rejected.push({
        index,
        reason: `Entry "${entry.id}" has unsupported languageCategory "${String(entry.languageCategory)}".`,
      });
      return;
    }
    seenIds.add(entry.id);
    valid.push(entry);
  });

  return { valid, rejected };
}

export function loadManualTranslations(raw?: unknown): ManualTranslationEntry[] {
  const data = (raw ?? manualTranslationsData) as Partial<ManualTranslationsFile> | null;
  if (!data || !Array.isArray(data.entries)) return [];
  return data.entries.filter(
    (e): e is ManualTranslationEntry =>
      Boolean(e) &&
      typeof e.sourceText === "string" &&
      e.sourceText.trim().length > 0 &&
      typeof e.sourceLanguage === "string" &&
      e.sourceLanguage.trim().length > 0 &&
      typeof e.targetCode === "string" &&
      e.targetCode.trim().length > 0 &&
      typeof e.translatedText === "string" &&
      e.translatedText.trim().length > 0 &&
      (e.classification === "MANUAL" || e.classification === "COMMUNITY_VERIFIED") &&
      typeof e.sourceCitation === "string" &&
      e.sourceCitation.trim().length > 0
  );
}

export function buildBaseGlobalCatalogue(params?: {
  extensionsOverride?: ExtensionRegistryFile;
  manualTranslationsOverride?: ManualTranslationsFile;
}): {
  languages: GlobalLanguageRecord[];
  countries: GlobalCountryRecord[];
  byId: Map<string, GlobalLanguageRecord>;
  extensionValidation: { rejectedCount: number; rejected: Array<{ index: number; reason: string }> };
  scopeDisclaimer: string;
} {
  const catalog = languageCatalogData as LanguageCatalogFile;
  const countryMap = countryLanguageMapData as CountryLanguageMapFile;
  const extensionCheck = validateExtensionEntries(params?.extensionsOverride ?? extensionRegistryData);
  const manualEntries = loadManualTranslations(params?.manualTranslationsOverride);

  const manualCodesSet = new Set(
    manualEntries
      .filter((e) => e.classification === "MANUAL")
      .map((e) => e.targetCode.toLowerCase())
  );
  const communityCodesSet = new Set(
    manualEntries
      .filter((e) => e.classification === "COMMUNITY_VERIFIED")
      .map((e) => e.targetCode.toLowerCase())
  );

  const languages: GlobalLanguageRecord[] = [];
  const byId = new Map<string, GlobalLanguageRecord>();

  // 1. All 183 technical workbook records (preserved verbatim)
  for (const t of catalog.technicalLanguages) {
    const scriptMeta = detectWritingSystemAndDirection(t.nativeName, t.hasSourceAnomaly);
    const catMeta = inferLanguageCategory({
      iso639_2: t.iso639_2,
      officialName: t.languageName,
    });

    const alternateNames = t.geoLanguageLabels.filter((lbl) => lbl !== t.languageName);
    const hasManual =
      manualCodesSet.has(t.iso639_1.toLowerCase()) ||
      manualCodesSet.has(t.iso639_2.toLowerCase());
    const hasCommunity =
      communityCodesSet.has(t.iso639_1.toLowerCase()) ||
      communityCodesSet.has(t.iso639_2.toLowerCase());

    const initialStatus: TranslationClassification = hasCommunity
      ? "COMMUNITY_VERIFIED"
      : hasManual
        ? "MANUAL"
        : "UNAVAILABLE";

    const verificationNotes: string[] = [];
    if (t.hasSourceAnomaly) {
      verificationNotes.push(...t.sourceAnomalyNotes);
    }
    if (t.matchStatus === "tech_only") {
      verificationNotes.push(
        "Present in tech-language-codes_EN.xlsx with no direct ISO 639-2 country association in geo-languages_EN.xlsx."
      );
    }

    const record: GlobalLanguageRecord = {
      id: t.id,
      officialName: t.languageName,
      nativeName: t.nativeName,
      isoIdentifiers: {
        iso639_1: t.iso639_1,
        iso639_2: t.iso639_2,
        iso639_3: null,
        bcp47: null,
        glottocode: null,
      },
      geoLanguageCode: t.geoLanguageCode,
      countryAssociations: t.countries.slice(),
      countryCount: t.countryCount,
      writingSystem: scriptMeta.writingSystem,
      textDirection: scriptMeta.textDirection,
      alternateNames,
      languageCategory: catMeta.category,
      languageCategoryNote: catMeta.note,
      translationAvailability: {
        status: initialStatus,
        displayStatus: TRANSLATION_CLASSIFICATION_LABELS[initialStatus],
        anyProviderConfigured: false,
        providerCount: 0,
        providers: [],
        hasManualTranslation: hasManual,
        hasCommunityVerifiedTranslation: hasCommunity,
        note:
          initialStatus === "UNAVAILABLE"
            ? "Catalogue record is visible; check /api/languages/coverage to retrieve live provider availability."
            : `Curated ${TRANSLATION_CLASSIFICATION_LABELS[initialStatus]} translation entry is present in data/languages/manual-translations.json.`,
      },
      dataSource: {
        origin: "tech_workbook",
        importedInPart1: true,
        sources: t.sources.slice(),
      },
      verificationStatus: t.hasSourceAnomaly ? "source_anomaly_flagged" : "verified_source",
      verificationNotes,
      hasSourceAnomaly: t.hasSourceAnomaly,
    };

    languages.push(record);
    byId.set(record.id, record);
  }

  // 2. All 33 provisional unmatched geo-code records (never merged, no invented ISO codes)
  for (const p of catalog.provisionalLanguages) {
    const catMeta = inferLanguageCategory({
      iso639_2: null,
      officialName: p.languageName,
    });
    const alternateNames = p.observedLanguageLabels.filter((lbl) => lbl !== p.languageName);
    const hasManual = manualCodesSet.has(p.provisionalCode.toLowerCase());
    const hasCommunity = communityCodesSet.has(p.provisionalCode.toLowerCase());
    const initialStatus: TranslationClassification = hasCommunity
      ? "COMMUNITY_VERIFIED"
      : hasManual
        ? "MANUAL"
        : "UNAVAILABLE";

    const verificationNotes = [p.verificationNote];
    if (p.possibleNameOverlapTechIds.length > 0) {
      verificationNotes.push(
        `Informational non-merged label overlap with: ${p.possibleNameOverlapTechIds.join(", ")}.`
      );
    }

    const record: GlobalLanguageRecord = {
      id: p.id,
      officialName: p.languageName,
      nativeName: null,
      isoIdentifiers: {
        iso639_1: null,
        iso639_2: null,
        iso639_3: null,
        bcp47: null,
        glottocode: null,
      },
      geoLanguageCode: p.provisionalCode,
      countryAssociations: p.countries.slice(),
      countryCount: p.countryCount,
      writingSystem: {
        code: "Zzzz",
        label: "Unknown",
        detectedScripts: [],
        confidence: "unknown",
        sourceNote:
          "Provisional geographical workbook record does not supply a native name or script metadata.",
      },
      textDirection: {
        value: "unknown",
        confidence: "unknown",
        sourceNote:
          "Provisional geographical workbook record does not supply script or direction metadata.",
      },
      alternateNames,
      languageCategory: catMeta.category,
      languageCategoryNote: catMeta.note,
      translationAvailability: {
        status: initialStatus,
        displayStatus: TRANSLATION_CLASSIFICATION_LABELS[initialStatus],
        anyProviderConfigured: false,
        providerCount: 0,
        providers: [],
        hasManualTranslation: hasManual,
        hasCommunityVerifiedTranslation: hasCommunity,
        note:
          initialStatus === "UNAVAILABLE"
            ? "Provisional catalogue entry remains visible even when no translation provider supports it."
            : `Curated ${TRANSLATION_CLASSIFICATION_LABELS[initialStatus]} translation entry is present.`,
      },
      dataSource: {
        origin: "geo_workbook_provisional",
        importedInPart1: true,
        sources: p.sources.slice(),
      },
      verificationStatus: "provisional_unmatched",
      verificationNotes,
      hasSourceAnomaly: false,
    };

    languages.push(record);
    byId.set(record.id, record);
  }

  // 3. Future sourced extension entries (regional, indigenous, endangered, extinct, ancient, historical, constructed, sign, dialect)
  for (const ext of extensionCheck.valid) {
    if (byId.has(ext.id)) continue;
    const scriptMeta = ext.writingSystem
      ? {
          writingSystem: {
            code: ext.writingSystem.code,
            label: ext.writingSystem.label,
            detectedScripts: [ext.writingSystem.label],
            confidence: "curated_metadata" as const,
            sourceNote: ext.writingSystem.sourceNote,
          },
          textDirection: {
            value: (ext.textDirection ?? "unknown") as TextDirectionValue,
            confidence: (ext.textDirection ? "curated_metadata" : "unknown") as
              | "curated_metadata"
              | "unknown",
            sourceNote: ext.textDirection
              ? `Curated direction from extension source: ${ext.sourceCitation}`
              : "Text direction not supplied in extension record.",
          },
        }
      : detectWritingSystemAndDirection(ext.nativeName);

    const extIsoCodes = [
      ext.isoIdentifiers?.iso639_1,
      ext.isoIdentifiers?.iso639_2,
      ext.isoIdentifiers?.iso639_3,
      ext.isoIdentifiers?.bcp47,
      ext.geoLanguageCode,
    ]
      .filter((v): v is string => Boolean(v))
      .map((v) => v.toLowerCase());

    const hasManual = extIsoCodes.some((c) => manualCodesSet.has(c));
    const hasCommunity = extIsoCodes.some((c) => communityCodesSet.has(c));
    const initialStatus: TranslationClassification = hasCommunity
      ? "COMMUNITY_VERIFIED"
      : hasManual
        ? "MANUAL"
        : "UNAVAILABLE";

    const countryAssociations = (ext.countryAssociations ?? []).map((c, idx) => ({
      isoAlpha2: c.isoAlpha2,
      isoAlpha3: c.isoAlpha3,
      country: c.country,
      languageLabel: c.languageLabel,
      sourceRow: idx + 1,
    }));

    const record: GlobalLanguageRecord = {
      id: ext.id,
      officialName: ext.officialName,
      nativeName: ext.nativeName,
      isoIdentifiers: {
        iso639_1: ext.isoIdentifiers?.iso639_1 ?? null,
        iso639_2: ext.isoIdentifiers?.iso639_2 ?? null,
        iso639_3: ext.isoIdentifiers?.iso639_3 ?? null,
        bcp47: ext.isoIdentifiers?.bcp47 ?? null,
        glottocode: ext.isoIdentifiers?.glottocode ?? null,
      },
      geoLanguageCode: ext.geoLanguageCode ?? null,
      countryAssociations,
      countryCount: countryAssociations.length,
      writingSystem: scriptMeta.writingSystem,
      textDirection: ext.textDirection
        ? {
            value: ext.textDirection,
            confidence: "curated_metadata",
            sourceNote: `Curated from ${ext.sourceCitation}`,
          }
        : scriptMeta.textDirection,
      alternateNames: ext.alternateNames ?? [],
      languageCategory: ext.languageCategory,
      languageCategoryNote: `Curated extension category (${ext.languageCategory}) sourced from: ${ext.sourceCitation}`,
      translationAvailability: {
        status: initialStatus,
        displayStatus: TRANSLATION_CLASSIFICATION_LABELS[initialStatus],
        anyProviderConfigured: false,
        providerCount: 0,
        providers: [],
        hasManualTranslation: hasManual,
        hasCommunityVerifiedTranslation: hasCommunity,
        note: `Sourced extension record (${ext.sourceCitation}).`,
      },
      dataSource: {
        origin: "extension_registry",
        importedInPart1: false,
        sources: [
          {
            file: "data/languages/extensions.json",
            sheet: ext.sourceCitation,
            row: 0,
          },
        ],
      },
      verificationStatus: "curated_extension",
      verificationNotes: ext.verificationNotes ?? [`Sourced from: ${ext.sourceCitation}`],
      hasSourceAnomaly: false,
    };

    languages.push(record);
    byId.set(record.id, record);
  }

  // 4. All 195 countries with ALL 333 preserved many-to-many language links
  const countries: GlobalCountryRecord[] = countryMap.countries.map((c) => {
    const links: GlobalCountryLanguageLink[] = c.languages.map((link) => {
      const target = byId.get(link.catalogRef);
      const status = target?.translationAvailability.status ?? "UNAVAILABLE";
      return {
        sourceRow: link.sourceRow,
        catalogRef: link.catalogRef,
        languageCode: link.languageCode,
        geoLanguageLabel: link.languageLabel,
        officialName: target?.officialName ?? link.languageLabel,
        nativeName: target?.nativeName ?? null,
        iso639_1: target?.isoIdentifiers.iso639_1 ?? null,
        iso639_2: target?.isoIdentifiers.iso639_2 ?? null,
        codeMatchStatus: link.codeMatchStatus,
        verificationStatus: target?.verificationStatus ?? "provisional_unmatched",
        translationStatus: status,
        displayTranslationStatus: TRANSLATION_CLASSIFICATION_LABELS[status],
      };
    });

    return {
      isoAlpha2: c.isoAlpha2,
      isoAlpha3: c.isoAlpha3,
      country: c.country,
      languageCount: links.length,
      languages: links,
    };
  });

  // Merge any country associations from curated extensions non-destructively
  const countryByName = new Map(countries.map((c) => [c.country.toLowerCase(), c]));
  for (const ext of extensionCheck.valid) {
    for (const ca of ext.countryAssociations ?? []) {
      const existing = countryByName.get(ca.country.toLowerCase());
      const target = byId.get(ext.id);
      if (!target) continue;
      const newLink: GlobalCountryLanguageLink = {
        sourceRow: 0,
        catalogRef: ext.id,
        languageCode:
          ext.geoLanguageCode ??
          ext.isoIdentifiers?.iso639_3 ??
          ext.isoIdentifiers?.iso639_2 ??
          ext.isoIdentifiers?.bcp47 ??
          ext.id,
        geoLanguageLabel: ca.languageLabel,
        officialName: target.officialName,
        nativeName: target.nativeName,
        iso639_1: target.isoIdentifiers.iso639_1,
        iso639_2: target.isoIdentifiers.iso639_2,
        codeMatchStatus: "unmatched_iso_639_2",
        verificationStatus: "curated_extension",
        translationStatus: target.translationAvailability.status,
        displayTranslationStatus: target.translationAvailability.displayStatus,
      };
      if (existing) {
        existing.languages.push(newLink);
        existing.languageCount = existing.languages.length;
      } else {
        const created: GlobalCountryRecord = {
          isoAlpha2: ca.isoAlpha2,
          isoAlpha3: ca.isoAlpha3,
          country: ca.country,
          languageCount: 1,
          languages: [newLink],
        };
        countries.push(created);
        countryByName.set(created.country.toLowerCase(), created);
      }
    }
  }

  return {
    languages,
    countries,
    byId,
    extensionValidation: {
      rejectedCount: extensionCheck.rejected.length,
      rejected: extensionCheck.rejected,
    },
    scopeDisclaimer: GLOBAL_CATALOG_SCOPE_DISCLAIMER,
  };
}

export function matchProviderCodeToCatalogue(
  providerCode: string,
  languages: GlobalLanguageRecord[]
): GlobalLanguageRecord[] {
  const lower = providerCode.toLowerCase().trim();
  const baseSubtag = lower.split("-")[0];

  // 1. Exact ISO 639-1, ISO 639-2, ISO 639-3, BCP-47, or provisional geo code match
  const exactMatches = languages.filter((lang) => {
    const ids = lang.isoIdentifiers;
    return (
      ids.iso639_1?.toLowerCase() === lower ||
      ids.iso639_2?.toLowerCase() === lower ||
      ids.iso639_3?.toLowerCase() === lower ||
      ids.bcp47?.toLowerCase() === lower ||
      lang.geoLanguageCode?.toLowerCase() === lower
    );
  });
  if (exactMatches.length > 0) return exactMatches;

  // 2. Fallback: exact base subtag match ONLY for script/region variants (e.g. "zh-CN" -> "zh", "pt-BR" -> "pt")
  if (baseSubtag !== lower) {
    return languages.filter(
      (lang) =>
        lang.isoIdentifiers.iso639_1?.toLowerCase() === baseSubtag ||
        lang.isoIdentifiers.iso639_2?.toLowerCase() === baseSubtag ||
        lang.geoLanguageCode?.toLowerCase() === baseSubtag
    );
  }

  // 3. Common documented ISO 639-1 legacy alias mapping (iw->he, in->id, jw->jv, tl->fil/tgl handled cautiously)
  const LEGACY_ISO_639_1_ALIASES: Record<string, string> = {
    iw: "he",
    in: "id",
    jw: "jv",
  };
  const alias = LEGACY_ISO_639_1_ALIASES[lower];
  if (alias) {
    return languages.filter((lang) => lang.isoIdentifiers.iso639_1?.toLowerCase() === alias);
  }

  return [];
}

export function resolveHighestClassification(
  providers: ProviderLanguageAvailability[],
  hasCommunityVerified: boolean,
  hasManual: boolean
): TranslationClassification {
  const rank: Record<TranslationClassification, number> = {
    OFFICIAL: 5,
    COMMUNITY_VERIFIED: 4,
    EXPERIMENTAL: 3,
    MANUAL: 2,
    UNAVAILABLE: 1,
  };
  let best: TranslationClassification = "UNAVAILABLE";
  for (const p of providers) {
    if (rank[p.classification] > rank[best]) best = p.classification;
  }
  if (hasCommunityVerified && rank.COMMUNITY_VERIFIED > rank[best]) {
    best = "COMMUNITY_VERIFIED";
  }
  if (hasManual && rank.MANUAL > rank[best]) {
    best = "MANUAL";
  }
  return best;
}

export interface LanguageSearchParams {
  query?: string;
  country?: string;
  code?: string;
  nativeName?: string;
  category?: LanguageCategory | string;
  verificationStatus?: string;
  translationStatus?: TranslationClassification | string;
  direction?: TextDirectionValue | string;
  script?: string;
  origin?: string;
  offset?: number;
  limit?: number;
}

export function filterLanguages(
  languages: GlobalLanguageRecord[],
  params: LanguageSearchParams
): {
  total: number;
  offset: number;
  limit: number;
  items: GlobalLanguageRecord[];
} {
  const q = params.query ? normalizeSearchToken(params.query) : "";
  const countryQ = params.country ? normalizeSearchToken(params.country) : "";
  const codeQ = params.code ? params.code.toLowerCase().trim() : "";
  const nativeQ = params.nativeName ? normalizeSearchToken(params.nativeName) : "";
  const scriptQ = params.script ? normalizeSearchToken(params.script) : "";
  const categoryQ = params.category?.toLowerCase().trim() ?? "";
  const verQ = params.verificationStatus?.toLowerCase().trim() ?? "";
  const transQ = params.translationStatus?.toUpperCase().trim().replace(/\s+/g, "_") ?? "";
  const dirQ = params.direction?.toLowerCase().trim() ?? "";
  const originQ = params.origin?.toLowerCase().trim() ?? "";

  const matched = languages.filter((lang) => {
    if (q) {
      const haystacks = [
        lang.officialName,
        lang.nativeName ?? "",
        lang.geoLanguageCode ?? "",
        lang.isoIdentifiers.iso639_1 ?? "",
        lang.isoIdentifiers.iso639_2 ?? "",
        lang.isoIdentifiers.iso639_3 ?? "",
        lang.isoIdentifiers.bcp47 ?? "",
        lang.id,
        ...lang.alternateNames,
        ...lang.countryAssociations.flatMap((c) => [c.country, c.isoAlpha2, c.isoAlpha3, c.languageLabel]),
      ];
      if (!haystacks.some((h) => normalizeSearchToken(h).includes(q))) {
        return false;
      }
    }

    if (countryQ) {
      const hit = lang.countryAssociations.some(
        (c) =>
          normalizeSearchToken(c.country).includes(countryQ) ||
          c.isoAlpha2.toLowerCase() === countryQ ||
          c.isoAlpha3.toLowerCase() === countryQ
      );
      if (!hit) return false;
    }

    if (codeQ) {
      const codes = [
        lang.isoIdentifiers.iso639_1,
        lang.isoIdentifiers.iso639_2,
        lang.isoIdentifiers.iso639_3,
        lang.isoIdentifiers.bcp47,
        lang.isoIdentifiers.glottocode,
        lang.geoLanguageCode,
        ...lang.translationAvailability.providers.map((p) => p.targetCode),
      ]
        .filter((v): v is string => Boolean(v))
        .map((v) => v.toLowerCase());
      if (!codes.some((c) => c === codeQ || c.includes(codeQ))) return false;
    }

    if (nativeQ) {
      if (!lang.nativeName || !normalizeSearchToken(lang.nativeName).includes(nativeQ)) {
        return false;
      }
    }

    if (scriptQ) {
      const matchesScript =
        normalizeSearchToken(lang.writingSystem.label).includes(scriptQ) ||
        lang.writingSystem.code.toLowerCase() === scriptQ ||
        lang.writingSystem.detectedScripts.some((s) => normalizeSearchToken(s).includes(scriptQ));
      if (!matchesScript) return false;
    }

    if (categoryQ && lang.languageCategory.toLowerCase() !== categoryQ) return false;
    if (verQ && lang.verificationStatus.toLowerCase() !== verQ) return false;
    if (transQ && lang.translationAvailability.status !== transQ) return false;
    if (dirQ && lang.textDirection.value.toLowerCase() !== dirQ) return false;
    if (originQ && lang.dataSource.origin.toLowerCase() !== originQ) return false;

    return true;
  });

  const offset = Math.max(0, params.offset ?? 0);
  const limit = Math.min(500, Math.max(1, params.limit ?? 50));
  return {
    total: matched.length,
    offset,
    limit,
    items: matched.slice(offset, offset + limit),
  };
}

export interface CountrySearchParams {
  query?: string;
  isoAlpha2?: string;
  isoAlpha3?: string;
  languageCode?: string;
  languageQuery?: string;
  offset?: number;
  limit?: number;
}

export function filterCountries(
  countries: GlobalCountryRecord[],
  params: CountrySearchParams
): {
  total: number;
  offset: number;
  limit: number;
  items: GlobalCountryRecord[];
} {
  const q = params.query ? normalizeSearchToken(params.query) : "";
  const alpha2 = params.isoAlpha2?.toUpperCase().trim() ?? "";
  const alpha3 = params.isoAlpha3?.toUpperCase().trim() ?? "";
  const langCode = params.languageCode?.toLowerCase().trim() ?? "";
  const langQ = params.languageQuery ? normalizeSearchToken(params.languageQuery) : "";

  const matched = countries.filter((country) => {
    if (q) {
      const hit =
        normalizeSearchToken(country.country).includes(q) ||
        country.isoAlpha2.toLowerCase() === q ||
        country.isoAlpha3.toLowerCase() === q;
      if (!hit) return false;
    }
    if (alpha2 && country.isoAlpha2.toUpperCase() !== alpha2) return false;
    if (alpha3 && country.isoAlpha3.toUpperCase() !== alpha3) return false;

    if (langCode) {
      const hit = country.languages.some(
        (l) =>
          l.languageCode.toLowerCase() === langCode ||
          l.iso639_1?.toLowerCase() === langCode ||
          l.iso639_2?.toLowerCase() === langCode
      );
      if (!hit) return false;
    }

    if (langQ) {
      const hit = country.languages.some(
        (l) =>
          normalizeSearchToken(l.geoLanguageLabel).includes(langQ) ||
          normalizeSearchToken(l.officialName).includes(langQ) ||
          (l.nativeName ? normalizeSearchToken(l.nativeName).includes(langQ) : false)
      );
      if (!hit) return false;
    }

    return true;
  });

  const offset = Math.max(0, params.offset ?? 0);
  const limit = Math.min(300, Math.max(1, params.limit ?? 50));
  return {
    total: matched.length,
    offset,
    limit,
    items: matched.slice(offset, offset + limit),
  };
}
