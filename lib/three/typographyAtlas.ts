import { petalWidthProfile } from "./lilyGeometry";
import {
  canCanvasRenderText,
  resolveFontForEntry,
  type TypographicPhraseEntry,
} from "./unicodeFonts";

export interface TypographyAllocationReport {
  mode: "live_translations" | "verified_translations" | "catalogue_script_preview";
  uniqueLanguageCount: number;
  guaranteedUniquePlacedCount: number;
  missingUniqueIds: string[];
  skippedUnrenderableIds: string[];
  totalVisualInstances: number;
  tileCount: number;
}

export interface TileSlotAssignment {
  tileIndex: number;
  slots: TypographicPhraseEntry[];
}

export interface PlacedPhraseSpot {
  entryId: string;
  tileIndex: number;
  u: number; // 0 (base) .. 1 (pointed tip)
  v: number; // 0 (left margin) .. 1 (right margin, metric UV!)
  halfU: number; // vertical half-extent in UV space (0..1)
  halfV: number; // horizontal half-extent in UV space (0..1)
  text: string;
  languageName: string;
  code: string;
  petalLabel: string;
  isGuaranteed?: boolean;
}

const PETAL_DISPLAY_LABELS = [
  "Outer Petal 1",
  "Outer Petal 2",
  "Outer Petal 3",
  "Inner Petal 1",
  "Inner Petal 2",
  "Inner Petal 3",
] as const;

export function getPetalDisplayLabel(tileIndex: number): string {
  return PETAL_DISPLAY_LABELS[tileIndex % PETAL_DISPLAY_LABELS.length];
}

interface CachedAllocation {
  tiles: TileSlotAssignment[];
  report: TypographyAllocationReport;
}

const ALLOCATION_CACHE_MAX = 8;
const allocationCache = new Map<string, CachedAllocation>();

export function clearTypographyLayoutCache(): void {
  allocationCache.clear();
}

export function getTypographyLayoutCacheSize(): number {
  return allocationCache.size;
}

