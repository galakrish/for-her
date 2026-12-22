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

export class GoogleCloudTranslationProvider implements TranslationProvider {
  public readonly id = "google-cloud";
  public readonly name = "Google Cloud Translation";
  public readonly maxBatchSize = 100;

  private readonly languageCache = new TtlCache<ProviderLanguageSupport>(4);

  private getEnv() {
    const version = (process.env.GOOGLE_CLOUD_TRANSLATE_VERSION ?? "v2").toLowerCase() === "v3"
      ? "v3"
      : "v2";
    const apiKey = process.env.GOOGLE_CLOUD_TRANSLATE_API_KEY?.trim() || undefined;
    const projectId = process.env.GOOGLE_CLOUD_PROJECT_ID?.trim() || undefined;
    const location = process.env.GOOGLE_CLOUD_LOCATION?.trim() || "global";
    const accessToken = process.env.GOOGLE_CLOUD_ACCESS_TOKEN?.trim() || undefined;
    const experimentalTargets = parseCsvSet(process.env.GOOGLE_CLOUD_EXPERIMENTAL_TARGETS);
    return { version, apiKey, projectId, location, accessToken, experimentalTargets };
  }

  public isConfigured(): boolean {
    const env = this.getEnv();
    if (env.version === "v3") {
      return Boolean(env.projectId && env.accessToken);
    }
    return Boolean(env.apiKey);
  }

  public getConfigurationSummary(): ProviderConfigurationSummary {
    const env = this.getEnv();
    const configured = this.isConfigured();
    return {
      id: this.id,
      name: this.name,
      configured,
      requiredEnvVars:
        env.version === "v3"
          ? ["GOOGLE_CLOUD_PROJECT_ID", "GOOGLE_CLOUD_ACCESS_TOKEN"]
          : ["GOOGLE_CLOUD_TRANSLATE_API_KEY"],
      optionalEnvVars: [
        "GOOGLE_CLOUD_TRANSLATE_VERSION",
        "GOOGLE_CLOUD_LOCATION",
        "GOOGLE_CLOUD_EXPERIMENTAL_TARGETS",
      ],
      statusMessage: configured
        ? `Configured (Google Cloud Translation ${env.version}).`
        : env.version === "v3"
          ? "Not configured. Set GOOGLE_CLOUD_PROJECT_ID and GOOGLE_CLOUD_ACCESS_TOKEN on the server."
          : "Not configured. Set GOOGLE_CLOUD_TRANSLATE_API_KEY on the server.",
    };
  }

