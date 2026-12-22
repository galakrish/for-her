import crypto from "node:crypto";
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

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function signAwsV4Headers(params: {
  method: string;
  host: string;
  region: string;
  service: string;
  target: string;
  body: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}): Record<string, string> {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const contentType = "application/x-amz-json-1.1";

  const canonicalHeadersList: Array<[string, string]> = [
    ["content-type", contentType],
    ["host", params.host],
    ["x-amz-date", amzDate],
    ["x-amz-target", params.target],
  ];
  if (params.sessionToken) {
    canonicalHeadersList.push(["x-amz-security-token", params.sessionToken]);
  }
  canonicalHeadersList.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = canonicalHeadersList.map(([k, v]) => `${k}:${v}\n`).join("");
  const signedHeaders = canonicalHeadersList.map(([k]) => k).join(";");
  const payloadHash = sha256Hex(params.body);

  const canonicalRequest = [
    params.method,
    "/",
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${params.region}/${params.service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.region);
  const kService = hmacSha256(kRegion, params.service);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex");

  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "X-Amz-Date": amzDate,
    "X-Amz-Target": params.target,
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
  if (params.sessionToken) {
    headers["X-Amz-Security-Token"] = params.sessionToken;
  }
  return headers;
}

export class AwsTranslateProvider implements TranslationProvider {
  public readonly id = "aws-translate";
  public readonly name = "AWS Translate";
  public readonly maxBatchSize = 1; // Synchronous TranslateText handles one text per RPC call

  private readonly languageCache = new TtlCache<ProviderLanguageSupport>(4);

  private getEnv() {
    const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim() || undefined;
    const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim() || undefined;
    const sessionToken = process.env.AWS_SESSION_TOKEN?.trim() || undefined;
    const region = process.env.AWS_REGION?.trim() || "us-east-1";
    const experimentalTargets = parseCsvSet(process.env.AWS_TRANSLATE_EXPERIMENTAL_TARGETS);
    return { accessKeyId, secretAccessKey, sessionToken, region, experimentalTargets };
  }

  public isConfigured(): boolean {
    const env = this.getEnv();
    return Boolean(env.accessKeyId && env.secretAccessKey && env.region);
  }

  public getConfigurationSummary(): ProviderConfigurationSummary {
    const configured = this.isConfigured();
    return {
      id: this.id,
      name: this.name,
      configured,
      requiredEnvVars: ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"],
      optionalEnvVars: ["AWS_REGION", "AWS_SESSION_TOKEN", "AWS_TRANSLATE_EXPERIMENTAL_TARGETS"],
      statusMessage: configured
        ? `Configured (AWS Translate SigV4 in ${this.getEnv().region}).`
        : "Not configured. Set AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_REGION on the server.",
    };
  }

  private async rpcCall<T>(target: string, bodyObj: Record<string, unknown>): Promise<T> {
    const env = this.getEnv();
    const tuning = getEngineTuningConfig();
    const host = `translate.${env.region}.amazonaws.com`;
    const body = JSON.stringify(bodyObj);

    return withRetry(
      async () => {
        const headers = signAwsV4Headers({
          method: "POST",
          host,
          region: env.region,
          service: "translate",
          target,
          body,
          accessKeyId: env.accessKeyId!,
          secretAccessKey: env.secretAccessKey!,
          sessionToken: env.sessionToken,
        });

        const res = await fetch(`https://${host}/`, {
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
              `AWS Translate RPC failed (${res.status}): ${rawBody.slice(0, 240)}`,
              [env.accessKeyId, env.secretAccessKey, env.sessionToken]
            ),
          });
        }

        return (await res.json()) as T;
      },
      { maxRetries: tuning.maxRetries, baseDelayMs: tuning.retryBaseMs }
    );
  }

  public async listSupportedLanguages(forceRefresh = false): Promise<ProviderLanguageSupport> {
    if (!this.isConfigured()) {
      throw new ProviderError({
        providerId: this.id,
        message: "AWS Translate is not configured on the server.",
        statusCode: 503,
        retryable: false,
      });
    }

    const cacheKey = `langs:${this.getEnv().region}`;
    if (!forceRefresh) {
      const cached = this.languageCache.get(cacheKey);
      if (cached) return { ...cached, cached: true };
    }

    const env = this.getEnv();
    const tuning = getEngineTuningConfig();
    const collected: ProviderSupportedLanguage[] = [];
    let nextToken: string | undefined;

    do {
      const res = await this.rpcCall<{
        Languages?: Array<{ LanguageCode: string; LanguageName: string }>;
        NextToken?: string;
      }>("AWSShineFrontendService_20170701.ListLanguages", {
        DisplayLanguageCode: "en",
        MaxResults: 500,
        ...(nextToken ? { NextToken: nextToken } : {}),
      });

      for (const lang of res.Languages ?? []) {
        const isExperimental = env.experimentalTargets.has(lang.LanguageCode.toLowerCase());
        collected.push({
          code: lang.LanguageCode,
          name: lang.LanguageName,
          classification: isExperimental ? "EXPERIMENTAL" : "OFFICIAL",
          supportsSource: true,
          supportsTarget: true,
          note: isExperimental
            ? "Marked EXPERIMENTAL via AWS_TRANSLATE_EXPERIMENTAL_TARGETS."
            : undefined,
        });
      }
      nextToken = res.NextToken;
    } while (nextToken);

    const support: ProviderLanguageSupport = {
      providerId: this.id,
      providerName: this.name,
      retrievedAt: new Date().toISOString(),
      cached: false,
      languages: collected,
      sourceLanguageCount: collected.length,
      targetLanguageCount: collected.length,
      officialCount: collected.filter((l) => l.classification === "OFFICIAL").length,
      experimentalCount: collected.filter((l) => l.classification === "EXPERIMENTAL").length,
      note: "Retrieved dynamically via AWS Translate ListLanguages (SigV4).",
    };

    this.languageCache.set(cacheKey, support, tuning.languageCacheTtlMs);
    return support;
  }

  public async checkLanguagePair(sourceCode: string, targetCode: string): Promise<PairSupportResult> {
    const support = await this.listSupportedLanguages();
    const allCodes = support.languages.map((l) => l.code);
    const resolvedSource = resolveProviderCodeMatch(sourceCode, allCodes);
    const resolvedTarget = resolveProviderCodeMatch(targetCode, allCodes);

    const tgtMeta = resolvedTarget
      ? support.languages.find((l) => l.code === resolvedTarget)
      : undefined;

    if (!resolvedSource || !tgtMeta) {
      return {
        providerId: this.id,
        sourceCode,
        targetCode,
        supported: false,
        resolvedSourceCode: resolvedSource,
        resolvedTargetCode: resolvedTarget,
        classification: "UNAVAILABLE",
        reason: !resolvedSource
          ? `Source language "${sourceCode}" is not supported by ${this.name}.`
          : `Target language "${targetCode}" is not supported by ${this.name}.`,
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
        message: "AWS Translate is not configured on the server.",
        statusCode: 503,
        retryable: false,
      });
    }
    const results: BatchTranslateItemResult[] = [];
    for (let i = 0; i < request.texts.length; i++) {
      const res = await this.rpcCall<{
        TranslatedText: string;
        SourceLanguageCode?: string;
      }>("AWSShineFrontendService_20170701.TranslateText", {
        Text: request.texts[i],
        SourceLanguageCode: request.sourceLanguage,
        TargetLanguageCode: request.targetLanguage,
      });
      results.push({
        index: i,
        sourceText: request.texts[i],
        translatedText: res.TranslatedText,
        detectedSourceLanguage: res.SourceLanguageCode,
      });
    }
    return results;
  }
}
