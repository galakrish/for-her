import {
  buildBaseGlobalCatalogue,
  GLOBAL_CATALOG_SCOPE_DISCLAIMER,
  loadManualTranslations,
  matchProviderCodeToCatalogue,
  resolveHighestClassification,
  TRANSLATION_CLASSIFICATION_LABELS,
  type GlobalCountryRecord,
  type GlobalLanguageRecord,
  type ProviderLanguageAvailability,
  type TranslationClassification,
} from "../language";
import { getGlobalTranslationCache } from "./cache";
import { getConfiguredProviders, listRegisteredProviders } from "./registry";
import type {
  ProviderConfigurationSummary,
  ProviderLanguageSupport,
} from "./types";

export interface ProviderOnlyTargetRecord {
  providerId: string;
  providerName: string;
  targetCode: string;
  languageName: string;
  classification: TranslationClassification;
  displayClassification: string;
  supportsSource: boolean | null;
  supportsTarget: boolean;
  pairSupportedFromSource: boolean | null;
  inImportedCatalog: false;
  note: string;
}

export interface EnrichedCatalogueSnapshot {
  generatedAt: string;
  sourceLanguage: string;
  claimsAllLanguagesInExistence: false;
  scopeDisclaimer: string;
  languages: GlobalLanguageRecord[];
  countries: GlobalCountryRecord[];
  providerOnlyTargets: ProviderOnlyTargetRecord[];
  providers: Array<
    ProviderConfigurationSummary & {
      languageCount: number | null;
      sourceLanguageCount: number | null;
      targetLanguageCount: number | null;
      officialCount: number | null;
      experimentalCount: number | null;
      cached: boolean | null;
      retrievedAt: string | null;
      error: string | null;
      note?: string;
    }
  >;
  providerSupports: ProviderLanguageSupport[];
  coverage: {
    catalogue: {
      totalEntries: number;
      technicalEntries: number;
      provisionalEntries: number;
      extensionEntries: number;
      extensionRejectedEntries: number;
      distinctCountries: number;
      totalCountryLanguageAssociations: number;
    };
    translationByClassification: Record<TranslationClassification, number>;
    translationByDisplayLabel: Record<string, number>;
    catalogueWithAnyTranslationSupport: number;
    catalogueUnavailableCount: number;
    providerOnlyTargetCount: number;
    totalUniqueReachableTargetsIncludingProviderOnly: number;
    cacheStats: {
      entries: number;
      hits: number;
      misses: number;
      maxEntries: number;
    };
  };
}

