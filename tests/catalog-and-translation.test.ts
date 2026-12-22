import assert from "node:assert/strict";
import { describe, it, afterEach } from "node:test";
import { NextRequest } from "next/server";
import {
  buildBaseGlobalCatalogue,
  detectWritingSystemAndDirection,
  filterCountries,
  filterLanguages,
  GLOBAL_CATALOG_SCOPE_DISCLAIMER,
  validateExtensionEntries,
} from "../lib/language";
import {
  buildEnrichedCatalogueSnapshot,
  createAndStartTranslationJob,
  createConcurrencyLimiter,
  getGlobalTranslationCache,
  getProviderConfigurationSummaries,
  getTranslationJobResults,
  ProviderError,
  registerTranslationProvider,
  translateTextsWithBatching,
  unregisterTranslationProvider,
  withRetry,
  type BatchTranslateItemResult,
  type BatchTranslateRequest,
  type PairSupportResult,
  type ProviderLanguageSupport,
  type TranslationProvider,
} from "../lib/translation";
import { GET as getLanguagesRoute } from "../app/api/languages/route";
import { GET as getCoverageRoute } from "../app/api/languages/coverage/route";
import { GET as getCountriesRoute } from "../app/api/countries/route";
import { GET as getTranslationsRoute } from "../app/api/translations/route";
import { POST as postTranslateRoute } from "../app/api/translate/route";
import { GET as getJobRoute } from "../app/api/translate/jobs/[jobId]/route";
import { GET as getJobResultsRoute } from "../app/api/translate/jobs/[jobId]/results/route";

const TEST_PROVIDER_ID = "test-mock-provider";

function createTestProvider(options: {
  languages: ProviderLanguageSupport["languages"];
  unsupportedTargets?: string[];
  translateFn?: (req: BatchTranslateRequest) => Promise<BatchTranslateItemResult[]>;
  maxBatchSize?: number;
}): TranslationProvider {
  const unsupported = new Set((options.unsupportedTargets ?? []).map((c) => c.toLowerCase()));
  return {
    id: TEST_PROVIDER_ID,
    name: "Test Mock Provider",
    maxBatchSize: options.maxBatchSize ?? 10,
    isConfigured: () => true,
    getConfigurationSummary: () => ({
      id: TEST_PROVIDER_ID,
      name: "Test Mock Provider",
      configured: true,
      requiredEnvVars: [],
      optionalEnvVars: [],
      statusMessage: "Test double active.",
    }),
    async listSupportedLanguages() {
      return {
        providerId: TEST_PROVIDER_ID,
        providerName: "Test Mock Provider",
        retrievedAt: new Date().toISOString(),
        cached: false,
        languages: options.languages,
        sourceLanguageCount: options.languages.filter((l) => l.supportsSource !== false).length,
        targetLanguageCount: options.languages.filter((l) => l.supportsTarget).length,
        officialCount: options.languages.filter((l) => l.classification === "OFFICIAL").length,
        experimentalCount: options.languages.filter((l) => l.classification === "EXPERIMENTAL")
          .length,
      };
    },
    async checkLanguagePair(sourceCode: string, targetCode: string): Promise<PairSupportResult> {
      const target = options.languages.find(
        (l) => l.code.toLowerCase() === targetCode.toLowerCase()
      );
      if (!target || unsupported.has(targetCode.toLowerCase()) || !target.supportsTarget) {
        return {
          providerId: TEST_PROVIDER_ID,
          sourceCode,
          targetCode,
          supported: false,
          resolvedSourceCode: sourceCode,
          resolvedTargetCode: target?.code ?? null,
          classification: "UNAVAILABLE",
          reason: `Pair ${sourceCode}->${targetCode} is not supported by test provider.`,
        };
      }
      if (sourceCode.toLowerCase() === target.code.toLowerCase()) {
        return {
          providerId: TEST_PROVIDER_ID,
          sourceCode,
          targetCode,
          supported: false,
          resolvedSourceCode: sourceCode,
          resolvedTargetCode: target.code,
          classification: target.classification,
          reason: "Source and target resolve to the same provider code.",
        };
      }
      return {
        providerId: TEST_PROVIDER_ID,
        sourceCode,
        targetCode,
        supported: true,
        resolvedSourceCode: sourceCode,
        resolvedTargetCode: target.code,
        classification: target.classification,
      };
    },
    async translateBatch(req: BatchTranslateRequest) {
      if (options.translateFn) return options.translateFn(req);
      return req.texts.map((sourceText, index) => ({
        index,
        sourceText,
        translatedText: `[${req.targetLanguage}] ${sourceText}`,
      }));
    },
  };
}

