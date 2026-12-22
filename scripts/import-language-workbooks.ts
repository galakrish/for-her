import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";
import type {
  CountryAssociationBrief,
  CountryLanguageEntry,
  CountryLanguageMapFile,
  DuplicateGroup,
  GeoLanguageAssociation,
  GeoLanguageCodeEntry,
  ImportAuditFile,
  LanguageCatalogFile,
  MalformedRecordIssue,
  MatchedLabelDifference,
  MissingValueIssue,
  ProvisionalLanguageRecord,
  TechnicalLanguageRecord,
  UnmatchedGeoCodeAudit,
  WorkbookAuditSource,
} from "../lib/language/types";

const PROJECT_NAME = "MY LOVE LANGUAGE — BY KRISH";
const SCHEMA_VERSION = "1.0.0";
const ROOT_DIR = process.cwd();

const TECH_RELATIVE_PATH = "data/imports/tech-language-codes_EN.xlsx";
const GEO_RELATIVE_PATH = "data/imports/geo-languages_EN.xlsx";
const VIDEO_RELATIVE_PATH = "references/recording-24.mp4";
const SHEET_NAME = "Data";

const OUT_CATALOG_PATH = "data/generated/language-catalog.json";
const OUT_COUNTRY_MAP_PATH = "data/generated/country-language-map.json";
const OUT_AUDIT_PATH = "data/generated/import-audit.json";

const EXPECTED_TECH_HEADERS = [
  "ISO 639-1",
  "ISO 639-2",
  "Language Name",
  "Native Name",
];

const EXPECTED_GEO_HEADERS = [
  "ISO Alpha-2",
  "ISO Alpha-3",
  "Country",
  "Language Code",
  "Language",
];

const EXPECTED_COUNTS = {
  technicalLanguageRecords: 183,
  geographicalAssociations: 333,
  distinctCountries: 195,
  distinctGeoLanguageCodes: 140,
  distinctGeoLanguageLabels: 141,
  unmatchedGeoLanguageCodes: 33,
};

interface RawRow {
  excelRow: number;
  cells: string[];
  extraNonEmptyColumns: Array<{ colIndex: number; colLetter: string; value: string }>;
}

function sha256File(absPath: string): { byteSize: number; sha256: string } {
  const buf = fs.readFileSync(absPath);
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex").toUpperCase();
  return { byteSize: buf.byteLength, sha256 };
}

function cellValueToRawString(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return "";
  if (typeof cell.v === "string") return cell.v;
  // Preserve raw string representation if formatted text exists, otherwise convert value directly.
  return cell.w !== undefined ? cell.w : String(cell.v);
}

function readSheetRows(
  relPath: string,
  sheetName: string,
  expectedHeaders: string[],
  originalLocationNote?: string
): {
  auditSource: WorkbookAuditSource;
  headerRow: string[];
  dataRows: RawRow[];
  missingValues: MissingValueIssue[];
  errors: string[];
} {
  const absPath = path.resolve(ROOT_DIR, relPath);
  const errors: string[] = [];

  if (!fs.existsSync(absPath)) {
    throw new Error(`Required source workbook is missing: ${relPath}`);
  }

  const { byteSize, sha256 } = sha256File(absPath);
  const fileBuffer = fs.readFileSync(absPath);
  const workbook = XLSX.read(fileBuffer, {
    type: "buffer",
    raw: true,
    cellDates: false,
    cellText: true,
    WTF: true,
  });

  const availableSheets = workbook.SheetNames.slice();
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    throw new Error(
      `Worksheet "${sheetName}" not found in ${relPath}. Available sheets: ${availableSheets.join(", ")}`
    );
  }

  const ref = sheet["!ref"] ?? null;
  if (!ref) {
    throw new Error(`Worksheet "${sheetName}" in ${relPath} is empty (missing !ref range).`);
  }

  const range = XLSX.utils.decode_range(ref);
  const maxColCount = Math.max(expectedHeaders.length, range.e.c + 1);

  const readRowCells = (rZeroBased: number): string[] => {
    const values: string[] = [];
    for (let c = 0; c < maxColCount; c++) {
      const addr = XLSX.utils.encode_cell({ r: rZeroBased, c });
      values.push(cellValueToRawString(sheet[addr]));
    }
    return values;
  };

  const headerAll = readRowCells(range.s.r);
  const actualHeaders = headerAll.slice(0, expectedHeaders.length);
  const extraHeaders = headerAll
    .slice(expectedHeaders.length)
    .filter((v) => v !== "");

  const headersValid =
    extraHeaders.length === 0 &&
    actualHeaders.length === expectedHeaders.length &&
    expectedHeaders.every((h, idx) => actualHeaders[idx] === h);

  if (!headersValid) {
    errors.push(
      `Header mismatch in ${relPath} [${sheetName}]: expected ${JSON.stringify(expectedHeaders)}, got ${JSON.stringify(headerAll)}`
    );
  }

  const dataRows: RawRow[] = [];
  const missingValues: MissingValueIssue[] = [];
  let blankRowsSkipped = 0;

  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    const excelRow = r + 1;
    const allCells = readRowCells(r);
    const hasAnyContent = allCells.some((v) => v.trim().length > 0);
    if (!hasAnyContent) {
      blankRowsSkipped++;
      continue;
    }

    const cells = allCells.slice(0, expectedHeaders.length);
    const extraNonEmptyColumns: RawRow["extraNonEmptyColumns"] = [];
    for (let c = expectedHeaders.length; c < allCells.length; c++) {
      if (allCells[c].trim().length > 0) {
        extraNonEmptyColumns.push({
          colIndex: c,
          colLetter: XLSX.utils.encode_col(c),
          value: allCells[c],
        });
      }
    }

    for (let c = 0; c < expectedHeaders.length; c++) {
      if (cells[c].trim().length === 0) {
        missingValues.push({
          file: relPath,
          sheet: sheetName,
          row: excelRow,
          column: expectedHeaders[c],
          value: cells[c],
        });
      }
    }

    dataRows.push({
      excelRow,
      cells,
      extraNonEmptyColumns,
    });
  }

  const auditSource: WorkbookAuditSource = {
    file: relPath,
    originalLocationNote,
    sheet: sheetName,
    availableSheets,
    dimension: ref,
    byteSize,
    sha256,
    expectedHeaders,
    actualHeaders,
    headersValid,
    totalSheetRows: range.e.r - range.s.r + 1,
    populatedDataRows: dataRows.length,
    blankRowsSkipped,
  };

  return {
    auditSource,
    headerRow: actualHeaders,
    dataRows,
    missingValues,
    errors,
  };
}

