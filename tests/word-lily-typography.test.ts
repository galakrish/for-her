import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildBaseGlobalCatalogue, loadManualTranslations } from "../lib/language";
import {
  buildLanceolateLeafGeometry,
  buildLilyPetalMarginPoints,
  buildLilyPetalMidribPoints,
  buildSculptedLilyPetalGeometry,
  buildStemCurve,
  getLilyLeafSpecs,
  getLilyPetalSpecs,
  petalWidthProfile,
} from "../lib/three/lilyGeometry";
import {
  buildCataloguePreviewEntries,
  buildLiveTranslationEntries,
  buildTranslationVerificationRecords,
  buildVerifiedIlyFlowerEntries,
  filterLanguageSearchRecords,
} from "../lib/three/phraseSource";
import { allocateEntriesToTiles } from "../lib/three/typographyAtlas";
import {
  detectTextDirectionFromString,
  resolveFontForEntry,
  sanitizePhraseForPetalDisplay,
} from "../lib/three/unicodeFonts";

describe("3D Lily Geometry", () => {
  it("builds six botanically distinct curved lily petals with valid geometry attributes", () => {
    const specs = getLilyPetalSpecs();
    assert.equal(specs.length, 6);
    assert.equal(specs.filter((s) => s.tier === "outer").length, 3);
    assert.equal(specs.filter((s) => s.tier === "inner").length, 3);

    // Narrow base, broad middle, tapered tip
    const baseW = petalWidthProfile(0.02);
    const midW = petalWidthProfile(0.45);
    const tipW = petalWidthProfile(0.99);
    assert.ok(midW > baseW * 3, `Expected broad middle (${midW}) vs narrow base (${baseW})`);
    assert.ok(midW > tipW * 5, `Expected broad middle (${midW}) vs tapered tip (${tipW})`);

    for (const spec of specs) {
      const geo = buildSculptedLilyPetalGeometry(spec, 0, 20, 14);
      const pos = geo.getAttribute("position");
      const uv = geo.getAttribute("uv");
      const norm = geo.getAttribute("normal");
      assert.ok(pos.count > 0 && uv.count === pos.count && norm.count === pos.count);
      for (let i = 0; i < pos.count; i++) {
        assert.ok(Number.isFinite(pos.getX(i)));
        assert.ok(Number.isFinite(pos.getY(i)));
        assert.ok(Number.isFinite(pos.getZ(i)));
      }
      assert.ok(buildLilyPetalMidribPoints(spec).length > 10);
      assert.ok(buildLilyPetalMarginPoints(spec, -1).length > 10);
      assert.ok(buildLilyPetalMarginPoints(spec, 1).length > 10);
      geo.dispose();
    }
  });

  it("builds curved botanical stem and five alternating lanceolate leaves", () => {
    const stemCurve = buildStemCurve();
    const bottom = stemCurve.getPoint(0);
    const top = stemCurve.getPoint(1);
    assert.ok(top.y > bottom.y);

    const leaves = getLilyLeafSpecs();
    assert.equal(leaves.length, 5);
    for (const spec of leaves) {
      assert.ok(spec.stemT >= 0 && spec.stemT <= 1);
      const geo = buildLanceolateLeafGeometry(spec);
      assert.ok(geo.getAttribute("position").count > 0);
      assert.ok(geo.getAttribute("uv").count > 0);
      geo.dispose();
    }
  });
});

