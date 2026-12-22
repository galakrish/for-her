import { TtlCache } from "../cache";
import {
  getEngineTuningConfig,
  isRetryableStatus,
  parseCsvSet,
  parseRetryAfterMs,
  redactSecrets,
  resolveProviderCodeMatch,
  withRetry,
} from "../engine-utils";
import {
  ProviderError,
  type BatchTranslateItemResult,
  type BatchTranslateRequest,
  type PairSupportResult,
  type ProviderConfigurationSummary,
  type ProviderLanguageSupport,
  type ProviderSupportedLanguage,
  type TranslationProvider,
} from "../types";

export class AzureTranslatorProvider implements TranslationProvider {
  public readonly id = "azure-translator";
  public readonly name = "Microsoft Azure AI Translator";
  public readonly maxBatchSize = 100;

  private readonly languageCache = new TtlCache<ProviderLanguageSupport>(4);

  private getEnv() {
    const key = process.env.AZURE_TRANSLATOR_KEY?.trim() || undefined;
    const region = process.env.AZURE_TRANSLATOR_REGION?.trim() || undefined;
    const endpoint = (
      process.env.AZURE_TRANSLATOR_ENDPOINT?.trim() ||
      "https://api.cognitive.microsofttranslator.com"
    ).replace(/\/+$/, "");
    const experimentalTargets = parseCsvSet(process.env.AZURE_TRANSLATOR_EXPERIMENTAL_TARGETS);
    return { key, region, endpoint, experimentalTargets };
  }

  public isConfigured(): boolean {
    return Boolean(this.getEnv().key);
  }

  public getConfigurationSummary(): ProviderConfigurationSummary {
    const configured = this.isConfigured();
    return {
      id: this.id,
      name: this.name,
      configured,
      requiredEnvVars: ["AZURE_TRANSLATOR_KEY"],
      optionalEnvVars: [
        "AZURE_TRANSLATOR_REGION",
        "AZURE_TRANSLATOR_ENDPOINT",
        "AZURE_TRANSLATOR_EXPERIMENTAL_TARGETS",
      ],
      statusMessage: configured
        ? "Configured (Azure AI Translator REST v3.0)."
        : "Not configured. Set AZURE_TRANSLATOR_KEY (and AZURE_TRANSLATOR_REGION for regional resources) on the server.",
    };
  }

  public async listSupportedLanguages(forceRefresh = false): Promise<ProviderLanguageSupport> {
    if (!this.isConfigured()) {
      throw new ProviderError({
        providerId: this.id,
        message: "Microsoft Azure AI Translator is not configured on the server.",
        statusCode: 503,
        retryable: false,
      });
    }

    const cacheKey = "langs:v3";
    if (!forceRefresh) {
      const cached = this.languageCache.get(cacheKey);
      if (cached) return { ...cached, cached: true };
    }

    const env = this.getEnv();
    const tuning = getEngineTuningConfig();

    const support = await withRetry(
      async () => {
        const res = await fetch(`${env.endpoint}/languages?api-version=3.0&scope=translation`, {
          method: "GET",
          signal: AbortSignal.timeout(tuning.requestTimeoutMs),
        });
        if (!res.ok) {
          const rawBody = await res.text().catch(() => "");
          throw new ProviderError({
            providerId: this.id,
            statusCode: res.status,
            retryable: isRetryableStatus(res.status),
            retryAfterMs: parseRetryAfterMs(res.headers.get("retry-after")),
            message: redactSecrets(
              `Azure Translator language list request failed (${res.status}): ${rawBody.slice(0, 240)}`,
              [env.key]
            ),
          });
        }

        const payload = (await res.json()) as {
          translation?: Record<string, { name?: string; nativeName?: string; dir?: string }>;
        };
        const entries = Object.entries(payload.translation ?? {});
        const languages: ProviderSupportedLanguage[] = entries.map(([code, meta]) => {
          const isExperimental = env.experimentalTargets.has(code.toLowerCase());
          return {
            code,
            name: meta.name ?? code,
            classification: isExperimental ? "EXPERIMENTAL" : "OFFICIAL",
            supportsSource: true,
            supportsTarget: true,
            note: isExperimental
              ? "Marked EXPERIMENTAL via AZURE_TRANSLATOR_EXPERIMENTAL_TARGETS."
              : undefined,
          };
        });

        return {
          providerId: this.id,
          providerName: this.name,
          retrievedAt: new Date().toISOString(),
          cached: false,
          languages,
          sourceLanguageCount: languages.length,
          targetLanguageCount: languages.length,
          officialCount: languages.filter((l) => l.classification === "OFFICIAL").length,
          experimentalCount: languages.filter((l) => l.classification === "EXPERIMENTAL").length,
          note: "Retrieved dynamically via Azure AI Translator v3.0 /languages endpoint.",
        } satisfies ProviderLanguageSupport;
      },
      { maxRetries: tuning.maxRetries, baseDelayMs: tuning.retryBaseMs }
    );

    this.languageCache.set(cacheKey, support, tuning.languageCacheTtlMs);
    return support;
  }

