export interface TypographicPhraseEntry {
  id: string;
  text: string;
  languageName: string;
  code: string;
  direction: "ltr" | "rtl" | "ttb" | "unknown";
  scriptCode: string;
  origin: "live_translation" | "verified_translation" | "catalogue_script_preview";
  nativeName?: string | null;
  originalText?: string | null;
  translationProvider?: string | null;
  translationStatus?: string;
  displayTranslationStatus?: string;
  sourceCitation?: string | null;
}

export interface FontResolutionResult {
  fontFamily: string;
  direction: "ltr" | "rtl";
  lineHeightScale: number;
  weight: string;
}

// Comprehensive Unicode fallback font stacks covering Devanagari, Arabic, Chinese,
// Japanese, Korean, Cyrillic, Greek, Hebrew, Indic scripts, Thai, Tibetan, Ethiopic,
// Georgian, Armenian, Khmer, Lao, Myanmar, Sinhala, Javanese, Yi, CJK, and Latin.
const SCRIPT_FONT_STACKS: Record<string, string> = {
  Latn: '"Cormorant Garamond", "Palatino Linotype", "Book Antiqua", Georgia, "Segoe UI", serif',
  Cyrl: '"Cormorant Garamond", Georgia, "Segoe UI", "Times New Roman", serif',
  Grek: '"Cormorant Garamond", Georgia, "Segoe UI", "Times New Roman", serif',
  Arab: '"Noto Naskh Arabic", "Noto Sans Arabic", "Amiri", "Segoe UI", "Tahoma", "Arial", sans-serif',
  Hebr: '"Noto Serif Hebrew", "Noto Sans Hebrew", "David", "Segoe UI", "Arial", sans-serif',
  Thaa: '"Noto Sans Thaana", "MV Boli", "Segoe UI", sans-serif',
  Syrc: '"Noto Sans Syriac", "Estrangelo Edessa", "Segoe UI", serif',
  Deva: '"Noto Serif Devanagari", "Noto Sans Devanagari", "Nirmala UI", "Mangal", "Kohinoor Devanagari", sans-serif',
  Beng: '"Noto Sans Bengali", "Nirmala UI", "Vrinda", "Kohinoor Bangla", sans-serif',
  Guru: '"Noto Sans Gurmukhi", "Nirmala UI", "Raavi", sans-serif',
  Gujr: '"Noto Sans Gujarati", "Nirmala UI", "Shruti", sans-serif',
  Orya: '"Noto Sans Oriya", "Nirmala UI", "Kalinga", sans-serif',
  Taml: '"Noto Sans Tamil", "Nirmala UI", "Latha", "Tamil Sangam MN", sans-serif',
  Telu: '"Noto Sans Telugu", "Nirmala UI", "Gautami", sans-serif',
  Knda: '"Noto Sans Kannada", "Nirmala UI", "Tunga", sans-serif',
  Mlym: '"Noto Sans Malayalam", "Nirmala UI", "Kartika", sans-serif',
  Sinh: '"Noto Sans Sinhala", "Nirmala UI", "Iskoola Pota", sans-serif',
  Thai: '"Noto Sans Thai", "Leelawadee UI", "Tahoma", sans-serif',
  Laoo: '"Noto Sans Lao", "Leelawadee UI", "DokChampa", sans-serif',
  Tibt: '"Noto Serif Tibetan", "Microsoft Himalaya", "Kailasa", serif',
  Mymr: '"Noto Sans Myanmar", "Myanmar Text", sans-serif',
  Khmr: '"Noto Sans Khmer", "Leelawadee UI", "Khmer UI", sans-serif',
  Ethi: '"Noto Sans Ethiopic", "Ebrima", "Nyala", sans-serif',
  Geor: '"Noto Sans Georgian", "Sylfaen", "Segoe UI", sans-serif',
  Armn: '"Noto Sans Armenian", "Sylfaen", "Segoe UI", sans-serif',
  Cans: '"Noto Sans Canadian Aboriginal", "Euphemia UCAS", "Euphemia", "Ebrima", sans-serif',
  Jpan: '"Noto Serif JP", "Yu Mincho", "Hiragino Mincho ProN", "Meiryo", "MS Mincho", serif',
  Hani: '"Noto Serif SC", "Noto Serif TC", "Microsoft YaHei", "PingFang SC", "SimSun", serif',
  Hira: '"Noto Serif JP", "Yu Mincho", "Meiryo", sans-serif',
  Kana: '"Noto Serif JP", "Yu Mincho", "Meiryo", sans-serif',
  Hang: '"Noto Serif KR", "Malgun Gothic", "Apple SD Gothic Neo", "Batang", sans-serif',
  Java: '"Noto Sans Javanese", "Javanese Text", sans-serif',
  Yiii: '"Noto Sans Yi", "Microsoft Yi Baiti", sans-serif',
};

