import { NextRequest, NextResponse } from "next/server";
import { buildBaseGlobalCatalogue, loadManualTranslations } from "@/lib/language";
import { buildTranslationVerificationRecords } from "@/lib/three/phraseSource";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const phrase = sp.get("phrase")?.trim() || "I love you";
    const query = sp.get("q")?.trim().toLowerCase() ?? "";
    const statusFilter = sp.get("status")?.trim().toUpperCase() ?? "";

    const catalogue = buildBaseGlobalCatalogue();
    const manualEntries = loadManualTranslations();
    const allRecords = buildTranslationVerificationRecords(
      catalogue.languages,
      manualEntries,
      undefined,
      phrase
    );

    const filtered = allRecords.filter((rec) => {
      if (statusFilter === "TRANSLATED" && !rec.translatedPhrase) return false;
      if (statusFilter === "UNAVAILABLE" && rec.translatedPhrase) return false;
      if (query) {
        const hay = [
          rec.languageName,
          rec.nativeName ?? "",
          rec.languageCode,
          rec.iso639_1 ?? "",
          rec.iso639_2 ?? "",
          rec.geoLanguageCode ?? "",
          rec.translatedPhrase ?? "",
          rec.translationProvider ?? "",
          ...rec.countries,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const verifiedCount = allRecords.filter((r) => Boolean(r.translatedPhrase)).length;
    const unavailableCount = allRecords.length - verifiedCount;

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      phrase,
      claimsAllLanguagesInExistence: false,
      summary: {
        totalLanguages: allRecords.length,
        verifiedCount,
        unavailableCount,
        returned: filtered.length,
      },
      records: filtered,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load translation verification records.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
