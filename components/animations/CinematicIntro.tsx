"use client";

import React, { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { KrishSignature } from "@/components/typography/KrishSignature";
import { getSoundEngine } from "@/lib/audio/soundEngine";

interface CinematicIntroProps {
  onEnter: () => void;
  assetsReady?: boolean;
  assetsError?: string | null;
  onRetryPreload?: () => void;
}

const INTRO_PETALS = [
  { left: "12%", top: "18%", size: 46, rot: -28 },
  { left: "78%", top: "14%", size: 54, rot: 36 },
  { left: "20%", top: "68%", size: 40, rot: 48 },
  { left: "82%", top: "64%", size: 48, rot: -42 },
  { left: "50%", top: "10%", size: 32, rot: 14 },
  { left: "8%", top: "44%", size: 34, rot: 22 },
  { left: "90%", top: "40%", size: 36, rot: -18 },
];

export function CinematicIntro({
  onEnter,
  assetsReady = true,
  assetsError = null,
  onRetryPreload,
}: CinematicIntroProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const auraRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sigWrapRef = useRef<HTMLDivElement>(null);
  const secondaryRef = useRef<HTMLParagraphElement>(null);
  const mainLineRef = useRef<HTMLParagraphElement>(null);
  const ctaWrapRef = useRef<HTMLDivElement>(null);
  const petalRefs = useRef<Array<SVGSVGElement | null>>([]);
  const [sigAnimate, setSigAnimate] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      gsap.set(
        [
          auraRef.current,
          titleRef.current,
          sigWrapRef.current,
          secondaryRef.current,
          mainLineRef.current,
          ctaWrapRef.current,
        ],
        { opacity: 1, y: 0, scale: 1 }
      );
      const rafId = window.requestAnimationFrame(() => setSigAnimate(true));
      return () => {
        window.cancelAnimationFrame(rafId);
      };
    }

    const petals = petalRefs.current.filter((p): p is SVGSVGElement => Boolean(p));

    // Step 1: Dark midnight starting frame
    gsap.set(auraRef.current, { opacity: 0, scale: 0.48 });
    gsap.set(titleRef.current, { opacity: 0, y: 22, letterSpacing: "0.34em" });
    gsap.set(sigWrapRef.current, { opacity: 0, y: 10 });
    gsap.set(secondaryRef.current, { opacity: 0, y: 16 });
    gsap.set(mainLineRef.current, { opacity: 0, y: 14 });
    gsap.set(ctaWrapRef.current, { opacity: 0, y: 16, scale: 0.96 });
    gsap.set(petals, { opacity: 0, y: 26, scale: 0.85 });

    // 7.6s choreographed sequence (steps 1 -> 8)
    const tl = gsap.timeline();

    // Steps 2 & 3: Tiny glowing particles (active in backdrop) + delicate lily petals drift in
    tl.to(
      petals,
      {
        opacity: 0.52,
        y: -14,
        scale: 1,
        duration: 1.9,
        stagger: { each: 0.16, from: "random" },
        ease: "sine.out",
      },
      1.2
    )
      // Step 4: Subtle pink radial light awakens
      .to(
        auraRef.current,
        {
          opacity: 1,
          scale: 1,
          duration: 1.9,
          ease: "power2.out",
        },
        2.3
      )
      // Step 5: Reveal "MY LOVE LANGUAGE"
      .to(
        titleRef.current,
        {
          opacity: 1,
          y: 0,
          letterSpacing: "0.22em",
          duration: 1.45,
          ease: "power3.out",
        },
        3.4
      )
      // Step 6: Animate "by Krish" like a handwritten signature
      .to(
        sigWrapRef.current,
        {
          opacity: 1,
          y: 0,
          duration: 0.35,
          ease: "power2.out",
          onStart: () => setSigAnimate(true),
        },
        4.55
      )
      // Step 7: Display "Lily of a Thousand Words" + main line
      .to(
        secondaryRef.current,
        {
          opacity: 1,
          y: 0,
          duration: 1.0,
          ease: "power2.out",
        },
        5.55
      )
      .to(
        mainLineRef.current,
        {
          opacity: 1,
          y: 0,
          duration: 0.95,
          ease: "power2.out",
        },
        6.0
      )
      // Step 8: Reveal "A little universe made with love." + enter button
      .to(
        ctaWrapRef.current,
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.95,
          ease: "power3.out",
        },
        6.7
      );

    // Gentle continuous drift on intro lily petals
    petals.forEach((petal, idx) => {
      gsap.to(petal, {
        y: idx % 2 === 0 ? -36 : 22,
        x: idx % 2 === 0 ? 14 : -14,
        rotation: `+=${idx % 2 === 0 ? 16 : -16}`,
        duration: 4.5 + idx * 0.45,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
        delay: 1.2 + idx * 0.1,
      });
    });

    return () => {
      tl.kill();
      gsap.killTweensOf(petals);
    };
  }, []);

  const handleEnter = () => {
    if (isLeaving || !assetsReady) return;
    setIsLeaving(true);
    const sfx = getSoundEngine();
    void sfx.unlockAndEnable().then((unlocked) => {
      if (unlocked) sfx.playOpeningChime();
    });
    const overlay = overlayRef.current;
    if (!overlay) {
      onEnter();
      return;
    }
    gsap.to(overlay, {
      opacity: 0,
      scale: 1.02,
      duration: 0.65,
      ease: "power2.inOut",
      onComplete: onEnter,
    });
  };

  return (
    <div
      ref={overlayRef}
      className="intro-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="My Love Language opening introduction"
    >
      <button
        type="button"
        className="intro-skip-btn"
        onClick={handleEnter}
        disabled={!assetsReady}
        aria-label="Skip opening animation"
      >
        {assetsReady ? "Skip Intro" : "Preparing…"}
      </button>
      <button
        type="button"
        className="intro-sound-btn"
        onClick={async () => {
          const sfx = getSoundEngine();
          if (!sfx.getSnapshot().enabled) {
            await sfx.unlockAndEnable();
            sfx.playOpeningChime();
          } else {
            await sfx.toggleSound();
          }
        }}
        aria-label="Toggle intro sound"
      >
        Sound
      </button>

      <div ref={auraRef} className="intro-pink-aura" aria-hidden="true" />

      <div className="intro-floating-petals" aria-hidden="true">
        {INTRO_PETALS.map((petal, idx) => (
          <svg
            key={idx}
            ref={(el) => {
              petalRefs.current[idx] = el;
            }}
            className="intro-petal"
            width={petal.size}
            height={petal.size * 1.45}
            viewBox="0 0 60 90"
            style={{
              left: petal.left,
              top: petal.top,
              transform: `rotate(${petal.rot}deg)`,
            }}
          >
            <defs>
              <linearGradient id={`introPetalGrad-${idx}`} x1="50%" y1="0%" x2="50%" y2="100%">
                <stop offset="0%" stopColor="rgba(250,246,248,0.82)" />
                <stop offset="48%" stopColor="rgba(242,179,198,0.58)" />
                <stop offset="100%" stopColor="rgba(198,178,232,0.06)" />
              </linearGradient>
            </defs>
            <path
              d="M30 2 C48 22, 54 54, 30 88 C6 54, 12 22, 30 2 Z"
              fill={`url(#introPetalGrad-${idx})`}
            />
            <path
              d="M30 12 Q31 46 30 78"
              stroke="rgba(250,246,248,0.28)"
              strokeWidth="1"
              fill="none"
            />
          </svg>
        ))}
      </div>

      <div className="intro-center">
        <h1 ref={titleRef} className="intro-title">
          MY LOVE LANGUAGE
        </h1>

        <div ref={sigWrapRef} className="intro-signature">
          <KrishSignature size="lg" animate={sigAnimate} />
        </div>

        <p ref={secondaryRef} className="intro-secondary-title">
          Lily of a Thousand Words
        </p>

        <p ref={mainLineRef} className="intro-main-line">
          &ldquo;Some feelings are too beautiful for just one language.&rdquo;
        </p>

        <div ref={ctaWrapRef} className="intro-cta-group">
          <p className="intro-universe-line">
            {assetsError
              ? "Something interrupted preparation."
              : assetsReady
                ? "A little universe made with love."
                : "A little universe is awakening for you…"}
          </p>
          {assetsError ? (
            <button type="button" className="enter-world-btn" onClick={onRetryPreload}>
              TRY AGAIN
            </button>
          ) : (
            <button
              type="button"
              className="enter-world-btn"
              onClick={handleEnter}
              disabled={!assetsReady}
              aria-busy={!assetsReady}
            >
              {assetsReady ? "ENTER MY WORLD OF LOVE" : "PREPARING WITH LOVE…"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