function buildAllocationCacheKey(
  uniqueEntries: TypographicPhraseEntry[],
  tileCount: number,
  slotsPerTile: number
): string {
  const sig = uniqueEntries.map((e) => `${e.id}:${e.text}`).join("|");
  let hash = 2166136261;
  for (let i = 0; i < sig.length; i++) {
    hash ^= sig.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${tileCount}:${slotsPerTile}:${uniqueEntries.length}:${(hash >>> 0).toString(36)}`;
}

export function findClosestPlacedSpot(
  spots: PlacedPhraseSpot[],
  targetU: number,
  targetV: number
): PlacedPhraseSpot | null {
  if (spots.length === 0) return null;
  let best = spots[0];
  let bestDistSq = Infinity;
  for (const spot of spots) {
    const du = spot.u - targetU;
    const dv = spot.v - targetV;
    const dSq = du * du + dv * dv;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = spot;
    }
  }
  return best;
}

/**
 * Exact bounding-box phrase hit test on a petal surface (both front & mirrored back).
 * Returns null if the pointer lands on empty petal margin rather than an individual word,
 * preventing accidental whole-petal selection while still supporting generous touch padding.
 */
export function findPhraseSpotAtUv(
  spots: PlacedPhraseSpot[],
  targetU: number,
  targetV: number,
  padU = 0.008,
  padV = 0.016
): PlacedPhraseSpot | null {
  if (spots.length === 0) return null;
  let best: PlacedPhraseSpot | null = null;
  let bestScore = Infinity;

  for (const spot of spots) {
    const rx = Math.max(0.012, spot.halfV) + padV;
    const ry = Math.max(0.008, spot.halfU) + padU;
    const du = Math.abs(spot.u - targetU);
    const dv = Math.abs(spot.v - targetV);
    if (du <= ry && dv <= rx) {
      const score = (du / ry) * (du / ry) + (dv / rx) * (dv / rx);
      if (score < bestScore) {
        bestScore = score;
        best = spot;
      }
    }
  }
  return best;
}

/**
 * Awaits browser font loading so canvas text uses final loaded web/system fonts.
 */
export async function waitForCanvasFontsReady(): Promise<void> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise<void>((resolve) => setTimeout(resolve, 1800)),
      ]);
    } catch {
      // Proceed cleanly with system Unicode fallback stacks
    }
  }
}

/**
 * Guarantees every unique entry appears at least once across the 6 unique petals
 * before cycling entries for lush, legible density.
 */
export function allocateEntriesToTiles(
  uniqueEntries: TypographicPhraseEntry[],
  tileCount: number,
  slotsPerTile: number
): {
  tiles: TileSlotAssignment[];
  report: TypographyAllocationReport;
} {
  const safeTileCount = Math.max(1, tileCount);
  const cacheKey = buildAllocationCacheKey(uniqueEntries, safeTileCount, slotsPerTile);
  const cached = allocationCache.get(cacheKey);
  if (cached) {
    allocationCache.delete(cacheKey);
    allocationCache.set(cacheKey, cached);
    return cached;
  }

  const totalCapacity = safeTileCount * Math.max(1, slotsPerTile);

  const deduped: TypographicPhraseEntry[] = [];
  const seen = new Set<string>();
  for (const e of uniqueEntries) {
    if (!seen.has(e.id)) {
      seen.add(e.id);
      deduped.push(e);
    }
  }

  const tiles: TileSlotAssignment[] = Array.from({ length: safeTileCount }, (_, tileIndex) => ({
    tileIndex,
    slots: [],
  }));

  if (deduped.length === 0) {
    return {
      tiles,
      report: {
        mode: "verified_translations",
        uniqueLanguageCount: 0,
        guaranteedUniquePlacedCount: 0,
        missingUniqueIds: [],
        skippedUnrenderableIds: [],
        totalVisualInstances: 0,
        tileCount: safeTileCount,
      },
    };
  }

  const effectiveSlotsPerTile = Math.max(
    slotsPerTile,
    Math.ceil(deduped.length / safeTileCount)
  );
  const effectiveTotal = Math.max(totalCapacity, effectiveSlotsPerTile * safeTileCount);
  const placedIds = new Set<string>();

  // Pass 1: guaranteed unique placement round-robin across petals
  for (let i = 0; i < deduped.length; i++) {
    const t = i % safeTileCount;
    tiles[t].slots.push(deduped[i]);
    placedIds.add(deduped[i].id);
  }

  // Pass 2: cycle cleanly for dense woven beauty across every petal
  let cursor = 0;
  for (let idx = deduped.length; idx < effectiveTotal; idx++) {
    const t = idx % safeTileCount;
    const entry = deduped[(cursor + t * 11) % deduped.length];
    tiles[t].slots.push(entry);
    cursor++;
  }

  const missingUniqueIds = deduped
    .filter((e) => !placedIds.has(e.id))
    .map((e) => e.id);

  const totalVisualInstances = tiles.reduce((sum, tile) => sum + tile.slots.length, 0);
  const mode = deduped.some((e) => e.origin === "live_translation")
    ? "live_translations"
    : deduped.some((e) => e.origin === "verified_translation")
      ? "verified_translations"
      : "catalogue_script_preview";

  const result: CachedAllocation = {
    tiles,
    report: {
      mode,
      uniqueLanguageCount: deduped.length,
      guaranteedUniquePlacedCount: placedIds.size,
      missingUniqueIds,
      skippedUnrenderableIds: [],
      totalVisualInstances,
      tileCount: safeTileCount,
    },
  };

  if (allocationCache.size >= ALLOCATION_CACHE_MAX) {
    const oldest = allocationCache.keys().next().value;
    if (oldest !== undefined) allocationCache.delete(oldest);
  }
  allocationCache.set(cacheKey, result);
  return result;
}

function deterministicHash(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function lerpRgb(c1: [number, number, number], c2: [number, number, number], t: number): string {
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${Math.round(c1[0] + (c2[0] - c1[0]) * k)}, ${Math.round(c1[1] + (c2[1] - c1[1]) * k)}, ${Math.round(c1[2] + (c2[2] - c1[2]) * k)})`;
}

/**
 * Refined botanical Oriental Lily color palette painted directly into crisp glyphs:
 * - Deep nectar throat (u < 0.24): velvet carmine-rose & plum blush
 * - Belly (0.24..0.72): radiant blush pink, pearl rose, delicate lavender
 * - Flare & recurved tip (u > 0.72): crisp luminous pearl white & champagne-gold accents
 */
function pickPetalTextColor(u: number, hashVal: number): string {
  const nectarCrimson: [number, number, number] = [206, 74, 126];
  const velvetRose: [number, number, number] = [238, 134, 174];
  const blushPink: [number, number, number] = [250, 198, 218];
  const pearlWhite: [number, number, number] = [255, 252, 253];
  const lavender: [number, number, number] = [216, 196, 248];
  const champagneGold: [number, number, number] = [242, 220, 172];

  if (hashVal > 0.92) return lerpRgb(champagneGold, pearlWhite, u * 0.45);
  if (hashVal > 0.8 && u > 0.22 && u < 0.78) return lerpRgb(lavender, blushPink, 0.36);
  if (u < 0.24) return lerpRgb(nectarCrimson, velvetRose, u / 0.24);
  if (u < 0.56) return lerpRgb(velvetRose, blushPink, (u - 0.24) / 0.32);
  return lerpRgb(blushPink, pearlWhite, (u - 0.56) / 0.44);
}

function pickLeafTextColor(u: number, hashVal: number): string {
  const deepEmerald: [number, number, number] = [74, 152, 108];
  const brightSage: [number, number, number] = [138, 210, 162];
  const paleMint: [number, number, number] = [226, 248, 232];
  if (hashVal > 0.86) return `rgb(${paleMint[0]}, ${paleMint[1]}, ${paleMint[2]})`;
  return u < 0.5
    ? lerpRgb(deepEmerald, brightSage, u * 2)
    : lerpRgb(brightSage, paleMint, (u - 0.5) * 1.4);
}

export interface PetalTileRenderOptions {
  width?: number;
  height?: number;
  tileIndex: number;
  entries: TypographicPhraseEntry[];
  tier?: "primary" | "inner_depth";
}

/**
 * Renders an ULTRA-HD transparent 2048×3072 petal typography texture with:
 * - EXACT 1:1 metric UV silhouette clipping (zero horizontal squashing!)
 * - ZERO shadowBlur smearing (razor-sharp Devanagari, Arabic RTL, CJK, Cyrillic, Latin!)
 * - Crisp organic curved text rows + delicate nectar papillae & botanical veins
 */
export function renderPetalTypographyCanvas(options: PetalTileRenderOptions): {
  canvas: HTMLCanvasElement;
  placedCount: number;
  guaranteedPlacedIds: string[];
  skippedUnrenderableIds: string[];
  placedPositions: PlacedPhraseSpot[];
} {
  const width = options.width ?? 2048;
  const height = options.height ?? 3072;
  const tier = options.tier ?? "primary";
  const resScale = width / 2048;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return {
      canvas,
      placedCount: 0,
      guaranteedPlacedIds: [],
      skippedUnrenderableIds: [],
      placedPositions: [],
    };
  }

  ctx.clearRect(0, 0, width, height);

  // Subtle crisp pixel hint
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const entries = options.entries;
  if (entries.length === 0) {
    return {
      canvas,
      placedCount: 0,
      guaranteedPlacedIds: [],
      skippedUnrenderableIds: [],
      placedPositions: [],
    };
  }

  // Clip strictly to the true botanical petal outline matching 1:1 metric UV geometry
  ctx.save();
  ctx.beginPath();
  const contourSteps = 64;
  for (let i = 0; i <= contourSteps; i++) {
    const u = i / contourSteps;
    const x = width * (0.5 + 0.5 * petalWidthProfile(u));
    const y = height * (1 - u);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = contourSteps; i >= 0; i--) {
    const u = i / contourSteps;
    const x = width * (0.5 - 0.5 * petalWidthProfile(u));
    const y = height * (1 - u);
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.clip();

  // Whisper-delicate botanical veins (fine crisp lines radiating from central midrib)
  ctx.save();
  const veinCount = 11;
  for (let v = 0; v < veinCount; v++) {
    const side = v % 2 === 0 ? 1 : -1;
    const startU = 0.06 + (Math.floor(v / 2) / 6) * 0.62;
    const endU = Math.min(0.96, startU + 0.24);
    ctx.strokeStyle = "rgba(250, 224, 236, 0.13)";
    ctx.lineWidth = 2.0 * resScale;
    ctx.beginPath();
    ctx.moveTo(width * 0.5, height * (1 - startU));
    const cpX = width * (0.5 + side * 0.16 * petalWidthProfile(startU + 0.12));
    const cpY = height * (1 - (startU + 0.1));
    const endX = width * (0.5 + side * 0.44 * petalWidthProfile(endU));
    const endY = height * (1 - endU);
    ctx.quadraticCurveTo(cpX, cpY, endX, endY);
    ctx.stroke();
  }
  ctx.restore();

  // Oriental lily throat papillae dots (subtle crimson-gold nectar flecks near u < 0.34)
  for (let d = 0; d < 64; d++) {
    const h1 = deterministicHash(d * 13.7 + options.tileIndex * 31.1);
    const h2 = deterministicHash(d * 29.3 + options.tileIndex * 17.9);
    const u = 0.04 + h1 * 0.32;
    const x = width * (0.5 + (h2 - 0.5) * 0.54 * petalWidthProfile(u));
    const y = height * (1 - u);
    const r = (2.5 + h2 * 4.5) * resScale;
    ctx.fillStyle =
      d % 5 === 0 ? "rgba(240, 210, 152, 0.38)" : "rgba(204, 62, 118, 0.38)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const guaranteedSet = new Set<string>();
  const skippedUnrenderable = new Set<string>();
  const placedPositions: PlacedPhraseSpot[] = [];
  const uniqueIdsInTile = new Set(entries.map((e) => e.id));

  // Generous, crisp, readable rows (ZERO shadowBlur smearing!)
  const rowCount = tier === "primary" ? 48 : 34;
  let cursor = 0;
  let placedCount = 0;

  for (let row = 0; row < rowCount; row++) {
    const u = (row + 0.5) / rowCount;
    const centerY = height * (1 - u);
    const widthFrac = petalWidthProfile(u);
    if (widthFrac < 0.04) continue;

    const usableHalfW = width * 0.49 * widthFrac;
    const leftEdge = width * 0.5 - usableHalfW;
    const rightEdge = width * 0.5 + usableHalfW;

    const rowSeed = deterministicHash(row * 17.3 + options.tileIndex * 91.7);
    const archHeight = Math.sin(u * Math.PI) * 34 * resScale;
    // Crisp high-resolution sizing: 28px–54px at 2048px canvas width!
    const baseFontSize =
      u < 0.14 || u > 0.85
        ? (24 + rowSeed * 12) * resScale
        : (32 + rowSeed * 22) * resScale;

    let x = leftEdge + (row % 2 === 0 ? 10 : 28) * resScale;
    let col = 0;

    while (x < rightEdge - 24 * resScale) {
      const entry = entries[cursor % entries.length];
      cursor++;

      const h = deterministicHash(row * 31.1 + col * 19.7 + options.tileIndex * 113.3);
      const fontMeta = resolveFontForEntry(entry);
      const fontSize = Math.max(12, Math.round(baseFontSize * (0.86 + h * 0.28)));
      // Use clean readable weight without thickening fine Devanagari/CJK counters
      const weight = entry.scriptCode === "Latn" || entry.scriptCode === "Cyrl" ? "600" : "500";
      const font = `${weight} ${fontSize}px ${fontMeta.fontFamily}`;

      // NEVER substitute a language name onto the lily petals!
      if (!canCanvasRenderText(ctx, entry.text, font)) {
        skippedUnrenderable.add(entry.id);
        continue;
      }
      const renderText = entry.text;

      ctx.font = font;
      const measured = Math.max(24 * resScale, ctx.measureText(renderText).width);

      // Don't draw a phrase that wildly overflows past the right petal margin — step to crisp short word or fit
      if (x + measured > rightEdge + 18 * resScale && col > 0) {
        break;
      }

      const normX = Math.max(-1, Math.min(1, (x + measured * 0.5 - width * 0.5) / Math.max(1, usableHalfW)));
      const yOffset = (1 - normX * normX) * -archHeight;
      const slopeAngle = normX * (archHeight / Math.max(260 * resScale, usableHalfW)) * 1.15;
      const microTilt = (h - 0.5) * 0.08;

      ctx.save();
      ctx.font = font;
      ctx.direction = fontMeta.direction;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.globalAlpha = tier === "primary" ? 0.9 + h * 0.1 : 0.65;
      // Subtle dark crisp edge outline ONLY at ultra-high res improves readability over backlit translucency
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(18, 6, 22, 0.34)";
      ctx.lineWidth = Math.max(1, 2.2 * resScale);
      ctx.fillStyle = pickPetalTextColor(u, h);

      ctx.translate(x, centerY + yOffset);
      ctx.rotate(slopeAngle + microTilt);
      ctx.strokeText(renderText, 0, 0);
      ctx.fillText(renderText, 0, 0);
      ctx.restore();

      const centerV = Math.max(0.02, Math.min(0.98, (x + measured * 0.5) / width));
      const exactU = Math.max(0.02, Math.min(0.98, 1 - (centerY + yOffset) / height));
      if (tier === "primary") {
        const isFirstOccurrence = !guaranteedSet.has(entry.id);
        placedPositions.push({
          entryId: entry.id,
          tileIndex: options.tileIndex,
          u: exactU,
          v: centerV,
          halfU: Math.max(0.008, (fontSize * 0.62) / height),
          halfV: Math.max(0.016, (measured * 0.52) / width),
          text: renderText,
          languageName: entry.languageName,
          code: entry.code,
          petalLabel: getPetalDisplayLabel(options.tileIndex),
          isGuaranteed: isFirstOccurrence,
        });
      }
      guaranteedSet.add(entry.id);
      placedCount++;
      x += measured + (20 + h * 18) * resScale;
      col++;
    }
  }

  // Guarantee pass: explicitly place any entry on this tile not yet drawn along the lush belly
  const unplaced = Array.from(uniqueIdsInTile).filter((id) => !guaranteedSet.has(id));
  if (unplaced.length > 0) {
    unplaced.forEach((id, idx) => {
      const entry = entries.find((e) => e.id === id);
      if (!entry) return;
      const u = 0.24 + ((idx * 0.083) % 0.54);
      const wf = petalWidthProfile(u);
      const h = deterministicHash(idx * 53.3 + options.tileIndex * 7.1);
      const fontMeta = resolveFontForEntry(entry);
      const fontSize = Math.round(38 * resScale);
      const font = `600 ${fontSize}px ${fontMeta.fontFamily}`;
      if (!canCanvasRenderText(ctx, entry.text, font)) {
        skippedUnrenderable.add(entry.id);
        return;
      }
      const renderText = entry.text;
      const vMetric = 0.5 + (h - 0.5) * 0.55 * wf;

      ctx.save();
      ctx.font = font;
      ctx.direction = fontMeta.direction;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.globalAlpha = 1.0;
      ctx.strokeStyle = "rgba(18, 6, 22, 0.52)";
      ctx.lineWidth = Math.max(1.5, 3.0 * resScale);
      ctx.fillStyle = pickPetalTextColor(u, 0.96);
      ctx.translate(width * vMetric, height * (1 - u));
      ctx.strokeText(renderText, 0, 0);
      ctx.fillText(renderText, 0, 0);
      ctx.restore();

      if (tier === "primary") {
        const measuredFallback = Math.max(
          36 * resScale,
          ctx.measureText(renderText).width
        );
        placedPositions.push({
          entryId: id,
          tileIndex: options.tileIndex,
          u: Math.max(0.02, Math.min(0.98, u)),
          v: Math.max(0.02, Math.min(0.98, vMetric)),
          halfU: Math.max(0.01, (fontSize * 0.65) / height),
          halfV: Math.max(0.02, (measuredFallback * 0.52) / width),
          text: renderText,
          languageName: entry.languageName,
          code: entry.code,
          petalLabel: getPetalDisplayLabel(options.tileIndex),
          isGuaranteed: true,
        });
      }
      guaranteedSet.add(id);
      placedCount++;
    });
  }

  // Crisp luminous central midrib ridge
  const veinGrad = ctx.createLinearGradient(0, height, 0, 0);
  veinGrad.addColorStop(0, "rgba(214, 228, 174, 0.45)");
  veinGrad.addColorStop(0.28, "rgba(242, 200, 172, 0.34)");
  veinGrad.addColorStop(0.7, "rgba(255, 250, 252, 0.32)");
  veinGrad.addColorStop(1, "rgba(255, 252, 253, 0.14)");
  ctx.strokeStyle = veinGrad;
  ctx.lineWidth = 4.2 * resScale;
  ctx.beginPath();
  ctx.moveTo(width * 0.5, height * 0.98);
  ctx.lineTo(width * 0.5, height * 0.03);
  ctx.stroke();

  // Delicate luminous petal border contour framing the typographic sculpture
  ctx.strokeStyle = "rgba(255, 232, 242, 0.28)";
  ctx.lineWidth = 4.0 * resScale;
  ctx.stroke();

  ctx.restore();

  return {
    canvas,
    placedCount,
    guaranteedPlacedIds: Array.from(guaranteedSet),
    skippedUnrenderableIds: Array.from(skippedUnrenderable),
    placedPositions,
  };
}

/**
 * Renders crisp green-toned Ultra-HD botanical typographic textures for stem & leaves.
 */
export function renderBotanicalTypographyCanvas(options: {
  width?: number;
  height?: number;
  tileIndex: number;
  entries: TypographicPhraseEntry[];
  kind: "leaf" | "stem";
}): HTMLCanvasElement {
  const width = options.width ?? 1024;
  const height = options.height ?? 2048;
  const resScale = width / 1024;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // Subtle botanical emerald undertone giving leaves/stem sculptural legibility
  const bg = ctx.createLinearGradient(0, height, 0, 0);
  bg.addColorStop(0, "rgba(26, 62, 42, 0.62)");
  bg.addColorStop(0.55, "rgba(44, 96, 66, 0.46)");
  bg.addColorStop(1, "rgba(74, 138, 98, 0.34)");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const entries = options.entries;
  if (entries.length === 0) return canvas;

  const rows = options.kind === "stem" ? 54 : 46;
  let cursor = options.tileIndex * 13;

  for (let row = 0; row < rows; row++) {
    const u = (row + 0.5) / rows;
    const y = height * (1 - u);
    const widthProfile =
      options.kind === "leaf" ? Math.max(0.18, Math.sin(Math.PI * Math.pow(u, 0.74))) : 1;
    const halfW = width * 0.48 * widthProfile;
    let x = width * 0.5 - halfW + 8 * resScale;

    while (x < width * 0.5 + halfW - 16 * resScale) {
      const entry = entries[cursor % entries.length];
      cursor++;
      const h = deterministicHash(row * 23.7 + x * 0.08 + options.tileIndex * 41.3);
      const fontMeta = resolveFontForEntry(entry);
      const fontSize = Math.max(
        11,
        Math.round((options.kind === "stem" ? 24 + h * 12 : 22 + h * 14) * resScale)
      );
      const font = `500 ${fontSize}px ${fontMeta.fontFamily}`;
      if (!canCanvasRenderText(ctx, entry.text, font)) {
        continue;
      }
      const text = entry.text;

      ctx.font = font;
      const measured = Math.max(20 * resScale, ctx.measureText(text).width);

      ctx.save();
      ctx.font = font;
      ctx.direction = fontMeta.direction;
      ctx.textBaseline = "middle";
      ctx.globalAlpha = 0.88 + h * 0.12;
      ctx.fillStyle = pickLeafTextColor(u, h);
      ctx.strokeStyle = "rgba(10, 26, 18, 0.45)";
      ctx.lineWidth = Math.max(1, 2.0 * resScale);
      ctx.translate(x, y);
      ctx.rotate(options.kind === "stem" ? -0.14 : (h - 0.5) * 0.08);
      ctx.strokeText(text, 0, 0);
      ctx.fillText(text, 0, 0);
      ctx.restore();

      x += measured + 16 * resScale;
    }
  }

  // Luminous pale-mint midrib vein along leaf center
  if (options.kind === "leaf") {
    ctx.strokeStyle = "rgba(218, 248, 228, 0.65)";
    ctx.lineWidth = 4.2 * resScale;
    ctx.beginPath();
    ctx.moveTo(width * 0.5, height);
    ctx.lineTo(width * 0.5, 0);
    ctx.stroke();
  }

  return canvas;
}
