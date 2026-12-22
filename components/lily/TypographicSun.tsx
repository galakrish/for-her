"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { SeedToLilyState } from "@/lib/animation/seedToLilyTimeline";
import {
  evaluateHeartPoint,
  SUN_CENTER,
  SUN_RAYS_WORLD_SIZE,
  SUN_RING_WORLD_SIZE,
  SUN_TILT,
} from "@/lib/three/typographicSun";

const HEART_CORE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Smooth radiant heart SDF core glow (warm champagne gold -> blush pink -> lavender)
const HEART_CORE_FRAG = /* glsl */ `
  uniform float uIntensity;
  uniform float uTime;
  varying vec2 vUv;

  float sdHeart(vec2 p) {
    p.x = abs(p.x);
    if (p.y + p.x > 1.0)
      return sqrt(dot(p - vec2(0.25, 0.75), p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
    return sqrt(min(
      dot(p - vec2(0.0, 1.0), p - vec2(0.0, 1.0)),
      dot(p - 0.5 * max(p.x + p.y, 0.0), p - 0.5 * max(p.x + p.y, 0.0))
    )) * sign(p.x - p.y);
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.15;
    p.y += 0.42;
    float d = sdHeart(p);

    float pulse = 0.94 + 0.06 * sin(uTime * 1.25);
    float innerCore = smoothstep(0.18, -0.32, d);
    float midGlow = exp(-max(0.0, d) * 3.8);
    float edgeRing = exp(-abs(d + 0.02) * 14.0) * 0.45;

    vec3 gold = vec3(1.0, 0.9, 0.7);
    vec3 blush = vec3(0.98, 0.62, 0.79);
    vec3 lav = vec3(0.78, 0.68, 0.94);

    vec3 col = mix(lav, blush, clamp(midGlow, 0.0, 1.0));
    col = mix(col, gold, clamp(innerCore + edgeRing, 0.0, 1.0));
    col *= pulse;

    float alpha = clamp((midGlow * 0.56 + innerCore * 0.3 + edgeRing * 0.3) * uIntensity, 0.0, 0.82);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

function createDedicationTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const width = 1600;
  const height = 260;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, width, height);
  const text = "You, my sunshine, Shravni";
  ctx.font = 'italic 400 108px "Snell Roundhand", "Segoe Script", "Apple Chancery", "Zapfino", "Lucida Handwriting", "Cormorant Garamond", cursive, serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Soft outer lavender + hot-pink celestial glow halo
  ctx.save();
  ctx.shadowColor = "rgba(255, 79, 163, 0.68)";
  ctx.shadowBlur = 28;
  ctx.fillStyle = "rgba(255, 224, 240, 0.75)";
  ctx.fillText(text, width * 0.5, height * 0.52);
  ctx.restore();

  // Warm champagne-gold -> pearl-white romantic gradient core stroke
  const grad = ctx.createLinearGradient(width * 0.16, 0, width * 0.84, 0);
  grad.addColorStop(0, "#ffe8c2");
  grad.addColorStop(0.32, "#fff9fc");
  grad.addColorStop(0.68, "#ffe3b8");
  grad.addColorStop(1, "#ffd6ea");

  ctx.save();
  ctx.shadowColor = "rgba(208, 178, 244, 0.52)";
  ctx.shadowBlur = 12;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(38, 12, 48, 0.55)";
  ctx.lineWidth = 4;
  ctx.strokeText(text, width * 0.5, height * 0.52);
  ctx.fillStyle = grad;
  ctx.fillText(text, width * 0.5, height * 0.52);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

interface TypographicSunProps {
  ringsTexture: THREE.CanvasTexture;
  raysTexture: THREE.CanvasTexture;
  haloTexture: THREE.CanvasTexture;
  storyRef: React.MutableRefObject<SeedToLilyState>;
  paused: boolean;
}

const NO_RAYCAST = () => null;

/**
 * PART 17 — STRICTLY DECORATIVE distant elevated HEART-SHAPED Language-Name Sun
 * with the floating calligraphic sky dedication "You, my sunshine, Shravni" above it.
 * Zero raycasting, zero click/hover handlers.
 */
export function TypographicSun({
  ringsTexture,
  raysTexture,
  haloTexture,
  storyRef,
  paused,
}: TypographicSunProps) {
  const heartGroupRef = useRef<THREE.Group>(null);
  const ringsMeshRef = useRef<THREE.Mesh>(null);
  const raysMeshRef = useRef<THREE.Mesh>(null);
  const haloMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const ringsMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const raysMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const coreMatRef = useRef<THREE.ShaderMaterial>(null);
  const dedicationMeshRef = useRef<THREE.Mesh>(null);
  const dedicationMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const flaresRef = useRef<THREE.InstancedMesh>(null);
  const flaresMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const timeRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const dedicationTexture = useMemo(() => createDedicationTexture(), []);

  useEffect(() => {
    return () => {
      dedicationTexture?.dispose();
    };
  }, [dedicationTexture]);

  const coreUniforms = useMemo(
    () => ({ uIntensity: { value: 0 }, uTime: { value: 0 } }),
    []
  );

  const flareSeeds = useMemo(
    () =>
      Array.from({ length: 84 }, (_, i) => {
        const t = (i / 84) * Math.PI * 2;
        const p = evaluateHeartPoint(t);
        const tier = 0.24 + (i % 4) * 0.045;
        return {
          baseT: t,
          baseX: p.x * tier,
          baseY: -p.y * tier,
          speed: 0.03 + (((i * 13) % 100) / 100) * 0.05,
          size: 0.03 + (((i * 7) % 100) / 100) * 0.048,
          phase: i * 0.87,
          paletteIdx: i % 3,
        };
      }),
    []
  );

  useEffect(() => {
    if (!flaresRef.current) return;
    const gold = new THREE.Color("#f6dc9c");
    const blush = new THREE.Color("#ff8ac4");
    const lav = new THREE.Color("#dfd0f8");
    const palette = [gold, blush, lav];
    flareSeeds.forEach((f, i) => {
      flaresRef.current!.setColorAt(i, palette[f.paletteIdx]);
    });
    if (flaresRef.current.instanceColor) flaresRef.current.instanceColor.needsUpdate = true;
  }, [flareSeeds]);

  useFrame((_, delta) => {
    const st = storyRef.current;
    if (!paused) timeRef.current += delta;
    const t = timeRef.current;

    const sunVis = Math.max(0.0, Math.min(1.0, st.swarmVisibility * 0.72 + st.bloomLighting * 0.45));
    const baseScale = 0.8 + 0.2 * Math.min(1, st.petalBuild * 0.65 + st.bloomLighting * 0.4);
    const breathe = 1.0 + 0.022 * Math.sin(t * 0.85);

    if (heartGroupRef.current) {
      heartGroupRef.current.scale.setScalar(baseScale * breathe);
      heartGroupRef.current.rotation.z = Math.sin(t * 0.35) * 0.032;
    }

    if (coreMatRef.current) {
      coreMatRef.current.uniforms.uIntensity.value = sunVis * 0.72;
      coreMatRef.current.uniforms.uTime.value = t;
    }

    if (haloMatRef.current) {
      haloMatRef.current.opacity = sunVis * (0.44 + 0.05 * Math.sin(t * 0.85));
    }

    if (ringsMatRef.current) {
      ringsMatRef.current.opacity = sunVis * 0.96;
    }

    if (raysMatRef.current) {
      raysMatRef.current.opacity = sunVis * 0.92;
    }

    // Gentle floating calligraphic dedication above the heart-shaped sun
    if (dedicationMeshRef.current && dedicationMatRef.current) {
      dedicationMeshRef.current.position.y = 6.85 + Math.sin(t * 0.65) * 0.16;
      const revealAlpha = Math.max(0, Math.min(1, st.bloomLighting * 1.1 + st.finalRevealOpacity * 0.5));
      dedicationMatRef.current.opacity = revealAlpha * (0.9 + 0.1 * Math.sin(t * 0.95));
    }

    if (flaresRef.current && flaresMatRef.current) {
      flaresMatRef.current.opacity = sunVis * 0.72;
      for (let i = 0; i < flareSeeds.length; i++) {
        const f = flareSeeds[i];
        const pt = evaluateHeartPoint(f.baseT + t * f.speed);
        const radialScale = 0.29 + (i % 4) * 0.052 + 0.015 * Math.sin(t * 1.1 + f.phase);
        dummy.position.set(
          pt.x * radialScale,
          -pt.y * radialScale,
          0.16 + Math.sin(t * 0.9 + f.phase) * 0.16
        );
        dummy.scale.setScalar(f.size * (0.65 + 0.48 * Math.sin(t * 1.9 + f.phase)));
        dummy.updateMatrix();
        flaresRef.current.setMatrixAt(i, dummy.matrix);
      }
      flaresRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group
      position={[SUN_CENTER[0], SUN_CENTER[1], SUN_CENTER[2]]}
      rotation={[SUN_TILT[0], SUN_TILT[1], SUN_TILT[2]]}
    >
      {/* Floating calligraphic sky inscription centered cleanly above the heart */}
      {dedicationTexture && (
        <mesh
          ref={dedicationMeshRef}
          position={[0, 6.85, 0.1]}
          renderOrder={3}
          raycast={NO_RAYCAST}
        >
          <planeGeometry args={[12.8, 2.08]} />
          <meshBasicMaterial
            ref={dedicationMatRef}
            map={dedicationTexture}
            transparent
            opacity={0}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}

      <group ref={heartGroupRef}>
        {/* Wide heart-shaped celestial aura — purely decorative (raycast disabled) */}
        <mesh position={[0, 0, -0.3]} renderOrder={0} raycast={NO_RAYCAST}>
          <planeGeometry args={[24, 24]} />
          <meshBasicMaterial
            ref={haloMatRef}
            map={haloTexture}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>

        {/* Central glowing heart-shaped solar light formation */}
        <mesh position={[0, 0.2, -0.14]} renderOrder={0} raycast={NO_RAYCAST}>
          <planeGeometry args={[6.4, 6.4]} />
          <shaderMaterial
            ref={coreMatRef}
            vertexShader={HEART_CORE_VERT}
            fragmentShader={HEART_CORE_FRAG}
            uniforms={coreUniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>

        {/* Concentric heart-shaped rings of unique language names */}
        <mesh ref={ringsMeshRef} position={[0, 0, 0.02]} renderOrder={1} raycast={NO_RAYCAST}>
          <planeGeometry args={[SUN_RING_WORLD_SIZE, SUN_RING_WORLD_SIZE]} />
          <meshBasicMaterial
            ref={ringsMatRef}
            map={ringsTexture}
            transparent
            opacity={0}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Radiant outer heart-silhouette solar rays & remaining language names */}
        <mesh ref={raysMeshRef} position={[0, 0, 0.03]} renderOrder={1} raycast={NO_RAYCAST}>
          <planeGeometry args={[SUN_RAYS_WORLD_SIZE, SUN_RAYS_WORLD_SIZE]} />
          <meshBasicMaterial
            ref={raysMatRef}
            map={raysTexture}
            transparent
            opacity={0}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Delicate glowing particles tracing the heart perimeter */}
        <instancedMesh
          ref={flaresRef}
          args={[undefined, undefined, flareSeeds.length]}
          raycast={NO_RAYCAST}
        >
          <sphereGeometry args={[1, 6, 6]} />
          <meshBasicMaterial
            ref={flaresMatRef}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </instancedMesh>
      </group>
    </group>
  );
}
