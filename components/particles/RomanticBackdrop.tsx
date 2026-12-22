"use client";

import React, { useEffect, useRef } from "react";
import {
  QUALITY_PROFILES,
  type ResolvedQualityTier,
} from "@/lib/performance/qualityManager";

interface RomanticBackdropProps {
  qualityTier?: ResolvedQualityTier;
}

interface StarParticle {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
  tint: string;
}

interface BokehOrb {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  color: string;
}

interface LilyPetalParticle {
  x: number;
  y: number;
  size: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  swayPhase: number;
  swayAmp: number;
  alpha: number;
  tint: string;
}

interface LightTrail {
  x: number;
  y: number;
  len: number;
  angle: number;
  speed: number;
  alpha: number;
  hue: string;
}

interface MicroHeart {
  x: number;
  y: number;
  size: number;
  vy: number;
  swayPhase: number;
  alpha: number;
}

function drawTaperedLilyPetal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rot: number,
  alpha: number,
  tint: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;

  const grad = ctx.createLinearGradient(0, -size, 0, size);
  grad.addColorStop(0, "rgba(250, 246, 248, 0.85)");
  grad.addColorStop(0.45, tint);
  grad.addColorStop(1, "rgba(198, 178, 232, 0.08)");

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * 0.42, -size * 0.48, size * 0.36, size * 0.46, 0, size);
  ctx.bezierCurveTo(-size * 0.36, size * 0.46, -size * 0.42, -size * 0.48, 0, -size);
  ctx.closePath();
  ctx.fill();

  // Subtle central midrib sheen
  ctx.strokeStyle = "rgba(250, 246, 248, 0.25)";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.82);
  ctx.lineTo(0, size * 0.72);
  ctx.stroke();

  ctx.restore();
}

