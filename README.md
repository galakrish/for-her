# MY LOVE LANGUAGE — BY KRISH

*Lily of a Thousand Words*

> "Some feelings are too beautiful for just one language."

An interactive 3D web art installation built with **Next.js (App Router, Turbopack)**, **React**, **TypeScript**, **Three.js**, **React Three Fiber**, **Drei**, **GSAP**, **SheetJS (`xlsx`)**, and the **Web Audio API**.

The centrepiece is a real-time **six-petal Oriental lily** woven out of dense, contoured, Unicode-aware multilingual typography, emerging from 2,400+ GPU-instanced floating words above a dark reflective obsidian floor.

---

## Project Structure

```text
app/
  api/
    countries/route.ts                     # GET /api/countries
    languages/route.ts                     # GET /api/languages
    languages/coverage/route.ts            # GET /api/languages/coverage
    translate/route.ts                     # POST /api/translate
    translate/jobs/[jobId]/route.ts        # GET /api/translate/jobs/[jobId]
    translate/jobs/[jobId]/results/route.ts# GET /api/translate/jobs/[jobId]/results
  globals.css
  layout.tsx
  page.tsx
components/
  animations/CinematicIntro.tsx            # 7.6s GSAP opening sequence (skippable)
  audio/AudioControlPanel.tsx              # Mute, ambient music & SFX mixer
  landing/FinalRevealCard.tsx              # Post-bloom romantic reveal
  landing/LoveLanguageExperience.tsx       # Main orchestrator
  language-explorer/CatalogueDrawer.tsx    # Searchable 216-language / 195-country explorer
  lily/LilyCenterpiece.tsx                 # Lightweight botanical lily component
  lily/PetalDetailCard.tsx                 # Exact UV-coordinate word inspector
  lily/StaticLilyFallback.tsx              # Zero-blank-screen non-WebGL SVG fallback
  lily/TextFormationSwarm.tsx              # GPU-instanced multilingual phrase swarm
  lily/WordLilyScene.tsx                   # Real-time 3D lily, camera tour, mirror floor
  lily/WordLilyStage.tsx                   # Lazy-loaded stage HUD, quality selector & export
  particles/RomanticBackdrop.tsx           # Quality-scaled ambient petals/stars/bokeh/hearts
  typography/KrishSignature.tsx            # Animated handwritten "by Krish" signature
  ui/TranslationComposer.tsx               # Phrase composer & live job progress poller
lib/
  animation/bloomTimeline.ts               # 6-scene GSAP bloom choreography
  animation/cameraDirector.ts              # 8 cinematic shots & petal focus math
  audio/soundEngine.ts                     # Original Web Audio API SFX & ambient pad loop
  language/                                # Part 1 types, script metadata & search engine
  performance/qualityManager.ts            # Auto/High/Medium/Low profiles & hysteresis monitor
  three/                                   # Lily geometry, Unicode fonts, atlas, PNG export
  translation/                             # Multi-provider engine, cache, retries & job store
data/
  imports/                                 # Byte-identical copies of original Excel workbooks
  generated/                               # JSON catalogue, country map & audit reports
  languages/                               # Sourced extensions & curated manual translations
references/
  recording-24.mp4                         # Primary visual reference video
  VISUAL_REFERENCE.md
public/{audio,fonts,textures}/
scripts/import-language-workbooks.ts       # Non-destructive SheetJS importer
tests/                                     # Node built-in test runner suites (node:test)
```

---

## Reference Assets & Final Import Audit

All three mandatory reference files were supplied at the workspace root and copied byte-for-byte into `data/imports/` and `references/` (originals left unmodified and verified via SHA-256).

| Metric | Imported | Expected | Status |
| --- | ---: | ---: | --- |
| Technical language records (`tech-language-codes_EN.xlsx`) | **183** | 183 | Matched |
| Geographical associations (`geo-languages_EN.xlsx`) | **333** | 333 | Matched |
| Distinct countries | **195** | 195 | Matched |
| Distinct geographical language codes | **140** | 140 | Matched |
| Distinct geographical language labels | **141** | 141 | Matched |
| Direct ISO 639-2 matches | **107** (300 associations) | — | Info |
| Unmatched direct ISO 639-2 codes (provisional) | **33** (33 associations) | 33 | Matched |
| Technical-only ISO 639-2 codes | **76** | — | Info |
| Missing values / fatal errors | **0 / 0** | 0 / 0 | Passed |

See [data/generated/IMPORT_AUDIT_REPORT.md](data/generated/IMPORT_AUDIT_REPORT.md) and `data/generated/import-audit.json` for full details (including the verbatim Armenian row-10 source artifact `Հայdelays`, multi-label code `sot`, non-merged provisional codes `glc`/`toi`, shared `isiNdebele`, and Kosovo `XK`/`UNK`).

> **Scope note:** This catalogue preserves the supplied workbooks (plus any properly sourced entries added to `data/languages/extensions.json`). It **does not claim to contain every language in existence**.

---

## Data Import Instructions

Run the automated non-destructive Excel importer anytime:

```bash
npm run import:languages
```

(On Windows PowerShell where script execution policy restricts `npm.ps1`, use `npm.cmd run import:languages`.)

