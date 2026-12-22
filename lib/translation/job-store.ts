import crypto from "node:crypto";
import {
  DEFAULT_TRANSLATION_MODE,
  loadManualTranslations,
  matchProviderCodeToCatalogue,
  TRANSLATION_CLASSIFICATION_LABELS,
  type GlobalLanguageRecord,
  type ManualTranslationEntry,
  type TranslationClassification,
  type TranslationMode,
} from "../language";
import {
  buildTranslationCacheKey,
  getGlobalTranslationCache,
} from "./cache";
import { buildEnrichedCatalogueSnapshot } from "./coverage";
import {
  chunkArray,
  createConcurrencyLimiter,
  getEngineTuningConfig,
} from "./engine-utils";
import { getConfiguredProviders, listRegisteredProviders } from "./registry";
import type {
  PairSupportResult,
  TranslationJobRecord,
  TranslationJobRequest,
  TranslationProvider,
  TranslationResultItem,
} from "./types";

const MAX_JOBS_RETAINED = 100;

interface JobStoreGlobal {
  __mllTranslationJobs?: Map<string, TranslationJobRecord>;
}

function getJobMap(): Map<string, TranslationJobRecord> {
  const g = globalThis as typeof globalThis & JobStoreGlobal;
  if (!g.__mllTranslationJobs) {
    g.__mllTranslationJobs = new Map<string, TranslationJobRecord>();
  }
  return g.__mllTranslationJobs;
}

function evictOldJobs(map: Map<string, TranslationJobRecord>): void {
  while (map.size > MAX_JOBS_RETAINED) {
    const oldestKey = map.keys().next().value;
    if (!oldestKey) break;
    map.delete(oldestKey);
  }
}

export function getTranslationJob(jobId: string): TranslationJobRecord | undefined {
  return getJobMap().get(jobId);
}

export function listTranslationJobs(): Array<Omit<TranslationJobRecord, "results">> {
  return Array.from(getJobMap().values()).map(({ results: _ignored, ...summary }) => summary);
}

export function getTranslationJobSummary(
  jobId: string
): Omit<TranslationJobRecord, "results"> | undefined {
  const job = getTranslationJob(jobId);
  if (!job) return undefined;
  const { results: _ignored, ...summary } = job;
  return summary;
}

