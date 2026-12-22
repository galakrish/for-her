"use client";

import React, { useEffect, useId, useRef } from "react";
import gsap from "gsap";

interface KrishSignatureProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  animate?: boolean;
  delay?: number;
  onComplete?: () => void;
}

const SIZE_MAP = {
  sm: { width: 132, height: 42, fontSize: 24 },
  md: { width: 168, height: 50, fontSize: 30 },
  lg: { width: 224, height: 64, fontSize: 40 },
};

export function KrishSignature({
  className = "",
  size = "md",
  animate = false,
  delay = 0,
  onComplete,
}: KrishSignatureProps) {
  const clipRectRef = useRef<SVGRectElement>(null);
  const flourishRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const dims = SIZE_MAP[size];
  const rawId = useId();
  const safeId = rawId.replace(/:/g, "");
  const clipId = `krishSignatureClip-${safeId}`;
  const gradId = `krishGoldGrad-${safeId}`;

  useEffect(() => {
    const clipRect = clipRectRef.current;
    const flourish = flourishRef.current;
    const dot = dotRef.current;
    if (!clipRect || !flourish || !dot) return;

    const length = flourish.getTotalLength();
    if (!animate) {
      gsap.set(clipRect, { attr: { width: 260 } });
      gsap.set(flourish, { strokeDasharray: length, strokeDashoffset: 0 });
      gsap.set(dot, { opacity: 0.9, scale: 1 });
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      gsap.set(clipRect, { attr: { width: 260 } });
      gsap.set(flourish, { strokeDasharray: length, strokeDashoffset: 0 });
      gsap.set(dot, { opacity: 0.9, scale: 1 });
      onComplete?.();
      return;
    }

    gsap.set(clipRect, { attr: { width: 0 } });
    gsap.set(flourish, { strokeDasharray: length, strokeDashoffset: length });
    gsap.set(dot, { opacity: 0, scale: 0.3, transformOrigin: "center" });

    const tl = gsap.timeline({ delay, onComplete });
    tl.to(clipRect, {
      attr: { width: 260 },
      duration: 1.05,
      ease: "power2.inOut",
    })
      .to(
        flourish,
        {
          strokeDashoffset: 0,
          duration: 0.72,
          ease: "power2.out",
        },
        "-=0.45"
      )
      .to(
        dot,
        {
          opacity: 0.95,
          scale: 1,
          duration: 0.3,
          ease: "back.out(2)",
        },
        "-=0.2"
      );

    return () => {
      tl.kill();
    };
  }, [animate, delay, onComplete]);

  return (
    <span className={`krish-signature ${className}`} aria-label="by Krish">
      <svg
        className="krish-signature-svg"
        width={dims.width}
        height={dims.height}
        viewBox="0 0 240 68"
        role="img"
        aria-label="by Krish handwritten signature"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(242,179,198,0.25)" />
            <stop offset="35%" stopColor="rgba(230,207,160,0.92)" />
            <stop offset="80%" stopColor="rgba(250,246,248,0.88)" />
            <stop offset="100%" stopColor="rgba(230,207,160,0.2)" />
          </linearGradient>
          <clipPath id={clipId}>
            <rect ref={clipRectRef} x="0" y="0" width={animate ? 0 : 260} height="68" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          <text
            x="120"
            y="40"
            textAnchor="middle"
            fontSize={dims.fontSize + 10}
            className="krish-signature-text"
          >
            by Krish
          </text>
        </g>
        <path
          ref={flourishRef}
          className="krish-signature-flourish"
          stroke={`url(#${gradId})`}
          d="M 46 52 C 88 47, 134 59, 194 49"
        />
        <circle ref={dotRef} cx="201" cy="48" r="1.8" fill="#e6cfa0" opacity="0.9" />
      </svg>
    </span>
  );
}
