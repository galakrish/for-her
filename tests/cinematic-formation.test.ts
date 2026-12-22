import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CINEMATIC_CAMERA_SHOTS,
  computePetalFocusCameraPose,
  computePetalPhraseFocusPose,
  evaluateStoryCameraAtTime,
  getCameraShotById,
} from "../lib/animation/cameraDirector";
import {
  LoveLanguageNarrationEngine,
  NARRATION_SCRIPT,
} from "../lib/audio/narrationEngine";
import { findPhraseSpotAtUv, type PlacedPhraseSpot } from "../lib/three/typographyAtlas";
import {
  createInitialSeedToLilyState,
  evaluateSeedToLilyAtTime,
  getPetalOpenValue,
  IMMERSIVE_POETIC_PHRASES,
  STORY_CHAPTERS,
  STORY_TOTAL_DURATION_SEC,
} from "../lib/animation/seedToLilyTimeline";
import {
  buildSculptedLilyPetalGeometry,
  computePetalBloomTilt,
  evaluateLilyPetalWorldPoint,
  getLilyPetalSpecs,
} from "../lib/three/lilyGeometry";
import { buildSceneAssetSignature } from "../lib/three/assetPreloader";
import {
  evaluateHeartPoint,
  SUN_CENTER,
  SUN_TILT,
} from "../lib/three/typographicSun";
import type { TranslationVerificationRecord } from "../lib/three/phraseSource";
import type { TypographicPhraseEntry } from "../lib/three/unicodeFonts";
import { PLANET_ROOT_SPECS } from "../components/lily/PlanetRoots";

describe("Part 12 celestial Seed-to-Lily timeline, poetic cues & planet roots", () => {
  it("choreographs every stage while keeping the enchanted garden island and planet roots anchored", () => {
    assert.equal(STORY_CHAPTERS.length, 9);
    assert.deepEqual(
      IMMERSIVE_POETIC_PHRASES.map((p) => p.text),
      [
        "Every beautiful feeling begins somewhere.",
        "Some feelings grow beyond words.",
        "Across a thousand languages, one feeling remains.",
        "And every word leads to you.",
      ]
    );
    // Poetic opening lines must never expose scene numbers or technical labels
    for (const cue of IMMERSIVE_POETIC_PHRASES) {
      assert.equal(/scene\s*\d/i.test(cue.text), false);
    }

    const s0 = createInitialSeedToLilyState(false);
    assert.equal(s0.sceneIndex, 1);
    assert.equal(s0.seedDrop, 0);
    assert.equal(s0.rootGrowth, 0);
    assert.equal(s0.sproutGrowth, 0);
    assert.equal(s0.stemDraw, 0);
    assert.equal(s0.budScale, 0);
    assert.equal(s0.petalBuild, 0);

    const s1 = evaluateSeedToLilyAtTime(2.6);
    assert.ok(s1.soilOpacity > 0.9);
    assert.ok(s1.seedOpacity > 0.9);
    assert.ok(s1.seedDrop > 0.8);

    const s2 = evaluateSeedToLilyAtTime(5.4);
    assert.ok(s2.soilCutaway > 0.8);
    assert.ok(s2.rootGrowth > 0.65);

    const s3 = evaluateSeedToLilyAtTime(8.8);
    assert.ok(s3.sproutGrowth > 0.8);
    assert.ok(s3.cotyledonOpen > 0.7);
    assert.ok(s3.sunlightShaft > 0.7);

    const s4 = evaluateSeedToLilyAtTime(12.2);
    assert.ok(s4.stemDraw > 0.85);
    assert.ok(s4.leafGrowth > 0.7);

    const s5 = evaluateSeedToLilyAtTime(15.6);
    assert.ok(s5.budScale > 0.9);
    assert.ok(s5.budOpacity > 0.9);
    assert.ok(s5.budBlush > 0.65);

    const s6 = evaluateSeedToLilyAtTime(18.8);
    assert.ok(s6.swarmVisibility > 0.9);

    const s7 = evaluateSeedToLilyAtTime(22.4);
    assert.ok(s7.petalBuild > 0.75);
    assert.ok(s7.budOpacity < 0.25);

    const s8 = evaluateSeedToLilyAtTime(25.0);
    assert.ok(
      getPetalOpenValue(s8, 0) > getPetalOpenValue(s8, 4),
      "Expected outer petal 0 to open ahead of inner petal 4"
    );
    assert.ok(s8.stamenReveal > 0.1);

    // Scene 9: Enchanted garden island & roots remain visible (soilToMirror === 0, soilOpacity === 1)
    const s9 = evaluateSeedToLilyAtTime(STORY_TOTAL_DURATION_SEC);
    assert.equal(s9.petalBuild, 1);
    for (let i = 0; i < 6; i++) {
      assert.equal(getPetalOpenValue(s9, i), 1);
    }
    assert.equal(s9.stamenReveal, 1);
    assert.equal(s9.soilToMirror, 0);
    assert.equal(s9.soilOpacity, 1);
    assert.equal(s9.finalRevealOpacity, 1);
  });

  it("defines all 8 planet-name root curves beneath the enchanted garden island", () => {
    assert.deepEqual(
      PLANET_ROOT_SPECS.map((r) => r.name),
      ["MERCURY", "VENUS", "EARTH", "MARS", "JUPITER", "SATURN", "URANUS", "NEPTUNE"]
    );
    for (const root of PLANET_ROOT_SPECS) {
      assert.ok(root.points.length >= 4);
      const startY = root.points[0][1];
      const endY = root.points[root.points.length - 1][1];
      assert.ok(endY < startY, `Planet root ${root.name} must extend downward`);
    }
  });
});

