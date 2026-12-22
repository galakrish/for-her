import type {
  LanguageCategory,
  TextDirectionInfo,
  WritingSystemInfo,
} from "./catalog-types";

interface ScriptRangeRule {
  code: string;
  label: string;
  rtl: boolean;
  regex: RegExp;
}

// Ordered Unicode script ranges used strictly to inspect the actual characters present in nativeName.
const SCRIPT_RULES: readonly ScriptRangeRule[] = [
  { code: "Arab", label: "Arabic", rtl: true, regex: /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g },
  { code: "Hebr", label: "Hebrew", rtl: true, regex: /[\u0590-\u05FF]/g },
  { code: "Thaa", label: "Thaana", rtl: true, regex: /[\u0780-\u07BF]/g },
  { code: "Syrc", label: "Syriac", rtl: true, regex: /[\u0700-\u074F]/g },
  { code: "Armn", label: "Armenian", rtl: false, regex: /[\u0530-\u058F]/g },
  { code: "Geor", label: "Georgian", rtl: false, regex: /[\u10A0-\u10FF\u2D00-\u2D2F]/g },
  { code: "Grek", label: "Greek", rtl: false, regex: /[\u0370-\u03FF\u1F00-\u1FFF]/g },
  { code: "Cyrl", label: "Cyrillic", rtl: false, regex: /[\u0400-\u04FF\u0500-\u052F]/g },
  { code: "Deva", label: "Devanagari", rtl: false, regex: /[\u0900-\u097F]/g },
  { code: "Beng", label: "Bengali", rtl: false, regex: /[\u0980-\u09FF]/g },
  { code: "Guru", label: "Gurmukhi", rtl: false, regex: /[\u0A00-\u0A7F]/g },
  { code: "Gujr", label: "Gujarati", rtl: false, regex: /[\u0A80-\u0AFF]/g },
  { code: "Orya", label: "Odia", rtl: false, regex: /[\u0B00-\u0B7F]/g },
  { code: "Taml", label: "Tamil", rtl: false, regex: /[\u0B80-\u0BFF]/g },
  { code: "Telu", label: "Telugu", rtl: false, regex: /[\u0C00-\u0C7F]/g },
  { code: "Knda", label: "Kannada", rtl: false, regex: /[\u0C80-\u0CFF]/g },
  { code: "Mlym", label: "Malayalam", rtl: false, regex: /[\u0D00-\u0D7F]/g },
  { code: "Sinh", label: "Sinhala", rtl: false, regex: /[\u0D80-\u0DFF]/g },
  { code: "Thai", label: "Thai", rtl: false, regex: /[\u0E00-\u0E7F]/g },
  { code: "Laoo", label: "Lao", rtl: false, regex: /[\u0E80-\u0EFF]/g },
  { code: "Tibt", label: "Tibetan", rtl: false, regex: /[\u0F00-\u0FFF]/g },
  { code: "Mymr", label: "Myanmar", rtl: false, regex: /[\u1000-\u109F]/g },
  { code: "Ethi", label: "Ethiopic", rtl: false, regex: /[\u1200-\u137F]/g },
  { code: "Cans", label: "Canadian Aboriginal Syllabics", rtl: false, regex: /[\u1400-\u167F]/g },
  { code: "Khmr", label: "Khmer", rtl: false, regex: /[\u1780-\u17FF]/g },
  { code: "Hira", label: "Hiragana", rtl: false, regex: /[\u3040-\u309F]/g },
  { code: "Kana", label: "Katakana", rtl: false, regex: /[\u30A0-\u30FF]/g },
  { code: "Hang", label: "Hangul", rtl: false, regex: /[\uAC00-\uD7AF\u1100-\u11FF]/g },
  { code: "Hani", label: "Han", rtl: false, regex: /[\u4E00-\u9FFF\u3400-\u4DBF]/g },
  { code: "Yiii", label: "Yi", rtl: false, regex: /[\uA000-\uA4CF]/g },
  { code: "Java", label: "Javanese", rtl: false, regex: /[\uA980-\uA9DF]/g },
  { code: "Latn", label: "Latin", rtl: false, regex: /[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/g },
];

export function detectWritingSystemAndDirection(
  nativeName: string | null,
  hasSourceAnomaly = false
): {
  writingSystem: WritingSystemInfo;
  textDirection: TextDirectionInfo;
} {
  if (!nativeName || nativeName.trim().length === 0) {
    return {
      writingSystem: {
        code: "Zzzz",
        label: "Unknown",
        detectedScripts: [],
        confidence: "unknown",
        sourceNote:
          "No native name was supplied in the source workbook; writing system is left unknown rather than guessed.",
      },
      textDirection: {
        value: "unknown",
        confidence: "unknown",
        sourceNote:
          "No native name was supplied in the source workbook; text direction is left unknown rather than guessed.",
      },
    };
  }

  const hits: Array<{ rule: ScriptRangeRule; count: number }> = [];
  for (const rule of SCRIPT_RULES) {
    const matches = nativeName.match(rule.regex);
    if (matches && matches.length > 0) {
      hits.push({ rule, count: matches.length });
    }
  }

  if (hits.length === 0) {
    return {
      writingSystem: {
        code: "Zzzz",
        label: "Unknown",
        detectedScripts: [],
        confidence: "unknown",
        sourceNote: `Could not classify Unicode script from native name "${nativeName}".`,
      },
      textDirection: {
        value: "unknown",
        confidence: "unknown",
        sourceNote: `Could not infer text direction from native name "${nativeName}".`,
      },
    };
  }

  hits.sort((a, b) => b.count - a.count);

  // For Japanese/Han mixes, or multi-script values, preserve all detected scripts transparently.
  const hasNonLatin = hits.some((h) => h.rule.code !== "Latn");
  const primary = hasSourceAnomaly && hasNonLatin
    ? hits.find((h) => h.rule.code !== "Latn")!.rule
    : hits[0].rule;

  const detectedScripts = hits.map((h) => h.rule.label);
  const label =
    detectedScripts.length === 1
      ? primary.label
      : detectedScripts.includes("Han") &&
          (detectedScripts.includes("Hiragana") || detectedScripts.includes("Katakana"))
        ? "Japanese (Han/Kana)"
        : `${primary.label} (mixed: ${detectedScripts.join(", ")})`;

  const code =
    label === "Japanese (Han/Kana)" ? "Jpan" : primary.code;

  const anomalySuffix = hasSourceAnomaly
    ? " Note: this record has a flagged source anomaly in nativeName; verify manually."
    : "";

  const directionValue = primary.rtl ? "rtl" : "ltr";
  const scriptNote =
    detectedScripts.length === 1
      ? `Inferred from Unicode code points in source nativeName ("${nativeName}").${anomalySuffix}`
      : `Inferred from dominant Unicode script in source nativeName ("${nativeName}"); detected scripts: ${detectedScripts.join(", ")}.${anomalySuffix}`;

  return {
    writingSystem: {
      code,
      label,
      detectedScripts,
      confidence: "inferred_from_native_script",
      sourceNote: scriptNote,
    },
    textDirection: {
      value: directionValue,
      confidence: "script_based",
      sourceNote: `Derived from inferred primary writing system "${primary.label}" (${directionValue.toUpperCase()}). Some languages are also written in additional scripts regionally.${anomalySuffix}`,
    },
  };
}

// Strictly unambiguous classifications; everything else remains "unclassified" pending curated sourcing.
const CONSTRUCTED_ISO639_2 = new Set(["epo", "ido", "ina", "ile", "vol"]);
const ANCIENT_OR_HISTORICAL_ISO639_2 = new Set(["chu", "lat", "pli", "san"]);

export function inferLanguageCategory(params: {
  iso639_2: string | null;
  officialName: string;
}): { category: LanguageCategory; note: string } {
  const { iso639_2, officialName } = params;

  if (/\bsign language\b/i.test(officialName)) {
    return {
      category: "sign",
      note: "Explicitly labeled as a sign language in the imported source workbook.",
    };
  }
  if (iso639_2 && CONSTRUCTED_ISO639_2.has(iso639_2)) {
    return {
      category: "constructed",
      note: "ISO 639-2 documented international auxiliary/constructed language.",
    };
  }
  if (iso639_2 && ANCIENT_OR_HISTORICAL_ISO639_2.has(iso639_2)) {
    return {
      category: "historical",
      note: "ISO 639-2 documented ancient/historical/liturgical language.",
    };
  }
  return {
    category: "unclassified",
    note: "Source workbooks do not supply sociolinguistic classification (e.g. regional, indigenous, endangered, dialect); preserved without speculative tagging.",
  };
}
