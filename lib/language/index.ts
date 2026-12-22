export type * from "./types";
export type * from "./catalog-types";
export {
  GLOBAL_CATALOG_SCOPE_DISCLAIMER,
  DEFAULT_TRANSLATION_MODE,
  SUPPORTED_TRANSLATION_MODES,
  TRANSLATION_CLASSIFICATION_LABELS,
} from "./catalog-types";
export {
  buildBaseGlobalCatalogue,
  filterCountries,
  filterLanguages,
  loadManualTranslations,
  matchProviderCodeToCatalogue,
  resolveHighestClassification,
  validateExtensionEntries,
} from "./catalog";
export {
  detectWritingSystemAndDirection,
  inferLanguageCategory,
} from "./script-metadata";

import languageCatalogData from "../../data/generated/language-catalog.json";
import countryLanguageMapData from "../../data/generated/country-language-map.json";
import importAuditData from "../../data/generated/import-audit.json";
import type {
  CountryLanguageMapFile,
  ImportAuditFile,
  LanguageCatalogFile,
} from "./types";

export const languageCatalog = languageCatalogData as LanguageCatalogFile;
export const countryLanguageMap = countryLanguageMapData as CountryLanguageMapFile;
export const importAudit = importAuditData as ImportAuditFile;
