import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type {
  CountryLanguageMapFile,
  ImportAuditFile,
  LanguageCatalogFile,
} from "../lib/language/types";

const ROOT = process.cwd();

function readJson<T>(relPath: string): T {
  const fullPath = path.resolve(ROOT, relPath);
  assert.ok(fs.existsSync(fullPath), `Expected generated file to exist: ${relPath}`);
  return JSON.parse(fs.readFileSync(fullPath, "utf8")) as T;
}

function sha256(relPath: string): string {
  const fullPath = path.resolve(ROOT, relPath);
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(fullPath))
    .digest("hex")
    .toUpperCase();
}

describe("Language workbook import integrity", () => {
  const catalog = readJson<LanguageCatalogFile>("data/generated/language-catalog.json");
  const countryMap = readJson<CountryLanguageMapFile>("data/generated/country-language-map.json");
  const audit = readJson<ImportAuditFile>("data/generated/import-audit.json");

  it("matches all required counts and has zero fatal errors", () => {
    assert.equal(audit.validation.allHeadersValid, true);
    assert.equal(audit.validation.countsMatchExpected, true);
    assert.equal(audit.validation.fatalErrorCount, 0);
    assert.deepEqual(audit.errors, []);

    assert.equal(catalog.technicalLanguages.length, 183);
    assert.equal(catalog.provisionalLanguages.length, 33);
    assert.equal(catalog.summary.totalCatalogCount, 216);

    assert.equal(countryMap.associations.length, 333);
    assert.equal(countryMap.countries.length, 195);
    assert.equal(Object.keys(countryMap.byLanguageCode).length, 140);

    assert.equal(audit.counts.technicalLanguageRecords, 183);
    assert.equal(audit.counts.geographicalAssociations, 333);
    assert.equal(audit.counts.distinctCountries, 195);
    assert.equal(audit.counts.distinctGeoLanguageCodes, 140);
    assert.equal(audit.counts.distinctGeoLanguageLabels, 141);
    assert.equal(audit.counts.unmatchedGeoLanguageCodes, 33);
    assert.equal(
      audit.counts.matchedGeoLanguageCodes + audit.counts.unmatchedGeoLanguageCodes,
      140
    );
    assert.equal(
      audit.counts.matchedGeoAssociations + audit.counts.unmatchedGeoAssociations,
      333
    );
  });

  it("preserves every original workbook checksum untouched", () => {
    assert.equal(
      sha256("data/imports/tech-language-codes_EN.xlsx"),
      audit.sources.technicalWorkbook.sha256
    );
    assert.equal(
      sha256("data/imports/geo-languages_EN.xlsx"),
      audit.sources.geographicalWorkbook.sha256
    );
    assert.equal(
      sha256("references/recording-24.mp4"),
      audit.sources.visualReference.sha256
    );
  });

  it("keeps root originals byte-identical to imported copies if present", () => {
    if (fs.existsSync(path.resolve(ROOT, "tech-language-codes_EN.xlsx"))) {
      assert.equal(
        sha256("tech-language-codes_EN.xlsx"),
        sha256("data/imports/tech-language-codes_EN.xlsx")
      );
    }
    if (fs.existsSync(path.resolve(ROOT, "geo-languages_EN.xlsx"))) {
      assert.equal(
        sha256("geo-languages_EN.xlsx"),
        sha256("data/imports/geo-languages_EN.xlsx")
      );
    }
    if (fs.existsSync(path.resolve(ROOT, "recording-24.mp4"))) {
      assert.equal(
        sha256("recording-24.mp4"),
        sha256("references/recording-24.mp4")
      );
    }
  });

  it("keeps unmatched geographical language codes strictly provisional without inventing ISO codes", () => {
    const techIso2Set = new Set(catalog.technicalLanguages.map((t) => t.iso639_2));
    for (const p of catalog.provisionalLanguages) {
      assert.equal(p.recordStatus, "provisional");
      assert.equal(p.matchStatus, "unmatched_iso_639_2");
      assert.equal(p.iso639_1, null);
      assert.equal(p.iso639_2, null);
      assert.equal(p.nativeName, null);
      assert.equal(p.requiresVerification, true);
      assert.ok(p.countryCount > 0);
      assert.ok(p.sources.length > 0);
      assert.equal(
        techIso2Set.has(p.provisionalCode),
        false,
        `Provisional code ${p.provisionalCode} should not directly match tech ISO 639-2`
      );
    }

    // Specifically confirm 'glc' (Galician in Spain) was NOT merged into 'glg'
    const glc = catalog.provisionalLanguages.find((p) => p.provisionalCode === "glc");
    assert.ok(glc, "Expected provisional record for glc");
    assert.equal(glc.iso639_2, null);
    assert.ok(glc.possibleNameOverlapTechIds.includes("iso639-2:glg"));
  });

  it("preserves original native script verbatim including source anomaly records", () => {
    const armenian = catalog.technicalLanguages.find((t) => t.iso639_2 === "hye");
    assert.ok(armenian, "Expected Armenian (hye) record");
    assert.equal(armenian.nativeName, "Հայdelays");
    assert.equal(armenian.hasSourceAnomaly, true);
    assert.ok(armenian.sourceAnomalyNotes.length > 0);

    const hindi = catalog.technicalLanguages.find((t) => t.iso639_2 === "hin");
    assert.ok(hindi);
    assert.equal(hindi.nativeName, "हिन्दी");

    const arabic = catalog.technicalLanguages.find((t) => t.iso639_2 === "ara");
    assert.ok(arabic);
    assert.equal(arabic.nativeName, "العربية");
  });

  it("preserves every country-language association reference cleanly", () => {
    const validRefs = new Set([
      ...catalog.technicalLanguages.map((t) => t.id),
      ...catalog.provisionalLanguages.map((p) => p.id),
    ]);
    for (const assoc of countryMap.associations) {
      assert.ok(validRefs.has(assoc.catalogRef), `Missing catalogRef ${assoc.catalogRef}`);
    }
    const summedByCountry = countryMap.countries.reduce((sum, c) => sum + c.languageCount, 0);
    assert.equal(summedByCountry, 333);
  });
});
