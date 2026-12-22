export type RecordStatus = "verified_source" | "provisional";

export type TechMatchStatus = "matched_geo" | "tech_only";

export type GeoCodeMatchStatus = "matched_iso_639_2" | "unmatched_iso_639_2";

export interface SourceRef {
  file: string;
  sheet: string;
  row: number;
}

export interface CountryAssociationBrief {
  isoAlpha2: string;
  isoAlpha3: string;
  country: string;
  languageLabel: string;
  sourceRow: number;
}

export interface TechnicalLanguageRecord {
  id: string;
  recordStatus: "verified_source";
  matchStatus: TechMatchStatus;
  iso639_1: string;
  iso639_2: string;
  languageName: string;
  nativeName: string;
  geoLanguageCode: string | null;
  geoLanguageLabels: string[];
  countryCount: number;
  countries: CountryAssociationBrief[];
  hasSourceAnomaly: boolean;
  sourceAnomalyNotes: string[];
  sources: SourceRef[];
}

export interface ProvisionalLanguageRecord {
  id: string;
  recordStatus: "provisional";
  matchStatus: "unmatched_iso_639_2";
  iso639_1: null;
  iso639_2: null;
  provisionalCode: string;
  languageName: string;
  observedLanguageLabels: string[];
  nativeName: null;
  countryCount: number;
  countries: CountryAssociationBrief[];
  requiresVerification: true;
  verificationNote: string;
  possibleNameOverlapTechIds: string[];
  sources: SourceRef[];
}

export interface LanguageCatalogFile {
  schemaVersion: string;
  project: string;
  sources: {
    technicalWorkbook: {
      file: string;
      sheet: string;
      sha256: string;
      rowCount: number;
    };
    geographicalWorkbook: {
      file: string;
      sheet: string;
      sha256: string;
      rowCount: number;
    };
  };
  summary: {
    technicalLanguageCount: number;
    provisionalLanguageCount: number;
    totalCatalogCount: number;
    matchedTechnicalCount: number;
    techOnlyCount: number;
    recordsWithSourceAnomalies: number;
  };
  technicalLanguages: TechnicalLanguageRecord[];
  provisionalLanguages: ProvisionalLanguageRecord[];
}

export interface GeoLanguageAssociation {
  id: string;
  sourceRow: number;
  isoAlpha2: string;
  isoAlpha3: string;
  country: string;
  languageCode: string;
  languageLabel: string;
  catalogRef: string;
  codeMatchStatus: GeoCodeMatchStatus;
  recordStatus: RecordStatus;
}

export interface CountryLanguageEntry {
  isoAlpha2: string;
  isoAlpha3: string;
  country: string;
  languageCount: number;
  languages: Array<{
    sourceRow: number;
    languageCode: string;
    languageLabel: string;
    catalogRef: string;
    codeMatchStatus: GeoCodeMatchStatus;
    recordStatus: RecordStatus;
  }>;
}

export interface GeoLanguageCodeEntry {
  languageCode: string;
  codeMatchStatus: GeoCodeMatchStatus;
  recordStatus: RecordStatus;
  catalogRef: string;
  observedLabels: string[];
  countryCount: number;
  countries: Array<{
    isoAlpha2: string;
    isoAlpha3: string;
    country: string;
    languageLabel: string;
    sourceRow: number;
  }>;
}

export interface CountryLanguageMapFile {
  schemaVersion: string;
  project: string;
  source: {
    file: string;
    sheet: string;
    sha256: string;
    headerRow: number;
    rowCount: number;
  };
  summary: {
    associationCount: number;
    distinctCountryCount: number;
    distinctGeoLanguageCodeCount: number;
    distinctGeoLanguageLabelCount: number;
    matchedGeoLanguageCodeCount: number;
    unmatchedGeoLanguageCodeCount: number;
    matchedAssociationCount: number;
    unmatchedAssociationCount: number;
  };
  associations: GeoLanguageAssociation[];
  countries: CountryLanguageEntry[];
  byLanguageCode: Record<string, GeoLanguageCodeEntry>;
}