export function getTranslationJobResults(
  jobId: string,
  options?: {
    status?: string;
    classification?: string;
    query?: string;
    offset?: number;
    limit?: number;
  }
): {
  job: Omit<TranslationJobRecord, "results">;
  total: number;
  offset: number;
  limit: number;
  results: TranslationResultItem[];
} | undefined {
  const job = getTranslationJob(jobId);
  if (!job) return undefined;

  const statusF = options?.status?.toLowerCase().trim() ?? "";
  const classF = options?.classification?.toUpperCase().trim().replace(/\s+/g, "_") ?? "";
  const q = options?.query?.toLowerCase().trim() ?? "";

  const filtered = job.results.filter((item) => {
    if (statusF && item.status !== statusF) return false;
    if (classF && item.classification !== classF) return false;
    if (q) {
      const hay = [
        item.targetCode,
        item.languageName,
        item.nativeName ?? "",
        item.translatedText ?? "",
        item.providerName ?? "",
      ].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const offset = Math.max(0, options?.offset ?? 0);
  const limit = Math.min(500, Math.max(1, options?.limit ?? 100));
  const { results: _ignored, ...summary } = job;

  return {
    job: summary,
    total: filtered.length,
    offset,
    limit,
    results: filtered.slice(offset, offset + limit),
  };
}

interface CandidateTarget {
  targetCode: string;
  languageName: string;
  nativeName: string | null;
  inImportedCatalog: boolean;
  catalogId: string | null;
  classification: TranslationClassification;
  provider: TranslationProvider | null;
  pairCheck: PairSupportResult | null;
  manualEntry: ManualTranslationEntry | null;
}

function classificationAllowedByMode(
  classification: TranslationClassification,
  mode: TranslationMode
): boolean {
  switch (mode) {
    case "all_available":
      return (
        classification === "OFFICIAL" ||
        classification === "EXPERIMENTAL" ||
        classification === "COMMUNITY_VERIFIED" ||
        classification === "MANUAL"
      );
    case "official_only":
      return classification === "OFFICIAL";
    case "include_experimental":
      return classification === "OFFICIAL" || classification === "EXPERIMENTAL";
    case "manual_selection":
      return true;
  }
}

function findMatchingManualEntry(
  manualEntries: ManualTranslationEntry[],
  text: string,
  sourceLanguage: string,
  codeCandidates: string[]
): ManualTranslationEntry | null {
  const lowerCodes = new Set(codeCandidates.map((c) => c.toLowerCase()));
  const lowerSource = sourceLanguage.toLowerCase();
  const normalizedText = text.trim();

  const matches = manualEntries.filter(
    (entry) =>
      entry.sourceText.trim() === normalizedText &&
      entry.sourceLanguage.toLowerCase() === lowerSource &&
      lowerCodes.has(entry.targetCode.toLowerCase())
  );
  if (matches.length === 0) return null;
  return matches.find((m) => m.classification === "COMMUNITY_VERIFIED") ?? matches[0];
}

function resolveCatalogMetaForCode(
  code: string,
  catalogue: GlobalLanguageRecord[]
): { catalogId: string | null; languageName: string | null; nativeName: string | null; inImportedCatalog: boolean } {
  const hits = matchProviderCodeToCatalogue(code, catalogue);
  if (hits.length === 0) {
    return {
      catalogId: null,
      languageName: null,
      nativeName: null,
      inImportedCatalog: false,
    };
  }
  const first = hits[0];
  return {
    catalogId: first.id,
    languageName: first.officialName,
    nativeName: first.nativeName,
    inImportedCatalog: first.dataSource.importedInPart1,
  };
}

function updatePercent(job: TranslationJobRecord): void {
  job.progress.percentComplete =
    job.progress.totalTargets === 0
      ? 100
      : Math.round((job.progress.processedTargets / job.progress.totalTargets) * 100);
}

/**
 * Helper for translating multiple distinct phrases in one provider batch
 * while enforcing configured batchSize, caching, retries, and concurrency.
 */
export async function translateTextsWithBatching(params: {
  provider: TranslationProvider;
  sourceLanguage: string;
  targetLanguage: string;
  texts: string[];
  skipCache?: boolean;
}): Promise<Array<{ text: string; translatedText: string; cached: boolean }>> {
  const tuning = getEngineTuningConfig();
  const cache = getGlobalTranslationCache();
  const results: Array<{ text: string; translatedText: string; cached: boolean } | null> =
    new Array(params.texts.length).fill(null);
  const uncached: Array<{ index: number; text: string }> = [];

  for (let i = 0; i < params.texts.length; i++) {
    const text = params.texts[i];
    if (!params.skipCache) {
      const key = buildTranslationCacheKey({
        providerId: params.provider.id,
        sourceCode: params.sourceLanguage,
        targetCode: params.targetLanguage,
        text,
      });
      const hit = cache.get(key);
      if (hit) {
        results[i] = { text, translatedText: hit.translatedText, cached: true };
        continue;
      }
    }
    uncached.push({ index: i, text });
  }

  const effectiveBatchSize = Math.max(
    1,
    Math.min(tuning.batchSize, params.provider.maxBatchSize)
  );
  const batches = chunkArray(uncached, effectiveBatchSize);
  const limit = createConcurrencyLimiter(tuning.concurrencyLimit);

  await Promise.all(
    batches.map((batch) =>
      limit(async () => {
        const translated = await params.provider.translateBatch({
          texts: batch.map((b) => b.text),
          sourceLanguage: params.sourceLanguage,
          targetLanguage: params.targetLanguage,
        });
        for (let i = 0; i < batch.length; i++) {
          const item = batch[i];
          const res = translated[i];
          const cacheKey = buildTranslationCacheKey({
            providerId: params.provider.id,
            sourceCode: params.sourceLanguage,
            targetCode: params.targetLanguage,
            text: item.text,
          });
          cache.set(
            cacheKey,
            {
              translatedText: res.translatedText,
              providerId: params.provider.id,
              providerName: params.provider.name,
              sourceCode: params.sourceLanguage,
              targetCode: params.targetLanguage,
              cachedAt: new Date().toISOString(),
            },
            tuning.translationCacheTtlMs
          );
          results[item.index] = {
            text: item.text,
            translatedText: res.translatedText,
            cached: false,
          };
        }
      })
    )
  );

  return results as Array<{ text: string; translatedText: string; cached: boolean }>;
}

export function createAndStartTranslationJob(
  req: TranslationJobRequest,
  options?: { awaitCompletion?: boolean }
): { job: TranslationJobRecord; completionPromise: Promise<TranslationJobRecord> } {
  const mode = req.mode ?? DEFAULT_TRANSLATION_MODE;
  const sourceLanguage = req.sourceLanguage.trim() || "en";
  const jobId = `job_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();

  const registered = listRegisteredProviders();
  const configured = getConfiguredProviders(req.providerIds);
  const allowSet =
    req.providerIds && req.providerIds.length > 0 ? new Set(req.providerIds) : null;

  const job: TranslationJobRecord = {
    jobId,
    status: "queued",
    request: {
      text: req.text,
      sourceLanguage,
      mode,
      requestedTargetLanguages: req.targetLanguages ?? null,
      requestedProviderIds: req.providerIds ?? null,
      skipCache: req.skipCache ?? false,
    },
    providersConsulted: registered
      .filter((p) => !allowSet || allowSet.has(p.id))
      .map((p) => ({
        providerId: p.id,
        providerName: p.name,
        configured: p.isConfigured(),
        supportedTargetCount: null,
        error: null,
      })),
    progress: {
      totalTargets: 0,
      processedTargets: 0,
      succeededTargets: 0,
      unavailableTargets: 0,
      failedTargets: 0,
      skippedTargets: 0,
      cacheHits: 0,
      providerOnlyTargetsIncluded: 0,
      percentComplete: 0,
    },
    createdAt,
    startedAt: null,
    completedAt: null,
    elapsedMs: null,
    message: "Job queued.",
    claimsAllLanguagesInExistence: false,
    errors: [],
    results: [],
  };

  const map = getJobMap();
  map.set(jobId, job);
  evictOldJobs(map);

  const completionPromise = runTranslationJob(job, configured);
  if (!options?.awaitCompletion) {
    // Detach safely without risking unhandled promise rejections
    completionPromise.catch(() => undefined);
  }
  return { job, completionPromise };
}

async function runTranslationJob(
  job: TranslationJobRecord,
  activeProviders: TranslationProvider[]
): Promise<TranslationJobRecord> {
  const startedMs = Date.now();
  job.status = "running";
  job.startedAt = new Date(startedMs).toISOString();

  try {
    const manualEntries = loadManualTranslations();
    const snapshot = await buildEnrichedCatalogueSnapshot({
      sourceLanguage: job.request.sourceLanguage,
      providerIds: job.request.requestedProviderIds ?? undefined,
    });

    // Update consulted provider metadata
    for (const pInfo of job.providersConsulted) {
      const snapProvider = snapshot.providers.find((p) => p.id === pInfo.providerId);
      if (snapProvider) {
        pInfo.supportedTargetCount = snapProvider.targetLanguageCount;
        pInfo.error = snapProvider.error;
      }
    }

    const candidates: CandidateTarget[] = [];
    const seenTargetKeys = new Set<string>();

    if (job.request.mode === "manual_selection") {
      const requestedTargets = job.request.requestedTargetLanguages ?? [];
      for (const targetCode of requestedTargets) {
        const key = targetCode.toLowerCase();
        if (seenTargetKeys.has(key)) continue;
        seenTargetKeys.add(key);

        const catalogMeta = resolveCatalogMetaForCode(targetCode, snapshot.languages);
        const manualEntry = findMatchingManualEntry(
          manualEntries,
          job.request.text,
          job.request.sourceLanguage,
          [targetCode]
        );

        let bestProvider: TranslationProvider | null = null;
        let bestPair: PairSupportResult | null = null;

        for (const provider of activeProviders) {
          try {
            const pair = await provider.checkLanguagePair(
              job.request.sourceLanguage,
              targetCode
            );
            if (pair.supported) {
              bestProvider = provider;
              bestPair = pair;
              break;
            }
            if (!bestPair) bestPair = pair;
          } catch (err) {
            job.errors.push({
              targetCode,
              providerId: provider.id,
              message: err instanceof Error ? err.message : String(err),
            });
          }
        }

        const classification: TranslationClassification =
          bestPair?.supported
            ? bestPair.classification
            : manualEntry
              ? manualEntry.classification
              : "UNAVAILABLE";

        candidates.push({
          targetCode: bestPair?.resolvedTargetCode ?? targetCode,
          languageName: catalogMeta.languageName ?? targetCode,
          nativeName: catalogMeta.nativeName,
          inImportedCatalog: catalogMeta.inImportedCatalog,
          catalogId: catalogMeta.catalogId,
          classification,
          provider: bestPair?.supported ? bestProvider : null,
          pairCheck: bestPair,
          manualEntry: bestPair?.supported ? null : manualEntry,
        });
      }
    } else {
      // Dynamic discovery across ALL configured providers (NOT capped at 183!)
      for (const support of snapshot.providerSupports) {
        const provider = activeProviders.find((p) => p.id === support.providerId);
        if (!provider) continue;

        for (const pLang of support.languages) {
          const dedupeKey = pLang.code.toLowerCase();
          if (seenTargetKeys.has(dedupeKey)) continue;
          if (!classificationAllowedByMode(pLang.classification, job.request.mode)) continue;

          const pair = await provider.checkLanguagePair(
            job.request.sourceLanguage,
            pLang.code
          );

          const catalogMeta = resolveCatalogMetaForCode(pLang.code, snapshot.languages);
          seenTargetKeys.add(dedupeKey);

          if (!catalogMeta.inImportedCatalog) {
            job.progress.providerOnlyTargetsIncluded++;
          }

          candidates.push({
            targetCode: pair.resolvedTargetCode ?? pLang.code,
            languageName: catalogMeta.languageName ?? pLang.name,
            nativeName: catalogMeta.nativeName,
            inImportedCatalog: catalogMeta.inImportedCatalog,
            catalogId: catalogMeta.catalogId,
            classification: pair.supported ? pair.classification : pLang.classification,
            provider,
            pairCheck: pair,
            manualEntry: null,
          });
        }
      }

      // Include matching curated MANUAL / COMMUNITY VERIFIED entries in "all_available" mode
      if (job.request.mode === "all_available") {
        const coveredCatalogIds = new Set<string>();
        for (const c of candidates) {
          if (c.catalogId) coveredCatalogIds.add(c.catalogId);
        }

        for (const entry of manualEntries) {
          if (
            entry.sourceText.trim().toLowerCase() !== job.request.text.trim().toLowerCase() ||
            entry.sourceLanguage.toLowerCase() !== job.request.sourceLanguage.toLowerCase()
          ) {
            continue;
          }
          const key = entry.catalogId ? `cat:${entry.catalogId}` : entry.targetCode.toLowerCase();
          if (seenTargetKeys.has(key) || seenTargetKeys.has(entry.targetCode.toLowerCase())) {
            continue;
          }
          seenTargetKeys.add(key);

          const catalogMeta = resolveCatalogMetaForCode(
            entry.targetCode,
            snapshot.languages
          );
          const resolvedCatalogId = entry.catalogId ?? catalogMeta.catalogId;
          if (resolvedCatalogId) coveredCatalogIds.add(resolvedCatalogId);

          candidates.push({
            targetCode: entry.targetCode,
            languageName: entry.languageName || catalogMeta.languageName || entry.targetCode,
            nativeName: catalogMeta.nativeName,
            inImportedCatalog: catalogMeta.inImportedCatalog,
            catalogId: resolvedCatalogId,
            classification: entry.classification,
            provider: null,
            pairCheck: null,
            manualEntry: entry,
          });
        }

        // Also include remaining catalogue languages as UNAVAILABLE when at least one
        // verified entry matched this phrase, so the user gets an honest 216-language audit!
        if (candidates.some((c) => Boolean(c.manualEntry))) {
          for (const lang of snapshot.languages) {
            if (coveredCatalogIds.has(lang.id)) continue;
            const code =
              lang.isoIdentifiers.iso639_1 ??
              lang.geoLanguageCode ??
              lang.isoIdentifiers.iso639_2 ??
              lang.id;
            candidates.push({
              targetCode: code,
              languageName: lang.officialName,
              nativeName: lang.nativeName,
              inImportedCatalog: lang.dataSource.importedInPart1,
              catalogId: lang.id,
              classification: "UNAVAILABLE",
              provider: null,
              pairCheck: {
                providerId: "catalogue-audit",
                sourceCode: job.request.sourceLanguage,
                targetCode: code,
                supported: false,
                resolvedSourceCode: null,
                resolvedTargetCode: null,
                classification: "UNAVAILABLE",
                reason:
                  "No verified translation available in configured providers or curated reference sources.",
              },
              manualEntry: null,
            });
          }
        }
      }
    }

    // If no providers are configured and no manual targets matched, report honestly without fake translations
    if (activeProviders.length === 0 && candidates.every((c) => !c.manualEntry)) {
      const hasAnyRequested = candidates.length > 0;
      if (hasAnyRequested) {
        job.progress.totalTargets = candidates.length;
        for (const c of candidates) {
          const checkedAt = new Date().toISOString();
          job.results.push({
            targetCode: c.targetCode,
            languageName: c.languageName,
            nativeName: c.nativeName,
            inImportedCatalog: c.inImportedCatalog,
            catalogId: c.catalogId,
            classification: "UNAVAILABLE",
            displayClassification: TRANSLATION_CLASSIFICATION_LABELS.UNAVAILABLE,
            providerId: null,
            providerName: null,
            sourceCode: job.request.sourceLanguage,
            translatedText: null,
            cached: false,
            pairSupported: false,
            status: "unavailable",
            error:
              "No translation provider is configured on the server; no fake translation was generated.",
            checkedAt,
          });
          job.progress.processedTargets++;
          job.progress.unavailableTargets++;
        }
      }
      job.status = "no_providers_configured";
      job.message =
        "No translation provider credentials are configured on the server (set GOOGLE_CLOUD_TRANSLATE_API_KEY, AZURE_TRANSLATOR_KEY, or AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY in .env.local). Zero fake translations were generated.";
      updatePercent(job);
      return job;
    }

    const tuning = getEngineTuningConfig();
    const limit = createConcurrencyLimiter(tuning.concurrencyLimit);
    job.progress.totalTargets = candidates.length;

    await Promise.all(
      candidates.map((candidate) =>
        limit(async () => {
          const checkedAt = new Date().toISOString();

          // Curated manual / community-verified entry
          if (candidate.manualEntry) {
            job.results.push({
              targetCode: candidate.targetCode,
              languageName: candidate.languageName,
              nativeName: candidate.nativeName,
              inImportedCatalog: candidate.inImportedCatalog,
              catalogId: candidate.catalogId,
              classification: candidate.manualEntry.classification,
              displayClassification:
                TRANSLATION_CLASSIFICATION_LABELS[candidate.manualEntry.classification],
              providerId: "curated-registry",
              providerName:
                candidate.manualEntry.contributor ?? "Curated Manual/Community Registry",
              sourceCode: job.request.sourceLanguage,
              translatedText: candidate.manualEntry.translatedText,
              cached: false,
              pairSupported: true,
              status: "succeeded",
              error: null,
              sourceCitation: candidate.manualEntry.sourceCitation,
              checkedAt,
            });
            job.progress.succeededTargets++;
            job.progress.processedTargets++;
            updatePercent(job);
            return;
          }

          // No provider supports this pair
          if (!candidate.provider || !candidate.pairCheck?.supported) {
            const isSameLanguage =
              candidate.pairCheck?.reason?.includes("same provider code") ?? false;
            job.results.push({
              targetCode: candidate.targetCode,
              languageName: candidate.languageName,
              nativeName: candidate.nativeName,
              inImportedCatalog: candidate.inImportedCatalog,
              catalogId: candidate.catalogId,
              classification: isSameLanguage ? candidate.classification : "UNAVAILABLE",
              displayClassification:
                TRANSLATION_CLASSIFICATION_LABELS[
                  isSameLanguage ? candidate.classification : "UNAVAILABLE"
                ],
              providerId: candidate.provider?.id ?? null,
              providerName: candidate.provider?.name ?? null,
              sourceCode: job.request.sourceLanguage,
              translatedText: null,
              cached: false,
              pairSupported: false,
              status: isSameLanguage ? "skipped" : "unavailable",
              error:
                candidate.pairCheck?.reason ??
                "No configured provider supports this source-target language pair.",
              checkedAt,
            });
            if (isSameLanguage) job.progress.skippedTargets++;
            else job.progress.unavailableTargets++;
            job.progress.processedTargets++;
            updatePercent(job);
            return;
          }

          const resolvedSource =
            candidate.pairCheck.resolvedSourceCode ?? job.request.sourceLanguage;
          const resolvedTarget =
            candidate.pairCheck.resolvedTargetCode ?? candidate.targetCode;

          try {
            const [res] = await translateTextsWithBatching({
              provider: candidate.provider,
              sourceLanguage: resolvedSource,
              targetLanguage: resolvedTarget,
              texts: [job.request.text],
              skipCache: job.request.skipCache,
            });

            if (res.cached) job.progress.cacheHits++;
            job.results.push({
              targetCode: resolvedTarget,
              languageName: candidate.languageName,
              nativeName: candidate.nativeName,
              inImportedCatalog: candidate.inImportedCatalog,
              catalogId: candidate.catalogId,
              classification: candidate.classification,
              displayClassification:
                TRANSLATION_CLASSIFICATION_LABELS[candidate.classification],
              providerId: candidate.provider.id,
              providerName: candidate.provider.name,
              sourceCode: resolvedSource,
              translatedText: res.translatedText,
              cached: res.cached,
              pairSupported: true,
              status: "succeeded",
              error: null,
              checkedAt,
            });
            job.progress.succeededTargets++;
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            job.errors.push({
              targetCode: resolvedTarget,
              providerId: candidate.provider.id,
              message,
            });
            job.results.push({
              targetCode: resolvedTarget,
              languageName: candidate.languageName,
              nativeName: candidate.nativeName,
              inImportedCatalog: candidate.inImportedCatalog,
              catalogId: candidate.catalogId,
              classification: candidate.classification,
              displayClassification:
                TRANSLATION_CLASSIFICATION_LABELS[candidate.classification],
              providerId: candidate.provider.id,
              providerName: candidate.provider.name,
              sourceCode: resolvedSource,
              translatedText: null,
              cached: false,
              pairSupported: true,
              status: "failed",
              error: message,
              checkedAt,
            });
            job.progress.failedTargets++;
          } finally {
            job.progress.processedTargets++;
            updatePercent(job);
          }
        })
      )
    );

    // Deterministic sorting by target code
    job.results.sort((a, b) => a.targetCode.localeCompare(b.targetCode));

    if (job.progress.failedTargets === 0 && job.progress.unavailableTargets === 0) {
      job.status = "completed";
      job.message = `Completed ${job.progress.succeededTargets} translation(s) (${job.progress.skippedTargets} skipped).`;
    } else if (job.progress.succeededTargets > 0) {
      job.status = "partial";
      job.message = `Completed with partial coverage: ${job.progress.succeededTargets} succeeded, ${job.progress.unavailableTargets} unavailable, ${job.progress.failedTargets} failed, ${job.progress.skippedTargets} skipped.`;
    } else {
      job.status = "failed";
      job.message = `No translations succeeded (${job.progress.unavailableTargets} unavailable, ${job.progress.failedTargets} failed).`;
    }

    updatePercent(job);
    return job;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    job.errors.push({ targetCode: null, providerId: null, message });
    job.status = "failed";
    job.message = `Translation job failed: ${message}`;
    return job;
  } finally {
    const endMs = Date.now();
    job.completedAt = new Date(endMs).toISOString();
    job.elapsedMs = endMs - startedMs;
  }
}
