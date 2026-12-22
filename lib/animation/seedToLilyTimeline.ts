import gsap from "gsap";

export interface SeedToLilyState {
  sceneIndex: number; // 1..9
  // Scene 1: Soil + seed placement + golden dust
  soilOpacity: number; // 0..1
  seedOpacity: number; // 0..1
  seedDrop: number; // 0 (hovering above) -> 1 (nestled in soil dimple)
  goldenDustOpacity: number; // 0..1
  // Scene 2: Soil cutaway reveals seed & growing roots
  soilCutaway: number; // 0 (solid dark soil) -> 1 (translucent cutaway revealing roots)
  rootGrowth: number; // 0..1 (draws all 5 root tubes tip-by-tip!)
  // Scene 3: First sprout + two unfolding cotyledons + warm sunlight shaft
  soilPart: number; // 0..1 (soil subtly opens around shoot)
  sproutGrowth: number; // 0..1
  cotyledonOpen: number; // 0..1
  sunlightShaft: number; // 0..1
  // Scene 4: Real curved stem extrusion + 5 leaves unfolding
  stemDraw: number; // 0..1 (draws TubeGeometry along CatmullRomCurve3!)
  leafGrowth: number; // 0..1 (staggered sequential leaf unfurling)
  // Scene 5: Swelling ribbed lily bud swaying in breeze
  budScale: number; // 0..1
  budOpacity: number; // 0..1
  budBlush: number; // 0..1 (first blush-pink & pearl-white highlights)
  // Scene 6: First multilingual words appear in space around the bud
  swarmVisibility: number; // 0..1
  swarmGather: number; // 0 (drifting lanes) -> 1 (physically seated on curved petals)
  swarmEchoFade: number; // 1 (full swirl) -> 0.2 (delicate ambient echoes in final reveal)
  // Scene 7: Petals construct physically base->tip from words as bud opens/recedes
  petalBuild: number; // 0..1 (shader wipe base->tip with champagne-gold leading edge!)
  // Scene 8: Six petals unfold organically with staggered timing + stamens emerge
  petalOpen0: number;
  petalOpen1: number;
  petalOpen2: number;
  petalOpen3: number;
  petalOpen4: number;
  petalOpen5: number;
  stamenReveal: number; // 0..1
  bloomLighting: number; // 0..1
  // Scene 9: Final reveal — soil dissolves into subtle reflective obsidian mirror floor
  soilToMirror: number; // 0 (soil mound) -> 1 (obsidian mirror floor!)
  finalRevealOpacity: number; // 0..1
}

export interface StoryChapter {
  index: number;
  label: string;
  startSec: number;
  title: string;
  caption: string | null;
}

export interface PoeticCue {
  startSec: number;
  endSec: number;
  text: string;
}

/**
 * Pure cinematic story phrases displayed one at a time during the full-screen
 * opening experience — ZERO scene numbers or technical labels!
 */
export const IMMERSIVE_POETIC_PHRASES: readonly PoeticCue[] = [
  { startSec: 0.2, endSec: 7.0, text: "Every beautiful feeling begins somewhere." },
  { startSec: 7.4, endSec: 15.0, text: "Some feelings grow beyond words." },
  { startSec: 15.5, endSec: 23.4, text: "Across a thousand languages, one feeling remains." },
  { startSec: 23.9, endSec: 31.6, text: "And every word leads to you." },
] as const;

export const STORY_CHAPTERS: readonly StoryChapter[] = [
  {
    index: 1,
    label: "1. Beginning",
    startSec: 0.0,
    title: "The Beginning",
    caption: "Every beautiful feeling begins somewhere.",
  },
  {
    index: 2,
    label: "2. Roots",
    startSec: 3.2,
    title: "Planetary Roots",
    caption: null,
  },
  {
    index: 3,
    label: "3. Sprout",
    startSec: 6.2,
    title: "The First Sprout",
    caption: "Some feelings grow beyond words.",
  },
  {
    index: 4,
    label: "4. Stem",
    startSec: 9.4,
    title: "Growing Stem",
    caption: null,
  },
  {
    index: 5,
    label: "5. Bud",
    startSec: 13.0,
    title: "The Lily Bud",
    caption: null,
  },
  {
    index: 6,
    label: "6. Sun",
    startSec: 16.2,
    title: "Typographic Sun",
    caption: "Across a thousand languages, one feeling remains.",
  },
  {
    index: 7,
    label: "7. Forming",
    startSec: 19.6,
    title: "Lily Awakening",
    caption: null,
  },
  {
    index: 8,
    label: "8. Bloom",
    startSec: 23.4,
    title: "The Great Bloom",
    caption: "And every word leads to you.",
  },
  {
    index: 9,
    label: "9. Reveal",
    startSec: 27.8,
    title: "Celestial Garden",
    caption: "Different languages. Different words. One feeling. You.",
  },
] as const;