  public async listSupportedLanguages(forceRefresh = false): Promise<ProviderLanguageSupport> {
    if (!this.isConfigured()) {
      throw new ProviderError({
        providerId: this.id,
        message: "Google Cloud Translation is not configured on the server.",
        statusCode: 503,
        retryable: false,
      });
    }

    const cacheKey = `langs:${this.getEnv().version}`;
    if (!forceRefresh) {
      const cached = this.languageCache.get(cacheKey);
      if (cached) {
        return { ...cached, cached: true };
      }
    }

    const env = this.getEnv();
    const tuning = getEngineTuningConfig();

    const support = await withRetry(
      async () => {
        let url: string;
        const headers: Record<string, string> = {};

        if (env.version === "v3") {
          url = `https://translation.googleapis.com/v3/projects/${encodeURIComponent(env.projectId!)}/locations/${encodeURIComponent(env.location)}/supportedLanguages?displayLanguageCode=en`;
          headers.Authorization = `Bearer ${env.accessToken!}`;
        } else {
          url = `https://translation.googleapis.com/language/translate/v2/languages?target=en&key=${encodeURIComponent(env.apiKey!)}`;
        }

        const res = await fetch(url, {
          method: "GET",
          headers,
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
              `Google Cloud Translation language list request failed (${res.status}): ${rawBody.slice(0, 240)}`,
              [env.apiKey, env.accessToken]
            ),
          });
        }

        const payload = (await res.json()) as {
          languages?: Array<{
            languageCode: string;
            displayName?: string;
            supportSource?: boolean;
            supportTarget?: boolean;
          }>;
          data?: {
            languages?: Array<{
              language: string;
              name?: string;
            }>;
          };
        };

        const rawList =
          env.version === "v3"
            ? (payload.languages ?? []).map((l) => ({
                code: l.languageCode,
                name: l.displayName ?? l.languageCode,
                supportsSource: l.supportSource ?? null,
                supportsTarget: l.supportTarget ?? true,
              }))
            : (payload.data?.languages ?? []).map((l) => ({
                code: l.language,
                name: l.name ?? l.language,
                supportsSource: null as boolean | null,
                supportsTarget: true,
              }));

        const languages: ProviderSupportedLanguage[] = rawList.map((item) => {
          const isExperimental = env.experimentalTargets.has(item.code.toLowerCase());
          return {
            code: item.code,
            name: item.name,
            classification: isExperimental ? "EXPERIMENTAL" : "OFFICIAL",
            supportsSource: item.supportsSource,
            supportsTarget: item.supportsTarget,
            note: isExperimental
              ? "Marked EXPERIMENTAL via GOOGLE_CLOUD_EXPERIMENTAL_TARGETS."
              : undefined,
          };
        });

        const officialCount = languages.filter((l) => l.classification === "OFFICIAL").length;
        const experimentalCount = languages.filter((l) => l.classification === "EXPERIMENTAL").length;
        const sourceLanguageCount = languages.filter((l) => l.supportsSource !== false).length;
        const targetLanguageCount = languages.filter((l) => l.supportsTarget).length;

        return {
          providerId: this.id,
          providerName: this.name,
          retrievedAt: new Date().toISOString(),
          cached: false,
          languages,
          sourceLanguageCount,
          targetLanguageCount,
          officialCount,
          experimentalCount,
          note:
            env.version === "v3"
              ? "Retrieved dynamically via Google Cloud Translation v3 supportedLanguages (with per-language source/target flags)."
              : "Retrieved dynamically via Google Cloud Translation v2 languages endpoint.",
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

    const srcMeta = resolvedSource
      ? support.languages.find((l) => l.code === resolvedSource)
      : undefined;
    const tgtMeta = resolvedTarget
      ? support.languages.find((l) => l.code === resolvedTarget)
      : undefined;

    if (!srcMeta || srcMeta.supportsSource === false) {
      return {
        providerId: this.id,
        sourceCode,
        targetCode,
        supported: false,
        resolvedSourceCode: resolvedSource,
        resolvedTargetCode: resolvedTarget,
        classification: "UNAVAILABLE",
        reason: `Source language "${sourceCode}" is not supported by ${this.name}.`,
      };
    }

    if (!tgtMeta || !tgtMeta.supportsTarget) {
      return {
        providerId: this.id,
        sourceCode,
        targetCode,
        supported: false,
        resolvedSourceCode: resolvedSource,
        resolvedTargetCode: resolvedTarget,
        classification: "UNAVAILABLE",
        reason: `Target language "${targetCode}" is not supported by ${this.name}.`,
      };
    }

    if (resolvedSource!.toLowerCase() === resolvedTarget!.toLowerCase()) {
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
        message: "Google Cloud Translation is not configured on the server.",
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
        let url: string;
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        let body: string;

        if (env.version === "v3") {
          url = `https://translation.googleapis.com/v3/projects/${encodeURIComponent(env.projectId!)}/locations/${encodeURIComponent(env.location)}:translateText`;
          headers.Authorization = `Bearer ${env.accessToken!}`;
          body = JSON.stringify({
            contents: request.texts,
            sourceLanguageCode: request.sourceLanguage,
            targetLanguageCode: request.targetLanguage,
            mimeType: "text/plain",
          });
        } else {
          url = `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(env.apiKey!)}`;
          body = JSON.stringify({
            q: request.texts,
            source: request.sourceLanguage,
            target: request.targetLanguage,
            format: "text",
          });
        }

        const res = await fetch(url, {
          method: "POST",
          headers,
          body,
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
              `Google Cloud Translation error (${res.status}) for ${request.sourceLanguage}->${request.targetLanguage}: ${rawBody.slice(0, 240)}`,
              [env.apiKey, env.accessToken]
            ),
          });
        }

        const payload = (await res.json()) as {
          translations?: Array<{
            translatedText: string;
            detectedLanguageCode?: string;
            model?: string;
          }>;
          data?: {
            translations?: Array<{
              translatedText: string;
              detectedSourceLanguage?: string;
              model?: string;
            }>;
          };
        };

        const list =
          env.version === "v3"
            ? payload.translations ?? []
            : payload.data?.translations ?? [];

        if (list.length !== request.texts.length) {
          throw new ProviderError({
            providerId: this.id,
            message: `Google Cloud Translation returned ${list.length} items for ${request.texts.length} inputs.`,
            retryable: false,
          });
        }

        return list.map((item, idx) => ({
          index: idx,
          sourceText: request.texts[idx],
          translatedText: item.translatedText,
          detectedSourceLanguage:
            "detectedLanguageCode" in item
              ? item.detectedLanguageCode
              : "detectedSourceLanguage" in item
                ? item.detectedSourceLanguage
                : undefined,
          rawModel: item.model,
        }));
      },
      { maxRetries: tuning.maxRetries, baseDelayMs: tuning.retryBaseMs }
    );
  }
}
