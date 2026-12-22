# Curated Language Expansions & Manual Translations

This directory supports non-destructive expansion of **MY LOVE LANGUAGE — BY KRISH** beyond the 216 language records imported in Part 1 without modifying the original Excel workbooks or `data/generated/`.

## `extensions.json`

Add properly sourced records for:

- `regional`
- `indigenous`
- `endangered`
- `extinct`
- `ancient`
- `historical`
- `constructed`
- `sign`
- `dialect`

Every entry **must** include:

- `id`: unique deterministic identifier (e.g., `ext:glottolog:abcd1234`)
- `officialName`: documented name
- `nativeName`: verbatim native name or `null` if undocumented
- `languageCategory`: one of the 9 expansion categories above
- `sourceCitation`: verifiable citation (URL, ISO 639-3 registry entry, Glottolog entry, or publication)

Optional fields: `isoIdentifiers` (`iso639_1`, `iso639_2`, `iso639_3`, `bcp47`, `glottocode`), `geoLanguageCode`, `countryAssociations`, `writingSystem`, `textDirection`, `alternateNames`, `verificationNotes`.

Never invent ISO codes or merge provisional Part 1 records based solely on similar English labels.

## `manual-translations.json`

Add human-authored or community-verified translations with verifiable attribution:

- `sourceText`: exact source phrase (e.g. `"I love you"`)
- `sourceLanguage`: source language code (e.g. `"en"`)
- `targetCode`: target language code (ISO 639-1, ISO 639-2, BCP-47, or provisional code)
- `languageName`: display language name
- `translatedText`: verified phrase
- `classification`: `"MANUAL"` or `"COMMUNITY_VERIFIED"`
- `sourceCitation`: reference or attribution

Do **not** insert fake or unverified translations.
