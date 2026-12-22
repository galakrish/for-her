"use client";

import React from "react";
import type { TypographicPhraseEntry } from "@/lib/three/unicodeFonts";

interface StaticLilyFallbackProps {
  entries: TypographicPhraseEntry[];
  phrase?: string;
  sourceMode: "live_translations" | "verified_translations" | "catalogue_script_preview";
  reason?: string;
}

/**
 * Rich, accessible static fallback rendered whenever WebGL is unavailable,
 * disabled, or loses context so the experience NEVER displays a blank screen.
 */
export function StaticLilyFallback({
  entries,
  phrase = "I love you",
  sourceMode,
  reason,
}: StaticLilyFallbackProps) {
  const sampleWords = entries.slice(0, 18);

  return (
    <div className="static-lily-fallback" role="img" aria-label="Static multilingual lily artwork">
      <svg
        className="static-lily-svg"
        viewBox="0 0 420 420"
        width="340"
        height="340"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="slPetalOuter" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stopColor="rgba(250,246,248,0.92)" />
            <stop offset="48%" stopColor="rgba(242,179,198,0.7)" />
            <stop offset="100%" stopColor="rgba(168,72,112,0.34)" />
          </linearGradient>
          <linearGradient id="slPetalInner" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stopColor="rgba(250,246,248,0.98)" />
            <stop offset="56%" stopColor="rgba(222,188,236,0.68)" />
            <stop offset="100%" stopColor="rgba(128,68,120,0.28)" />
          </linearGradient>
          <radialGradient id="slHeartGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(230,207,160,0.88)" />
            <stop offset="55%" stopColor="rgba(242,179,198,0.3)" />
            <stop offset="100%" stopColor="rgba(242,179,198,0)" />
          </radialGradient>
        </defs>

        {/* Curved green stem & alternating lanceolate leaves */}
        <path
          d="M210 212 Q216 290 206 392"
          stroke="#6da184"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M211 292 Q146 254 122 214 Q174 232 211 278"
          fill="rgba(109,161,132,0.56)"
        />
        <path
          d="M211 322 Q278 286 302 246 Q250 264 211 306"
          fill="rgba(109,161,132,0.5)"
        />

        {/* Six Oriental Lily tepals */}
        {[0, 120, 240].map((angle) => (
          <path
            key={`o-${angle}`}
            d="M210 200 C158 144, 146 72, 210 34 C274 72, 262 144, 210 200 Z"
            fill="url(#slPetalOuter)"
            opacity="0.86"
            transform={`rotate(${angle} 210 190)`}
          />
        ))}
        {[60, 180, 300].map((angle) => (
          <path
            key={`i-${angle}`}
            d="M210 200 C162 150, 152 88, 210 56 C268 88, 258 150, 210 200 Z"
            fill="url(#slPetalInner)"
            opacity="0.9"
            transform={`rotate(${angle} 210 190)`}
          />
        ))}

        {/* Heart glow & stamens */}
        <circle cx="210" cy="186" r="46" fill="url(#slHeartGlow)" opacity="0.6" />
        {[
          [-32, -52],
          [-14, -68],
          [14, -68],
          [32, -52],
          [-22, -32],
          [22, -32],
        ].map(([dx, dy], i) => (
          <g key={i}>
            <path
              d={`M210 192 Q${210 + dx * 0.45} ${192 + dy * 0.65} ${210 + dx} ${192 + dy}`}
              stroke="#faf6f8"
              strokeWidth="1.6"
              fill="none"
            />
            <ellipse
              cx={210 + dx}
              cy={192 + dy}
              rx="6"
              ry="3"
              fill="#e6cfa0"
              transform={`rotate(${dx * 1.4} ${210 + dx} ${192 + dy})`}
            />
          </g>
        ))}

        {/* Subtle floor mirror pool */}
        <ellipse cx="210" cy="396" rx="92" ry="12" fill="rgba(242,179,198,0.14)" />
      </svg>

      <div className="static-lily-copy">
        <p className="static-lily-phrase">&ldquo;{phrase}&rdquo;</p>
        <p className="static-lily-poem">
          Different languages. Different words. One feeling. <em>You.</em>
        </p>
        <p className="static-lily-sig">With love, Krish.</p>

        <div className="static-lily-words" aria-label="Sample multilingual entries">
          {sampleWords.map((w) => (
            <span
              key={w.id}
              className="static-word-pill"
              dir={w.direction === "rtl" ? "rtl" : undefined}
              title={`${w.languageName} (${w.code})`}
            >
              {w.text}
            </span>
          ))}
        </div>

        <p className="static-lily-note">
          {sourceMode === "live_translations"
            ? `${entries.length} live translated languages`
            : `${entries.length} verified “I love you” translations`}
          {reason ? ` · ${reason}` : ""}
        </p>
      </div>
    </div>
  );
}