export const STORY_TOTAL_DURATION_SEC = 32.0;

export function createInitialSeedToLilyState(startCompleted = false): SeedToLilyState {
  if (startCompleted) {
    return {
      sceneIndex: 9,
      soilOpacity: 1,
      seedOpacity: 0,
      seedDrop: 1,
      goldenDustOpacity: 0.65,
      soilCutaway: 0,
      rootGrowth: 1,
      soilPart: 1,
      sproutGrowth: 1,
      cotyledonOpen: 1,
      sunlightShaft: 0,
      stemDraw: 1,
      leafGrowth: 1,
      budScale: 1,
      budOpacity: 0,
      budBlush: 1,
      swarmVisibility: 1,
      swarmGather: 1,
      swarmEchoFade: 0.18,
      petalBuild: 1,
      petalOpen0: 1,
      petalOpen1: 1,
      petalOpen2: 1,
      petalOpen3: 1,
      petalOpen4: 1,
      petalOpen5: 1,
      stamenReveal: 1,
      bloomLighting: 1,
      soilToMirror: 0,
      finalRevealOpacity: 1,
    };
  }
  return {
    sceneIndex: 1,
    soilOpacity: 0,
    seedOpacity: 0,
    seedDrop: 0,
    goldenDustOpacity: 0,
    soilCutaway: 0,
    rootGrowth: 0,
    soilPart: 0,
    sproutGrowth: 0,
    cotyledonOpen: 0,
    sunlightShaft: 0,
    stemDraw: 0,
    leafGrowth: 0,
    budScale: 0,
    budOpacity: 0,
    budBlush: 0,
    swarmVisibility: 0,
    swarmGather: 0,
    swarmEchoFade: 1,
    petalBuild: 0,
    petalOpen0: 0,
    petalOpen1: 0,
    petalOpen2: 0,
    petalOpen3: 0,
    petalOpen4: 0,
    petalOpen5: 0,
    stamenReveal: 0,
    bloomLighting: 0,
    soilToMirror: 0,
    finalRevealOpacity: 0,
  };
}