function collectDuplicateGroups<T>(
  items: T[],
  keyFn: (item: T) => string,
  rowFn: (item: T) => number,
  detailFn: (item: T) => string
): DuplicateGroup[] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyFn(item);
    const bucket = map.get(key);
    if (bucket) bucket.push(item);
    else map.set(key, [item]);
  }
  const groups: DuplicateGroup[] = [];
  for (const [key, bucket] of map.entries()) {
    if (bucket.length > 1) {
      groups.push({
        key,
        count: bucket.length,
        rows: bucket.map(rowFn),
        details: bucket.map(detailFn),
      });
    }
  }
  return groups.sort((a, b) => a.key.localeCompare(b.key));
}

function detectSuspiciousText(value: string): Array<{ code: string; message: string }> {
  const findings: Array<{ code: string; message: string }> = [];
  if (value.includes("\uFFFD")) {
    findings.push({
      code: "UNICODE_REPLACEMENT_CHAR",
      message: `Contains Unicode replacement character (U+FFFD): "${value}"`,
    });
  }
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(value)) {
    findings.push({
      code: "CONTROL_CHARACTER",
      message: `Contains unexpected ASCII control character in "${value}"`,
    });
  }
  // Detect apparent mixed-script corruption artifact like "Հայdelays" (non-Latin letters directly joined with "delays").
  if (/[^\x00-\x7F]delays\b|\bdelays[^\x00-\x7F]/i.test(value)) {
    findings.push({
      code: "POSSIBLE_CORRUPTED_PLACEHOLDER",
      message: `Value "${value}" contains literal ASCII fragment "delays" fused to non-ASCII script; preserved verbatim from source workbook and flagged for manual verification.`,
    });
  }
  if (/\?{2,}/.test(value)) {
    findings.push({
      code: "REPEATED_QUESTION_MARKS",
      message: `Value "${value}" contains repeated question marks suggesting possible encoding loss.`,
    });
  }
  return findings;
}

