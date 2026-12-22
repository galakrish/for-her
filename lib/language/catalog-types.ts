import type { CountryAssociationBrief, SourceRef } from "./types";

export type LanguageCategory =
  | "standard"
  | "regional"
  | "indigenous"
  | "endangered"
  | "extinct"
  | "ancient"
  | "historical"
  | "constructed"
  | "sign"
  | "dialect"
  | "unclassified";

export type TextDirectionValue = "ltr" | "rtl" | "ttb" | "unknown";

export type TranslationClassification =
  | "OFFICIAL"
  | "EXPERIMENTAL"
  | "COMMUNITY_VERIFIED"
  | "MANUAL"
  | "UNAVAILABLE";

export type TranslationClassificationLabel =
  | "OFFICIAL"
  | "EXPERIMENTAL"
  | "COMMUNITY VERIFIED"
  | "MANUAL"
  | "UNAVAILABLE";

export const TRANSLATION_CLASSIFICATION_LABELS: Record<
  TranslationClassification,
  TranslationClassificationLabel
> = {
  OFFICIAL: "OFFICIAL",
  EXPERIMENTAL: "EXPERIMENTAL",
  COMMUNITY_VERIFIED: "COMMUNITY VERIFIED",
  MANUAL: "MANUAL",
  UNAVAILABLE: "UNAVAILABLE",
};

export type TranslationMode =
  | "all_available"
  | "official_only"
  | "include_experimental"
  | "manual_selection";

export const DEFAULT_TRANSLATION_MODE: TranslationMode = "all_available";

export const SUPPORTED_TRANSLATION_MODES: readonly TranslationMode[] = [
  "all_available",
  "official_only",
  "include_experimental",
  "manual_selection",
] as const;

export type CatalogueOrigin =
  | "tech_workbook"
  | "geo_workbook_provisional"
  | "extension_registry"
  | "provider_dynamic";

export type CatalogueVerificationStatus =
  | "verified_source"
  | "source_anomaly_flagged"
  | "provisional_unmatched"
  | "curated_extension"
  | "provider_discovered_unlinked";

export interface IsoIdentifiers {
  iso639_1: string | null;
  iso639_2: string | null;
  iso639_3: string | null;
  bcp47: string | null;
  glottocode: string | null;
}

export interface WritingSystemInfo {
  code: string;
  label: string;
  detectedScripts: string[];
  confidence: "inferred_from_native_script" | "curated_metadata" | "unknown";
  sourceNote: string;
}

export interface TextDirectionInfo {
  value: TextDirectionValue;
  confidence: "script_based" | "curated_metadata" | "unknown";
  sourceNote: string;
}

export interface ProviderLanguageAvailability {
  providerId: string;
  providerName: string;
  targetCode: string;
  providerLanguageName: string;
  classification: TranslationClassification;
  displayClassification: TranslationClassificationLabel;
  supportsSource: boolean | null;
  supportsTarget: boolean;
  pairSupportedFromDefaultSource: boolean | null;
  lastCheckedAt: string;
  note?: string;
}

export interface LanguageTranslationAvailability {
  status: TranslationClassification;
  displayStatus: TranslationClassificationLabel;
  anyProviderConfigured: boolean;
  providerCount: number;
  providers: ProviderLanguageAvailability[];
  hasManualTranslation: boolean;
  hasCommunityVerifiedTranslation: boolean;
  note: string;
}

export interface GlobalLanguageRecord {
  id: string;
  officialName: string;
  nativeName: string | null;
  isoIdentifiers: IsoIdentifiers;
  geoLanguageCode: string | null;
  countryAssociations: CountryAssociationBrief[];
  countryCount: number;
  writingSystem: WritingSystemInfo;
  textDirection: TextDirectionInfo;
  alternateNames: string[];
  languageCategory: LanguageCategory;
  languageCategoryNote: string;
  translationAvailability: LanguageTranslationAvailability;
  dataSource: {
    origin: CatalogueOrigin;
    importedInPart1: boolean;
    sources: SourceRef[];
  };
  verificationStatus: CatalogueVerificationStatus;
  verificationNotes: string[];
  hasSourceAnomaly: boolean;
}

export interface GlobalCountryLanguageLink {
  sourceRow: number;
  catalogRef: string;
  languageCode: string;
  geoLanguageLabel: string;
  officialName: string;
  nativeName: string | null;
  iso639_1: string | null;
  iso639_2: string | null;
  codeMatchStatus: "matched_iso_639_2" | "unmatched_iso_639_2";
  verificationStatus: CatalogueVerificationStatus;
  translationStatus: TranslationClassification;
  displayTranslationStatus: TranslationClassificationLabel;
}

export interface GlobalCountryRecord {
  isoAlpha2: string;
  isoAlpha3: string;
  country: string;
  languageCount: number;
  languages: GlobalCountryLanguageLink[];
}

export interface ExtensionLanguageEntry {
  id: string;
  officialName: string;
  nativeName: string | null;
  isoIdentifiers?: Partial<IsoIdentifiers>;
  geoLanguageCode?: string | null;
  countryAssociations?: Array<{
    isoAlpha2: string;
    isoAlpha3: string;
    country: string;
    languageLabel: string;
  }>;
  writingSystem?: {
    code: string;
    label: string;
    sourceNote: string;
  };
  textDirection?: TextDirectionValue;
  alternateNames?: string[];
  languageCategory: Exclude<LanguageCategory, "standard" | "unclassified">;
  sourceCitation: string;
  verificationNotes?: string[];
}

export interface ExtensionRegistryFile {
  schemaVersion: string;
  description: string;
  entries: ExtensionLanguageEntry[];
}

export interface ManualTranslationEntry {
  sourceText: string;
  sourceLanguage: string;
  targetCode: string;
  catalogId?: string | null;
  languageName: string;
  translatedText: string;
  classification: "MANUAL" | "COMMUNITY_VERIFIED";
  contributor?: string;
  sourceCitation: string;
  verifiedAt?: string;
  notes?: string;
}

export interface ManualTranslationsFile {
  schemaVersion: string;
  description: string;
  entries: ManualTranslationEntry[];
}

export const GLOBAL_CATALOG_SCOPE_DISCLAIMER =
  "This catalogue preserves all 216 language entries imported from the supplied source workbooks (183 ISO 639-1/639-2 technical records and 33 provisional unmatched geographical language-code records) across 195 countries (333 country-language associations), plus any properly sourced entries added to data/languages/extensions.json. It does not claim to contain every language in existence.";