function drawTinyGlowHeart(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  ctx.shadowColor = "rgba(242, 179, 198, 0.8)";
  ctx.shadowBlur = 10;
  ctx.fillStyle = "#f4bfd0";
  ctx.beginPath();
  const s = size;
  ctx.moveTo(0, s * 0.35);
  ctx.bezierCurveTo(s * 0.75, -s * 0.2, s * 0.55, -s * 0.9, 0, -s * 0.35);
  ctx.bezierCurveTo(-s * 0.55, -s * 0.9, -s * 0.75, -s * 0.2, 0, s * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function RomanticBackdrop({ qualityTier = "high" }: RomanticBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const profile = QUALITY_PROFILES[qualityTier].backdrop;
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let rafId = 0;
    let paused = false;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // Layered ambient populations scaled dynamically by adaptive quality tier
    const stars: StarParticle[] = Array.from({ length: profile.stars }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.6 + Math.random() * 1.35,
      phase: Math.random() * Math.PI * 2,
      speed: 0.5 + Math.random() * 1.2,
      tint: i % 5 === 0 ? "#e6cfa0" : i % 3 === 0 ? "#c6b2e8" : "#faf6f8",
    }));

    const bokeh: BokehOrb[] = Array.from({ length: profile.bokeh }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 48 + Math.random() * 96,
      vx: (Math.random() - 0.5) * 0.08,
      vy: -0.05 - Math.random() * 0.06,
      color:
        i % 3 === 0
          ? "rgba(242, 179, 198, 0.065)"
          : i % 3 === 1
            ? "rgba(198, 178, 232, 0.055)"
            : "rgba(230, 207, 160, 0.04)",
    }));

    const petals: LilyPetalParticle[] = Array.from({ length: profile.petals }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 7 + Math.random() * 12,
      vx: -0.14 + Math.random() * 0.28,
      vy: 0.22 + Math.random() * 0.34,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.008,
      swayPhase: Math.random() * Math.PI * 2,
      swayAmp: 0.25 + Math.random() * 0.4,
      alpha: 0.14 + Math.random() * 0.26,
      tint:
        i % 4 === 0
          ? "rgba(230, 207, 160, 0.42)"
          : i % 2 === 0
            ? "rgba(242, 179, 198, 0.52)"
            : "rgba(198, 178, 232, 0.42)",
    }));

    const trails: LightTrail[] = Array.from({ length: profile.trails }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      len: 120 + Math.random() * 140,
      angle: -0.42 + Math.random() * 0.22,
      speed: 0.28 + Math.random() * 0.22,
      alpha: 0.055 + Math.random() * 0.05,
      hue: i % 2 === 0 ? "242, 179, 198" : "230, 207, 160",
    }));

    // Sparse delicate glowing hearts (strictly subtle — no Valentine clutter)
    const hearts: MicroHeart[] = Array.from({ length: profile.hearts }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 4.5 + Math.random() * 3.5,
      vy: -0.16 - Math.random() * 0.18,
      swayPhase: Math.random() * Math.PI * 2,
      alpha: 0.16 + Math.random() * 0.16,
    }));

    let t = 0;
    const render = () => {
      ctx.clearRect(0, 0, width, height);

      // Soft bokeh orbs
      for (const orb of bokeh) {
        if (!prefersReduced) {
          orb.x += orb.vx;
          orb.y += orb.vy;
          if (orb.y + orb.r < -20) orb.y = height + orb.r + 20;
          if (orb.x < -orb.r) orb.x = width + orb.r;
          if (orb.x > width + orb.r) orb.x = -orb.r;
        }
        const g = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r);
        g.addColorStop(0, orb.color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Gentle light trails
      for (const tr of trails) {
        if (!prefersReduced) {
          tr.x += Math.cos(tr.angle) * tr.speed;
          tr.y += Math.sin(tr.angle) * tr.speed;
          if (tr.x - tr.len > width || tr.y < -tr.len) {
            tr.x = -tr.len * 0.6 + Math.random() * width * 0.4;
            tr.y = height * (0.45 + Math.random() * 0.65);
          }
        }
        const x2 = tr.x + Math.cos(tr.angle) * tr.len;
        const y2 = tr.y + Math.sin(tr.angle) * tr.len;
        const lg = ctx.createLinearGradient(tr.x, tr.y, x2, y2);
        lg.addColorStop(0, `rgba(${tr.hue}, 0)`);
        lg.addColorStop(0.55, `rgba(${tr.hue}, ${tr.alpha})`);
        lg.addColorStop(1, `rgba(${tr.hue}, 0)`);
        ctx.strokeStyle = lg;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(tr.x, tr.y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Subtle twinkling stars
      for (const s of stars) {
        const twinkle = prefersReduced
          ? 0.5
          : 0.28 + 0.58 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
        ctx.globalAlpha = twinkle;
        ctx.fillStyle = s.tint;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Floating translucent lily petals
      for (const p of petals) {
        if (!prefersReduced) {
          p.swayPhase += 0.012;
          p.x += p.vx + Math.sin(p.swayPhase) * p.swayAmp;
          p.y += p.vy;
          p.rot += p.vRot;
          if (p.y - p.size > height + 24) {
            p.y = -p.size - 20;
            p.x = Math.random() * width;
          }
          if (p.x < -40) p.x = width + 40;
          if (p.x > width + 40) p.x = -40;
        }
        drawTaperedLilyPetal(ctx, p.x, p.y, p.size, p.rot, p.alpha, p.tint);
      }

      // Sparse micro glowing hearts
      for (const h of hearts) {
        if (!prefersReduced) {
          h.swayPhase += 0.015;
          h.x += Math.sin(h.swayPhase) * 0.16;
          h.y += h.vy;
          if (h.y < -20) {
            h.y = height + 20;
            h.x = Math.random() * width;
          }
        }
        const pulse = prefersReduced
          ? h.alpha
          : h.alpha * (0.65 + 0.35 * Math.sin(t * 1.4 + h.swayPhase));
        drawTinyGlowHeart(ctx, h.x, h.y, h.size, pulse);
      }

      if (!prefersReduced && !paused) {
        t += 0.016;
        rafId = window.requestAnimationFrame(render);
      }
    };

    const onVisibilityChange = () => {
      paused = document.hidden;
      if (!paused && !prefersReduced) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibilityChange);
    render();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [qualityTier]);

  return (
    <div className="romantic-backdrop" aria-hidden="true">
      <canvas ref={canvasRef} />
      <div className="backdrop-vignette" />
    </div>
  );
}