export async function buildEnrichedCatalogueSnapshot(options?: {
  sourceLanguage?: string;
  forceRefresh?: boolean;
  providerIds?: string[];
}): Promise<EnrichedCatalogueSnapshot> {
  const sourceLanguage = options?.sourceLanguage?.trim() || "en";
  const forceRefresh = options?.forceRefresh ?? false;
  const base = buildBaseGlobalCatalogue();
  const manualEntries = loadManualTranslations();

  const registered = listRegisteredProviders();
  const allowSet =
    options?.providerIds && options.providerIds.length > 0
      ? new Set(options.providerIds)
      : null;
  const activeProviders = getConfiguredProviders(options?.providerIds);

  const providerSupports: ProviderLanguageSupport[] = [];
  const providerSummaryMap = new Map<
    string,
    EnrichedCatalogueSnapshot["providers"][number]
  >();

  for (const provider of registered) {
    const cfg = provider.getConfigurationSummary();
    providerSummaryMap.set(provider.id, {
      ...cfg,
      languageCount: null,
      sourceLanguageCount: null,
      targetLanguageCount: null,
      officialCount: null,
      experimentalCount: null,
      cached: null,
      retrievedAt: null,
      error: null,
    });
  }

  for (const provider of activeProviders) {
    if (allowSet && !allowSet.has(provider.id)) continue;
    const summary = providerSummaryMap.get(provider.id);
    try {
      const support = await provider.listSupportedLanguages(forceRefresh);
      providerSupports.push(support);
      if (summary) {
        summary.languageCount = support.languages.length;
        summary.sourceLanguageCount = support.sourceLanguageCount;
        summary.targetLanguageCount = support.targetLanguageCount;
        summary.officialCount = support.officialCount;
        summary.experimentalCount = support.experimentalCount;
        summary.cached = support.cached;
        summary.retrievedAt = support.retrievedAt;
        summary.note = support.note;
      }
    } catch (err) {
      if (summary) {
        summary.error = err instanceof Error ? err.message : String(err);
      }
    }
  }

  // Clone mutable translationAvailability objects safely per snapshot
  const languages: GlobalLanguageRecord[] = base.languages.map((lang) => ({
    ...lang,
    translationAvailability: {
      ...lang.translationAvailability,
      anyProviderConfigured: activeProviders.length > 0,
      providers: [],
    },
  }));

  const providerOnlyTargets: ProviderOnlyTargetRecord[] = [];
  const providerOnlyUniqueCodes = new Set<string>();

  for (const support of providerSupports) {
    const provider = activeProviders.find((p) => p.id === support.providerId);
    for (const pLang of support.languages) {
      const pairCheck = provider
        ? await provider.checkLanguagePair(sourceLanguage, pLang.code)
        : null;
      const matches = matchProviderCodeToCatalogue(pLang.code, languages);

      if (matches.length === 0) {
        providerOnlyUniqueCodes.add(pLang.code.toLowerCase());
        providerOnlyTargets.push({
          providerId: support.providerId,
          providerName: support.providerName,
          targetCode: pLang.code,
          languageName: pLang.name,
          classification: pLang.classification,
          displayClassification: TRANSLATION_CLASSIFICATION_LABELS[pLang.classification],
          supportsSource: pLang.supportsSource,
          supportsTarget: pLang.supportsTarget,
          pairSupportedFromSource: pairCheck?.supported ?? null,
          inImportedCatalog: false,
          note:
            "Returned dynamically by a configured translation provider; not matched to the imported Part 1 workbook records and retained so translation targets are not artificially capped at 183.",
        });
        continue;
      }

      for (const lang of matches) {
        const avail: ProviderLanguageAvailability = {
          providerId: support.providerId,
          providerName: support.providerName,
          targetCode: pLang.code,
          providerLanguageName: pLang.name,
          classification: pLang.classification,
          displayClassification: TRANSLATION_CLASSIFICATION_LABELS[pLang.classification],
          supportsSource: pLang.supportsSource,
          supportsTarget: pLang.supportsTarget,
          pairSupportedFromDefaultSource: pairCheck?.supported ?? null,
          lastCheckedAt: support.retrievedAt,
          note: pairCheck?.reason ?? pLang.note,
        };
        lang.translationAvailability.providers.push(avail);
      }
    }
  }

  // Finalize classification per catalogue language without ever hiding UNAVAILABLE records
  const countsByStatus: Record<TranslationClassification, number> = {
    OFFICIAL: 0,
    EXPERIMENTAL: 0,
    COMMUNITY_VERIFIED: 0,
    MANUAL: 0,
    UNAVAILABLE: 0,
  };

  for (const lang of languages) {
    const supportedProviders = lang.translationAvailability.providers.filter(
      (p) => p.supportsTarget && p.pairSupportedFromDefaultSource !== false
    );
    const hasManual = lang.translationAvailability.hasManualTranslation;
    const hasCommunity = lang.translationAvailability.hasCommunityVerifiedTranslation;
    const status = resolveHighestClassification(
      supportedProviders,
      hasCommunity,
      hasManual
    );

    lang.translationAvailability.status = status;
    lang.translationAvailability.displayStatus = TRANSLATION_CLASSIFICATION_LABELS[status];
    lang.translationAvailability.providerCount = supportedProviders.length;
    if (status === "UNAVAILABLE") {
      lang.translationAvailability.note =
        activeProviders.length === 0
          ? "No translation providers are currently configured on the server; catalogue entry remains visible."
          : `No configured translation provider currently supports pair "${sourceLanguage}" -> this language; catalogue entry remains visible.`;
    } else if (supportedProviders.length > 0) {
      lang.translationAvailability.note = `Available via ${supportedProviders.map((p) => `${p.providerName} (${p.targetCode})`).join(", ")}.`;
    } else if (hasCommunity) {
      lang.translationAvailability.note = `Curated COMMUNITY VERIFIED translation entry available (${manualEntries.length} total manual/community entries).`;
    } else {
      lang.translationAvailability.note = `Curated MANUAL translation entry available.`;
    }

    countsByStatus[status]++;
  }

  // Propagate refreshed translation status onto country links without dropping any association
  const updatedById = new Map(languages.map((l) => [l.id, l]));
  const countries: GlobalCountryRecord[] = base.countries.map((c) => ({
    ...c,
    languages: c.languages.map((link) => {
      const updated = updatedById.get(link.catalogRef);
      const status = updated?.translationAvailability.status ?? "UNAVAILABLE";
      return {
        ...link,
        translationStatus: status,
        displayTranslationStatus: TRANSLATION_CLASSIFICATION_LABELS[status],
      };
    }),
  }));

  const technicalEntries = languages.filter(
    (l) => l.dataSource.origin === "tech_workbook"
  ).length;
  const provisionalEntries = languages.filter(
    (l) => l.dataSource.origin === "geo_workbook_provisional"
  ).length;
  const extensionEntries = languages.filter(
    (l) => l.dataSource.origin === "extension_registry"
  ).length;
  const totalCountryLanguageAssociations = countries.reduce(
    (sum, c) => sum + c.languageCount,
    0
  );
  const catalogueWithAnyTranslationSupport =
    languages.length - countsByStatus.UNAVAILABLE;

  return {
    generatedAt: new Date().toISOString(),
    sourceLanguage,
    claimsAllLanguagesInExistence: false,
    scopeDisclaimer: GLOBAL_CATALOG_SCOPE_DISCLAIMER,
    languages,
    countries,
    providerOnlyTargets,
    providers: Array.from(providerSummaryMap.values()),
    providerSupports,
    coverage: {
      catalogue: {
        totalEntries: languages.length,
        technicalEntries,
        provisionalEntries,
        extensionEntries,
        extensionRejectedEntries: base.extensionValidation.rejectedCount,
        distinctCountries: countries.length,
        totalCountryLanguageAssociations,
      },
      translationByClassification: countsByStatus,
      translationByDisplayLabel: {
        OFFICIAL: countsByStatus.OFFICIAL,
        EXPERIMENTAL: countsByStatus.EXPERIMENTAL,
        "COMMUNITY VERIFIED": countsByStatus.COMMUNITY_VERIFIED,
        MANUAL: countsByStatus.MANUAL,
        UNAVAILABLE: countsByStatus.UNAVAILABLE,
      },
      catalogueWithAnyTranslationSupport,
      catalogueUnavailableCount: countsByStatus.UNAVAILABLE,
      providerOnlyTargetCount: providerOnlyTargets.length,
      totalUniqueReachableTargetsIncludingProviderOnly:
        catalogueWithAnyTranslationSupport + providerOnlyUniqueCodes.size,
      cacheStats: getGlobalTranslationCache().stats(),
    },
  };
}
