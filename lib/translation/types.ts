import type {
  TranslationClassification,
  TranslationClassificationLabel,
  TranslationMode,
} from "../language/catalog-types";

export interface ProviderConfigurationSummary {
  id: string;
  name: string;
  configured: boolean;
  requiredEnvVars: string[];
  optionalEnvVars: string[];
  statusMessage: string;
}

export interface ProviderSupportedLanguage {
  code: string;
  name: string;
  classification: TranslationClassification;
  supportsSource: boolean | null;
  supportsTarget: boolean;
  note?: string;
}

export interface ProviderLanguageSupport {
  providerId: string;
  providerName: string;
  retrievedAt: string;
  cached: boolean;
  languages: ProviderSupportedLanguage[];
  sourceLanguageCount: number;
  targetLanguageCount: number;
  officialCount: number;
  experimentalCount: number;
  note?: string;
}

export interface PairSupportResult {
  providerId: string;
  sourceCode: string;
  targetCode: string;
  supported: boolean;
  resolvedSourceCode: string | null;
  resolvedTargetCode: string | null;
  classification: TranslationClassification;
  reason?: string;
}

export interface BatchTranslateRequest {
  texts: string[];
  sourceLanguage: string;
  targetLanguage: string;
}

export interface BatchTranslateItemResult {
  index: number;
  sourceText: string;
  translatedText: string;
  detectedSourceLanguage?: string;
  rawModel?: string;
}

export interface TranslationProvider {
  readonly id: string;
  readonly name: string;
  readonly maxBatchSize: number;
  isConfigured(): boolean;
  getConfigurationSummary(): ProviderConfigurationSummary;
  listSupportedLanguages(forceRefresh?: boolean): Promise<ProviderLanguageSupport>;
  checkLanguagePair(sourceCode: string, targetCode: string): Promise<PairSupportResult>;
  translateBatch(request: BatchTranslateRequest): Promise<BatchTranslateItemResult[]>;
}

export class ProviderError extends Error {
  public readonly providerId: string;
  public readonly statusCode: number | null;
  public readonly retryable: boolean;
  public readonly retryAfterMs: number | null;

  constructor(params: {
    providerId: string;
    message: string;
    statusCode?: number | null;
    retryable?: boolean;
    retryAfterMs?: number | null;
  }) {
    super(params.message);
    this.name = "ProviderError";
    this.providerId = params.providerId;
    this.statusCode = params.statusCode ?? null;
    this.retryable = params.retryable ?? false;
    this.retryAfterMs = params.retryAfterMs ?? null;
  }
}

export type TranslationJobStatus =
  | "queued"
  | "running"
  | "completed"
  | "partial"
  | "failed"
  | "no_providers_configured";

export interface TranslationJobRequest {
  text: string;
  sourceLanguage: string;
  mode: TranslationMode;
  targetLanguages?: string[];
  providerIds?: string[];
  skipCache?: boolean;
}

export interface TranslationResultItem {
  targetCode: string;
  languageName: string;
  nativeName: string | null;
  inImportedCatalog: boolean;
  catalogId: string | null;
  classification: TranslationClassification;
  displayClassification: TranslationClassificationLabel;
  providerId: string | null;
  providerName: string | null;
  sourceCode: string;
  translatedText: string | null;
  cached: boolean;
  pairSupported: boolean | null;
  status: "succeeded" | "unavailable" | "failed" | "skipped";
  error: string | null;
  sourceCitation?: string;
  checkedAt: string;
}

export interface TranslationJobRecord {
  jobId: string;
  status: TranslationJobStatus;
  request: {
    text: string;
    sourceLanguage: string;
    mode: TranslationMode;
    requestedTargetLanguages: string[] | null;
    requestedProviderIds: string[] | null;
    skipCache: boolean;
  };
  providersConsulted: Array<{
    providerId: string;
    providerName: string;
    configured: boolean;
    supportedTargetCount: number | null;
    error: string | null;
  }>;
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
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  elapsedMs: number | null;
  message: string;
  claimsAllLanguagesInExistence: false;
  errors: Array<{ targetCode: string | null; providerId: string | null; message: string }>;
  results: TranslationResultItem[];
}
