"use client";

export interface ExportArtworkOptions {
  glCanvas: HTMLCanvasElement;
  title?: string;
  subtitle?: string;
  caption?: string;
  width?: number;
  height?: number;
}

/**
 * Composites the live WebGL typographic lily canvas over the rich midnight-plum
 * radial studio backdrop with understated editorial typography and downloads a
 * high-resolution PNG artwork.
 */
export async function exportLilyArtworkPng(
  options: ExportArtworkOptions
): Promise<{ filename: string; width: number; height: number }> {
  const srcW = options.glCanvas.width || 1280;
  const srcH = options.glCanvas.height || 720;
  const targetW = options.width ?? Math.max(1600, srcW);
  const targetH = options.height ?? Math.round((targetW * srcH) / srcW);

  const out = document.createElement("canvas");
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D export canvas.");
  }

  // Deep midnight-black & plum studio gradient matching the live site aesthetic
  const baseGrad = ctx.createLinearGradient(0, 0, 0, targetH);
  baseGrad.addColorStop(0, "#050308");
  baseGrad.addColorStop(0.5, "#110818");
  baseGrad.addColorStop(1, "#06040a");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, targetW, targetH);

  // Soft blush-pink & plum aura behind the lily centerpiece
  const aura = ctx.createRadialGradient(
    targetW * 0.5,
    targetH * 0.42,
    targetW * 0.04,
    targetW * 0.5,
    targetH * 0.42,
    targetW * 0.48
  );
  aura.addColorStop(0, "rgba(242, 179, 198, 0.2)");
  aura.addColorStop(0.36, "rgba(198, 178, 232, 0.09)");
  aura.addColorStop(0.7, "rgba(36, 18, 48, 0.08)");
  aura.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, targetW, targetH);

  // Subtle starlight speckles
  for (let i = 0; i < 65; i++) {
    const sx = (Math.sin(i * 78.233) * 0.5 + 0.5) * targetW;
    const sy = (Math.sin(i * 45.164) * 0.5 + 0.5) * targetH;
    const sr = 0.8 + (i % 3) * 0.65;
    ctx.globalAlpha = 0.16 + (i % 5) * 0.08;
    ctx.fillStyle = i % 4 === 0 ? "#e6cfa0" : "#faf6f8";
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Draw the freshly rendered complete 3D typographic lily (with reflection & multilingual text)
  ctx.drawImage(options.glCanvas, 0, 0, targetW, targetH);

  // Refined bottom vignette + signature caption
  const vig = ctx.createLinearGradient(0, targetH * 0.78, 0, targetH);
  vig.addColorStop(0, "rgba(6, 4, 10, 0)");
  vig.addColorStop(1, "rgba(6, 4, 10, 0.78)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, targetH * 0.78, targetW, targetH * 0.22);

  const title = options.title ?? "MY LOVE LANGUAGE";
  const subtitle = options.subtitle ?? "Lily of a Thousand Words · by Krish";
  const caption = options.caption ?? "Different languages. Different words. One feeling. You.";

  ctx.textAlign = "center";
  ctx.fillStyle = "#faf6f8";
  ctx.font = `400 ${Math.round(targetW * 0.022)}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillText(title, targetW * 0.5, targetH - Math.round(targetH * 0.082));

  ctx.fillStyle = "rgba(230, 207, 160, 0.92)";
  ctx.font = `italic ${Math.round(targetW * 0.013)}px "Cormorant Garamond", Georgia, serif`;
  ctx.fillText(subtitle, targetW * 0.5, targetH - Math.round(targetH * 0.052));

  ctx.fillStyle = "rgba(242, 179, 198, 0.76)";
  ctx.font = `400 ${Math.round(targetW * 0.01)}px ui-sans-serif, system-ui, sans-serif`;
  ctx.fillText(caption, targetW * 0.5, targetH - Math.round(targetH * 0.028));

  const blob = await new Promise<Blob>((resolve, reject) => {
    out.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("PNG encoding failed."));
    }, "image/png");
  });

  const filename = `my-love-language-lily-${new Date().toISOString().slice(0, 10)}.png`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { filename, width: targetW, height: targetH };
}