afterEach(() => {
  unregisterTranslationProvider(TEST_PROVIDER_ID);
  getGlobalTranslationCache().clear();
});

describe("Global language catalogue", () => {
  const base = buildBaseGlobalCatalogue();

  it("preserves all 216 imported records and 333 country-language associations", () => {
    assert.equal(base.languages.length, 216);
    assert.equal(base.countries.length, 195);
    const totalLinks = base.countries.reduce((sum, c) => sum + c.languageCount, 0);
    assert.equal(totalLinks, 333);
    assert.match(GLOBAL_CATALOG_SCOPE_DISCLAIMER, /does not claim to contain every language/i);
  });

  it("supports searching by country, language, native name, and code without merging provisional records", () => {
    const byCountry = filterLanguages(base.languages, { country: "India", limit: 50 });
    assert.equal(byCountry.total, 3);
    assert.ok(byCountry.items.some((l) => l.isoIdentifiers.iso639_2 === "hin"));
    assert.ok(byCountry.items.some((l) => l.isoIdentifiers.iso639_2 === "tam"));
    assert.ok(byCountry.items.some((l) => l.isoIdentifiers.iso639_2 === "eng"));

    const byNative = filterLanguages(base.languages, { nativeName: "தமிழ்" });
    assert.equal(byNative.total, 1);
    assert.equal(byNative.items[0].officialName, "Tamil");

    const byArabicNative = filterLanguages(base.languages, { nativeName: "العربية" });
    assert.equal(byArabicNative.total, 1);
    assert.equal(byArabicNative.items[0].textDirection.value, "rtl");

    const byCode = filterLanguages(base.languages, { code: "glc" });
    assert.equal(byCode.total, 1);
    assert.equal(byCode.items[0].verificationStatus, "provisional_unmatched");
    assert.equal(byCode.items[0].isoIdentifiers.iso639_2, null);

    const engCountries = filterCountries(base.countries, { languageCode: "eng", limit: 200 });
    assert.ok(engCountries.total > 40, "English must retain all country associations");
  });

  it("detects writing systems and direction honestly from native script and flags Armenian anomaly", () => {
    const ja = detectWritingSystemAndDirection("日本語");
    assert.equal(ja.writingSystem.label, "Han");
    assert.equal(ja.textDirection.value, "ltr");

    const ar = detectWritingSystemAndDirection("العربية");
    assert.equal(ar.writingSystem.code, "Arab");
    assert.equal(ar.textDirection.value, "rtl");

    const hy = detectWritingSystemAndDirection("Հայdelays", true);
    assert.equal(hy.writingSystem.code, "Armn");
    assert.match(hy.writingSystem.sourceNote, /anomaly/i);

    const unknown = detectWritingSystemAndDirection(null);
    assert.equal(unknown.writingSystem.label, "Unknown");
    assert.equal(unknown.textDirection.value, "unknown");
  });

  it("validates future expansion entries strictly for sourcing and category", () => {
    const check = validateExtensionEntries({
      schemaVersion: "1.0.0",
      description: "test",
      entries: [
        {
          id: "ext:test:klingon",
          officialName: "Klingon",
          nativeName: "tlhIngan Hol",
          languageCategory: "constructed",
          sourceCitation: "ISO 639-3: tlh",
        },
        {
          id: "ext:test:missing-citation",
          officialName: "Unsourced",
          nativeName: null,
          languageCategory: "endangered",
          sourceCitation: "",
        },
        {
          id: "ext:test:bad-category",
          officialName: "InvalidCat",
          nativeName: null,
          languageCategory: "made_up",
          sourceCitation: "test",
        },
      ],
    });
    assert.equal(check.valid.length, 1);
    assert.equal(check.rejected.length, 2);
  });
});

