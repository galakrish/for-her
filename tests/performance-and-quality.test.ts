import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AdaptiveQualityMonitor,
  detectInitialQualityTier,
  QUALITY_CHANGE_COOLDOWN_MS,
  QUALITY_PROFILES,
} from "../lib/performance/qualityManager";
import {
  allocateEntriesToTiles,
  clearTypographyLayoutCache,
  getTypographyLayoutCacheSize,
} from "../lib/three/typographyAtlas";
import type { TypographicPhraseEntry } from "../lib/three/unicodeFonts";

describe("Part 9 quality-first Ultra-HD profiles & hysteresis monitor", () => {
  it("scales Ultra-HD texture resolution & particles high > medium > low with 6 unique petals everywhere", () => {
    const h = QUALITY_PROFILES.high;
    const m = QUALITY_PROFILES.medium;
    const l = QUALITY_PROFILES.low;

    assert.equal(h.petalWidth, 2048);
    assert.equal(h.petalHeight, 3072);
    assert.ok(h.petalWidth > m.petalWidth && m.petalWidth > l.petalWidth);
    assert.ok(h.swarmCount > m.swarmCount && m.swarmCount > l.swarmCount);
    assert.ok(h.pollenCount > m.pollenCount && m.pollenCount > l.pollenCount);
    assert.ok(h.backdrop.stars > m.backdrop.stars && m.backdrop.stars > l.backdrop.stars);
    assert.ok(h.backdrop.petals > m.backdrop.petals && m.backdrop.petals > l.backdrop.petals);
    assert.equal(h.uniquePetalTiles, 6);
    assert.equal(m.uniquePetalTiles, 6);
    assert.equal(l.uniquePetalTiles, 6);
    // Single crisp typographic layer over translucent subsurface membrane (no blurry double-print!)
    assert.equal(h.innerDepthLayer, false);
    assert.equal(m.innerDepthLayer, false);
    assert.equal(l.innerDepthLayer, false);
    assert.equal(h.bloomEnabled, true);
    assert.equal(m.bloomEnabled, true);
    assert.equal(l.bloomEnabled, false);
    assert.equal(l.showFloorReflection, true);
  });

  it("prioritizes Ultra HD on desktop and High HD on capable mobile devices", () => {
    assert.equal(
      detectInitialQualityTier({ prefersReducedMotion: true, isMobile: false }),
      "high"
    );
    assert.equal(detectInitialQualityTier({ isMobile: false, maxTextureSize: 4096 }), "high");
    assert.equal(detectInitialQualityTier({ isMobile: false, maxTextureSize: 2048 }), "low");
    assert.equal(
      detectInitialQualityTier({ isMobile: true, deviceMemory: 6, hardwareConcurrency: 8 }),
      "medium"
    );
    assert.equal(
      detectInitialQualityTier({ isMobile: true, deviceMemory: 2, hardwareConcurrency: 4 }),
      "low"
    );
  });

  it("prevents rapid quality thrashing via cooldown and only steps down on severe FPS drop", () => {
    const mon = new AdaptiveQualityMonitor("high", 0);

    // Tab-switch spike (delta > 0.5s) must be ignored
    for (let i = 0; i < 60; i++) {
      assert.equal(mon.recordFrame(2.5, 10_000 + i * 20), null);
    }
    assert.equal(mon.getTier(), "high");

    // 20 fps (0.05s) must NOT downgrade quality since visual quality takes priority over FPS
    for (let i = 0; i < 60; i++) {
      assert.equal(mon.recordFrame(0.05, QUALITY_CHANGE_COOLDOWN_MS + 500 + i * 50), null);
    }
    assert.equal(mon.getTier(), "high");

    // Critically sluggish (<12 fps -> 0.1s) before cooldown elapsed must NOT switch
    let changed: string | null = null;
    for (let i = 0; i < 50; i++) {
      changed = mon.recordFrame(0.1, 1000 + i * 100);
    }
    assert.equal(changed, null);
    assert.equal(mon.getTier(), "high");

    // After cooldown elapsed, sustained <12 fps steps down one tier (high -> medium)
    let downgraded: string | null = null;
    for (let i = 0; i < 55; i++) {
      const res = mon.recordFrame(0.1, QUALITY_CHANGE_COOLDOWN_MS + 5000 + i * 100);
      if (res) downgraded = res;
    }
    assert.equal(downgraded, "medium");
    assert.equal(mon.getTier(), "medium");

    // Immediate second burst inside cooldown must NOT drop to low right away
    for (let i = 0; i < 55; i++) {
      assert.equal(mon.recordFrame(0.1, QUALITY_CHANGE_COOLDOWN_MS + 11500 + i * 100), null);
    }
    assert.equal(mon.getTier(), "medium");
  });
});

describe("Typography layout cache", () => {
  it("memoizes repeated tile allocations in a bounded cache", () => {
    clearTypographyLayoutCache();
    assert.equal(getTypographyLayoutCacheSize(), 0);

    const sample: TypographicPhraseEntry[] = Array.from({ length: 12 }, (_, i) => ({
      id: `test:${i}`,
      text: `Word ${i}`,
      languageName: `Lang ${i}`,
      code: `l${i}`,
      direction: "ltr",
      scriptCode: "Latn",
      origin: "catalogue_script_preview",
    }));

    const a = allocateEntriesToTiles(sample, 6, 120);
    const b = allocateEntriesToTiles(sample, 6, 120);
    assert.strictEqual(a, b, "Identical input layout should return cached reference");
    assert.equal(getTypographyLayoutCacheSize(), 1);
    assert.equal(a.report.guaranteedUniquePlacedCount, 12);
    clearTypographyLayoutCache();
  });
});