describe("Cinematic 10-shot camera director & full-composition framing", () => {
  it("frames the complete celestial composition (sun + lily + island + planet roots) cleanly", () => {
    assert.equal(CINEMATIC_CAMERA_SHOTS.length, 10);
    const full = getCameraShotById("full_reveal");
    assert.ok(full.position[2] >= 18, "Full composition camera must frame distant elevated sun + lily + roots");

    for (const shot of CINEMATIC_CAMERA_SHOTS) {
      assert.ok(shot.position.every(Number.isFinite));
      assert.ok(shot.target.every(Number.isFinite));
      assert.ok(shot.durationSec > 0);
    }

    for (let t = 0; t <= STORY_TOTAL_DURATION_SEC; t += 1.0) {
      const pose = evaluateStoryCameraAtTime(t);
      assert.ok(pose.position.every(Number.isFinite));
      assert.ok(pose.target.every(Number.isFinite));
    }
  });

  it("computes valid outward petal focus poses and unique tileIndex 0..5 for all 6 petals", () => {
    const specs = getLilyPetalSpecs();
    assert.equal(specs.length, 6);
    assert.deepEqual(
      specs.map((s) => s.tileIndex),
      [0, 1, 2, 3, 4, 5]
    );

    for (const spec of specs) {
      const budTilt = computePetalBloomTilt(spec, 0);
      const openTilt = computePetalBloomTilt(spec, 1);
      assert.ok(openTilt > budTilt);

      const budPt = evaluateLilyPetalWorldPoint(spec, 0.85, 0.5, 0);
      const openPt = evaluateLilyPetalWorldPoint(spec, 0.85, 0.5, 1);
      assert.ok(Math.hypot(openPt.x, openPt.z) > Math.hypot(budPt.x, budPt.z));

      const pose = computePetalFocusCameraPose(spec, Math.PI / 4, 1, 2.05);
      assert.ok(pose.position.every(Number.isFinite));
      assert.ok(pose.target.every(Number.isFinite));
    }
  });

  it("places the distant elevated diagonal language sun high behind the lily and mirrors back-petal UVs", () => {
    assert.ok(SUN_CENTER[1] >= 7, `Expected elevated sun above lily, got y=${SUN_CENTER[1]}`);
    assert.ok(SUN_CENTER[2] <= -18, `Expected distant sun behind lily, got z=${SUN_CENTER[2]}`);
    assert.ok(SUN_TILT[0] !== 0 || SUN_TILT[1] !== 0, "Expected non-zero diagonal sun tilt");

    const spec = getLilyPetalSpecs()[0];
    const front = buildSculptedLilyPetalGeometry(spec, 0.006, 12, 8, false);
    const back = buildSculptedLilyPetalGeometry(spec, -0.006, 12, 8, true);

    const fUv = front.getAttribute("uv");
    const bUv = back.getAttribute("uv");
    assert.equal(fUv.count, bUv.count);
    for (let i = 0; i < fUv.count; i++) {
      assert.ok(
        Math.abs(fUv.getX(i) + bUv.getX(i) - 1.0) < 1e-4,
        "Back-face UV X must mirror front-face UV X so text is never backwards from behind"
      );
      assert.ok(Math.abs(fUv.getY(i) - bUv.getY(i)) < 1e-4);
    }

    const fIdx = front.getIndex();
    const bIdx = back.getIndex();
    assert.ok(fIdx && bIdx);
    // Winding flipped on back surface so FrontSide renders cleanly outward
    assert.notEqual(fIdx.getX(1), bIdx.getX(1));

    front.dispose();
    back.dispose();
  });

  it("produces deterministic content-addressed preload signatures sensitive to tier and entries", () => {
    const entries: TypographicPhraseEntry[] = [
      {
        id: "verified:eng",
        code: "eng",
        languageName: "English",
        nativeName: "English",
        text: "I love you",
        scriptCode: "Latn",
        direction: "ltr",
        origin: "verified_translation",
      },
    ];
    const records: TranslationVerificationRecord[] = [
      {
        catalogId: "eng",
        languageCode: "eng",
        iso639_1: "en",
        iso639_2: "eng",
        geoLanguageCode: "eng",
        languageName: "English",
        nativeName: "English",
        scriptCode: "Latn",
        direction: "ltr",
        countries: ["United States"],
        countryCount: 1,
        originalText: "I love you",
        translatedPhrase: "I love you",
        translationProvider: "curated",
        translationStatus: "COMMUNITY_VERIFIED",
        displayStatus: "COMMUNITY_VERIFIED",
        sourceCitation: null,
        verificationStatus: "verified",
        notes: null,
        placedOnFlower: true,
      },
    ];

    const sHighA = buildSceneAssetSignature(entries, records, "high");
    const sHighB = buildSceneAssetSignature(entries, records, "high");
    const sMed = buildSceneAssetSignature(entries, records, "medium");
    const sChanged = buildSceneAssetSignature(
      [{ ...entries[0], text: "Te amo" }],
      records,
      "high"
    );

    assert.equal(sHighA, sHighB);
    assert.notEqual(sHighA, sMed);
    assert.notEqual(sHighA, sChanged);
  });

  it("matches only individual petal phrases via bounding-box hit testing and computes opposite front/back focus poses", () => {
    const spots: PlacedPhraseSpot[] = [
      {
        entryId: "verified:spa",
        tileIndex: 0,
        u: 0.45,
        v: 0.52,
        halfU: 0.015,
        halfV: 0.08,
        text: "Te amo",
        languageName: "Spanish",
        code: "es",
        petalLabel: "Outer Petal 1",
        isGuaranteed: true,
      },
      {
        entryId: "verified:fra",
        tileIndex: 0,
        u: 0.62,
        v: 0.48,
        halfU: 0.015,
        halfV: 0.09,
        text: "Je t'aime",
        languageName: "French",
        code: "fr",
        petalLabel: "Outer Petal 1",
        isGuaranteed: true,
      },
    ];

    const hitSpa = findPhraseSpotAtUv(spots, 0.452, 0.54, 0.008, 0.015);
    assert.equal(hitSpa?.entryId, "verified:spa");
    const hitFra = findPhraseSpotAtUv(spots, 0.618, 0.44, 0.008, 0.015);
    assert.equal(hitFra?.entryId, "verified:fra");
    // Empty margin between words MUST return null (never turn whole petal into one click box!)
    assert.equal(findPhraseSpotAtUv(spots, 0.2, 0.2, 0.008, 0.015), null);

    const spec = getLilyPetalSpecs()[0];
    const frontPose = computePetalPhraseFocusPose(spec, 0.45, 0.52, "front", 0, 1, 1.72);
    const backPose = computePetalPhraseFocusPose(spec, 0.45, 0.52, "back", 0, 1, 1.72);
    const distBetweenCameras = Math.hypot(
      frontPose.position[0] - backPose.position[0],
      frontPose.position[1] - backPose.position[1],
      frontPose.position[2] - backPose.position[2]
    );
    assert.ok(distBetweenCameras > 1.5, "Front and back phrase camera poses must face opposite sides");

    // Verify TypographicSun stays strictly decorative (zero onClick handlers, raycast disabled)
    const sunSrc = readFileSync(
      resolve(process.cwd(), "components/lily/TypographicSun.tsx"),
      "utf8"
    );
    assert.equal(sunSrc.includes("onClick="), false, "TypographicSun must not handle click events");
    assert.equal(sunSrc.includes("NO_RAYCAST"), true, "TypographicSun must disable raycasting");

    // Verify heart parametric curve symmetry & recognizable upright proportions
    const topCleft = evaluateHeartPoint(0);
    const bottomTip = evaluateHeartPoint(Math.PI);
    const rightLobe = evaluateHeartPoint(Math.PI / 2);
    const leftLobe = evaluateHeartPoint((3 * Math.PI) / 2);
    assert.ok(bottomTip.y > topCleft.y, "Heart tip must sit below top cleft in canvas space (y down)");
    assert.ok(Math.abs(rightLobe.x + leftLobe.x) < 1e-6, "Heart must be horizontally symmetric");
    assert.ok(rightLobe.x > 14 && leftLobe.x < -14, "Heart lobes must span wide recognizable silhouette");
    assert.equal(sunSrc.includes("You, my sunshine, Shravni"), true, "Dedication must appear above heart sun");

    // Verify DiscoveryCloud3D builds a true 15-lobe sculpted 3D white cumulus cloud (no rectangle/sphere/purple blob)
    const cloudSrc = readFileSync(
      resolve(process.cwd(), "components/lily/DiscoveryCloud3D.tsx"),
      "utf8"
    );
    assert.equal(cloudSrc.includes("cloud-3d-surface"), false, "Solid white cloud box must be removed");
    assert.equal(cloudSrc.includes("white-cloud-svg"), false, "Flat SVG cloud box replaced by true 3D lobes");
    assert.equal(cloudSrc.includes("IcosahedronGeometry"), true, "Displaced 3D cumulus lobe geometry must exist");
    assert.equal(cloudSrc.includes("Play Pronunciation"), true, "Cloud must include Play Pronunciation button");

    // Verify hot-pink (#FF4FA3) highlight & curved-surface uMagnify exist in WordLilyScene shader
    const sceneSrc = readFileSync(
      resolve(process.cwd(), "components/lily/WordLilyScene.tsx"),
      "utf8"
    );
    assert.equal(sceneSrc.includes("vec3(1.0, 0.31, 0.64)"), true, "Hot pink #FF4FA3 highlight must exist");
    assert.equal(sceneSrc.includes("uMagnify"), true, "Curved-surface phrase magnification must exist");

    // Verify exact 10-line narration script & SSR safety
    assert.equal(NARRATION_SCRIPT.length, 10);
    assert.equal(NARRATION_SCRIPT[0].text, "Every beautiful feeling begins somewhere.");
    assert.equal(NARRATION_SCRIPT[9].text, "You're my sunshine, Shravni.");
    const nar = new LoveLanguageNarrationEngine();
    nar.preloadVoices();
    assert.equal(nar.speakTranslation("Je t'aime", "fr", "French").ok, false);
    nar.cancelAll();
  });
});