export function buildSeedToLilyTimeline(
  target: SeedToLilyState,
  callbacks?: {
    onSceneChange?: (sceneIndex: number) => void;
    onComplete?: () => void;
  }
): gsap.core.Timeline {
  const setScene = (idx: number) => {
    target.sceneIndex = idx;
    callbacks?.onSceneChange?.(idx);
  };

  Object.assign(target, createInitialSeedToLilyState(false));

  const tl = gsap.timeline({
    paused: true,
    onComplete: callbacks?.onComplete,
  });

  // SCENE 1 — THE BEGINNING (0.0 – 3.2s)
  tl.call(() => setScene(1), [], 0.0)
    .to(target, { soilOpacity: 1, duration: 1.2, ease: "sine.out" }, 0.15)
    .to(target, { goldenDustOpacity: 0.9, duration: 1.5, ease: "sine.out" }, 0.5)
    .to(target, { seedOpacity: 1, duration: 0.65, ease: "power2.out" }, 0.85)
    .to(target, { seedDrop: 1, duration: 1.55, ease: "power2.inOut" }, 1.1)

    // SCENE 2 — THE SEED (3.2 – 6.2s)
    .call(() => setScene(2), [], 3.2)
    .to(target, { soilCutaway: 1, duration: 1.15, ease: "power2.inOut" }, 3.2)
    .to(target, { rootGrowth: 1, duration: 2.35, ease: "power1.inOut" }, 3.65)

    // SCENE 3 — THE FIRST SPROUT (6.2 – 9.4s)
    .call(() => setScene(3), [], 6.2)
    .to(target, { soilCutaway: 0.18, soilPart: 1, duration: 1.2, ease: "power2.out" }, 6.2)
    .to(target, { sunlightShaft: 0.95, duration: 1.6, ease: "sine.out" }, 6.3)
    .to(target, { sproutGrowth: 1, duration: 1.9, ease: "power2.out" }, 6.5)
    .to(target, { cotyledonOpen: 1, duration: 1.45, ease: "back.out(1.2)" }, 7.65)

    // SCENE 4 — GROWING STEM (9.4 – 13.0s)
    .call(() => setScene(4), [], 9.4)
    .to(target, { sunlightShaft: 0.55, duration: 1.5, ease: "sine.inOut" }, 9.4)
    .to(target, { stemDraw: 1, duration: 3.1, ease: "power1.inOut" }, 9.5)
    .to(target, { leafGrowth: 1, duration: 2.65, ease: "power2.out" }, 10.1)

    // SCENE 5 — THE LILY BUD (13.0 – 16.2s)
    .call(() => setScene(5), [], 13.0)
    .to(target, { budOpacity: 1, duration: 0.7, ease: "sine.out" }, 13.0)
    .to(target, { budScale: 1, duration: 2.4, ease: "power2.out" }, 13.05)
    .to(target, { budBlush: 1, duration: 1.85, ease: "sine.inOut" }, 14.1)

    // SCENE 6 — WORDS BEGIN APPEARING (16.2 – 19.6s)
    .call(() => setScene(6), [], 16.2)
    .to(target, { swarmVisibility: 1, duration: 1.4, ease: "power2.out" }, 16.2)
    .to(target, { swarmGather: 0.42, duration: 2.8, ease: "power1.inOut" }, 16.6)
    .to(target, { sunlightShaft: 0.15, duration: 1.8, ease: "sine.inOut" }, 16.4)

    // SCENE 7 — PETALS FORM FROM WORDS (19.6 – 23.4s)
    .call(() => setScene(7), [], 19.6)
    .to(target, { swarmGather: 1, duration: 2.65, ease: "power3.inOut" }, 19.6)
    .to(target, { petalBuild: 1, duration: 2.8, ease: "power2.inOut" }, 20.1)
    .to(target, { budOpacity: 0, duration: 1.8, ease: "power2.inOut" }, 20.9)
    .to(target, { swarmEchoFade: 0.28, duration: 1.7, ease: "sine.inOut" }, 21.8)

    // SCENE 8 — THE GREAT BLOOM (23.4 – 27.8s) — staggered per petal!
    .call(() => setScene(8), [], 23.4)
    .to(target, { petalOpen0: 1, duration: 2.5, ease: "power2.inOut" }, 23.4)
    .to(target, { petalOpen2: 1, duration: 2.55, ease: "power2.inOut" }, 23.62)
    .to(target, { petalOpen1: 1, duration: 2.6, ease: "power2.inOut" }, 23.82)
    .to(target, { petalOpen3: 1, duration: 2.55, ease: "power2.inOut" }, 24.15)
    .to(target, { petalOpen5: 1, duration: 2.5, ease: "power2.inOut" }, 24.34)
    .to(target, { petalOpen4: 1, duration: 2.6, ease: "power2.inOut" }, 24.52)
    .to(target, { stamenReveal: 1, duration: 1.85, ease: "power2.out" }, 24.6)
    .to(target, { bloomLighting: 1, duration: 2.4, ease: "sine.inOut" }, 23.8)

    // SCENE 9 — CELESTIAL GARDEN REVEAL (27.8 – 32.0s)
    // Keep the miniature enchanted garden island & planet roots visible beneath the lily!
    .call(() => setScene(9), [], 27.8)
    .to(target, { soilCutaway: 0, soilToMirror: 0, seedOpacity: 0, duration: 2.0, ease: "power2.inOut" }, 27.8)
    .to(target, { swarmEchoFade: 0.18, goldenDustOpacity: 0.65, duration: 2.0, ease: "sine.out" }, 28.0)
    .to(target, { finalRevealOpacity: 1, duration: 1.8, ease: "power2.out" }, 29.0);

  return tl;
}

export function evaluateSeedToLilyAtTime(timeSec: number): SeedToLilyState {
  const state = createInitialSeedToLilyState(false);
  const tl = buildSeedToLilyTimeline(state);
  tl.totalTime(Math.max(0, Math.min(STORY_TOTAL_DURATION_SEC, timeSec)), true);
  tl.kill();
  return state;
}

/**
 * Reads individual staggered petal open factor (0..1) for petal index 0..5.
 */
export function getPetalOpenValue(state: SeedToLilyState, petalIndex: number): number {
  switch (petalIndex) {
    case 0:
      return state.petalOpen0;
    case 1:
      return state.petalOpen1;
    case 2:
      return state.petalOpen2;
    case 3:
      return state.petalOpen3;
    case 4:
      return state.petalOpen4;
    default:
      return state.petalOpen5;
  }
}
