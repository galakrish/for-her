import { NextRequest, NextResponse } from "next/server";
import { filterLanguages } from "@/lib/language";
import { buildEnrichedCatalogueSnapshot } from "@/lib/translation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseNonNegativeInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const sourceLanguage = sp.get("source") ?? "en";
    const refresh = sp.get("refresh") === "true";
    const includeProviderOnly = sp.get("includeProviderOnly") !== "false";

    const snapshot = await buildEnrichedCatalogueSnapshot({
      sourceLanguage,
      forceRefresh: refresh,
    });

    const filtered = filterLanguages(snapshot.languages, {
      query: sp.get("q") ?? undefined,
      country: sp.get("country") ?? undefined,
      code: sp.get("code") ?? undefined,
      nativeName: sp.get("nativeName") ?? undefined,
      category: sp.get("category") ?? undefined,
      verificationStatus: sp.get("verificationStatus") ?? undefined,
      translationStatus: sp.get("translationStatus") ?? undefined,
      direction: sp.get("direction") ?? undefined,
      script: sp.get("script") ?? undefined,
      origin: sp.get("origin") ?? undefined,
      offset: parseNonNegativeInt(sp.get("offset"), 0),
      limit: parseNonNegativeInt(sp.get("limit"), 50),
    });

    return NextResponse.json({
      generatedAt: snapshot.generatedAt,
      sourceLanguage: snapshot.sourceLanguage,
      claimsAllLanguagesInExistence: false,
      scopeDisclaimer: snapshot.scopeDisclaimer,
      summary: snapshot.coverage.catalogue,
      translationSummary: snapshot.coverage.translationByDisplayLabel,
      pagination: {
        total: filtered.total,
        offset: filtered.offset,
        limit: filtered.limit,
        returned: filtered.items.length,
        hasMore: filtered.offset + filtered.items.length < filtered.total,
      },
      languages: filtered.items,
      ...(includeProviderOnly
        ? {
            providerOnlyTargetCount: snapshot.providerOnlyTargets.length,
            providerOnlyTargets: snapshot.providerOnlyTargets,
          }
        : {}),
      providers: snapshot.providers,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load language catalogue.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