describe("Multilingual typography allocation and Unicode handling", () => {
  it("guarantees every unique live translation appears at least once and tracks repeated instances separately", () => {
    const liveInputs = Array.from({ length: 140 }, (_, i) => ({
      targetCode: `lang-${i}`,
      languageName: `Language ${i}`,
      translatedText:
        i % 7 === 0
          ? "मैं तुमसे प्यार करता हूँ"
          : i % 7 === 1
            ? "أحبك"
            : i % 7 === 2
              ? "我爱你"
              : i % 7 === 3
                ? "愛してる"
                : i % 7 === 4
                  ? "사랑해"
                  : i % 7 === 5
                    ? "Я люблю тебя"
                    : `I love you (${i})`,
    }));

    const entries = buildLiveTranslationEntries(liveInputs);
    assert.equal(entries.length, 140);

    const { tiles, report } = allocateEntriesToTiles(entries, 3, 240);
    assert.equal(report.mode, "live_translations");
    assert.equal(report.uniqueLanguageCount, 140);
    assert.equal(report.guaranteedUniquePlacedCount, 140);
    assert.deepEqual(report.missingUniqueIds, []);
    assert.ok(
      report.totalVisualInstances > report.uniqueLanguageCount,
      "Repeated visual instances must be tracked separately from unique language count"
    );

    const allTileIds = new Set(tiles.flatMap((t) => t.slots.map((s) => s.id)));
    assert.equal(allTileIds.size, 140);
  });

  it("handles RTL detection, Unicode font fallback stacks, and Armenian source-anomaly sanitization", () => {
    assert.equal(detectTextDirectionFromString("أحبك"), "rtl");
    assert.equal(detectTextDirectionFromString("אני אוהב אותך"), "rtl");
    assert.equal(detectTextDirectionFromString("मैं तुमसे प्यार करता हूँ"), "ltr");
    assert.equal(detectTextDirectionFromString("我爱你"), "ltr");

    const arFont = resolveFontForEntry({
      id: "ar",
      text: "أحبك",
      languageName: "Arabic",
      code: "ar",
      direction: "rtl",
      scriptCode: "Arab",
      origin: "live_translation",
    });
    assert.equal(arFont.direction, "rtl");
    assert.match(arFont.fontFamily, /Arabic/i);

    const devFont = resolveFontForEntry({
      id: "hi",
      text: "हिन्दी",
      languageName: "Hindi",
      code: "hi",
      direction: "ltr",
      scriptCode: "Deva",
      origin: "catalogue_script_preview",
    });
    assert.match(devFont.fontFamily, /Devanagari/i);

    const san = sanitizePhraseForPetalDisplay("Հայdelays", "Armenian", true);
    assert.equal(san.substituted, true);
    assert.equal(san.text, "Armenian");

    const base = buildBaseGlobalCatalogue();
    const previewEntries = buildCataloguePreviewEntries(base.languages);
    assert.equal(previewEntries.length, 216);
    assert.equal(
      previewEntries.some((e) => e.text.includes("delays")),
      false,
      "Source anomaly token must not leak onto rendered lily petals"
    );
  });

  it("fills the lily strictly with verified native-script 'I love you' translations and honest UNAVAILABLE records", () => {
    const base = buildBaseGlobalCatalogue();
    const manual = loadManualTranslations();
    const flowerEntries = buildVerifiedIlyFlowerEntries(base.languages, manual, "I love you");
    const records = buildTranslationVerificationRecords(base.languages, manual, undefined, "I love you");

    assert.equal(records.length, 216, "Verification audit must include all 216 Excel catalogue languages");
    assert.equal(flowerEntries.length, 175, "Expected 175 verified cited 'I love you' translations");

    const byCode = new Map(flowerEntries.map((e) => [e.code, e]));
    assert.equal(byCode.get("en")?.text, "I love you");
    assert.equal(byCode.get("fr")?.text, "Je t'aime");
    assert.equal(byCode.get("es")?.text, "Te amo");
    assert.equal(byCode.get("de")?.text, "Ich liebe dich");
    assert.equal(byCode.get("it")?.text, "Ti amo");
    assert.equal(byCode.get("hi")?.text, "मैं तुमसे प्यार करता हूँ");
    assert.equal(byCode.get("ar")?.text, "أُحِبُّكَ");
    assert.equal(byCode.get("ja")?.text, "愛してる");
    assert.equal(byCode.get("zh")?.text, "我愛你");
    assert.equal(byCode.get("ko")?.text, "사랑해요");
    assert.equal(byCode.get("ug")?.text, "مەن سىزنى سۆيۈمەن");

    // Never display language names instead of "I love you" translations
    for (const entry of flowerEntries) {
      assert.equal(entry.origin, "verified_translation");
      assert.notEqual(
        entry.text.toLowerCase(),
        entry.languageName.toLowerCase(),
        `Entry ${entry.code} must be a translated phrase, not its language name`
      );
      if (entry.code !== "en") {
        assert.notEqual(
          entry.text.toLowerCase(),
          "i love you",
          `Non-English language ${entry.code} must not fall back to English`
        );
      }
      assert.ok(entry.sourceCitation, `Entry ${entry.code} must carry sourceCitation`);
    }

    // Never fabricate translations for sign languages, macro-families, or false-friend 'toi'
    for (const code of ["toi", "ber", "khi", "nzs", "zib"]) {
      const rec = records.find((r) => r.languageCode === code);
      assert.ok(rec, `Record ${code} must stay visible in verification audit`);
      assert.equal(rec.translatedPhrase, null, `${code} must not receive a fabricated phrase`);
      assert.equal(rec.translationStatus, "UNAVAILABLE");
    }

    // Preserve glc (provisional) and glg (ISO 639-2) as separate records
    assert.ok(records.some((r) => r.catalogId === "provisional:geo:glc"));
    assert.ok(records.some((r) => r.catalogId === "iso639-2:glg"));

    // Every single verified entry must be guaranteed placed across the 6 petals
    const { report } = allocateEntriesToTiles(flowerEntries, 6, 220);
    assert.equal(report.mode, "verified_translations");
    assert.equal(report.uniqueLanguageCount, flowerEntries.length);
    assert.equal(report.guaranteedUniquePlacedCount, flowerEntries.length);
    assert.deepEqual(report.missingUniqueIds, []);
  });

  it("searches all 216 languages dynamically by English name, native script, partial token, and empty match", () => {
    const base = buildBaseGlobalCatalogue();
    const manual = loadManualTranslations();
    const records = buildTranslationVerificationRecords(base.languages, manual, undefined, "I love you");

    assert.equal(filterLanguageSearchRecords(records, "").length, 216);

    const jp = filterLanguageSearchRecords(records, "Japanese");
    assert.equal(jp[0]?.languageName, "Japanese");
    assert.equal(jp[0]?.nativeName, "日本語");
    assert.equal(jp[0]?.translatedPhrase, "愛してる");

    const jpNative = filterLanguageSearchRecords(records, "日本語");
    assert.equal(jpNative[0]?.languageCode, "ja");

    const hi = filterLanguageSearchRecords(records, "Hindi");
    assert.equal(hi[0]?.nativeName, "हिन्दी");

    const hiNative = filterLanguageSearchRecords(records, "हिन्दी");
    assert.equal(hiNative[0]?.languageCode, "hi");

    const fr = filterLanguageSearchRecords(records, "franc");
    assert.ok(fr.some((r) => r.languageName === "French" && r.nativeName === "Français"));

    const none = filterLanguageSearchRecords(records, "xyznonexistentlang999");
    assert.equal(none.length, 0);
  });
});