function normalizeForComparisonOnly(label: string): string {
  return label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function main(): void {
  const errors: string[] = [];
  const warnings: string[] = [];
  const malformedRecords: MalformedRecordIssue[] = [];
  const nonDestructiveTrimDifferences: ImportAuditFile["reconciliation"]["nonDestructiveTrimDifferences"] = [];
  const nonDestructiveCaseDifferences: ImportAuditFile["reconciliation"]["nonDestructiveCaseDifferences"] = [];

  const rootTechExists = fs.existsSync(path.resolve(ROOT_DIR, "tech-language-codes_EN.xlsx"));
  const rootGeoExists = fs.existsSync(path.resolve(ROOT_DIR, "geo-languages_EN.xlsx"));
  const rootVideoExists = fs.existsSync(path.resolve(ROOT_DIR, "recording-24.mp4"));

  const techNote = rootTechExists
    ? "Original file was supplied at workspace root (tech-language-codes_EN.xlsx) and copied byte-for-byte without modification to data/imports/tech-language-codes_EN.xlsx."
    : undefined;
  const geoNote = rootGeoExists
    ? "Original file was supplied at workspace root (geo-languages_EN.xlsx) and copied byte-for-byte without modification to data/imports/geo-languages_EN.xlsx."
    : undefined;
  const videoNote = rootVideoExists
    ? "Original file was supplied at workspace root (recording-24.mp4) and copied byte-for-byte without modification to references/recording-24.mp4."
    : undefined;

  const techRead = readSheetRows(TECH_RELATIVE_PATH, SHEET_NAME, EXPECTED_TECH_HEADERS, techNote);
  const geoRead = readSheetRows(GEO_RELATIVE_PATH, SHEET_NAME, EXPECTED_GEO_HEADERS, geoNote);

  errors.push(...techRead.errors, ...geoRead.errors);

  const videoAbsPath = path.resolve(ROOT_DIR, VIDEO_RELATIVE_PATH);
  const videoExists = fs.existsSync(videoAbsPath);
  const videoMeta = videoExists ? sha256File(videoAbsPath) : null;
  if (!videoExists) {
    warnings.push(`Visual reference video not found at ${VIDEO_RELATIVE_PATH}`);
  }

  // Parse technical workbook rows verbatim
  const techRaw = techRead.dataRows.map((r) => {
    const [iso639_1, iso639_2, languageName, nativeName] = r.cells;
    for (const extra of r.extraNonEmptyColumns) {
      malformedRecords.push({
        file: TECH_RELATIVE_PATH,
        sheet: SHEET_NAME,
        row: r.excelRow,
        column: extra.colLetter,
        code: "EXTRA_COLUMN_CONTENT",
        severity: "error",
        rawValue: extra.value,
        message: `Unexpected non-empty content outside expected columns A:D at ${extra.colLetter}${r.excelRow}.`,
      });
    }
    EXPECTED_TECH_HEADERS.forEach((col, i) => {
      const raw = r.cells[i];
      if (raw !== raw.trim()) {
        nonDestructiveTrimDifferences.push({
          file: TECH_RELATIVE_PATH,
          row: r.excelRow,
          column: col,
          rawValue: raw,
          trimmedValue: raw.trim(),
        });
        malformedRecords.push({
          file: TECH_RELATIVE_PATH,
          sheet: SHEET_NAME,
          row: r.excelRow,
          column: col,
          code: "LEADING_OR_TRAILING_WHITESPACE",
          severity: "warning",
          rawValue: raw,
          message: `Cell has leading/trailing whitespace; preserved verbatim.`,
        });
      }
      for (const finding of detectSuspiciousText(raw)) {
        malformedRecords.push({
          file: TECH_RELATIVE_PATH,
          sheet: SHEET_NAME,
          row: r.excelRow,
          column: col,
          code: finding.code,
          severity: "warning",
          rawValue: raw,
          message: finding.message,
        });
      }
    });
    if (!/^[a-z]{2}$/.test(iso639_1)) {
      malformedRecords.push({
        file: TECH_RELATIVE_PATH,
        sheet: SHEET_NAME,
        row: r.excelRow,
        column: "ISO 639-1",
        code: "INVALID_ISO_639_1_FORMAT",
        severity: "warning",
        rawValue: iso639_1,
        message: `Expected 2 lowercase ASCII letters for ISO 639-1, got "${iso639_1}".`,
      });
    }
    if (!/^[a-z]{3}$/.test(iso639_2)) {
      malformedRecords.push({
        file: TECH_RELATIVE_PATH,
        sheet: SHEET_NAME,
        row: r.excelRow,
        column: "ISO 639-2",
        code: "INVALID_ISO_639_2_FORMAT",
        severity: "warning",
        rawValue: iso639_2,
        message: `Expected 3 lowercase ASCII letters for ISO 639-2, got "${iso639_2}".`,
      });
    }
    return {
      sourceRow: r.excelRow,
      iso639_1,
      iso639_2,
      languageName,
      nativeName,
    };
  });

  // Parse geographical workbook rows verbatim
  const geoRaw = geoRead.dataRows.map((r) => {
    const [isoAlpha2, isoAlpha3, country, languageCode, languageLabel] = r.cells;
    for (const extra of r.extraNonEmptyColumns) {
      malformedRecords.push({
        file: GEO_RELATIVE_PATH,
        sheet: SHEET_NAME,
        row: r.excelRow,
        column: extra.colLetter,
        code: "EXTRA_COLUMN_CONTENT",
        severity: "error",
        rawValue: extra.value,
        message: `Unexpected non-empty content outside expected columns A:E at ${extra.colLetter}${r.excelRow}.`,
      });
    }
    EXPECTED_GEO_HEADERS.forEach((col, i) => {
      const raw = r.cells[i];
      if (raw !== raw.trim()) {
        nonDestructiveTrimDifferences.push({
          file: GEO_RELATIVE_PATH,
          row: r.excelRow,
          column: col,
          rawValue: raw,
          trimmedValue: raw.trim(),
        });
        malformedRecords.push({
          file: GEO_RELATIVE_PATH,
          sheet: SHEET_NAME,
          row: r.excelRow,
          column: col,
          code: "LEADING_OR_TRAILING_WHITESPACE",
          severity: "warning",
          rawValue: raw,
          message: `Cell has leading/trailing whitespace; preserved verbatim.`,
        });
      }
      for (const finding of detectSuspiciousText(raw)) {
        malformedRecords.push({
          file: GEO_RELATIVE_PATH,
          sheet: SHEET_NAME,
          row: r.excelRow,
          column: col,
          code: finding.code,
          severity: "warning",
          rawValue: raw,
          message: finding.message,
        });
      }
    });
    if (!/^[A-Z]{2}$/.test(isoAlpha2)) {
      malformedRecords.push({
        file: GEO_RELATIVE_PATH,
        sheet: SHEET_NAME,
        row: r.excelRow,
        column: "ISO Alpha-2",
        code: "INVALID_ISO_ALPHA_2_FORMAT",
        severity: "warning",
        rawValue: isoAlpha2,
        message: `Expected 2 uppercase ASCII letters for ISO Alpha-2, got "${isoAlpha2}".`,
      });
    }
    if (!/^[A-Z]{3}$/.test(isoAlpha3)) {
      malformedRecords.push({
        file: GEO_RELATIVE_PATH,
        sheet: SHEET_NAME,
        row: r.excelRow,
        column: "ISO Alpha-3",
        code: "INVALID_ISO_ALPHA_3_FORMAT",
        severity: "warning",
        rawValue: isoAlpha3,
        message: `Expected 3 uppercase ASCII letters for ISO Alpha-3, got "${isoAlpha3}".`,
      });
    }
    if (isoAlpha2 === "XK" || isoAlpha3 === "UNK") {
      malformedRecords.push({
        file: GEO_RELATIVE_PATH,
        sheet: SHEET_NAME,
        row: r.excelRow,
        column: "ISO Alpha-2 / ISO Alpha-3",
        code: "USER_ASSIGNED_COUNTRY_CODE",
        severity: "info",
        rawValue: `${isoAlpha2}/${isoAlpha3}`,
        message: `Country "${country}" uses user-assigned/non-standard code pair (${isoAlpha2}/${isoAlpha3}); preserved verbatim.`,
      });
    }
    if (!/^[a-z]{3}$/.test(languageCode)) {
      malformedRecords.push({
        file: GEO_RELATIVE_PATH,
        sheet: SHEET_NAME,
        row: r.excelRow,
        column: "Language Code",
        code: "INVALID_LANGUAGE_CODE_FORMAT",
        severity: "warning",
        rawValue: languageCode,
        message: `Expected 3 lowercase ASCII letters for Language Code, got "${languageCode}".`,
      });
    }
    return {
      sourceRow: r.excelRow,
      isoAlpha2,
      isoAlpha3,
      country,
      languageCode,
      languageLabel,
    };
  });

  // Lookup maps for exact direct ISO 639-2 code matching (strict, no case-folding or guessing)
  const techByIso639_2 = new Map<string, typeof techRaw[number]>();
  const techByLowerIso639_2 = new Map<string, typeof techRaw[number]>();
  const techByNormalizedName = new Map<string, typeof techRaw[number][]>();

  for (const row of techRaw) {
    techByIso639_2.set(row.iso639_2, row);
    techByLowerIso639_2.set(row.iso639_2.toLowerCase(), row);
    const norm = normalizeForComparisonOnly(row.languageName);
    const list = techByNormalizedName.get(norm);
    if (list) list.push(row);
    else techByNormalizedName.set(norm, [row]);
  }

  // Group geo rows by exact languageCode
  const geoByCode = new Map<string, typeof geoRaw>();
  for (const g of geoRaw) {
    const existing = geoByCode.get(g.languageCode);
    if (existing) existing.push(g);
    else geoByCode.set(g.languageCode, [g]);

    if (!techByIso639_2.has(g.languageCode)) {
      const ciMatch = techByLowerIso639_2.get(g.languageCode.toLowerCase());
      if (ciMatch) {
        nonDestructiveCaseDifferences.push({
          geoRow: g.sourceRow,
          geoCode: g.languageCode,
          matchedTechIso639_2: ciMatch.iso639_2,
        });
      }
    }
  }

  // Index anomaly notes for tech rows
  const techRowAnomalies = new Map<number, string[]>();
  for (const issue of malformedRecords) {
    if (issue.file === TECH_RELATIVE_PATH && (issue.severity === "error" || issue.severity === "warning")) {
      const arr = techRowAnomalies.get(issue.row) ?? [];
      arr.push(`[${issue.code}] ${issue.message}`);
      techRowAnomalies.set(issue.row, arr);
    }
  }

  // Build technical language records (all 183)
  const technicalLanguages: TechnicalLanguageRecord[] = techRaw.map((row) => {
    const matches = geoByCode.get(row.iso639_2) ?? [];
    const distinctLabels = Array.from(new Set(matches.map((m) => m.languageLabel)));
    const anomalyNotes = techRowAnomalies.get(row.sourceRow) ?? [];
    const countries: CountryAssociationBrief[] = matches.map((m) => ({
      isoAlpha2: m.isoAlpha2,
      isoAlpha3: m.isoAlpha3,
      country: m.country,
      languageLabel: m.languageLabel,
      sourceRow: m.sourceRow,
    }));

    return {
      id: `iso639-2:${row.iso639_2}`,
      recordStatus: "verified_source",
      matchStatus: matches.length > 0 ? "matched_geo" : "tech_only",
      iso639_1: row.iso639_1,
      iso639_2: row.iso639_2,
      languageName: row.languageName,
      nativeName: row.nativeName,
      geoLanguageCode: matches.length > 0 ? row.iso639_2 : null,
      geoLanguageLabels: distinctLabels,
      countryCount: countries.length,
      countries,
      hasSourceAnomaly: anomalyNotes.length > 0,
      sourceAnomalyNotes: anomalyNotes,
      sources: [
        {
          file: TECH_RELATIVE_PATH,
          sheet: SHEET_NAME,
          row: row.sourceRow,
        },
        ...matches.map((m) => ({
          file: GEO_RELATIVE_PATH,
          sheet: SHEET_NAME,
          row: m.sourceRow,
        })),
      ],
    };
  });

  // Build provisional records for all unmatched geographical language codes (all 33)
  const unmatchedCodesSorted = Array.from(geoByCode.keys())
    .filter((code) => !techByIso639_2.has(code))
    .sort((a, b) => a.localeCompare(b));

  const provisionalLanguages: ProvisionalLanguageRecord[] = [];
  const unmatchedGeoCodesAudit: UnmatchedGeoCodeAudit[] = [];

  for (const code of unmatchedCodesSorted) {
    const matches = geoByCode.get(code) ?? [];
    const observedLabels = Array.from(new Set(matches.map((m) => m.languageLabel)));
    const countries: CountryAssociationBrief[] = matches.map((m) => ({
      isoAlpha2: m.isoAlpha2,
      isoAlpha3: m.isoAlpha3,
      country: m.country,
      languageLabel: m.languageLabel,
      sourceRow: m.sourceRow,
    }));

    // Strictly informational non-merging name overlap check (never merges or assigns ISO codes!)
    const overlapTechMap = new Map<string, typeof techRaw[number]>();
    for (const lbl of observedLabels) {
      const hits = techByNormalizedName.get(normalizeForComparisonOnly(lbl)) ?? [];
      for (const h of hits) overlapTechMap.set(h.iso639_2, h);
    }
    const overlapIds = Array.from(overlapTechMap.values()).map((h) => `iso639-2:${h.iso639_2}`);
    const overlapAudit = Array.from(overlapTechMap.values()).map((h) => ({
      id: `iso639-2:${h.iso639_2}`,
      iso639_1: h.iso639_1,
      iso639_2: h.iso639_2,
      languageName: h.languageName,
      note: `Informational only: exact/normalized English label matches "${h.languageName}" (${h.iso639_2}), but geo code "${code}" does NOT match "${h.iso639_2}". Kept separate and provisional without merging.`,
    }));

    provisionalLanguages.push({
      id: `provisional:geo:${code}`,
      recordStatus: "provisional",
      matchStatus: "unmatched_iso_639_2",
      iso639_1: null,
      iso639_2: null,
      provisionalCode: code,
      languageName: observedLabels[0],
      observedLanguageLabels: observedLabels,
      nativeName: null,
      countryCount: countries.length,
      countries,
      requiresVerification: true,
      verificationNote:
        "Imported directly from geo-languages_EN.xlsx with no direct ISO 639-2 match in tech-language-codes_EN.xlsx. Kept provisional without inventing ISO codes or merging by label similarity.",
      possibleNameOverlapTechIds: overlapIds,
      sources: matches.map((m) => ({
        file: GEO_RELATIVE_PATH,
        sheet: SHEET_NAME,
        row: m.sourceRow,
      })),
    });

    unmatchedGeoCodesAudit.push({
      languageCode: code,
      observedLabels,
      associationCount: countries.length,
      countries,
      status: "provisional",
      possibleNameOverlapWithTechRecords: overlapAudit,
    });
  }

  // Build geo associations (all 333)
  const associations: GeoLanguageAssociation[] = geoRaw.map((g) => {
    const matched = techByIso639_2.has(g.languageCode);
    return {
      id: `geo:row-${g.sourceRow}`,
      sourceRow: g.sourceRow,
      isoAlpha2: g.isoAlpha2,
      isoAlpha3: g.isoAlpha3,
      country: g.country,
      languageCode: g.languageCode,
      languageLabel: g.languageLabel,
      catalogRef: matched ? `iso639-2:${g.languageCode}` : `provisional:geo:${g.languageCode}`,
      codeMatchStatus: matched ? "matched_iso_639_2" : "unmatched_iso_639_2",
      recordStatus: matched ? "verified_source" : "provisional",
    };
  });

  // Build countries list (all 195)
  const countryMap = new Map<string, CountryLanguageEntry>();
  for (const a of associations) {
    const key = a.country;
    let entry = countryMap.get(key);
    if (!entry) {
      entry = {
        isoAlpha2: a.isoAlpha2,
        isoAlpha3: a.isoAlpha3,
        country: a.country,
        languageCount: 0,
        languages: [],
      };
      countryMap.set(key, entry);
    }
    entry.languages.push({
      sourceRow: a.sourceRow,
      languageCode: a.languageCode,
      languageLabel: a.languageLabel,
      catalogRef: a.catalogRef,
      codeMatchStatus: a.codeMatchStatus,
      recordStatus: a.recordStatus,
    });
    entry.languageCount = entry.languages.length;
  }
  const countries = Array.from(countryMap.values()).sort((a, b) =>
    a.country.localeCompare(b.country)
  );

  // Build byLanguageCode lookup (all 140)
  const byLanguageCode: Record<string, GeoLanguageCodeEntry> = {};
  for (const code of Array.from(geoByCode.keys()).sort((a, b) => a.localeCompare(b))) {
    const rows = geoByCode.get(code) ?? [];
    const matched = techByIso639_2.has(code);
    byLanguageCode[code] = {
      languageCode: code,
      codeMatchStatus: matched ? "matched_iso_639_2" : "unmatched_iso_639_2",
      recordStatus: matched ? "verified_source" : "provisional",
      catalogRef: matched ? `iso639-2:${code}` : `provisional:geo:${code}`,
      observedLabels: Array.from(new Set(rows.map((r) => r.languageLabel))),
      countryCount: rows.length,
      countries: rows.map((r) => ({
        isoAlpha2: r.isoAlpha2,
        isoAlpha3: r.isoAlpha3,
        country: r.country,
        languageLabel: r.languageLabel,
        sourceRow: r.sourceRow,
      })),
    };
  }

  // Duplicate audits
  const techExactRows = collectDuplicateGroups(
    techRaw,
    (r) => `${r.iso639_1}\u0000${r.iso639_2}\u0000${r.languageName}\u0000${r.nativeName}`,
    (r) => r.sourceRow,
    (r) => `${r.iso639_1}/${r.iso639_2} ${r.languageName}`
  );
  const techDuplicateIso639_1 = collectDuplicateGroups(
    techRaw,
    (r) => r.iso639_1,
    (r) => r.sourceRow,
    (r) => `${r.iso639_1}/${r.iso639_2} ${r.languageName}`
  );
  const techDuplicateIso639_2 = collectDuplicateGroups(
    techRaw,
    (r) => r.iso639_2,
    (r) => r.sourceRow,
    (r) => `${r.iso639_1}/${r.iso639_2} ${r.languageName}`
  );
  const techDuplicateLanguageName = collectDuplicateGroups(
    techRaw,
    (r) => r.languageName,
    (r) => r.sourceRow,
    (r) => `${r.iso639_1}/${r.iso639_2} ${r.languageName}`
  );
  const techDuplicateNativeName = collectDuplicateGroups(
    techRaw,
    (r) => r.nativeName,
    (r) => r.sourceRow,
    (r) => `${r.iso639_1}/${r.iso639_2} ${r.languageName} (${r.nativeName})`
  );

  const geoExactRows = collectDuplicateGroups(
    geoRaw,
    (r) => `${r.isoAlpha2}\u0000${r.isoAlpha3}\u0000${r.country}\u0000${r.languageCode}\u0000${r.languageLabel}`,
    (r) => r.sourceRow,
    (r) => `${r.country} (${r.languageCode}: ${r.languageLabel})`
  );
  const geoDuplicateCountryCodePairs = collectDuplicateGroups(
    geoRaw,
    (r) => `${r.isoAlpha2}\u0000${r.languageCode}`,
    (r) => r.sourceRow,
    (r) => `${r.country} (${r.languageCode}: ${r.languageLabel})`
  );

  // Country identifier consistency (one ISO Alpha-2 / Alpha-3 / Country tuple per country)
  const countryIdTuples = new Map<string, Set<string>>();
  for (const r of geoRaw) {
    const tuple = `${r.isoAlpha2}|${r.isoAlpha3}|${r.country}`;
    for (const k of [`country:${r.country}`, `alpha2:${r.isoAlpha2}`, `alpha3:${r.isoAlpha3}`]) {
      const s = countryIdTuples.get(k) ?? new Set<string>();
      s.add(tuple);
      countryIdTuples.set(k, s);
    }
  }
  const geoCountryIdentifierMismatches: DuplicateGroup[] = [];
  for (const [key, tuples] of countryIdTuples.entries()) {
    if (tuples.size > 1) {
      const matchingRows = geoRaw.filter(
        (r) =>
          (key.startsWith("country:") && r.country === key.slice(8)) ||
          (key.startsWith("alpha2:") && r.isoAlpha2 === key.slice(7)) ||
          (key.startsWith("alpha3:") && r.isoAlpha3 === key.slice(7))
      );
      geoCountryIdentifierMismatches.push({
        key,
        count: tuples.size,
        rows: matchingRows.map((r) => r.sourceRow),
        details: Array.from(tuples),
      });
    }
  }

  const geoCodesWithMultipleLabels: DuplicateGroup[] = [];
  for (const [code, rows] of geoByCode.entries()) {
    const labels = Array.from(new Set(rows.map((r) => r.languageLabel)));
    if (labels.length > 1) {
      geoCodesWithMultipleLabels.push({
        key: code,
        count: labels.length,
        rows: rows.map((r) => r.sourceRow),
        details: rows.map((r) => `row ${r.sourceRow}: ${r.country} -> "${r.languageLabel}"`),
      });
    }
  }

  const geoByLabel = new Map<string, typeof geoRaw>();
  for (const r of geoRaw) {
    const list = geoByLabel.get(r.languageLabel) ?? [];
    list.push(r);
    geoByLabel.set(r.languageLabel, list);
  }
  const geoLabelsSharedByMultipleCodes: DuplicateGroup[] = [];
  for (const [label, rows] of geoByLabel.entries()) {
    const codes = Array.from(new Set(rows.map((r) => r.languageCode)));
    if (codes.length > 1) {
      geoLabelsSharedByMultipleCodes.push({
        key: label,
        count: codes.length,
        rows: rows.map((r) => r.sourceRow),
        details: rows.map((r) => `row ${r.sourceRow}: ${r.country} -> ${r.languageCode}`),
      });
    }
  }

  // Matched code label differences between tech Language Name and geo Language label
  const matchedDiffMap = new Map<string, MatchedLabelDifference>();
  for (const g of geoRaw) {
    const tech = techByIso639_2.get(g.languageCode);
    if (!tech) continue;
    if (tech.languageName !== g.languageLabel) {
      const k = `${g.languageCode}\u0000${g.languageLabel}`;
      let d = matchedDiffMap.get(k);
      if (!d) {
        d = {
          iso639_2: g.languageCode,
          techLanguageName: tech.languageName,
          geoLanguageLabel: g.languageLabel,
          countries: [],
          sourceRows: [],
        };
        matchedDiffMap.set(k, d);
      }
      d.countries.push(g.country);
      d.sourceRows.push(g.sourceRow);
    }
  }
  const matchedCodeLabelDifferences = Array.from(matchedDiffMap.values()).sort((a, b) =>
    a.iso639_2.localeCompare(b.iso639_2)
  );

  // Tech-only codes
  const techOnlyCodes = techRaw
    .filter((t) => !geoByCode.has(t.iso639_2))
    .map((t) => ({
      iso639_1: t.iso639_1,
      iso639_2: t.iso639_2,
      languageName: t.languageName,
      nativeName: t.nativeName,
      sourceRow: t.sourceRow,
    }));

  // Distinct counts
  const distinctCountriesCount = new Set(geoRaw.map((g) => g.country)).size;
  const distinctGeoCodesCount = geoByCode.size;
  const distinctGeoLabelsCount = geoByLabel.size;
  const matchedGeoCodesCount = distinctGeoCodesCount - unmatchedCodesSorted.length;
  const matchedGeoAssociations = associations.filter((a) => a.codeMatchStatus === "matched_iso_639_2").length;
  const unmatchedGeoAssociations = associations.length - matchedGeoAssociations;

  // Propagate warnings clearly
  const missingValues = [...techRead.missingValues, ...geoRead.missingValues];
  if (missingValues.length > 0) {
    warnings.push(`Found ${missingValues.length} missing/blank cell value(s).`);
  }
  for (const m of malformedRecords) {
    if (m.severity === "error") {
      errors.push(`${m.file} row ${m.row} [${m.column}]: ${m.message}`);
    } else if (m.severity === "warning") {
      warnings.push(`${m.file} row ${m.row} [${m.column}] (${m.code}): ${m.message}`);
    }
  }
  if (unmatchedCodesSorted.length > 0) {
    warnings.push(
      `${unmatchedCodesSorted.length} distinct geographical language codes do not directly match ISO 639-2 codes in tech-language-codes_EN.xlsx and are preserved as provisional records pending verification.`
    );
  }
  if (geoCodesWithMultipleLabels.length > 0) {
    warnings.push(
      `${geoCodesWithMultipleLabels.length} geographical language code(s) map to multiple distinct labels (${geoCodesWithMultipleLabels.map((g) => g.key).join(", ")}).`
    );
  }
  if (techDuplicateNativeName.length > 0) {
    warnings.push(
      `${techDuplicateNativeName.length} Native Name value(s) appear on multiple technical language rows (${techDuplicateNativeName.map((g) => g.key).join(", ")}).`
    );
  }
  if (techDuplicateIso639_1.length > 0 || techDuplicateIso639_2.length > 0) {
    errors.push(`Duplicate ISO codes detected in tech-language-codes_EN.xlsx.`);
  }
  if (geoCountryIdentifierMismatches.length > 0) {
    errors.push(`Inconsistent country identifiers detected in geo-languages_EN.xlsx.`);
  }

  // Exact validation checks
  const checks = [
    {
      name: "tech_headers_valid",
      expected: true,
      actual: techRead.auditSource.headersValid,
      passed: techRead.auditSource.headersValid,
    },
    {
      name: "geo_headers_valid",
      expected: true,
      actual: geoRead.auditSource.headersValid,
      passed: geoRead.auditSource.headersValid,
    },
    {
      name: "technical_language_records",
      expected: EXPECTED_COUNTS.technicalLanguageRecords,
      actual: technicalLanguages.length,
      passed: technicalLanguages.length === EXPECTED_COUNTS.technicalLanguageRecords,
    },
    {
      name: "geographical_associations",
      expected: EXPECTED_COUNTS.geographicalAssociations,
      actual: associations.length,
      passed: associations.length === EXPECTED_COUNTS.geographicalAssociations,
    },
    {
      name: "distinct_countries",
      expected: EXPECTED_COUNTS.distinctCountries,
      actual: distinctCountriesCount,
      passed: distinctCountriesCount === EXPECTED_COUNTS.distinctCountries,
    },
    {
      name: "distinct_geo_language_codes",
      expected: EXPECTED_COUNTS.distinctGeoLanguageCodes,
      actual: distinctGeoCodesCount,
      passed: distinctGeoCodesCount === EXPECTED_COUNTS.distinctGeoLanguageCodes,
    },
    {
      name: "distinct_geo_language_labels",
      expected: EXPECTED_COUNTS.distinctGeoLanguageLabels,
      actual: distinctGeoLabelsCount,
      passed: distinctGeoLabelsCount === EXPECTED_COUNTS.distinctGeoLanguageLabels,
    },
    {
      name: "unmatched_geo_language_codes",
      expected: EXPECTED_COUNTS.unmatchedGeoLanguageCodes,
      actual: unmatchedCodesSorted.length,
      passed: unmatchedCodesSorted.length === EXPECTED_COUNTS.unmatchedGeoLanguageCodes,
    },
  ];

  const allHeadersValid = techRead.auditSource.headersValid && geoRead.auditSource.headersValid;
  const countsMatchExpected = checks.every((c) => c.passed);

  if (!countsMatchExpected) {
    errors.push(
      `Validation mismatch: ${checks
        .filter((c) => !c.passed)
        .map((c) => `${c.name} expected ${c.expected} got ${c.actual}`)
        .join("; ")}`
    );
  }

  const languageCatalog: LanguageCatalogFile = {
    schemaVersion: SCHEMA_VERSION,
    project: PROJECT_NAME,
    sources: {
      technicalWorkbook: {
        file: TECH_RELATIVE_PATH,
        sheet: SHEET_NAME,
        sha256: techRead.auditSource.sha256,
        rowCount: technicalLanguages.length,
      },
      geographicalWorkbook: {
        file: GEO_RELATIVE_PATH,
        sheet: SHEET_NAME,
        sha256: geoRead.auditSource.sha256,
        rowCount: associations.length,
      },
    },
    summary: {
      technicalLanguageCount: technicalLanguages.length,
      provisionalLanguageCount: provisionalLanguages.length,
      totalCatalogCount: technicalLanguages.length + provisionalLanguages.length,
      matchedTechnicalCount: matchedGeoCodesCount,
      techOnlyCount: techOnlyCodes.length,
      recordsWithSourceAnomalies: technicalLanguages.filter((t) => t.hasSourceAnomaly).length,
    },
    technicalLanguages,
    provisionalLanguages,
  };

  const countryLanguageMap: CountryLanguageMapFile = {
    schemaVersion: SCHEMA_VERSION,
    project: PROJECT_NAME,
    source: {
      file: GEO_RELATIVE_PATH,
      sheet: SHEET_NAME,
      sha256: geoRead.auditSource.sha256,
      headerRow: 1,
      rowCount: associations.length,
    },
    summary: {
      associationCount: associations.length,
      distinctCountryCount: distinctCountriesCount,
      distinctGeoLanguageCodeCount: distinctGeoCodesCount,
      distinctGeoLanguageLabelCount: distinctGeoLabelsCount,
      matchedGeoLanguageCodeCount: matchedGeoCodesCount,
      unmatchedGeoLanguageCodeCount: unmatchedCodesSorted.length,
      matchedAssociationCount: matchedGeoAssociations,
      unmatchedAssociationCount: unmatchedGeoAssociations,
    },
    associations,
    countries,
    byLanguageCode,
  };

  const audit: ImportAuditFile = {
    schemaVersion: SCHEMA_VERSION,
    project: PROJECT_NAME,
    importerScript: "scripts/import-language-workbooks.ts",
    sources: {
      technicalWorkbook: techRead.auditSource,
      geographicalWorkbook: geoRead.auditSource,
      visualReference: {
        file: VIDEO_RELATIVE_PATH,
        exists: videoExists,
        byteSize: videoMeta?.byteSize ?? null,
        sha256: videoMeta?.sha256 ?? null,
        originalLocationNote: videoNote,
      },
    },
    counts: {
      technicalLanguageRecords: technicalLanguages.length,
      geographicalAssociations: associations.length,
      distinctCountries: distinctCountriesCount,
      distinctGeoLanguageCodes: distinctGeoCodesCount,
      distinctGeoLanguageLabels: distinctGeoLabelsCount,
      matchedGeoLanguageCodes: matchedGeoCodesCount,
      unmatchedGeoLanguageCodes: unmatchedCodesSorted.length,
      matchedGeoAssociations,
      unmatchedGeoAssociations,
      techOnlyLanguageCodes: techOnlyCodes.length,
      totalCatalogRecords: technicalLanguages.length + provisionalLanguages.length,
    },
    expectedCounts: EXPECTED_COUNTS,
    validation: {
      allHeadersValid,
      countsMatchExpected,
      zeroMissingValues: missingValues.length === 0,
      fatalErrorCount: errors.length,
      warningCount: warnings.length,
      checks,
    },
    missingValues,
    malformedRecords,
    duplicates: {
      techExactRows,
      techDuplicateIso639_1,
      techDuplicateIso639_2,
      techDuplicateLanguageName,
      techDuplicateNativeName,
      geoExactRows,
      geoDuplicateCountryCodePairs,
      geoCountryIdentifierMismatches,
      geoCodesWithMultipleLabels,
      geoLabelsSharedByMultipleCodes,
    },
    reconciliation: {
      unmatchedGeoCodes: unmatchedGeoCodesAudit,
      techOnlyCodes,
      matchedCodeLabelDifferences,
      nonDestructiveTrimDifferences,
      nonDestructiveCaseDifferences,
    },
    errors,
    warnings,
  };

  // Ensure output directory exists and write deterministic pretty JSON (UTF-8, trailing newline)
  const outDir = path.resolve(ROOT_DIR, "data/generated");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.resolve(ROOT_DIR, OUT_CATALOG_PATH),
    JSON.stringify(languageCatalog, null, 2) + "\n",
    "utf8"
  );
  fs.writeFileSync(
    path.resolve(ROOT_DIR, OUT_COUNTRY_MAP_PATH),
    JSON.stringify(countryLanguageMap, null, 2) + "\n",
    "utf8"
  );
  fs.writeFileSync(
    path.resolve(ROOT_DIR, OUT_AUDIT_PATH),
    JSON.stringify(audit, null, 2) + "\n",
    "utf8"
  );

  // Print human-readable validation report
  console.log("============================================================");
  console.log(`${PROJECT_NAME} — WORKBOOK IMPORT REPORT`);
  console.log("============================================================");
  console.log(`Imported technical language records : ${audit.counts.technicalLanguageRecords} (expected ${EXPECTED_COUNTS.technicalLanguageRecords})`);
  console.log(`Imported geographical associations  : ${audit.counts.geographicalAssociations} (expected ${EXPECTED_COUNTS.geographicalAssociations})`);
  console.log(`Distinct country count              : ${audit.counts.distinctCountries} (expected ${EXPECTED_COUNTS.distinctCountries})`);
  console.log(`Distinct geographical lang codes    : ${audit.counts.distinctGeoLanguageCodes} (expected ${EXPECTED_COUNTS.distinctGeoLanguageCodes})`);
  console.log(`Distinct geographical lang labels   : ${audit.counts.distinctGeoLanguageLabels} (expected ${EXPECTED_COUNTS.distinctGeoLanguageLabels})`);
  console.log(`Matched ISO 639-2 geo codes         : ${audit.counts.matchedGeoLanguageCodes}`);
  console.log(`Unmatched code count (provisional)  : ${audit.counts.unmatchedGeoLanguageCodes} (expected ${EXPECTED_COUNTS.unmatchedGeoLanguageCodes})`);
  console.log(`Tech-only ISO 639-2 codes           : ${audit.counts.techOnlyLanguageCodes}`);
  console.log(`Total catalog records (tech + prov) : ${audit.counts.totalCatalogRecords}`);
  console.log(`Missing values                      : ${missingValues.length}`);
  console.log(`Import errors (fatal)               : ${errors.length}`);
  console.log(`Audit warnings (non-fatal)          : ${warnings.length}`);
  console.log("------------------------------------------------------------");
  console.log(`Outputs written:`);
  console.log(`  - ${OUT_CATALOG_PATH}`);
  console.log(`  - ${OUT_COUNTRY_MAP_PATH}`);
  console.log(`  - ${OUT_AUDIT_PATH}`);
  console.log("------------------------------------------------------------");

  if (warnings.length > 0) {
    console.log("Warnings:");
    for (const w of warnings) {
      console.log(`  [WARN] ${w}`);
    }
  }

  if (errors.length > 0) {
    console.error("Errors:");
    for (const e of errors) {
      console.error(`  [ERROR] ${e}`);
    }
    process.exitCode = 1;
  } else {
    console.log("VALIDATION PASSED: All headers and expected counts match exactly.");
  }
}

main();
