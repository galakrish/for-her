export type QualityMode = "auto" | "high" | "medium" | "low";
export type ResolvedQualityTier = "high" | "medium" | "low";

export interface QualityProfile {
  tier: ResolvedQualityTier;
  label: string;
  petalWidth: number;
  petalHeight: number;
  leafWidth: number;
  leafHeight: number;
  atlasWidth: number;
  atlasHeight: number;
  uniquePetalTiles: number;
  innerDepthLayer: boolean;
  slotsPerTile: number;
  atlasCols: number;
  atlasRows: number;
  swarmCount: number;
  reflectionSwarmCount: number;
  pollenCount: number;
  reflectionPollenCount: number;
  showFloorReflection: boolean;
  richLighting: boolean;
  bloomEnabled: boolean;
  maxDpr: number;
  maxAnisotropy: number;
  antialias: boolean;
  backdrop: {
    stars: number;
    petals: number;
    bokeh: number;
    trails: number;
    hearts: number;
  };
}

/**
 * PART 9 — VISUAL QUALITY FIRST:
 * Even default "high" delivers Ultra-HD 2048×3072 textures per unique petal (all 6 unique!),
 * razor-sharp 2048×2048 floating word atlas, real post-processing bloom, hardware anisotropy,
 * and full reflective floor. We never silently drop users to blurry 512px textures!
 */
export const QUALITY_PROFILES: Record<ResolvedQualityTier, QualityProfile> = {
  high: {
    tier: "high",
    label: "Ultra HD",
    petalWidth: 2048,
    petalHeight: 3072,
    leafWidth: 1024,
    leafHeight: 2048,
    atlasWidth: 2048,
    atlasHeight: 2048,
    uniquePetalTiles: 6,
    innerDepthLayer: false, // Clean single crisp typographic layer over translucent subsurface membrane (no blurry double-print!)
    slotsPerTile: 220,
    atlasCols: 8,
    atlasRows: 16,
    swarmCount: 2800,
    reflectionSwarmCount: 950,
    pollenCount: 180,
    reflectionPollenCount: 80,
    showFloorReflection: true,
    richLighting: true,
    bloomEnabled: true,
    maxDpr: 2.5,
    maxAnisotropy: 16,
    antialias: true,
    backdrop: { stars: 96, petals: 18, bokeh: 10, trails: 5, hearts: 6 },
  },
  medium: {
    tier: "medium",
    label: "High HD",
    petalWidth: 1536,
    petalHeight: 2304,
    leafWidth: 768,
    leafHeight: 1536,
    atlasWidth: 2048,
    atlasHeight: 2048,
    uniquePetalTiles: 6,
    innerDepthLayer: false,
    slotsPerTile: 180,
    atlasCols: 8,
    atlasRows: 16,
    swarmCount: 1800,
    reflectionSwarmCount: 600,
    pollenCount: 120,
    reflectionPollenCount: 50,
    showFloorReflection: true,
    richLighting: true,
    bloomEnabled: true,
    maxDpr: 2.0,
    maxAnisotropy: 8,
    antialias: true,
    backdrop: { stars: 64, petals: 12, bokeh: 7, trails: 3, hearts: 4 },
  },
  low: {
    tier: "low",
    label: "Balanced",
    petalWidth: 1024,
    petalHeight: 1536,
    leafWidth: 512,
    leafHeight: 1024,
    atlasWidth: 1024,
    atlasHeight: 1024,
    uniquePetalTiles: 6,
    innerDepthLayer: false,
    slotsPerTile: 150,
    atlasCols: 8,
    atlasRows: 8,
    swarmCount: 900,
    reflectionSwarmCount: 0,
    pollenCount: 64,
    reflectionPollenCount: 0,
    showFloorReflection: true,
    richLighting: true,
    bloomEnabled: false,
    maxDpr: 1.5,
    maxAnisotropy: 4,
    antialias: true,
    backdrop: { stars: 38, petals: 8, bokeh: 4, trails: 2, hearts: 2 },
  },
};

export interface DeviceHints {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  isMobile?: boolean;
  prefersReducedMotion?: boolean;
  maxTextureSize?: number;
}

