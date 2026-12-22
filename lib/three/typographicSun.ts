import type { TranslationVerificationRecord } from "./phraseSource";

// Distant ELEVATED diagonal celestial installation clearly above & behind the lily!
export const SUN_CENTER: readonly [number, number, number] = [2.8, 8.2, -21.0];
export const SUN_TILT: readonly [number, number, number] = [0.22, -0.14, 0];
export const SUN_RING_WORLD_SIZE = 12.2;
export const SUN_RAYS_WORLD_SIZE = 16.8;

export interface SunLanguageSpot {
  catalogId: string;
  languageName: string;
  nativeName: string | null;
  languageCode: string;
  layer: "rings" | "rays";
  localX: number;
  localY: number;
  localZ: number;
  radiusNorm: number;
  angleDeg: number;
  angleRad: number;
}

export interface TypographicSunTextures {
  ringsCanvas: HTMLCanvasElement;
  raysCanvas: HTMLCanvasElement;
  haloCanvas: HTMLCanvasElement;
  spots: SunLanguageSpot[];
  placedCatalogIds: string[];
}

const HEART_NAME_COLORS = [
  "#f6e0aa", // warm champagne gold
  "#fff8f2", // pearl white
  "#f8d0e2", // soft blush pink
  "#e2cff6", // delicate lavender
];

/**
 * Classic parametric heart curve pointing gently downward (t = 0 cleft top, t = π tip bottom).
 * Returns normalized coordinates roughly in x ∈ [-16, 16], y ∈ [-17, 13] in screen space (y down).
 */
export function evaluateHeartPoint(t: number): { x: number; y: number } {
  const sinT = Math.sin(t);
  const x = 16 * sinT * sinT * sinT;
  const yMath =
    13 * Math.cos(t) -
    5 * Math.cos(2 * t) -
    2 * Math.cos(3 * t) -
    Math.cos(4 * t);
  // Shift slightly down in math space so the visual heart centers cleanly, then flip Y for canvas
  return { x, y: -(yMath + 2.2) };
}

function sampleHeartByArcLength(
  count: number,
  scalePx: number,
  cx: number,
  cy: number,
  phaseOffset = 0
): Array<{ x: number; y: number; tangentAngle: number; normalAngle: number; t: number }> {
  const tableSamples = 720;
  const pts: Array<{ t: number; x: number; y: number; s: number }> = [];
  let accLen = 0;
  for (let i = 0; i <= tableSamples; i++) {
    const t = (i / tableSamples) * Math.PI * 2;
    const p = evaluateHeartPoint(t);
    const x = cx + p.x * scalePx;
    const y = cy + p.y * scalePx;
    if (i > 0) {
      const prev = pts[i - 1];
      accLen += Math.hypot(x - prev.x, y - prev.y);
    }
    pts.push({ t, x, y, s: accLen });
  }

  const totalLen = Math.max(1, accLen);
  const results: Array<{ x: number; y: number; tangentAngle: number; normalAngle: number; t: number }> = [];
  for (let k = 0; k < count; k++) {
    const targetS = (((k / count) + phaseOffset) % 1) * totalLen;
    let idx = 0;
    while (idx < pts.length - 2 && pts[idx + 1].s < targetS) idx++;
    const a = pts[idx];
    const b = pts[idx + 1];
    const frac = Math.max(0, Math.min(1, (targetS - a.s) / Math.max(1e-4, b.s - a.s)));
    const x = a.x + (b.x - a.x) * frac;
    const y = a.y + (b.y - a.y) * frac;
    const t = a.t + (b.t - a.t) * frac;

    const pPrev = evaluateHeartPoint(t - 0.015);
    const pNext = evaluateHeartPoint(t + 0.015);
    const tx = pNext.x - pPrev.x;
    const ty = pNext.y - pPrev.y;
    const tangentAngle = Math.atan2(ty, tx);
    // Outward normal pointing away from the heart interior
    const dx = x - cx;
    const dy = y - cy;
    let normalAngle = Math.atan2(-tx, ty);
    if (Math.cos(normalAngle) * dx + Math.sin(normalAngle) * dy < 0) {
      normalAngle += Math.PI;
    }

    results.push({ x, y, tangentAngle, normalAngle, t });
  }
  return results;
}

/**
 * Generates an Ultra-HD DISTANT HEART-SHAPED Typographic Sun built STRICTLY from
 * unique catalogue LANGUAGE NAMES (English, Hindi, Slovak, Japanese, French, …).
 * Zero "I love you" translations appear in the heart — those belong exclusively on the lily petals!
 */
