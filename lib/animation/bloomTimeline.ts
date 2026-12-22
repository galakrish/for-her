import gsap from "gsap";

export interface BloomSceneState {
  sceneIndex: number; // 1..6
  swarmVisibility: number; // 0..1 (Scene 2 fades fragments into view)
  formationProgress: number; // 0..1 (0 = scattered horizontal/diagonal/depth, 1 = aligned on petals)
  swarmBurstFade: number; // 1 = full flying words, 0.14 = quiet ambient echoes orbiting complete lily
  petalReveal: number; // 0..1 (Scene 3 materializes the 6 typographic petals)
  stemReveal: number; // 0..1 (Scene 4 grows green stem upward from mirror floor)
  leafReveal: number; // 0..1 (Scene 4 unfurls 4 lanceolate leaves)
  outerUnfold: number; // 0..1 (Scene 5 opens outer 3 tepals first)
  innerUnfold: number; // 0..1 (Scene 5 opens inner 3 petals slightly after)
  stamenReveal: number; // 0..1 (Scene 5 reveals stamens & champagne-gold anthers)
  floorGlow: number; // 0..1 (Scene 6 full mirror pool & lighting balance)
}

export interface BloomChapter {
  index: number;
  label: string;
  startSec: number;
  description: string;
}

export const BLOOM_CHAPTERS: readonly BloomChapter[] = [
  { index: 1, label: "1. Void", startSec: 0.0, description: "Dark midnight environment" },
  { index: 2, label: "2. Words", startSec: 1.0, description: "Floating multilingual words emerge" },
  { index: 3, label: "3. Petals", startSec: 3.4, description: "Six curved petals gradually form" },
  { index: 4, label: "4. Stem", startSec: 5.5, description: "Green stem and leaves appear" },
  { index: 5, label: "5. Unfold", startSec: 7.0, description: "Petals unfold naturally" },
  { index: 6, label: "6. Lily", startSec: 9.6, description: "Complete lily revealed" },
] as const;

export const BLOOM_TOTAL_DURATION_SEC = 10.6;

export function createInitialBloomState(startRevealed = false): BloomSceneState {
  if (startRevealed) {
    return {
      sceneIndex: 6,
      swarmVisibility: 1,
      formationProgress: 1,
      swarmBurstFade: 0.16,
      petalReveal: 1,
      stemReveal: 1,
      leafReveal: 1,
      outerUnfold: 1,
      innerUnfold: 1,
      stamenReveal: 1,
      floorGlow: 1,
    };
  }
  return {
    sceneIndex: 1,
    swarmVisibility: 0,
    formationProgress: 0,
    swarmBurstFade: 1,
    petalReveal: 0,
    stemReveal: 0,
    leafReveal: 0,
    outerUnfold: 0,
    innerUnfold: 0,
    stamenReveal: 0,
    floorGlow: 0.18,
  };
}

/**
 * Pure deterministic snapshot of the 6-scene bloom sequence at a given timestamp (seconds).
 * Useful both for immediate scene jumping and deterministic unit verification.
 */
export function evaluateBloomSceneAtTime(timeSec: number): BloomSceneState {
  const state = createInitialBloomState(false);
  const evalTl = buildBloomTimeline(state);
  evalTl.totalTime(Math.max(0, Math.min(BLOOM_TOTAL_DURATION_SEC, timeSec)), true);
  evalTl.kill();
  return state;
}

/**
 * Builds the 6-scene GSAP timeline matching Part 5:
 * Scene 1: Dark empty environment (0.0–1.0s)
 * Scene 2: Floating multilingual words emerge (1.0–3.4s)
 * Scene 3: Six petals gradually form (3.4–5.6s)
 * Scene 4: Green stem and leaves appear (5.5–7.1s)
 * Scene 5: Petals unfold naturally (7.0–9.6s)
 * Scene 6: Complete lily is revealed (9.6–10.6s)
 */
export function buildBloomTimeline(
  target: BloomSceneState,
  callbacks?: {
    onSceneChange?: (sceneIndex: number) => void;
    onComplete?: () => void;
  }
): gsap.core.Timeline {
  const setScene = (idx: number) => {
    target.sceneIndex = idx;
    callbacks?.onSceneChange?.(idx);
  };

  // Ensure starting values for Scene 1
  Object.assign(target, createInitialBloomState(false));

  const tl = gsap.timeline({
    paused: true,
    onComplete: callbacks?.onComplete,
  });

  // Scene 1: Dark void (0.0 - 1.0s)
  tl.call(() => setScene(1), [], 0.0)
    .to(target, { floorGlow: 0.3, duration: 0.9, ease: "sine.out" }, 0.0)

    // Scene 2: Floating multilingual words emerge horizontally, diagonally, and in depth
    .call(() => setScene(2), [], 1.0)
    .to(target, { swarmVisibility: 1, duration: 1.2, ease: "power2.out" }, 1.0)
    .to(target, { formationProgress: 0.42, duration: 2.2, ease: "power1.inOut" }, 1.2)

    // Scene 3: Six petals gradually form as fragments converge onto the curved bud surfaces
    .call(() => setScene(3), [], 3.4)
    .to(target, { formationProgress: 1.0, duration: 2.2, ease: "power3.inOut" }, 3.4)
    .to(target, { petalReveal: 1.0, duration: 1.8, ease: "power2.out" }, 3.9)
    .to(target, { swarmBurstFade: 0.22, duration: 1.4, ease: "power2.inOut" }, 4.5)

    // Scene 4: Green stem grows up from the reflective floor & leaves unfurl outward
    .call(() => setScene(4), [], 5.5)
    .to(target, { stemReveal: 1.0, duration: 1.35, ease: "power2.out" }, 5.5)
    .to(target, { leafReveal: 1.0, duration: 1.15, ease: "power2.out" }, 6.05)

    // Scene 5: Six petals unfold organically (outer tepals lead, inner petals follow, anthers glow)
    .call(() => setScene(5), [], 7.0)
    .to(target, { outerUnfold: 1.0, duration: 2.2, ease: "power2.inOut" }, 7.0)
    .to(target, { innerUnfold: 1.0, duration: 2.15, ease: "power2.inOut" }, 7.35)
    .to(target, { stamenReveal: 1.0, duration: 1.4, ease: "power2.out" }, 7.9)
    .to(target, { floorGlow: 0.92, duration: 1.8, ease: "sine.inOut" }, 7.6)

    // Scene 6: Complete lily revealed with subtle lingering word atmosphere
    .call(() => setScene(6), [], 9.6)
    .to(target, { swarmBurstFade: 0.16, floorGlow: 1.0, duration: 1.0, ease: "sine.out" }, 9.6);

  return tl;
}
