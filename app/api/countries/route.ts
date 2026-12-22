import { NextRequest, NextResponse } from "next/server";
import { filterCountries } from "@/lib/language";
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

    const snapshot = await buildEnrichedCatalogueSnapshot({ sourceLanguage });
    const filtered = filterCountries(snapshot.countries, {
      query: sp.get("q") ?? undefined,
      isoAlpha2: sp.get("isoAlpha2") ?? undefined,
      isoAlpha3: sp.get("isoAlpha3") ?? undefined,
      languageCode: sp.get("languageCode") ?? undefined,
      languageQuery: sp.get("language") ?? undefined,
      offset: parseNonNegativeInt(sp.get("offset"), 0),
      limit: parseNonNegativeInt(sp.get("limit"), 50),
    });

    return NextResponse.json({
      generatedAt: snapshot.generatedAt,
      sourceLanguage: snapshot.sourceLanguage,
      totalCountries: snapshot.coverage.catalogue.distinctCountries,
      totalCountryLanguageAssociations:
        snapshot.coverage.catalogue.totalCountryLanguageAssociations,
      pagination: {
        total: filtered.total,
        offset: filtered.offset,
        limit: filtered.limit,
        returned: filtered.items.length,
        hasMore: filtered.offset + filtered.items.length < filtered.total,
      },
      countries: filtered.items,
      note: "All many-to-many country-language associations are preserved verbatim; no association is removed when a language occurs in multiple countries.",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load country mappings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