const UNIVERSAL_FALLBACK =
  '"Segoe UI", "Nirmala UI", "Noto Sans", "Microsoft YaHei", "Malgun Gothic", "Yu Gothic", "Leelawadee UI", "Ebrima", "Sylfaen", "Arial Unicode MS", sans-serif';

const RTL_REGEX = /[\u0590-\u05FF\u0600-\u06FF\u0700-\u074F\u0750-\u077F\u0780-\u07BF\u08A0-\u08FF]/;

export function detectTextDirectionFromString(text: string): "ltr" | "rtl" {
  return RTL_REGEX.test(text) ? "rtl" : "ltr";
}

export function resolveFontForEntry(entry: TypographicPhraseEntry): FontResolutionResult {
  const stack = SCRIPT_FONT_STACKS[entry.scriptCode] ?? SCRIPT_FONT_STACKS.Latn;
  const detectedDir =
    entry.direction === "rtl" || detectTextDirectionFromString(entry.text) ? "rtl" : "ltr";

  const isTallIndicOrTibetan =
    entry.scriptCode === "Deva" ||
    entry.scriptCode === "Tibt" ||
    entry.scriptCode === "Thai" ||
    entry.scriptCode === "Mlym" ||
    entry.scriptCode === "Arab" ||
    entry.scriptCode === "Khmr";

  return {
    fontFamily: `${stack}, ${UNIVERSAL_FALLBACK}`,
    direction: detectedDir,
    lineHeightScale: isTallIndicOrTibetan ? 1.24 : 1.06,
    weight: entry.scriptCode === "Latn" || entry.scriptCode === "Cyrl" ? "500" : "400",
  };
}

/**
 * Sanitizes a single visual display label without EVER mutating stored Part 1/2 records.
 * Avoids rendering corrupted source-artifact strings like "Հայdelays" directly onto lily petals.
 */
export function sanitizePhraseForPetalDisplay(
  rawText: string,
  fallbackName: string,
  hasSourceAnomaly = false
): { text: string; substituted: boolean } {
  if (hasSourceAnomaly && /delays/i.test(rawText)) {
    return { text: fallbackName, substituted: true };
  }
  const cleaned = rawText.replace(/[\u0000-\u001F\u007F\uFFFD]/g, "").trim();
  if (!cleaned) {
    return { text: fallbackName, substituted: true };
  }
  return { text: cleaned, substituted: false };
}

/**
 * Lightweight runtime glyph check on HTML5 canvas so entries whose characters
 * fail to render or produce zero advance width cleanly fall back to their readable language name.
 */
export function canCanvasRenderText(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: string
): boolean {
  if (!text) return false;
  if (/^[\x20-\x7E\u00A0-\u024F\u1E00-\u1EFF]+$/.test(text)) return true;

  ctx.save();
  ctx.font = font;
  const metrics = ctx.measureText(text);
  ctx.restore();
  return metrics.width > 1.5;
}
