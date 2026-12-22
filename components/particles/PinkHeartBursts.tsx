"use client";

import React, { useEffect, useRef, useState } from "react";
import { getSoundEngine } from "@/lib/audio/soundEngine";

export const HEART_BURST_EVENT = "mll:heart-burst";

interface HeartBurstDetail {
  clientX: number;
  clientY: number;
  count: number;
}

interface HeartParticle {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
  rot: number;
  delay: number;
  duration: number;
  color: string;
}

const HEART_COLORS = [
  "#FF4FA3", // romantic hot pink
  "#FF80BE", // blush pink
  "#FFB6D9", // soft rose mist
  "#FFE6F3", // pearl sparkle pink
];

/**
 * Triggers a restrained, non-blocking burst of floating pink hearts at screen coordinates.
 * Safe to invoke during SSR (no-op) and respects prefers-reduced-motion.
 */
export function dispatchHeartBurst(clientX: number, clientY: number, count = 6): void {
  if (typeof window === "undefined") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const clamped = Math.max(2, Math.min(10, Math.round(count)));
  window.dispatchEvent(
    new CustomEvent<HeartBurstDetail>(HEART_BURST_EVENT, {
      detail: { clientX, clientY, count: clamped },
    })
  );
  getSoundEngine().playHeartBurst();
}

export function dispatchHeartBurstFromElement(el: Element | null, count = 5): void {
  if (!el || typeof window === "undefined") return;
  const rect = el.getBoundingClientRect();
  dispatchHeartBurst(rect.left + rect.width * 0.5, rect.top + rect.height * 0.45, count);
}

/**
 * Lightweight, pointer-events-none floating pink heart particle overlay mounted inside
 * the flower viewport so heart bursts appear identically in normal & Fullscreen mode.
 */
export function PinkHeartBursts() {
  const hostRef = useRef<HTMLDivElement>(null);
  const nextIdRef = useRef(1);
  const [particles, setParticles] = useState<HeartParticle[]>([]);

  useEffect(() => {
    const onBurst = (evt: Event) => {
      const detail = (evt as CustomEvent<HeartBurstDetail>).detail;
      const host = hostRef.current;
      if (!detail || !host) return;
      const rect = host.getBoundingClientRect();
      const baseX = detail.clientX - rect.left;
      const baseY = detail.clientY - rect.top;

      const batch: HeartParticle[] = [];
      for (let i = 0; i < detail.count; i++) {
        const spread = (i / Math.max(1, detail.count - 1) - 0.5) * 2;
        const rand = Math.random();
        batch.push({
          id: nextIdRef.current++,
          x: baseX + spread * 14 + (Math.random() - 0.5) * 14,
          y: baseY + (Math.random() - 0.5) * 10,
          dx: spread * (26 + rand * 28) + (Math.random() - 0.5) * 16,
          dy: -(46 + rand * 52),
          size: 9 + Math.round(rand * 9),
          rot: (Math.random() - 0.5) * 34,
          delay: i * 0.035,
          duration: 0.92 + rand * 0.45,
          color: HEART_COLORS[(i + Math.floor(rand * 4)) % HEART_COLORS.length],
        });
      }

      setParticles((prev) => {
        const merged = [...prev, ...batch];
        // Keep DOM light even after rapid playful tapping
        return merged.length > 42 ? merged.slice(merged.length - 42) : merged;
      });

      const batchIds = new Set(batch.map((p) => p.id));
      window.setTimeout(() => {
        setParticles((prev) => prev.filter((p) => !batchIds.has(p.id)));
      }, 1550);
    };

    window.addEventListener(HEART_BURST_EVENT, onBurst);
    return () => window.removeEventListener(HEART_BURST_EVENT, onBurst);
  }, []);

  return (
    <div ref={hostRef} className="pink-heart-burst-layer" aria-hidden="true">
      {particles.map((p) => (
        <svg
          key={p.id}
          className="pink-heart-particle"
          width={p.size}
          height={p.size}
          viewBox="0 0 24 24"
          style={
            {
              left: `${p.x}px`,
              top: `${p.y}px`,
              color: p.color,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
              "--heart-dx": `${p.dx.toFixed(1)}px`,
              "--heart-dy": `${p.dy.toFixed(1)}px`,
              "--heart-rot": `${p.rot.toFixed(1)}deg`,
            } as React.CSSProperties
          }
        >
          <path
            fill="currentColor"
            d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
          />
        </svg>
      ))}
    </div>
  );
}