  public async checkLanguagePair(sourceCode: string, targetCode: string): Promise<PairSupportResult> {
    const support = await this.listSupportedLanguages();
    const allCodes = support.languages.map((l) => l.code);
    const resolvedSource = resolveProviderCodeMatch(sourceCode, allCodes);
    const resolvedTarget = resolveProviderCodeMatch(targetCode, allCodes);

    if (!resolvedSource) {
      return {
        providerId: this.id,
        sourceCode,
        targetCode,
        supported: false,
        resolvedSourceCode: null,
        resolvedTargetCode: resolvedTarget,
        classification: "UNAVAILABLE",
        reason: `Source language "${sourceCode}" is not supported by ${this.name}.`,
      };
    }

    const tgtMeta = resolvedTarget
      ? support.languages.find((l) => l.code === resolvedTarget)
      : undefined;

    if (!tgtMeta) {
      return {
        providerId: this.id,
        sourceCode,
        targetCode,
        supported: false,
        resolvedSourceCode: resolvedSource,
        resolvedTargetCode: null,
        classification: "UNAVAILABLE",
        reason: `Target language "${targetCode}" is not supported by ${this.name}.`,
      };
    }

    if (resolvedSource.toLowerCase() === resolvedTarget!.toLowerCase()) {
      return {
        providerId: this.id,
        sourceCode,
        targetCode,
        supported: false,
        resolvedSourceCode: resolvedSource,
        resolvedTargetCode: resolvedTarget,
        classification: tgtMeta.classification,
        reason: "Source and target languages resolve to the same provider code.",
      };
    }

    return {
      providerId: this.id,
      sourceCode,
      targetCode,
      supported: true,
      resolvedSourceCode: resolvedSource,
      resolvedTargetCode: resolvedTarget,
      classification: tgtMeta.classification,
    };
  }

  public async translateBatch(request: BatchTranslateRequest): Promise<BatchTranslateItemResult[]> {
    if (!this.isConfigured()) {
      throw new ProviderError({
        providerId: this.id,
        message: "Microsoft Azure AI Translator is not configured on the server.",
        statusCode: 503,
        retryable: false,
      });
    }
    if (request.texts.length === 0) return [];
    if (request.texts.length > this.maxBatchSize) {
      throw new ProviderError({
        providerId: this.id,
        message: `Batch size ${request.texts.length} exceeds ${this.name} limit (${this.maxBatchSize}).`,
        statusCode: 400,
        retryable: false,
      });
    }

    const env = this.getEnv();
    const tuning = getEngineTuningConfig();

    return withRetry(
      async () => {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "Ocp-Apim-Subscription-Key": env.key!,
        };
        if (env.region) {
          headers["Ocp-Apim-Subscription-Region"] = env.region;
        }
        const url = `${env.endpoint}/translate?api-version=3.0&from=${encodeURIComponent(request.sourceLanguage)}&to=${encodeURIComponent(request.targetLanguage)}`;
        const res = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify(request.texts.map((Text) => ({ Text }))),
          signal: AbortSignal.timeout(tuning.requestTimeoutMs),
        });

        if (!res.ok) {
          const rawBody = await res.text().catch(() => "");
          throw new ProviderError({
            providerId: this.id,
            statusCode: res.status,
            retryable: isRetryableStatus(res.status),
            retryAfterMs: parseRetryAfterMs(res.headers.get("retry-after")),
            message: redactSecrets(
              `Azure Translator error (${res.status}) for ${request.sourceLanguage}->${request.targetLanguage}: ${rawBody.slice(0, 240)}`,
              [env.key]
            ),
          });
        }

        const payload = (await res.json()) as Array<{
          translations?: Array<{ text: string; to: string }>;
          detectedLanguage?: { language?: string };
        }>;

        if (payload.length !== request.texts.length) {
          throw new ProviderError({
            providerId: this.id,
            message: `Azure Translator returned ${payload.length} items for ${request.texts.length} inputs.`,
            retryable: false,
          });
        }

        return payload.map((item, idx) => ({
          index: idx,
          sourceText: request.texts[idx],
          translatedText: item.translations?.[0]?.text ?? "",
          detectedSourceLanguage: item.detectedLanguage?.language,
        }));
      },
      { maxRetries: tuning.maxRetries, baseDelayMs: tuning.retryBaseMs }
    );
  }
}
