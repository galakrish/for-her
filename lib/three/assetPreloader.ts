import { QUALITY_PROFILES, type ResolvedQualityTier } from "../performance/qualityManager";
import type { TranslationVerificationRecord } from "./phraseSource";
import {
  allocateEntriesToTiles,
  renderPetalTypographyCanvas,
  waitForCanvasFontsReady,
  type PlacedPhraseSpot,
  type TypographyAllocationReport,
} from "./typographyAtlas";
import {
  renderTypographicSunAssets,
  type SunLanguageSpot,
} from "./typographicSun";
import type { TypographicPhraseEntry } from "./unicodeFonts";

export interface PreloadedSceneAssets {
  signature: string;
  tier: ResolvedQualityTier;
  petalCanvases: HTMLCanvasElement[];
  petalSpots: PlacedPhraseSpot[][];
  sunRingsCanvas: HTMLCanvasElement;
  sunRaysCanvas: HTMLCanvasElement;
  sunHaloCanvas: HTMLCanvasElement;
  sunSpots: SunLanguageSpot[];
  placedPetalIds: string[];
  skippedPetalIds: string[];
  report: TypographyAllocationReport;
  createdAt: number;
}

export interface PreloadProgressState {
  status: "idle" | "preparing" | "ready" | "error";
  progress: number; // 0..100
  errorMessage: string | null;
}

const cache = new Map<string, PreloadedSceneAssets>();
const inflight = new Map<string, Promise<PreloadedSceneAssets>>();

export function buildSceneAssetSignature(
  entries: TypographicPhraseEntry[],
  sunRecords: TranslationVerificationRecord[],
  tier: ResolvedQualityTier
): string {
  const eHash = entries.map((e) => `${e.id}:${e.text}`).join("|");
  const sHash = sunRecords.map((r) => r.catalogId).join("|");
  let h = 2166136261;
  const combined = `${tier}::${eHash}::${sHash}`;
  for (let i = 0; i < combined.length; i++) {
    h ^= combined.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${tier}-${entries.length}-${sunRecords.length}-${(h >>> 0).toString(36)}`;
}

export function getCachedPreloadedAssets(signature: string): PreloadedSceneAssets | null {
  return cache.get(signature) ?? null;
}

export function clearPreloadedAssetCache(): void {
  cache.clear();
  inflight.clear();
}

function yieldIdle(): Promise<void> {
  if (typeof window !== "undefined") {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof win.requestIdleCallback === "function") {
      return new Promise((resolve) => {
        win.requestIdleCallback!(() => resolve(), { timeout: 60 });
      });
    }
  }
  return new Promise((resolve) => setTimeout(resolve, 12));
}

async function runWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/**
 * Background asset preloader (PART 14):
 * Prepares Unicode fonts, all 6 unique double-sided "I love you" petal canvases,
 * and the distant elevated Language-Name Sun canvases BEFORE the visitor enters
 * the cinematic experience — yielding smoothly during the landing intro so the UI
 * stays responsive and ZERO loading overlays ever appear over the flower!
 *
 * Uses content-signature deduplication so re-renders, language selections, or
 * Replay clicks reuse the already-prepared cached assets instantly!
 */
export function preloadSceneAssets(params: {
  entries: TypographicPhraseEntry[];
  sunRecords: TranslationVerificationRecord[];
  tier: ResolvedQualityTier;
  maxTextureSize?: number;
  onProgress?: (progress: number) => void;
}): Promise<PreloadedSceneAssets> {
  const sig = buildSceneAssetSignature(params.entries, params.sunRecords, params.tier);
  const cached = cache.get(sig);
  if (cached) {
    params.onProgress?.(100);
    return Promise.resolve(cached);
  }
  const existing = inflight.get(sig);
  if (existing) {
    return existing;
  }

  const job = runWithRetry(async () => {
    const profile = QUALITY_PROFILES[params.tier];
    const maxGpuTex = params.maxTextureSize ?? 4096;
    const petalH = Math.min(profile.petalHeight, maxGpuTex);
    const petalW = Math.round(petalH * (profile.petalWidth / profile.petalHeight));
    const sunRes = Math.min(params.tier === "low" ? 1536 : 2048, maxGpuTex);

    params.onProgress?.(5);
    await waitForCanvasFontsReady();
    params.onProgress?.(14);
    await yieldIdle();

    const { tiles, report } = allocateEntriesToTiles(params.entries, 6, profile.slotsPerTile);
    const petalCanvases: HTMLCanvasElement[] = [];
    const petalSpots: PlacedPhraseSpot[][] = [];
    const placedPetalIds = new Set<string>();
    const skippedPetalIds = new Set<string>();

    for (let i = 0; i < 6; i++) {
      const rendered = renderPetalTypographyCanvas({
        width: petalW,
        height: petalH,
        tileIndex: i,
        entries: tiles[i].slots,
        tier: "primary",
      });
      petalCanvases.push(rendered.canvas);
      petalSpots.push(rendered.placedPositions);
      rendered.guaranteedPlacedIds.forEach((id) => placedPetalIds.add(id));
      rendered.skippedUnrenderableIds.forEach((id) => skippedPetalIds.add(id));
      params.onProgress?.(14 + Math.round(((i + 1) / 6) * 58));
      await yieldIdle();
    }

    const sunAssets = renderTypographicSunAssets(params.sunRecords, sunRes);
    params.onProgress?.(92);
    await yieldIdle();

    const finalReport: TypographyAllocationReport = {
      ...report,
      guaranteedUniquePlacedCount: placedPetalIds.size,
      missingUniqueIds: params.entries
        .filter((e) => !placedPetalIds.has(e.id))
        .map((e) => e.id),
      skippedUnrenderableIds: Array.from(skippedPetalIds),
    };

    const result: PreloadedSceneAssets = {
      signature: sig,
      tier: params.tier,
      petalCanvases,
      petalSpots,
      sunRingsCanvas: sunAssets.ringsCanvas,
      sunRaysCanvas: sunAssets.raysCanvas,
      sunHaloCanvas: sunAssets.haloCanvas,
      sunSpots: sunAssets.spots,
      placedPetalIds: Array.from(placedPetalIds),
      skippedPetalIds: Array.from(skippedPetalIds),
      report: finalReport,
      createdAt: Date.now(),
    };

    // Bounded cache keeping at most 3 signatures so repeated replays stay instant without leaking RAM
    if (cache.size >= 3) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(sig, result);
    params.onProgress?.(100);
    return result;
  }).finally(() => {
    inflight.delete(sig);
  });

  inflight.set(sig, job);
  return job;
}
