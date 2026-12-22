import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LoveLanguageSoundEngine } from "../lib/audio/soundEngine";
import { buildBaseGlobalCatalogue } from "../lib/language";
import {
  buildCataloguePreviewEntries,
  buildLiveTranslationEntries,
} from "../lib/three/phraseSource";
import { findClosestPlacedSpot, type PlacedPhraseSpot } from "../lib/three/typographyAtlas";

describe("Exact petal word coordinate lookup & provenance", () => {
  it("finds the exact closest stamped phrase spot on a petal from clicked UV coordinates", () => {
    const spots: PlacedPhraseSpot[] = [
      {
        entryId: "live:fr",
        tileIndex: 0,
        u: 0.2,
        v: 0.25,
        halfU: 0.015,
        halfV: 0.08,
        text: "Je t'aime",
        languageName: "French",
        code: "fr",
        petalLabel: "Outer Petal 1",
      },
      {
        entryId: "live:hi",
        tileIndex: 0,
        u: 0.52,
        v: 0.5,
        halfU: 0.015,
        halfV: 0.08,
        text: "मैं तुमसे प्यार करता हूँ",
        languageName: "Hindi",
        code: "hi",
        petalLabel: "Outer Petal 1",
      },
      {
        entryId: "live:ja",
        tileIndex: 0,
        u: 0.84,
        v: 0.62,
        halfU: 0.015,
        halfV: 0.06,
        text: "愛してる",
        languageName: "Japanese",
        code: "ja",
        petalLabel: "Outer Petal 1",
      },
    ];

    const nearHindi = findClosestPlacedSpot(spots, 0.55, 0.48);
    assert.equal(nearHindi?.entryId, "live:hi");

    const nearJapanese = findClosestPlacedSpot(spots, 0.9, 0.6);
    assert.equal(nearJapanese?.entryId, "live:ja");

    assert.equal(findClosestPlacedSpot([], 0.5, 0.5), null);
  });

  it("preserves full honest provenance for both live translations and preview scripts", () => {
    const live = buildLiveTranslationEntries([
      {
        targetCode: "fr",
        languageName: "French",
        nativeName: "Français",
        translatedText: "Je t'aime",
        originalText: "I love you",
        providerName: "Google Cloud Translation",
        classification: "OFFICIAL",
        displayClassification: "OFFICIAL",
      },
    ]);
    assert.equal(live.length, 1);
    assert.equal(live[0].nativeName, "Français");
    assert.equal(live[0].originalText, "I love you");
    assert.equal(live[0].translationProvider, "Google Cloud Translation");
    assert.equal(live[0].displayTranslationStatus, "OFFICIAL");

    const base = buildBaseGlobalCatalogue();
    const preview = buildCataloguePreviewEntries(base.languages);
    const tamil = preview.find((e) => e.languageName === "Tamil");
    assert.ok(tamil);
    assert.equal(tamil.origin, "catalogue_script_preview");
    assert.equal(tamil.originalText, null);
    assert.match(tamil.translationProvider ?? "", /Part 1/i);
  });
});

describe("Web Audio engine SSR and volume safety", () => {
  it("clamps volume controls cleanly and degrades safely when window/AudioContext are absent", async () => {
    const engine = new LoveLanguageSoundEngine();
    engine.setMusicVolume(1.8);
    assert.equal(engine.getSnapshot().musicVolume, 1);
    engine.setMusicVolume(-0.5);
    assert.equal(engine.getSnapshot().musicVolume, 0);

    engine.setEffectsVolume(0.72);
    assert.equal(engine.getSnapshot().effectsVolume, 0.72);

    engine.setMuted(true);
    assert.equal(engine.getSnapshot().muted, true);

    const unlocked = await engine.unlockAndEnable();
    assert.equal(unlocked, false);

    // Every SFX cue must be a safe no-op outside a browser gesture
    engine.playOpeningChime();
    engine.playTypingClick();
    engine.playGenerateClick();
    engine.playTranslationPulse();
    engine.playWordWhoosh();
    engine.playSparkle();
    engine.playPetalForm();
    engine.playBloomChime();
    engine.playCameraWhoosh();
    engine.playFinalReveal();
    engine.dispose();
  });
});
