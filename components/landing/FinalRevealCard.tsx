"use client";

import React, { useEffect, useRef } from "react";
import gsap from "gsap";
import { KrishSignature } from "@/components/typography/KrishSignature";

interface FinalRevealCardProps {
  visible: boolean;
  phrase: string;
  sourceMode: "live_translations" | "verified_translations" | "catalogue_script_preview";
  uniqueCount: number;
  unavailableCount?: number;
  onReplayBloom: () => void;
  onNewFlower: () => void;
  onExportPng: () => void;
}

export function FinalRevealCard({
  visible,
  phrase,
  sourceMode,
  uniqueCount,
  unavailableCount = 0,
  onReplayBloom,
  onNewFlower,
  onExportPng,
}: FinalRevealCardProps) {
  const cardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!visible || !cardRef.current) return;
    const items = cardRef.current.querySelectorAll<HTMLElement>("[data-reveal-step]");
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      gsap.set(items, { opacity: 1, y: 0 });
      return;
    }

    gsap.set(items, { opacity: 0, y: 16 });
    const tl = gsap.timeline({ defaults: { ease: "power2.out" } });
    tl.to(items, {
      opacity: 1,
      y: 0,
      duration: 0.9,
      stagger: 0.32,
      clearProps: "transform",
    });

    return () => {
      tl.kill();
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <section
      ref={cardRef}
      className="final-reveal-card"
      aria-label="Final romantic message"
      aria-live="polite"
    >
      <div className="final-reveal-ornament" data-reveal-step aria-hidden="true">
        &#10022;
      </div>

      <p className="final-reveal-poem">
        <span data-reveal-step>Different languages.</span>
        <span data-reveal-step>Different words.</span>
        <span data-reveal-step>One feeling.</span>
        <strong className="final-reveal-you" data-reveal-step>
          You.
        </strong>
      </p>

      <p className="final-reveal-support" data-reveal-step>
        &ldquo;Even if I translated these words into every language in the world, they would still
        never be enough to explain how special you are.&rdquo;
      </p>

      <div className="final-reveal-brand" data-reveal-step>
        <p className="final-reveal-title">My Love Language</p>
        <KrishSignature size="md" animate delay={2.15} />
      </div>

      <p className="final-reveal-meta" data-reveal-step>
        {sourceMode === "live_translations"
          ? `“${phrase}” woven across ${uniqueCount} live translated languages`
          : `“I love you” woven across ${uniqueCount} verified languages${
              unavailableCount > 0 ? ` (${unavailableCount} honestly unavailable)` : ""
            }`}
      </p>

      <div className="final-reveal-actions" data-reveal-step>
        <button type="button" className="pill-btn is-gold" onClick={onExportPng}>
          Export Lily PNG
        </button>
        <button type="button" className="pill-btn" onClick={onNewFlower}>
          Choose Language
        </button>
        <button type="button" className="pill-btn" onClick={onReplayBloom}>
          Replay Animation
        </button>
      </div>
    </section>
  );
}