/**
 * Quality-first initial selection:
 * Desktops ALWAYS start at Ultra HD ("high"); mobile starts at High HD ("medium")
 * so typography remains razor-sharp across every device!
 */
export function detectInitialQualityTier(hints?: DeviceHints): ResolvedQualityTier {
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & { deviceMemory?: number })
      : undefined;
  const win = typeof window !== "undefined" ? window : undefined;

  const memory = hints?.deviceMemory ?? nav?.deviceMemory;
  const isMobile =
    hints?.isMobile ??
    (win
      ? win.matchMedia("(pointer: coarse)").matches ||
        /Android|iPhone|iPad|iPod|Mobile/i.test(nav?.userAgent ?? "")
      : false);
  const maxTex = hints?.maxTextureSize;

  if (maxTex !== undefined && maxTex <= 2048) return "low";
  if (isMobile && memory !== undefined && memory <= 3) return "low";
  if (isMobile) return "medium";
  return "high";
}

export const QUALITY_CHANGE_COOLDOWN_MS = 12000;
const DOWNGRADE_FPS_THRESHOLD = 12; // Only downgrade if dangerously sluggish (visual quality takes priority!)
const UPGRADE_FPS_THRESHOLD = 48;
const SAMPLE_WINDOW_SIZE = 60;
const MIN_SAMPLES_TO_ADJUST = 45;

export class AdaptiveQualityMonitor {
  private currentTier: ResolvedQualityTier;
  private lastChangeAtMs: number;
  private frameTimesMs: number[] = [];
  private smoothedFps = 60;

  constructor(initialTier: ResolvedQualityTier = "high", nowMs = 0) {
    this.currentTier = initialTier;
    this.lastChangeAtMs = nowMs;
  }

  public getTier(): ResolvedQualityTier {
    return this.currentTier;
  }

  public setTier(tier: ResolvedQualityTier, nowMs = Date.now()): void {
    this.currentTier = tier;
    this.lastChangeAtMs = nowMs;
    this.frameTimesMs = [];
  }

  public getSmoothedFps(): number {
    return Math.round(this.smoothedFps);
  }

  public recordFrame(deltaSec: number, nowMs: number): ResolvedQualityTier | null {
    if (!Number.isFinite(deltaSec) || deltaSec <= 0 || deltaSec > 0.5) {
      return null;
    }

    const dtMs = deltaSec * 1000;
    this.frameTimesMs.push(dtMs);
    if (this.frameTimesMs.length > SAMPLE_WINDOW_SIZE) {
      this.frameTimesMs.shift();
    }

    const instantFps = 1000 / Math.max(1, dtMs);
    this.smoothedFps = this.smoothedFps * 0.88 + instantFps * 0.12;

    if (this.frameTimesMs.length < MIN_SAMPLES_TO_ADJUST) return null;
    if (nowMs - this.lastChangeAtMs < QUALITY_CHANGE_COOLDOWN_MS) return null;

    const avgMs =
      this.frameTimesMs.reduce((sum, v) => sum + v, 0) / this.frameTimesMs.length;
    const avgFps = 1000 / Math.max(1, avgMs);

    if (avgFps < DOWNGRADE_FPS_THRESHOLD) {
      const next: ResolvedQualityTier | null =
        this.currentTier === "high"
          ? "medium"
          : this.currentTier === "medium"
            ? "low"
            : null;
      if (next) {
        this.currentTier = next;
        this.lastChangeAtMs = nowMs;
        this.frameTimesMs = [];
        return next;
      }
    } else if (
      avgFps > UPGRADE_FPS_THRESHOLD &&
      nowMs - this.lastChangeAtMs >= QUALITY_CHANGE_COOLDOWN_MS * 1.5
    ) {
      const next: ResolvedQualityTier | null =
        this.currentTier === "low"
          ? "medium"
          : this.currentTier === "medium"
            ? "high"
            : null;
      if (next) {
        this.currentTier = next;
        this.lastChangeAtMs = nowMs;
        this.frameTimesMs = [];
        return next;
      }
    }

    return null;
  }
}

export function detectWebGLSupport(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return true;
  }
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("experimental-webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}