describe("Multi-provider translation engine and API routes", () => {
  it("registers Google Cloud, Azure, and AWS adapters with zero secrets exposed", () => {
    const summaries = getProviderConfigurationSummaries();
    const ids = summaries.map((s) => s.id);
    assert.ok(ids.includes("google-cloud"));
    assert.ok(ids.includes("azure-translator"));
    assert.ok(ids.includes("aws-translate"));
    for (const s of summaries) {
      assert.ok(Array.isArray(s.requiredEnvVars));
      assert.equal(typeof s.configured, "boolean");
    }
  });

  it("does not generate fake translations when no providers are configured", async () => {
    // Uncurated phrase: zero providers configured -> honestly no_providers_configured
    const { job, completionPromise } = createAndStartTranslationJob({
      text: "Stars fall gently in purple skies",
      sourceLanguage: "en",
      mode: "manual_selection",
      targetLanguages: ["fr", "prs"],
    });
    const done = await completionPromise;
    assert.equal(done.jobId, job.jobId);
    assert.equal(done.status, "no_providers_configured");
    assert.equal(done.progress.succeededTargets, 0);
    assert.equal(done.progress.unavailableTargets, 2);
    for (const r of done.results) {
      assert.equal(r.translatedText, null);
      assert.equal(r.classification, "UNAVAILABLE");
    }

    // Curated "I love you": returns cited COMMUNITY VERIFIED phrase for 'fr' and UNAVAILABLE for 'prs'
    const ilyDone = await createAndStartTranslationJob(
      {
        text: "I love you",
        sourceLanguage: "en",
        mode: "manual_selection",
        targetLanguages: ["fr", "prs"],
      },
      { awaitCompletion: true }
    ).completionPromise;
    assert.equal(ilyDone.status, "partial");
    const fr = ilyDone.results.find((r) => r.targetCode === "fr");
    const prs = ilyDone.results.find((r) => r.targetCode === "prs");
    assert.equal(fr?.translatedText, "Je t'aime");
    assert.equal(fr?.classification, "COMMUNITY_VERIFIED");
    assert.equal(prs?.translatedText, null);
    assert.equal(prs?.classification, "UNAVAILABLE");
  });

  it("supports all 4 translation modes, per-pair checking, and extra provider targets beyond 183", async () => {
    const extraCode = "zzx-provider-only";
    registerTranslationProvider(
      createTestProvider({
        languages: [
          { code: "en", name: "English", classification: "OFFICIAL", supportsSource: true, supportsTarget: true },
          { code: "fr", name: "French", classification: "OFFICIAL", supportsSource: true, supportsTarget: true },
          { code: "es", name: "Spanish", classification: "OFFICIAL", supportsSource: true, supportsTarget: true },
          { code: "haw-exp", name: "Hawaiian Experimental", classification: "EXPERIMENTAL", supportsSource: false, supportsTarget: true },
          { code: extraCode, name: "Extra Provider Target", classification: "OFFICIAL", supportsSource: true, supportsTarget: true },
        ],
        unsupportedTargets: ["prs"],
      })
    );

    const snapshot = await buildEnrichedCatalogueSnapshot({ sourceLanguage: "en" });
    assert.equal(snapshot.coverage.catalogue.totalEntries, 216);
    assert.ok(
      snapshot.providerOnlyTargets.some((t) => t.targetCode === extraCode),
      "Provider-only target must not be dropped or capped at 183"
    );
    const prs = snapshot.languages.find((l) => l.geoLanguageCode === "prs");
    assert.ok(prs, "Provisional prs must remain visible in catalogue even when UNAVAILABLE");
    assert.equal(prs.translationAvailability.status, "UNAVAILABLE");

    // 1. official_only
    const offOnly = await createAndStartTranslationJob(
      { text: "I love you", sourceLanguage: "en", mode: "official_only", providerIds: [TEST_PROVIDER_ID] },
      { awaitCompletion: true }
    ).completionPromise;
    assert.ok(offOnly.results.some((r) => r.targetCode === "fr" && r.status === "succeeded"));
    assert.ok(offOnly.results.some((r) => r.targetCode === extraCode && r.status === "succeeded"));
    assert.equal(offOnly.results.some((r) => r.targetCode === "haw-exp"), false);

    // 2. include_experimental
    const withExp = await createAndStartTranslationJob(
      { text: "I love you", sourceLanguage: "en", mode: "include_experimental", providerIds: [TEST_PROVIDER_ID] },
      { awaitCompletion: true }
    ).completionPromise;
    assert.ok(withExp.results.some((r) => r.targetCode === "haw-exp" && r.classification === "EXPERIMENTAL"));

    // 3. all_available (default)
    const allAvail = await createAndStartTranslationJob(
      { text: "I love you", sourceLanguage: "en", mode: "all_available", providerIds: [TEST_PROVIDER_ID] },
      { awaitCompletion: true }
    ).completionPromise;
    assert.ok(allAvail.progress.succeededTargets >= 4);
    assert.ok(allAvail.progress.providerOnlyTargetsIncluded >= 1);

    // 4. manual_selection including unsupported code 'prs'
    const manual = await createAndStartTranslationJob(
      {
        text: "I love you",
        sourceLanguage: "en",
        mode: "manual_selection",
        targetLanguages: ["fr", "prs"],
        providerIds: [TEST_PROVIDER_ID],
      },
      { awaitCompletion: true }
    ).completionPromise;
    assert.equal(manual.status, "partial");
    const prsRes = manual.results.find((r) => r.targetCode === "prs");
    assert.ok(prsRes);
    assert.equal(prsRes.translatedText, null);
    assert.equal(prsRes.classification, "UNAVAILABLE");
    assert.equal(manual.results.find((r) => r.targetCode === "fr")?.cached, true);
  });

  it("enforces batching, caching, concurrency limits, and retry controls", async () => {
    let calls = 0;
    const provider = createTestProvider({
      languages: [{ code: "fr", name: "French", classification: "OFFICIAL", supportsSource: true, supportsTarget: true }],
      maxBatchSize: 2,
      translateFn: async (req) => {
        calls++;
        return req.texts.map((t, index) => ({
          index,
          sourceText: t,
          translatedText: `FR:${t}`,
        }));
      },
    });

    const first = await translateTextsWithBatching({
      provider,
      sourceLanguage: "en",
      targetLanguage: "fr",
      texts: ["one", "two", "three", "four", "five"],
    });
    assert.equal(calls, 3, "5 texts at maxBatchSize=2 should take 3 batch calls");
    assert.ok(first.every((r) => !r.cached));

    const second = await translateTextsWithBatching({
      provider,
      sourceLanguage: "en",
      targetLanguage: "fr",
      texts: ["one", "two", "three"],
    });
    assert.equal(calls, 3, "Repeated texts must hit cache");
    assert.ok(second.every((r) => r.cached));

    // Concurrency cap verification
    const limit = createConcurrencyLimiter(2);
    let inFlight = 0;
    let maxInFlight = 0;
    await Promise.all(
      [1, 2, 3, 4, 5, 6].map(() =>
        limit(async () => {
          inFlight++;
          maxInFlight = Math.max(maxInFlight, inFlight);
          await new Promise((r) => setTimeout(r, 10));
          inFlight--;
        })
      )
    );
    assert.ok(maxInFlight <= 2, `Expected max concurrency <= 2, saw ${maxInFlight}`);

    // Retry transient 429, fail-fast on 401
    let retryAttempts = 0;
    const recovered = await withRetry(
      async () => {
        retryAttempts++;
        if (retryAttempts < 3) {
          throw new ProviderError({
            providerId: "test",
            statusCode: 429,
            retryable: true,
            retryAfterMs: 1,
            message: "rate limited",
          });
        }
        return "ok";
      },
      { maxRetries: 3, baseDelayMs: 5, sleepFn: async () => undefined }
    );
    assert.equal(recovered, "ok");
    assert.equal(retryAttempts, 3);

    let authAttempts = 0;
    await assert.rejects(
      () =>
        withRetry(
          async () => {
            authAttempts++;
            throw new ProviderError({
              providerId: "test",
              statusCode: 401,
              retryable: false,
              message: "unauthorized",
            });
          },
          { maxRetries: 3, baseDelayMs: 5, sleepFn: async () => undefined }
        ),
      /unauthorized/
    );
    assert.equal(authAttempts, 1, "Non-retryable 401 must fail fast");
  });

  it("serves all 6 API route handlers cleanly", async () => {
    const langRes = await getLanguagesRoute(
      new NextRequest("http://localhost:3000/api/languages?q=Tamil&limit=10")
    );
    assert.equal(langRes.status, 200);
    const langJson = (await langRes.json()) as {
      pagination: { total: number };
      summary: { totalEntries: number };
      claimsAllLanguagesInExistence: boolean;
    };
    assert.equal(langJson.summary.totalEntries, 216);
    assert.equal(langJson.pagination.total, 1);
    assert.equal(langJson.claimsAllLanguagesInExistence, false);

    const covRes = await getCoverageRoute(
      new NextRequest("http://localhost:3000/api/languages/coverage")
    );
    assert.equal(covRes.status, 200);
    const covJson = (await covRes.json()) as {
      coverage: { catalogue: { totalEntries: number; distinctCountries: number } };
    };
    assert.equal(covJson.coverage.catalogue.totalEntries, 216);
    assert.equal(covJson.coverage.catalogue.distinctCountries, 195);

    const countriesRes = await getCountriesRoute(
      new NextRequest("http://localhost:3000/api/countries?languageCode=eng&limit=200")
    );
    assert.equal(countriesRes.status, 200);
    const countriesJson = (await countriesRes.json()) as {
      totalCountries: number;
      totalCountryLanguageAssociations: number;
      pagination: { total: number };
    };
    assert.equal(countriesJson.totalCountries, 195);
    assert.equal(countriesJson.totalCountryLanguageAssociations, 333);
    assert.ok(countriesJson.pagination.total > 40);

    // Invalid POST validation
    const badRes = await postTranslateRoute(
      new NextRequest("http://localhost:3000/api/translate", {
        method: "POST",
        body: JSON.stringify({ text: "I love you", mode: "manual_selection" }),
        headers: { "content-type": "application/json" },
      })
    );
    assert.equal(badRes.status, 400);

    // Valid POST -> verified "I love you" returns cited COMMUNITY_VERIFIED translation
    const postRes = await postTranslateRoute(
      new NextRequest("http://localhost:3000/api/translate", {
        method: "POST",
        body: JSON.stringify({
          text: "I love you",
          sourceLanguage: "en",
          mode: "manual_selection",
          targetLanguages: ["fr"],
        }),
        headers: { "content-type": "application/json" },
      })
    );
    assert.equal(postRes.status, 202);
    const postJson = (await postRes.json()) as { job: { jobId: string } };
    const jobId = postJson.job.jobId;

    await new Promise((r) => setTimeout(r, 25));

    const statusRes = await getJobRoute(
      new NextRequest(`http://localhost:3000/api/translate/jobs/${jobId}`),
      { params: Promise.resolve({ jobId }) }
    );
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as { job: { status: string } };
    assert.equal(statusJson.job.status, "completed");

    const resultsRes = await getJobResultsRoute(
      new NextRequest(`http://localhost:3000/api/translate/jobs/${jobId}/results`),
      { params: Promise.resolve({ jobId }) }
    );
    assert.equal(resultsRes.status, 200);
    const resultsJson = (await resultsRes.json()) as {
      results: Array<{ translatedText: string | null; classification: string }>;
    };
    assert.equal(resultsJson.results.length, 1);
    assert.equal(resultsJson.results[0].translatedText, "Je t'aime");
    assert.equal(resultsJson.results[0].classification, "COMMUNITY_VERIFIED");

    // Uncurated phrase with no provider configured -> honest no_providers_configured
    const uncuratedRes = await postTranslateRoute(
      new NextRequest("http://localhost:3000/api/translate", {
        method: "POST",
        body: JSON.stringify({
          text: "Stars fall gently in purple skies",
          sourceLanguage: "en",
          mode: "manual_selection",
          targetLanguages: ["fr"],
        }),
        headers: { "content-type": "application/json" },
      })
    );
    assert.equal(uncuratedRes.status, 202);
    const uncuratedId = ((await uncuratedRes.json()) as { job: { jobId: string } }).job.jobId;
    await new Promise((r) => setTimeout(r, 25));
    const uncuratedStatus = (await (
      await getJobRoute(
        new NextRequest(`http://localhost:3000/api/translate/jobs/${uncuratedId}`),
        { params: Promise.resolve({ jobId: uncuratedId }) }
      )
    ).json()) as { job: { status: string } };
    assert.equal(uncuratedStatus.job.status, "no_providers_configured");

    // Translation verification endpoint covers all 216 Excel languages
    const transRes = await getTranslationsRoute(
      new NextRequest("http://localhost:3000/api/translations?phrase=I+love+you")
    );
    assert.equal(transRes.status, 200);
    const transJson = (await transRes.json()) as {
      summary: { totalLanguages: number; verifiedCount: number; unavailableCount: number };
    };
    assert.equal(transJson.summary.totalLanguages, 216);
    assert.equal(transJson.summary.verifiedCount, 175);
    assert.equal(transJson.summary.unavailableCount, 41);

    // Unknown job -> 404
    const missingRes = await getJobRoute(
      new NextRequest("http://localhost:3000/api/translate/jobs/job_missing"),
      { params: Promise.resolve({ jobId: "job_missing" }) }
    );
    assert.equal(missingRes.status, 404);
    assert.equal(getTranslationJobResults("job_missing"), undefined);
  });
});
