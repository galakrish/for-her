import {
  canCanvasRenderText,
  resolveFontForEntry,
  type TypographicPhraseEntry,
} from "./unicodeFonts";

export interface PhraseSpriteAtlas {
  canvas: HTMLCanvasElement;
  cols: number;
  rows: number;
  cellCount: number;
}

/**
 * Packs unique multilingual phrases into an ULTRA-CRISP 2048×2048 transparent sprite atlas
 * (ZERO shadowBlur smearing!) so every floating word streaking through Scenes 6–7
 * stays sharp and individually readable even at close range.
 */
export function renderPhraseSpriteAtlas(
  entries: TypographicPhraseEntry[],
  cols = 8,
  rows = 16,
  atlasWidth = 2048,
  atlasHeight = 2048
): PhraseSpriteAtlas {
  const cellW = Math.floor(atlasWidth / cols);
  const cellH = Math.floor(atlasHeight / rows);
  const canvas = document.createElement("canvas");
  canvas.width = atlasWidth;
  canvas.height = atlasHeight;
  const ctx = canvas.getContext("2d");
  const cellCount = cols * rows;

  if (!ctx || entries.length === 0) {
    return { canvas, cols, rows, cellCount };
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  for (let i = 0; i < cellCount; i++) {
    const entry = entries[i % entries.length];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = col * cellW + cellW * 0.5;
    const cy = row * cellH + cellH * 0.5;

    const fontMeta = resolveFontForEntry(entry);
    let fontSize = Math.round(cellH * 0.42);
    let font = `600 ${fontSize}px ${fontMeta.fontFamily}`;
    // NEVER replace a translated phrase with the language name in the floating swarm!
    if (!canCanvasRenderText(ctx, entry.text, font)) {
      continue;
    }
    const displayText = entry.text;

    ctx.save();
    ctx.font = font;
    ctx.direction = fontMeta.direction;
    const measured = ctx.measureText(displayText).width;
    const maxW = cellW - 22;
    if (measured > maxW && measured > 0) {
      fontSize = Math.max(18, Math.floor((fontSize * maxW) / measured));
      font = `600 ${fontSize}px ${fontMeta.fontFamily}`;
      ctx.font = font;
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Crisp dark micro-stroke prevents washout; NO blurry shadowBlur halo!
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(8, 3, 14, 0.55)";
    ctx.lineWidth = Math.max(1.5, Math.round(fontSize * 0.08));
    ctx.fillStyle = "rgba(255, 253, 254, 0.99)";
    ctx.strokeText(displayText, cx, cy, maxW);
    ctx.fillText(displayText, cx, cy, maxW);
    ctx.restore();
  }

  return { canvas, cols, rows, cellCount };
}

let cachedMirrorAlpha: HTMLCanvasElement | null = null;
let cachedFloorGlow: HTMLCanvasElement | null = null;

export function renderMirrorFloorAlphaCanvas(size = 1024): HTMLCanvasElement {
  if (cachedMirrorAlpha && cachedMirrorAlpha.width === size) {
    return cachedMirrorAlpha;
  }
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.05, half, half, half);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
  grad.addColorStop(0.42, "rgba(224, 204, 232, 0.72)");
  grad.addColorStop(0.76, "rgba(116, 78, 138, 0.2)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  cachedMirrorAlpha = canvas;
  return canvas;
}

export function renderFloorGlowPoolCanvas(size = 1024): HTMLCanvasElement {
  if (cachedFloorGlow && cachedFloorGlow.width === size) {
    return cachedFloorGlow;
  }
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 4, half, half, half * 0.92);
  grad.addColorStop(0, "rgba(242, 179, 198, 0.36)");
  grad.addColorStop(0.32, "rgba(198, 178, 232, 0.16)");
  grad.addColorStop(0.62, "rgba(109, 161, 132, 0.08)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  cachedFloorGlow = canvas;
  return canvas;
}