export function renderTypographicSunAssets(
  records: TranslationVerificationRecord[],
  resolution = 2048
): TypographicSunTextures {
  const size = Math.max(1024, resolution);
  const scale = size / 2048;
  const cx = size * 0.5;
  const cy = size * 0.51;

  const ringsCanvas = document.createElement("canvas");
  ringsCanvas.width = size;
  ringsCanvas.height = size;
  const rctx = ringsCanvas.getContext("2d");

  const raysCanvas = document.createElement("canvas");
  raysCanvas.width = size;
  raysCanvas.height = size;
  const xctx = raysCanvas.getContext("2d");

  // Heart-shaped luminous celestial halo (gentle warmth — never washes out the lily!)
  const haloCanvas = document.createElement("canvas");
  haloCanvas.width = 1024;
  haloCanvas.height = 1024;
  const hctx = haloCanvas.getContext("2d");
  if (hctx) {
    // Broad soft atmospheric aura
    const bg = hctx.createRadialGradient(512, 520, 40, 512, 520, 490);
    bg.addColorStop(0, "rgba(255, 224, 210, 0.48)");
    bg.addColorStop(0.28, "rgba(242, 179, 198, 0.24)");
    bg.addColorStop(0.56, "rgba(198, 172, 232, 0.12)");
    bg.addColorStop(1, "rgba(14, 8, 24, 0)");
    hctx.fillStyle = bg;
    hctx.fillRect(0, 0, 1024, 1024);

    // Layered glowing heart fills matching the typographic silhouette
    const heartFills = [
      { s: 25.5, fill: "rgba(242, 179, 198, 0.12)" },
      { s: 18.0, fill: "rgba(246, 214, 152, 0.18)" },
      { s: 11.2, fill: "rgba(255, 240, 210, 0.26)" },
    ];
    heartFills.forEach((layer) => {
      hctx.beginPath();
      for (let i = 0; i <= 180; i++) {
        const t = (i / 180) * Math.PI * 2;
        const p = evaluateHeartPoint(t);
        const px = 512 + p.x * layer.s;
        const py = 524 + p.y * layer.s;
        if (i === 0) hctx.moveTo(px, py);
        else hctx.lineTo(px, py);
      }
      hctx.closePath();
      hctx.fillStyle = layer.fill;
      hctx.fill();
    });
  }

  const spots: SunLanguageSpot[] = [];
  const placedIds: string[] = [];

  if (!rctx || !xctx || records.length === 0) {
    return { ringsCanvas, raysCanvas, haloCanvas, spots, placedCatalogIds: [] };
  }

  rctx.imageSmoothingEnabled = true;
  rctx.imageSmoothingQuality = "high";
  xctx.imageSmoothingEnabled = true;
  xctx.imageSmoothingQuality = "high";

  // Deduplicate strictly by catalogId — every language name appears ONCE in the heart!
  const deduped: TranslationVerificationRecord[] = [];
  const seen = new Set<string>();
  for (const r of records) {
    if (!seen.has(r.catalogId)) {
      seen.add(r.catalogId);
      deduped.push(r);
    }
  }

  // Nested concentric heart contour hairlines on ringsCanvas
  const heartScales = [20.5, 31.0, 42.5, 55.0].map((s) => s * scale);
  rctx.save();
  heartScales.forEach((hs, idx) => {
    rctx.beginPath();
    for (let i = 0; i <= 240; i++) {
      const t = (i / 240) * Math.PI * 2;
      const p = evaluateHeartPoint(t);
      const px = cx + p.x * hs;
      const py = cy + p.y * hs;
      if (i === 0) rctx.moveTo(px, py);
      else rctx.lineTo(px, py);
    }
    rctx.closePath();
    rctx.strokeStyle =
      idx % 2 === 0 ? "rgba(246, 218, 160, 0.28)" : "rgba(242, 179, 198, 0.22)";
    rctx.lineWidth = (idx === 3 ? 3.2 : 1.9) * scale;
    rctx.stroke();
  });
  rctx.restore();

  const toLocal = (px: number, py: number, worldSize: number) => ({
    x: ((px - cx) / size) * worldSize,
    y: (-(py - cy) / size) * worldSize,
  });

  // 1. Inner & outer nested HEART contour rings (158 language names forming the heart silhouette!)
  const ringSlots = [22, 34, 46, 56];
  let cursor = 0;

  for (let rIdx = 0; rIdx < heartScales.length && cursor < deduped.length; rIdx++) {
    const hs = heartScales[rIdx];
    const remaining = deduped.length - cursor;
    const count = Math.min(ringSlots[rIdx], remaining);
    const fontSize = Math.round((rIdx === 3 ? 38 : rIdx === 2 ? 36 : rIdx === 1 ? 34 : 30) * scale);
    const contourPts = sampleHeartByArcLength(count, hs, cx, cy, (rIdx * 0.017) % 1);

    for (let s = 0; s < count; s++) {
      const rec = deduped[cursor++];
      const pt = contourPts[s];
      // Keep every word comfortably upright so nothing flips upside-down along the curve
      let rot = pt.tangentAngle;
      if (Math.cos(rot) < 0) rot += Math.PI;

      const label = rec.languageName;
      rctx.save();
      rctx.font = `${rIdx === 3 ? "600" : "500"} ${fontSize}px "Cormorant Garamond", Georgia, "Segoe UI", serif`;
      rctx.textAlign = "center";
      rctx.textBaseline = "middle";
      rctx.lineJoin = "round";
      rctx.strokeStyle = "rgba(12, 6, 20, 0.78)";
      rctx.lineWidth = Math.max(1.5, 3.0 * scale);
      rctx.fillStyle = HEART_NAME_COLORS[(rIdx + s) % HEART_NAME_COLORS.length];
      rctx.translate(pt.x, pt.y);
      rctx.rotate(rot);
      const maxSlotW = (rIdx === 3 ? 132 : rIdx === 2 ? 124 : rIdx === 1 ? 116 : 108) * scale;
      rctx.strokeText(label, 0, 0, maxSlotW);
      rctx.fillText(label, 0, 0, maxSlotW);
      rctx.restore();

      const local = toLocal(pt.x, pt.y, SUN_RING_WORLD_SIZE);
      spots.push({
        catalogId: rec.catalogId,
        languageName: rec.languageName,
        nativeName: rec.nativeName,
        languageCode: rec.languageCode,
        layer: "rings",
        localX: local.x,
        localY: local.y,
        localZ: 0.02,
        radiusNorm: Math.min(1, Math.hypot(pt.x - cx, pt.y - cy) / (size * 0.48)),
        angleDeg: (((Math.atan2(-(pt.y - cy), pt.x - cx) * 180) / Math.PI) % 360 + 360) % 360,
        angleRad: pt.t,
      });
      placedIds.push(rec.catalogId);
    }
  }

  // 2. Heart-shaped outer celestial ray corona holding EVERY remaining unique language name!
  const remainingRayItems = deduped.slice(cursor);
  const rayAnchorCount = Math.max(48, remainingRayItems.length);
  const rayAnchors = sampleHeartByArcLength(rayAnchorCount, 46.5 * scale, cx, cy, 0.008);

  // Delicate light rays radiating cleanly outward along the heart contour normal
  xctx.save();
  rayAnchors.forEach((pt, idx) => {
    const isMajor = idx % 3 === 0;
    const len = (isMajor ? 210 : 128) * scale;
    const endX = pt.x + Math.cos(pt.normalAngle) * len;
    const endY = pt.y + Math.sin(pt.normalAngle) * len;
    const lg = xctx.createLinearGradient(pt.x, pt.y, endX, endY);
    lg.addColorStop(0, isMajor ? "rgba(246, 218, 160, 0.34)" : "rgba(242, 179, 198, 0.18)");
    lg.addColorStop(0.55, "rgba(206, 184, 236, 0.09)");
    lg.addColorStop(1, "rgba(255, 224, 236, 0)");
    xctx.strokeStyle = lg;
    xctx.lineWidth = (isMajor ? 2.4 : 1.2) * scale;
    xctx.beginPath();
    xctx.moveTo(pt.x, pt.y);
    xctx.lineTo(endX, endY);
    xctx.stroke();
  });
  xctx.restore();

  // Place every remaining language name along a crisp outer radiant heart halo ring
  if (remainingRayItems.length > 0) {
    const outerCoronaPts = sampleHeartByArcLength(
      remainingRayItems.length,
      54.5 * scale,
      cx,
      cy,
      0.004
    );
    const fontSize = Math.round(32 * scale);

    remainingRayItems.forEach((rec, idx) => {
      const pt = outerCoronaPts[idx];
      const nudge = (idx % 2 === 0 ? 18 : 58) * scale;
      const px = pt.x + Math.cos(pt.normalAngle) * nudge;
      const py = pt.y + Math.sin(pt.normalAngle) * nudge;
      let rot = pt.tangentAngle;
      if (Math.cos(rot) < 0) rot += Math.PI;

      xctx.save();
      xctx.font = `500 ${fontSize}px "Cormorant Garamond", Georgia, "Segoe UI", serif`;
      xctx.textAlign = "center";
      xctx.textBaseline = "middle";
      xctx.lineJoin = "round";
      xctx.strokeStyle = "rgba(12, 6, 20, 0.78)";
      xctx.lineWidth = Math.max(1.5, 2.8 * scale);
      xctx.fillStyle = HEART_NAME_COLORS[(idx + 2) % HEART_NAME_COLORS.length];
      xctx.translate(px, py);
      xctx.rotate(rot);
      xctx.strokeText(rec.languageName, 0, 0, 148 * scale);
      xctx.fillText(rec.languageName, 0, 0, 148 * scale);
      xctx.restore();

      const local = toLocal(px, py, SUN_RAYS_WORLD_SIZE);
      spots.push({
        catalogId: rec.catalogId,
        languageName: rec.languageName,
        nativeName: rec.nativeName,
        languageCode: rec.languageCode,
        layer: "rays",
        localX: local.x,
        localY: local.y,
        localZ: 0.03,
        radiusNorm: Math.min(1, Math.hypot(px - cx, py - cy) / (size * 0.48)),
        angleDeg: (((Math.atan2(-(py - cy), px - cx) * 180) / Math.PI) % 360 + 360) % 360,
        angleRad: pt.t,
      });
      placedIds.push(rec.catalogId);
    });
  }

  return {
    ringsCanvas,
    raysCanvas,
    haloCanvas,
    spots,
    placedCatalogIds: placedIds,
  };
}
