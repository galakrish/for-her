import { NextRequest, NextResponse } from "next/server";
import { buildEnrichedCatalogueSnapshot } from "@/lib/translation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const sourceLanguage = sp.get("source") ?? "en";
    const refresh = sp.get("refresh") === "true";

    const snapshot = await buildEnrichedCatalogueSnapshot({
      sourceLanguage,
      forceRefresh: refresh,
    });

    return NextResponse.json({
      generatedAt: snapshot.generatedAt,
      sourceLanguage: snapshot.sourceLanguage,
      claimsAllLanguagesInExistence: false,
      scopeDisclaimer: snapshot.scopeDisclaimer,
      coverage: snapshot.coverage,
      providers: snapshot.providers,
      providerOnlyTargets: snapshot.providerOnlyTargets,
      catalogueUnavailableLanguages: snapshot.languages
        .filter((l) => l.translationAvailability.status === "UNAVAILABLE")
        .map((l) => ({
          id: l.id,
          officialName: l.officialName,
          nativeName: l.nativeName,
          iso639_1: l.isoIdentifiers.iso639_1,
          iso639_2: l.isoIdentifiers.iso639_2,
          geoLanguageCode: l.geoLanguageCode,
          verificationStatus: l.verificationStatus,
          countryCount: l.countryCount,
        })),
      note:
        "Catalogue availability and translation availability are reported separately. Catalogue entries remain visible even when translation status is UNAVAILABLE. Additional target languages returned by configured providers are included under providerOnlyTargets and are not capped at 183.",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to compute translation coverage.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