This reads `data/imports/tech-language-codes_EN.xlsx` and `data/imports/geo-languages_EN.xlsx` using SheetJS, validates headers and counts, keeps all 33 unmatched codes strictly provisional without inventing ISO codes or merging by label, and regenerates:

- `data/generated/language-catalog.json`
- `data/generated/country-language-map.json`
- `data/generated/import-audit.json`

---

## Translation API Configuration

All API secrets remain **strictly server-side** (zero `NEXT_PUBLIC_` secret variables).

1. Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. Configure one or more providers:
   - **Google Cloud Translation** (initial provider):
     - Basic v2: `GOOGLE_CLOUD_TRANSLATE_API_KEY`
     - Or Advanced v3: `GOOGLE_CLOUD_TRANSLATE_VERSION=v3`, `GOOGLE_CLOUD_PROJECT_ID`, `GOOGLE_CLOUD_ACCESS_TOKEN`, optional `GOOGLE_CLOUD_LOCATION`
   - **Microsoft Azure AI Translator** (optional): `AZURE_TRANSLATOR_KEY`, optional `AZURE_TRANSLATOR_REGION`, `AZURE_TRANSLATOR_ENDPOINT`
   - **AWS Translate** (optional, pure `node:crypto` SigV4): `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, optional `AWS_SESSION_TOKEN`
3. Optional tuning env vars: `TRANSLATION_CONCURRENCY_LIMIT`, `TRANSLATION_BATCH_SIZE`, `TRANSLATION_MAX_RETRIES`, `TRANSLATION_RETRY_BASE_MS`, `TRANSLATION_REQUEST_TIMEOUT_MS`, `TRANSLATION_CACHE_TTL_MS`, `TRANSLATION_LANGUAGE_CACHE_TTL_MS`.

When no providers are configured, the catalogue and 3D lily remain fully functional: the composer honestly reports `no_providers_configured` without generating fake translations, and the lily displays **Script Preview** using the authentic Part 1 native language scripts.

### Adding Curated Manual / Community Translations or New Languages

See [data/languages/README.md](data/languages/README.md) for the schemas of `extensions.json` (regional, indigenous, endangered, extinct, ancient, historical, constructed, sign, documented dialects) and `manual-translations.json` (`MANUAL` / `COMMUNITY VERIFIED` phrases with verifiable citations).

---

## Local Development & Verification

```bash
# Install dependencies
npm install

# Run workbook import
npm run import:languages

# Start development server (http://localhost:3000)
npm run dev

# Run all unit & API tests
npm test

# TypeScript check
npm run typecheck

# Lint
npm run lint

# Production build & start
npm run build
npm start
```

---

## GitHub Instructions

```bash
git init
git add .
git commit -m "Initial commit: MY LOVE LANGUAGE — BY KRISH"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

`.gitignore` excludes dependencies, generated Next.js/Vercel output, TypeScript caches, and all local `.env*` files while keeping the safe `.env.example` template. Do not commit provider credentials.

GitHub Actions runs the TypeScript check, test suite, and production build on pushes to `main` and pull requests.

---

## Vercel Deployment Instructions

1. Push the repository to GitHub (above).
2. In Vercel, click **Add New… → Project** and import your repository.
3. Keep the detected **Next.js** framework preset and default build command (`npm run build`). The checked-in `vercel.json` supplies security headers and function duration settings.
4. Under **Settings → Environment Variables**, add the desired **server-only** keys from `.env.example` (never prefix keys with `NEXT_PUBLIC_`).
5. Click **Deploy**. Every push to `main` triggers an automatic production build and deployment.

---

## Known Limitations

- **Live provider credentials not supplied in this workspace**: Google Cloud Translation, Azure AI Translator, and AWS Translate adapters are implemented and verified with mock providers in automated tests, but live cloud API round-trips require adding valid API keys in `.env.local` or Vercel Environment Variables.
- **In-memory job & cache storage**: Translation jobs and TTL caches live in Node runtime memory (`globalThis`). On multi-instance serverless platforms (like Vercel), job polling (`GET /api/translate/jobs/[jobId]`) should be backed by a persistent store (e.g., Upstash Redis / Vercel KV / Postgres) for high-traffic production reliability across cold starts and separate containers.
- **Armenian source record anomaly**: Row 10 (`hy`/`hye`) of the original `tech-language-codes_EN.xlsx` contains `Հայdelays` literally. Preserved verbatim in the JSON catalogue and sanitized only in the visual petal texture display.
- **Provisional unmatched geographical codes**: 33 geo workbook codes do not match ISO 639-2 codes in `tech-language-codes_EN.xlsx` and require authoritative manual verification before assigning ISO identifiers.
- **System Unicode font availability**: HTML5 `<canvas>` renders non-Latin scripts using OS/browser-installed fallback fonts (e.g., `Nirmala UI`, `Noto Sans`, `Microsoft YaHei`, `Malgun Gothic`, `Yu Mincho`). Hosting self-hosted `.woff2` Noto subsets inside `public/fonts/` is recommended if uniform typography across minimal Linux containers/older devices is desired.
- **No prerecorded music track**: Ambient instrumental music and all 10 sound effects are synthesized in real time via the Web Audio API (no copyrighted audio files).