export interface WorkbookAuditSource {
  file: string;
  originalLocationNote?: string;
  sheet: string;
  availableSheets: string[];
  dimension: string | null;
  byteSize: number;
  sha256: string;
  expectedHeaders: string[];
  actualHeaders: string[];
  headersValid: boolean;
  totalSheetRows: number;
  populatedDataRows: number;
  blankRowsSkipped: number;
}

export interface MissingValueIssue {
  file: string;
  sheet: string;
  row: number;
  column: string;
  value: string;
}

export interface MalformedRecordIssue {
  file: string;
  sheet: string;
  row: number;
  column: string;
  code: string;
  severity: "error" | "warning" | "info";
  rawValue: string;
  message: string;
}

export interface DuplicateGroup {
  key: string;
  count: number;
  rows: number[];
  details: string[];
}

export interface UnmatchedGeoCodeAudit {
  languageCode: string;
  observedLabels: string[];
  associationCount: number;
  countries: Array<{
    isoAlpha2: string;
    isoAlpha3: string;
    country: string;
    languageLabel: string;
    sourceRow: number;
  }>;
  status: "provisional";
  possibleNameOverlapWithTechRecords: Array<{
    id: string;
    iso639_1: string;
    iso639_2: string;
    languageName: string;
    note: string;
  }>;
}

export interface MatchedLabelDifference {
  iso639_2: string;
  techLanguageName: string;
  geoLanguageLabel: string;
  countries: string[];
  sourceRows: number[];
}

export interface ImportAuditFile {
  schemaVersion: string;
  project: string;
  importerScript: string;
  sources: {
    technicalWorkbook: WorkbookAuditSource;
    geographicalWorkbook: WorkbookAuditSource;
    visualReference: {
      file: string;
      exists: boolean;
      byteSize: number | null;
      sha256: string | null;
      originalLocationNote?: string;
    };
  };
  counts: {
    technicalLanguageRecords: number;
    geographicalAssociations: number;
    distinctCountries: number;
    distinctGeoLanguageCodes: number;
    distinctGeoLanguageLabels: number;
    matchedGeoLanguageCodes: number;
    unmatchedGeoLanguageCodes: number;
    matchedGeoAssociations: number;
    unmatchedGeoAssociations: number;
    techOnlyLanguageCodes: number;
    totalCatalogRecords: number;
  };
  expectedCounts: {
    technicalLanguageRecords: number;
    geographicalAssociations: number;
    distinctCountries: number;
    distinctGeoLanguageCodes: number;
    distinctGeoLanguageLabels: number;
    unmatchedGeoLanguageCodes: number;
  };
  validation: {
    allHeadersValid: boolean;
    countsMatchExpected: boolean;
    zeroMissingValues: boolean;
    fatalErrorCount: number;
    warningCount: number;
    checks: Array<{
      name: string;
      expected: number | boolean;
      actual: number | boolean;
      passed: boolean;
    }>;
  };
  missingValues: MissingValueIssue[];
  malformedRecords: MalformedRecordIssue[];
  duplicates: {
    techExactRows: DuplicateGroup[];
    techDuplicateIso639_1: DuplicateGroup[];
    techDuplicateIso639_2: DuplicateGroup[];
    techDuplicateLanguageName: DuplicateGroup[];
    techDuplicateNativeName: DuplicateGroup[];
    geoExactRows: DuplicateGroup[];
    geoDuplicateCountryCodePairs: DuplicateGroup[];
    geoCountryIdentifierMismatches: DuplicateGroup[];
    geoCodesWithMultipleLabels: DuplicateGroup[];
    geoLabelsSharedByMultipleCodes: DuplicateGroup[];
  };
  reconciliation: {
    unmatchedGeoCodes: UnmatchedGeoCodeAudit[];
    techOnlyCodes: Array<{
      iso639_1: string;
      iso639_2: string;
      languageName: string;
      nativeName: string;
      sourceRow: number;
    }>;
    matchedCodeLabelDifferences: MatchedLabelDifference[];
    nonDestructiveTrimDifferences: Array<{
      file: string;
      row: number;
      column: string;
      rawValue: string;
      trimmedValue: string;
    }>;
    nonDestructiveCaseDifferences: Array<{
      geoRow: number;
      geoCode: string;
      matchedTechIso639_2: string;
    }>;
  };
  errors: string[];
  warnings: string[];
}
