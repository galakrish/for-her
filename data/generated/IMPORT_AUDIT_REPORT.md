# Final Import Audit Report — MY LOVE LANGUAGE — BY KRISH

Generated from `scripts/import-language-workbooks.ts` and `data/generated/import-audit.json`.

## Source Assets & Integrity Checksums

All three mandatory reference files were supplied at the workspace root and copied byte-for-byte into `data/imports/` and `references/` without modifying the originals.

| Asset | Destination | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `tech-language-codes_EN.xlsx` | `data/imports/tech-language-codes_EN.xlsx` | 14,130 | `AF6DC2C76EEF80B0DCE6BE3A8E33286FD9BEE2339344EC13F194A9B8451EDE91` |
| `geo-languages_EN.xlsx` | `data/imports/geo-languages_EN.xlsx` | 17,775 | `C41B4627E0A90E3FF4ABFA4C9C30134F572368E07BE5A4DDED5A071743B4627B` |
| `recording-24.mp4` | `references/recording-24.mp4` | 5,849,059 | `7762D610621A3DEBE447FC832AD0FD3CD47CAFC49B772DFAF6812D0C300769D5` |

## Reconciliation Counts

| Metric | Imported | Expected | Status |
| --- | ---: | ---: | --- |
| Technical language records (`Data` sheet, `A1:D184`) | **183** | 183 | Matched |
| Geographical country–language associations (`Data` sheet, `A1:E334`) | **333** | 333 | Matched |
| Distinct countries | **195** | 195 | Matched |
| Distinct geographical language codes | **140** | 140 | Matched |
| Distinct geographical language labels | **141** | 141 | Matched |
| Direct ISO 639-2 matches | **107** (300 associations) | — | Info |
| Unmatched direct ISO 639-2 codes (provisional) | **33** (33 associations) | 33 | Matched |
| Technical-only ISO 639-2 codes | **76** | — | Info |
| Total catalogue entries (183 technical + 33 provisional) | **216** | — | Info |
| Blank / missing cell values | **0** | 0 | Passed |
| Exact duplicate rows / duplicate ISO codes | **0** | 0 | Passed |
| Whitespace-trim or case-folding discrepancies | **0** | 0 | Passed |
| Fatal import errors | **0** | 0 | Passed |

## Preserved Provisional Geographical Codes (33)

All 33 codes without a direct ISO 639-2 match in `tech-language-codes_EN.xlsx` are preserved as `provisional` entries (`iso639_1: null`, `iso639_2: null`, `nativeName: null`, `requiresVerification: true`) without inventing ISO codes or merging by English label:

`arc`, `ber`, `bjz`, `bwg`, `ckb`, `cnr`, `crs`, `fil`, `gil`, `glc`, `gsw`, `hgm`, `hif`, `jam`, `kck`, `khi`, `kwn`, `loz`, `lua`, `mfe`, `ndc`, `nso`, `nzs`, `pau`, `pov`, `prs`, `smi`, `tet`, `toi`, `tpi`, `tvl`, `zdj`, `zib`

Non-merging informational label overlaps flagged in `import-audit.json`:
- `glc` (`Galician`, Spain) vs. `glg` (`Galician`, tech workbook) — kept strictly separate.
- `toi` (`Tonga`, Zimbabwe) vs. `ton` (`Tonga`, Tonga) — kept strictly separate (distinct languages sharing an English name).

## Non-Fatal Source Warnings (4) & Informational Notes

1. **Armenian source artifact** (`tech-language-codes_EN.xlsx`, row 10, `hy`/`hye`): `Native Name` is literally `Հայdelays` inside `xl/sharedStrings.xml`. Preserved verbatim in `data/generated/language-catalog.json` with `hasSourceAnomaly: true`; sanitized to `"Armenian"` only for petal visual display.
2. **33 unmatched geographical codes** kept provisional pending authoritative verification.
3. **Multi-label geographical code `sot`** (accounts for 140 codes → 141 labels): `Lesotho` → `"Sotho"`, `South Africa` → `"Southern Sotho"`, `Zimbabwe` → `"Sotho"`.
4. **Shared `Native Name` `isiNdebele`**: appears on both `nd`/`nde` (`North Ndebele`) and `nr`/`nbl` (`South Ndebele`).
5. **Informational**: Kosovo uses user-assigned country codes `XK`/`UNK` (rows 139–140), preserved verbatim.

## Generated Artifacts

- `data/generated/language-catalog.json`
- `data/generated/country-language-map.json`
- `data/generated/import-audit.json`
- `data/generated/IMPORT_AUDIT_REPORT.md`
