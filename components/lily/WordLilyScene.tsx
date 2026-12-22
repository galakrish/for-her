"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import gsap from "gsap";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { ThreeEvent } from "@react-three/fiber";
import {
  animateCameraAlongArc,
  animateCameraToPose,
  buildCameraTourTimeline,
  computePetalPhraseFocusPose,
  evaluateStoryCameraAtTime,
  getCameraShotById,
  type CameraShotId,
} from "@/lib/animation/cameraDirector";
import {
  buildSeedToLilyTimeline,
  createInitialSeedToLilyState,
  evaluateSeedToLilyAtTime,
  getPetalOpenValue,
  IMMERSIVE_POETIC_PHRASES,
  STORY_CHAPTERS,
  type SeedToLilyState,
} from "@/lib/animation/seedToLilyTimeline";
import {
  AdaptiveQualityMonitor,
  QUALITY_PROFILES,
  type QualityMode,
  type ResolvedQualityTier,
} from "@/lib/performance/qualityManager";
import { exportLilyArtworkPng } from "@/lib/three/exportArtwork";
import {
  buildLanceolateLeafGeometry,
  buildLeafMidribPoints,
  buildLilyPetalMarginPoints,
  buildLilyPetalMidribPoints,
  buildSculptedLilyPetalGeometry,
  buildStemCurve,
  computePetalBloomTilt,
  getLilyLeafSpecs,
  getLilyPetalSpecs,
} from "@/lib/three/lilyGeometry";
import type { TranslationVerificationRecord } from "@/lib/three/phraseSource";
import {
  findPhraseSpotAtUv,
  type PlacedPhraseSpot,
  type TypographyAllocationReport,
} from "@/lib/three/typographyAtlas";
import type { PreloadedSceneAssets } from "@/lib/three/assetPreloader";
import type { TypographicPhraseEntry } from "@/lib/three/unicodeFonts";
import { dispatchHeartBurst } from "@/components/particles/PinkHeartBursts";
import { getNarrationEngine } from "@/lib/audio/narrationEngine";
import { getSoundEngine } from "@/lib/audio/soundEngine";
import {
  DiscoveryCloud3D,
  type SelectedPetalPhraseInfo,
} from "./DiscoveryCloud3D";
import { GrowthEnvironment } from "./GrowthEnvironment";
import { PlanetRoots } from "./PlanetRoots";
import { TypographicSun } from "./TypographicSun";

const PETAL_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

/**
 * PART 13 — Double-sided multilingual "I love you" petal shader:
 * Front & back meshes each use FrontSide with mirrored UVs on the back
 * so text is razor-sharp and reads left-to-right from BOTH directions with zero z-fighting!
 */
const PETAL_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uBuild;
  uniform float uOpacity;
  uniform float uIsInner;
  uniform float uHoverActive;
  uniform vec2 uHoverUv;
  uniform vec2 uHoverHalf;
  uniform float uSelectedActive;
  uniform vec2 uSelectedUv;
  uniform vec2 uSelectedHalf;
  uniform float uMagnify;
  uniform float uPulse;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  float softPhraseMask(vec2 uv, vec2 center, vec2 halfExt, float feather) {
    vec2 d = abs(uv - center) / max(vec2(0.006), halfExt);
    float dist = max(d.x, d.y);
    return 1.0 - smoothstep(0.85, 1.0 + feather, dist);
  }

  void main() {
    float curveOffset = abs(vUv.x - 0.5) * 0.22;
    float edge = vUv.y + curveOffset;
    float reveal = smoothstep(uBuild + 0.08, uBuild - 0.02, edge);
    if (reveal < 0.01 && uBuild < 0.99) discard;

    vec4 tex = texture2D(uMap, vUv);
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPos);
    vec3 L = normalize(vec3(0.42, 0.85, 0.65));
    float ndl = max(0.0, dot(N, L));
    float fresnel = pow(1.0 - max(0.0, abs(dot(N, V))), 2.3);

    // Subtle porcelain-blush membrane beneath crisp multilingual "I love you" phrases
    vec3 throatCol = vec3(0.46, 0.14, 0.26);
    vec3 bellyCol = mix(vec3(0.68, 0.34, 0.48), vec3(0.76, 0.5, 0.64), uIsInner);
    vec3 tipCol = vec3(0.86, 0.78, 0.84);
    vec3 membrane = mix(throatCol, bellyCol, smoothstep(0.0, 0.42, vUv.y));
    membrane = mix(membrane, tipCol, smoothstep(0.45, 1.0, vUv.y));

    vec3 rimGlow = vec3(0.98, 0.76, 0.86) * fresnel * 0.34;
    vec3 litMembrane = membrane * (0.48 + 0.4 * ndl) + rimGlow;
    vec3 litText = tex.rgb * (0.96 + 0.14 * ndl) + rimGlow * 0.12;

    float hoverMask = uHoverActive * softPhraseMask(vUv, uHoverUv, uHoverHalf * 1.18, 0.55);
    float selPhraseMask = uSelectedActive * softPhraseMask(vUv, uSelectedUv, uSelectedHalf * 1.24, 0.45);
    float selGlowTight = uSelectedActive * softPhraseMask(vUv, uSelectedUv, uSelectedHalf * 1.75, 0.95);
    float selHaloMask = uSelectedActive * softPhraseMask(vUv, uSelectedUv, uSelectedHalf * 3.1, 1.85);

    // Rich romantic hot pink (#FF4FA3) with delicate luminous pink aura (NOT fluorescent neon!)
    vec3 hotPink = vec3(1.0, 0.31, 0.64);
    vec3 softBlush = vec3(1.0, 0.58, 0.78);
    vec3 pinkHover = vec3(1.0, 0.48, 0.74);

    // Physical curved-surface phrase magnification (1.0 -> 1.72x) directly on the petal!
    float mag = max(1.0, uMagnify);
    vec2 relUv = vUv - uSelectedUv;
    vec2 magBoxHalf = uSelectedHalf * mag * 1.12;
    float magRegion = uSelectedActive * softPhraseMask(vUv, uSelectedUv, magBoxHalf, 0.25);
    vec2 scaledUv = clamp(uSelectedUv + relUv / mag, 0.0, 1.0);
    vec4 magTex = texture2D(uMap, scaledUv);
    vec2 localFrac = abs(relUv) / max(vec2(0.004), uSelectedHalf * mag);
    float insidePhraseCrop = step(localFrac.x, 1.05) * step(localFrac.y, 1.08);
    float magWeight = smoothstep(0.08, 0.50, magTex.a) * insidePhraseCrop;

    // Gentle cushion behind magnified phrase suppresses neighbor bleed cleanly
    float baseTextWeight = smoothstep(0.08, 0.52, tex.a) * (1.0 - magRegion * step(1.04, mag) * 0.88);
    float useMag = step(1.02, mag) * magRegion;

    float selGlowTightMag = uSelectedActive * softPhraseMask(vUv, uSelectedUv, uSelectedHalf * mag * 1.48, 0.85);
    float selHaloMaskMag = uSelectedActive * softPhraseMask(vUv, uSelectedUv, uSelectedHalf * mag * 2.4, 1.5);

    float leadBand = (1.0 - smoothstep(0.0, 0.075, abs(edge - uBuild))) * step(0.01, uBuild) * step(uBuild, 0.985);
    vec3 goldWave = vec3(0.96, 0.84, 0.58) * leadBand * 0.72;

    vec3 membraneLit =
      litMembrane +
      hotPink * max(selGlowTight, selGlowTightMag) * (0.26 + 0.08 * uPulse) +
      softBlush * max(selHaloMask, selHaloMaskMag) * (0.1 + 0.04 * uPulse) +
      pinkHover * hoverMask * 0.14;

    vec3 hoveredText = litText * 1.24 + pinkHover * 0.28;
    vec3 hotPinkText = mix(litText, hotPink * 1.38, 0.94) + softBlush * (0.18 + 0.08 * uPulse);
    vec3 baseLit = mix(litText, hoveredText, hoverMask);
    baseLit = mix(baseLit, hotPinkText, selPhraseMask * (1.0 - useMag));

    vec3 magTextColor = mix(magTex.rgb * 1.1, hotPink * 1.42, 0.95) + softBlush * (0.2 + 0.09 * uPulse);
    vec3 baseCombined = mix(membraneLit, baseLit, baseTextWeight);
    vec3 finalRgb = mix(baseCombined, magTextColor, magWeight * useMag) + goldWave;

    float baseAlpha = max(max(tex.a * 0.99, magWeight * useMag * 0.99), 0.2 + fresnel * 0.12);
    float finalAlpha = clamp(baseAlpha * uOpacity * (uBuild < 0.99 ? reveal : 1.0) + leadBand * 0.38, 0.0, 1.0);
    if (finalAlpha < 0.025) discard;
    gl_FragColor = vec4(finalRgb, finalAlpha);
  }
`;

export interface HoveredPetalPhrase {
  text: string;
  languageName: string;
  code: string;
  petalLabel: string;
  side: "front" | "back";
}

interface ActivePhraseSelection {
  spot: PlacedPhraseSpot;
  side: "front" | "back";
}

interface SceneTextureBundle {
  petalTextures: THREE.CanvasTexture[]; // 6 unique Ultra-HD "I love you" petal textures!
  petalSpots: PlacedPhraseSpot[][]; // Exact bounding-box phrase maps per petal (0..5)
  uniquePetalSpots: PlacedPhraseSpot[]; // Deduplicated list for Previous / Next Word stepping
  sunRingsTex: THREE.CanvasTexture;
  sunRaysTex: THREE.CanvasTexture;
  sunHaloTex: THREE.CanvasTexture;
  placedPetalIds: string[];
  skippedPetalIds: string[];
}

function configureTexture(canvas: HTMLCanvasElement, anisotropy: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function disposeSceneBundle(bundle: SceneTextureBundle | null) {
  if (!bundle) return;
  bundle.petalTextures.forEach((t) => t.dispose());
  bundle.sunRingsTex.dispose();
  bundle.sunRaysTex.dispose();
  bundle.sunHaloTex.dispose();
}

function createLineObject(points: THREE.Vector3[], color: string, opacity: number): THREE.Line {
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  return new THREE.Line(geo, mat);
}

function formatTruthfulStatus(rec: TranslationVerificationRecord): {
  statusLabel: string;
  providerOrSource: string;
} {
  if (!rec.translatedPhrase) {
    return {
      statusLabel: rec.translationStatus === "FAILED" ? "FAILED" : "UNAVAILABLE",
      providerOrSource: rec.translationProvider ?? "Source unavailable",
    };
  }
  const st = rec.translationStatus.toUpperCase();
  const statusLabel =
    st === "OFFICIAL"
      ? "PROVIDER TRANSLATED"
      : st === "EXPERIMENTAL"
        ? "PROVIDER TRANSLATED (EXPERIMENTAL)"
        : st === "COMMUNITY_VERIFIED"
          ? "COMMUNITY VERIFIED"
          : st === "MANUAL"
            ? "MANUAL"
            : st === "FAILED"
              ? "FAILED"
              : "UNAVAILABLE";
  return {
    statusLabel,
    providerOrSource: rec.translationProvider?.trim() || "Source unavailable",
  };
}

function ActiveBloomLoop({ composer }: { composer: EffectComposer }) {
  useFrame(() => {
    composer.render();
  }, 1);
  return null;
}

function CinematicBloomComposer({
  enabled,
  onRegisterRender,
}: {
  enabled: boolean;
  onRegisterRender?: (renderFn: () => void) => void;
}) {
  const { gl, scene, camera, size } = useThree();
  const [composer, setComposer] = useState<EffectComposer | null>(null);

  useEffect(() => {
    if (!enabled) {
      onRegisterRender?.(() => gl.render(scene, camera));
      const rafId = window.requestAnimationFrame(() => setComposer(null));
      return () => window.cancelAnimationFrame(rafId);
    }

    const nextComposer = new EffectComposer(gl);
    nextComposer.setPixelRatio(gl.getPixelRatio());
    nextComposer.setSize(size.width, size.height);

    const renderPass = new RenderPass(scene, camera);
    // Restrained high-threshold bloom keeps distant elevated sun glowing softly without washing text!
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      0.12,
      0.25,
      0.9
    );
    const outputPass = new OutputPass();

    nextComposer.addPass(renderPass);
    nextComposer.addPass(bloomPass);
    nextComposer.addPass(outputPass);

    const rafId = window.requestAnimationFrame(() => setComposer(nextComposer));
    onRegisterRender?.(() => nextComposer.render());

    return () => {
      window.cancelAnimationFrame(rafId);
      nextComposer.dispose();
    };
  }, [enabled, gl, scene, camera, size.width, size.height, onRegisterRender]);

  if (!enabled || !composer) return null;
  return <ActiveBloomLoop composer={composer} />;
}

function PollenAndSparkles({
  count,
  isGenerating,
  paused,
  storyRef,
}: {
  count: number;
  isGenerating: boolean;
  paused: boolean;
  storyRef: React.MutableRefObject<SeedToLilyState>;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const timeRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        angle: (i / count) * Math.PI * 2 + (i % 7) * 0.37,
        radius: 0.45 + (((i * 37) % 100) / 100) * 3.8,
        height: -1.5 + (((i * 53) % 100) / 100) * 4.5,
        speed: 0.14 + (((i * 19) % 100) / 100) * 0.28,
        scale: 0.011 + (((i * 11) % 100) / 100) * 0.02,
        phase: i * 0.71,
        isGold: i % 3 !== 0,
      })),
    [count]
  );

  useEffect(() => {
    if (!meshRef.current) return;
    const gold = new THREE.Color("#f6dc9c");
    const blush = new THREE.Color("#f9b8cf");
    seeds.forEach((s, i) => {
      meshRef.current!.setColorAt(i, s.isGold ? gold : blush);
    });
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
  }, [seeds]);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    if (!paused) timeRef.current += delta;
    const t = timeRef.current;
    const st = storyRef.current;
    if (matRef.current) {
      matRef.current.opacity = 0.72 * (0.25 + 0.75 * st.bloomLighting);
    }

    const boost = isGenerating ? 1.8 : 1;
    for (let i = 0; i < count; i++) {
      const s = seeds[i];
      const ang = s.angle + t * s.speed * 0.16 * boost;
      const r = s.radius + Math.sin(t * 0.6 + s.phase) * 0.18;
      const y = s.height + Math.sin(t * s.speed + s.phase) * 0.2;
      dummy.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r * 0.7);
      dummy.scale.setScalar(s.scale * (0.72 + 0.48 * Math.sin(t * 1.8 + s.phase)));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
      <sphereGeometry args={[1, 6, 6]} />
      <meshBasicMaterial ref={matRef} transparent opacity={0.72} toneMapped={false} />
    </instancedMesh>
  );
}

/**
 * Six sculpted realistic lily petals with NON-REVERSED, DOUBLE-SIDED multilingual "I love you" typography!
 * Each petal mounts TWO offset geometries:
 *   - frontGeo (+0.006, FrontSide, normal metric UV)
 *   - backGeo  (-0.006, FrontSide with flipped winding & mirrored UVs)
 */
function DoubleSidedTypographicLilyAssembly({
  petalTextures,
  petalSpots,
  storyRef,
  magnifyRef,
  isGenerating,
  paused,
  hoveredSelection,
  activeSelection,
  pointerDownRef,
  onHoverPhrase,
  onSelectPhrase,
}: {
  petalTextures: THREE.CanvasTexture[];
  petalSpots: PlacedPhraseSpot[][];
  storyRef: React.MutableRefObject<SeedToLilyState>;
  magnifyRef: React.MutableRefObject<{ value: number }>;
  isGenerating: boolean;
  paused: boolean;
  hoveredSelection: ActivePhraseSelection | null;
  activeSelection: ActivePhraseSelection | null;
  pointerDownRef: React.MutableRefObject<{ x: number; y: number }>;
  onHoverPhrase: (sel: ActivePhraseSelection | null) => void;
  onSelectPhrase: (sel: ActivePhraseSelection) => void;
}) {
  const petalSpecs = useMemo(() => getLilyPetalSpecs(), []);
  const leafSpecs = useMemo(() => getLilyLeafSpecs(), []);

  const stamenGroupRef = useRef<THREE.Group>(null);
  const petalPivotRefs = useRef<Array<THREE.Group | null>>([]);
  const leafGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const stemMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const calyxMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const heartLightRef = useRef<THREE.PointLight>(null);
  const breathTimeRef = useRef(0);

  const assets = useMemo(() => {
    const makePetalMat = (isInner: boolean) =>
      new THREE.ShaderMaterial({
        vertexShader: PETAL_VERT,
        fragmentShader: PETAL_FRAG,
        uniforms: {
          uMap: { value: null as THREE.CanvasTexture | null },
          uBuild: { value: 0 },
          uOpacity: { value: 1.0 },
          uIsInner: { value: isInner ? 1.0 : 0.0 },
          uHoverActive: { value: 0.0 },
          uHoverUv: { value: new THREE.Vector2(0.5, 0.5) },
          uHoverHalf: { value: new THREE.Vector2(0.05, 0.02) },
          uSelectedActive: { value: 0.0 },
          uSelectedUv: { value: new THREE.Vector2(0.5, 0.5) },
          uSelectedHalf: { value: new THREE.Vector2(0.05, 0.02) },
          uMagnify: { value: 1.0 },
          uPulse: { value: 0.0 },
        },
        transparent: true,
        depthWrite: true,
        side: THREE.FrontSide,
      });

    const petals = petalSpecs.map((spec) => {
      const frontGeo = buildSculptedLilyPetalGeometry(spec, 0.006, 48, 32, false);
      const backGeo = buildSculptedLilyPetalGeometry(spec, -0.006, 48, 32, true);
      const frontMat = makePetalMat(spec.tier === "inner");
      const backMat = makePetalMat(spec.tier === "inner");
      return {
        spec,
        frontGeo,
        backGeo,
        frontMat,
        backMat,
        midribLine: createLineObject(
          buildLilyPetalMidribPoints(spec),
          spec.tier === "inner" ? "#fff5f9" : "#f7cedc",
          0.34
        ),
        marginLeft: createLineObject(buildLilyPetalMarginPoints(spec, -1), "#fde4ee", 0.2),
        marginRight: createLineObject(buildLilyPetalMarginPoints(spec, 1), "#fde4ee", 0.2),
      };
    });

    const leaves = leafSpecs.map((spec) => ({
      spec,
      geo: buildLanceolateLeafGeometry(spec),
      midrib: createLineObject(buildLeafMidribPoints(spec), "#ccecd8", 0.48),
    }));

    const stemTubular = 72;
    const stemRadial = 18;
    const stemCurve = buildStemCurve();
    const stemGeo = new THREE.TubeGeometry(stemCurve, stemTubular, 0.056, stemRadial, false);
    const receptacleGeo = new THREE.CylinderGeometry(0.15, 0.072, 0.38, 20, 6);

    const stamens = Array.from({ length: 6 }, (_, i) => {
      const ang = (i / 6) * Math.PI * 2 + 0.26;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.12, 0),
        new THREE.Vector3(Math.cos(ang) * 0.24, 0.92, Math.sin(ang) * 0.24),
        new THREE.Vector3(Math.cos(ang) * 0.66, 1.62 + (i % 2) * 0.12, Math.sin(ang) * 0.66),
      ]);
      return {
        tubeGeo: new THREE.TubeGeometry(curve, 22, 0.014, 10, false),
        tip: curve.getPoint(1),
        angle: ang,
      };
    });

    const pistilCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.12, 0),
      new THREE.Vector3(0.03, 1.08, 0.01),
      new THREE.Vector3(0.01, 1.98, 0),
    ]);
    const pistilGeo = new THREE.TubeGeometry(pistilCurve, 22, 0.022, 10, false);
    const pistilTip = pistilCurve.getPoint(1);

    const filamentMat = new THREE.MeshStandardMaterial({
      color: "#eff8f1",
      emissive: "#d2bee8",
      emissiveIntensity: 0.24,
      roughness: 0.3,
    });
    const antherMat = new THREE.MeshStandardMaterial({
      color: "#e8b96a",
      emissive: "#df9b3c",
      emissiveIntensity: 0.9,
      roughness: 0.36,
    });
    const antherGeo = new THREE.CapsuleGeometry(0.038, 0.18, 8, 12);
    const stigmaLobeGeo = new THREE.SphereGeometry(0.038, 12, 12);
    const stigmaMat = new THREE.MeshStandardMaterial({
      color: "#faf6f8",
      emissive: "#f2b3c6",
      emissiveIntensity: 0.65,
    });

    return {
      petals,
      leaves,
      stemGeo,
      stemTubular,
      stemRadial,
      receptacleGeo,
      stamens,
      pistilGeo,
      pistilTip,
      filamentMat,
      antherMat,
      antherGeo,
      stigmaLobeGeo,
      stigmaMat,
    };
  }, [petalSpecs, leafSpecs]);

  useEffect(() => {
    assets.petals.forEach((p) => {
      const tex = petalTextures[p.spec.tileIndex % petalTextures.length];
      p.frontMat.uniforms.uMap.value = tex;
      p.backMat.uniforms.uMap.value = tex;
    });
  }, [assets, petalTextures]);

  useEffect(() => {
    return () => {
      assets.petals.forEach((p) => {
        p.frontGeo.dispose();
        p.backGeo.dispose();
        p.frontMat.dispose();
        p.backMat.dispose();
        p.midribLine.geometry.dispose();
        (p.midribLine.material as THREE.Material).dispose();
        p.marginLeft.geometry.dispose();
        (p.marginLeft.material as THREE.Material).dispose();
        p.marginRight.geometry.dispose();
        (p.marginRight.material as THREE.Material).dispose();
      });
      assets.leaves.forEach((l) => {
        l.geo.dispose();
        l.midrib.geometry.dispose();
        (l.midrib.material as THREE.Material).dispose();
      });
      assets.stemGeo.dispose();
      assets.receptacleGeo.dispose();
      assets.pistilGeo.dispose();
      assets.antherGeo.dispose();
      assets.stigmaLobeGeo.dispose();
      assets.filamentMat.dispose();
      assets.antherMat.dispose();
      assets.stigmaMat.dispose();
      assets.stamens.forEach((s) => s.tubeGeo.dispose());
    };
  }, [assets]);

  useFrame((_, delta) => {
    const st = storyRef.current;
    if (!paused) breathTimeRef.current += delta;
    const t = breathTimeRef.current;

    const stemIdxCount = Math.floor(st.stemDraw * assets.stemTubular) * assets.stemRadial * 6;
    assets.stemGeo.setDrawRange(0, stemIdxCount);
    if (stemMatRef.current) stemMatRef.current.opacity = st.stemDraw > 0.01 ? 0.98 : 0;
    if (calyxMatRef.current) {
      calyxMatRef.current.opacity = Math.max(0, (st.stemDraw - 0.85) / 0.15) * 0.98;
    }

    assets.leaves.forEach(({ spec }, idx) => {
      const grp = leafGroupRefs.current[idx];
      if (!grp) return;
      const nodeProgress = Math.max(0, Math.min(1, (st.stemDraw - spec.stemT * 0.78) / 0.26));
      const combined = Math.min(1, nodeProgress * Math.min(1, st.leafGrowth * 1.15));
      const eased = combined * combined * (3 - 2 * combined);
      grp.scale.setScalar(Math.max(0.001, eased));
      grp.rotation.x = 0.72 * (1 - eased);
      grp.visible = eased > 0.01;
    });

    assets.petals.forEach(({ spec, frontMat, backMat, midribLine, marginLeft, marginRight }, idx) => {
      const pivot = petalPivotRefs.current[idx];
      const openFactor = getPetalOpenValue(st, idx);
      const breath = Math.sin(t * 0.9 + idx * 0.85) * 0.015 * openFactor;
      if (pivot) {
        pivot.rotation.x =
          computePetalBloomTilt(spec, openFactor) + breath + (isGenerating ? 0.04 : 0);
        pivot.visible = st.petalBuild > 0.005;
      }
      const pulse = 0.5 + 0.5 * Math.sin(t * 3.4);
      const pairs: Array<["front" | "back", THREE.ShaderMaterial]> = [
        ["front", frontMat],
        ["back", backMat],
      ];
      for (const [face, mat] of pairs) {
        mat.uniforms.uBuild.value = st.petalBuild;
        mat.uniforms.uOpacity.value = st.petalBuild > 0.005 ? 1 : 0;
        mat.uniforms.uPulse.value = pulse;

        const isHovered =
          hoveredSelection !== null &&
          hoveredSelection.spot.tileIndex === spec.tileIndex &&
          hoveredSelection.side === face;
        mat.uniforms.uHoverActive.value = isHovered ? 1.0 : 0.0;
        if (isHovered && hoveredSelection) {
          mat.uniforms.uHoverUv.value.set(hoveredSelection.spot.v, hoveredSelection.spot.u);
          mat.uniforms.uHoverHalf.value.set(
            hoveredSelection.spot.halfV,
            hoveredSelection.spot.halfU
          );
        }

        // Highlight selected phrase in HOT PINK on BOTH front and mirrored back surfaces!
        const isSelected =
          activeSelection !== null &&
          activeSelection.spot.tileIndex === spec.tileIndex;
        mat.uniforms.uSelectedActive.value = isSelected ? 1.0 : 0.0;
        mat.uniforms.uMagnify.value = isSelected ? magnifyRef.current.value : 1.0;
        if (isSelected && activeSelection) {
          mat.uniforms.uSelectedUv.value.set(activeSelection.spot.v, activeSelection.spot.u);
          mat.uniforms.uSelectedHalf.value.set(
            activeSelection.spot.halfV,
            activeSelection.spot.halfU
          );
        }
      }

      (midribLine.material as THREE.LineBasicMaterial).opacity = 0.34 * st.petalBuild;
      (marginLeft.material as THREE.LineBasicMaterial).opacity = 0.2 * st.petalBuild;
      (marginRight.material as THREE.LineBasicMaterial).opacity = 0.2 * st.petalBuild;
    });

    if (stamenGroupRef.current) {
      stamenGroupRef.current.scale.setScalar(Math.max(0.001, st.stamenReveal));
      stamenGroupRef.current.visible = st.stamenReveal > 0.01;
    }

    if (heartLightRef.current) {
      const pulse = isGenerating ? 0.45 * Math.sin(t * 4.2) : 0.14 * Math.sin(t * 1.1);
      heartLightRef.current.intensity = 0.5 + 1.95 * st.bloomLighting + pulse;
    }
  });

  return (
    <group>
      <mesh geometry={assets.stemGeo} castShadow>
        <meshStandardMaterial
          ref={stemMatRef}
          color="#5ca474"
          emissive="#1c442a"
          emissiveIntensity={0.34}
          roughness={0.44}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
        />
      </mesh>

      <mesh geometry={assets.receptacleGeo} position={[0, 0.02, 0]}>
        <meshStandardMaterial
          ref={calyxMatRef}
          color="#6cb382"
          emissive="#224c32"
          emissiveIntensity={0.32}
          roughness={0.42}
          transparent
          opacity={0}
        />
      </mesh>

      {assets.leaves.map(({ spec, geo, midrib }, idx) => (
        <group key={spec.id} position={[0, spec.heightY, 0]} rotation={[0, spec.azimuth, 0]}>
          <group
            ref={(el) => {
              leafGroupRefs.current[idx] = el;
            }}
          >
            <mesh geometry={geo} castShadow>
              <meshPhysicalMaterial
                color="#5ea878"
                emissive="#1d462c"
                emissiveIntensity={0.28}
                roughness={0.34}
                clearcoat={0.25}
                clearcoatRoughness={0.42}
                side={THREE.DoubleSide}
              />
            </mesh>
            <primitive object={midrib} />
          </group>
        </group>
      ))}

      <pointLight
        ref={heartLightRef}
        position={[0, 1.08, 0.4]}
        color="#f9c2d6"
        intensity={1.4}
        distance={8.5}
      />

      {/* Front & mirrored back petal surfaces — ONLY individual phrases are interactive! */}
      {assets.petals.map(({ spec, frontGeo, backGeo, frontMat, backMat, midribLine, marginLeft, marginRight }, idx) => {
        const spots = petalSpots[spec.tileIndex] ?? [];
        const onMove = (side: "front" | "back") => (e: ThreeEvent<PointerEvent>) => {
          if (storyRef.current.petalBuild < 0.35 || !e.uv) return;
          const isTouch = e.pointerType === "touch";
          const hit = findPhraseSpotAtUv(
            spots,
            e.uv.y,
            e.uv.x,
            isTouch ? 0.016 : 0.007,
            isTouch ? 0.032 : 0.015
          );
          if (hit) {
            e.stopPropagation();
            if (typeof document !== "undefined") document.body.style.cursor = "pointer";
            onHoverPhrase({ spot: hit, side });
          } else {
            if (typeof document !== "undefined") document.body.style.cursor = "";
            onHoverPhrase(null);
          }
        };
        const onOut = () => {
          if (typeof document !== "undefined") document.body.style.cursor = "";
          onHoverPhrase(null);
        };
        const onClick = (side: "front" | "back") => (e: ThreeEvent<MouseEvent>) => {
          if (storyRef.current.petalBuild < 0.35 || !e.uv) return;
          const dx = e.clientX - pointerDownRef.current.x;
          const dy = e.clientY - pointerDownRef.current.y;
          // Suppress accidental selection during camera orbit/zoom drags
          if (Math.hypot(dx, dy) > 6) return;
          const isTouch =
            typeof window !== "undefined" &&
            window.matchMedia("(pointer: coarse)").matches;
          const hit = findPhraseSpotAtUv(
            spots,
            e.uv.y,
            e.uv.x,
            isTouch ? 0.024 : 0.01,
            isTouch ? 0.044 : 0.02
          );
          if (hit) {
            e.stopPropagation();
            dispatchHeartBurst(e.clientX, e.clientY, 8);
            getSoundEngine().playPetalSelect();
            onSelectPhrase({ spot: hit, side });
          }
        };

        return (
          <group key={spec.id} rotation={[0, spec.azimuth, 0]}>
            <group
              ref={(el) => {
                petalPivotRefs.current[idx] = el;
              }}
              position={[0, spec.elevation, spec.radialOffset]}
              rotation={[spec.tilt, 0, 0]}
            >
              <mesh
                geometry={frontGeo}
                material={frontMat}
                renderOrder={spec.tier === "outer" ? 3 : 4}
                onPointerMove={onMove("front")}
                onPointerOut={onOut}
                onClick={onClick("front")}
              />
              <mesh
                geometry={backGeo}
                material={backMat}
                renderOrder={spec.tier === "outer" ? 3 : 4}
                onPointerMove={onMove("back")}
                onPointerOut={onOut}
                onClick={onClick("back")}
              />
              <primitive object={midribLine} />
              <primitive object={marginLeft} />
              <primitive object={marginRight} />
            </group>
          </group>
        );
      })}

      <group ref={stamenGroupRef}>
        {assets.stamens.map((stamen, idx) => (
          <group key={`stamen-${idx}`}>
            <mesh geometry={stamen.tubeGeo} material={assets.filamentMat} />
            <mesh
              position={stamen.tip}
              rotation={[0.45, stamen.angle, 1.05]}
              geometry={assets.antherGeo}
              material={assets.antherMat}
            />
          </group>
        ))}
        <mesh geometry={assets.pistilGeo}>
          <meshStandardMaterial color="#a4d4b4" emissive="#4d8462" emissiveIntensity={0.32} />
        </mesh>
        <group position={assets.pistilTip}>
          {[0, 2.09, 4.18].map((a, i) => (
            <mesh
              key={i}
              position={[Math.cos(a) * 0.04, 0.02, Math.sin(a) * 0.04]}
              geometry={assets.stigmaLobeGeo}
              material={assets.stigmaMat}
            />
          ))}
        </group>
      </group>
    </group>
  );
}

export interface CameraRequest {
  shotId: CameraShotId;
  nonce: number;
}

export interface BloomCommand {
  type: "replay" | "jump";
  sceneIndex?: number;
  nonce: number;
}

export interface ZoomCommand {
  direction: "in" | "out";
  nonce: number;
}

export interface LanguageSelectCommand {
  catalogId: string | null;
  nonce: number;
}

interface InnerSceneProps {
  preloadedAssets: PreloadedSceneAssets;
  entries: TypographicPhraseEntry[];
  sunRecords: TranslationVerificationRecord[];
  isGenerating: boolean;
  startSequence: boolean;
  bloomCompleted: boolean;
  paused: boolean;
  qualityMode: QualityMode;
  resolvedQualityTier: ResolvedQualityTier;
  cameraRequest: CameraRequest;
  zoomCommand: ZoomCommand;
  languageSelectCommand?: LanguageSelectCommand;
  tourPlaying: boolean;
  autoRotate: boolean;
  bloomCommand: BloomCommand;
  onAutoQualityChange?: (tier: ResolvedQualityTier) => void;
  onFpsSample?: (fps: number) => void;
  onSceneChange?: (sceneIndex: number) => void;
  onPoeticCueChange?: (text: string | null) => void;
  onBloomComplete?: () => void;
  onShotChange?: (shotId: CameraShotId) => void;
  onTourComplete?: () => void;
  onUserInteract?: () => void;
  onHoveredPhraseChange?: (phrase: HoveredPetalPhrase | null) => void;
  onSelectedCatalogIdChange?: (catalogId: string | null) => void;
  onReportChange?: (report: TypographyAllocationReport) => void;
  onPlacedEntryIdsChange?: (ids: string[]) => void;
  onRegisterExporter?: (fn: () => Promise<{ filename: string; width: number; height: number }>) => void;
}

function InnerWordLilyScene({
  preloadedAssets,
  entries,
  sunRecords,
  isGenerating,
  startSequence,
  bloomCompleted,
  paused,
  qualityMode,
  resolvedQualityTier,
  cameraRequest,
  zoomCommand,
  languageSelectCommand,
  tourPlaying,
  autoRotate,
  bloomCommand,
  onAutoQualityChange,
  onFpsSample,
  onSceneChange,
  onPoeticCueChange,
  onBloomComplete,
  onShotChange,
  onTourComplete,
  onUserInteract,
  onHoveredPhraseChange,
  onSelectedCatalogIdChange,
  onReportChange,
  onPlacedEntryIdsChange,
  onRegisterExporter,
}: InnerSceneProps) {
  const { gl, scene, camera, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const lilyGroupRef = useRef<THREE.Group>(null);
  const renderFrameFnRef = useRef<(() => void) | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const storyRef = useRef<SeedToLilyState>(createInitialSeedToLilyState(false));
  const storyTimelineRef = useRef<gsap.core.Timeline | null>(null);
  const cameraTimelineRef = useRef<gsap.core.Timeline | null>(null);
  const selectionTimelineRef = useRef<gsap.core.Timeline | null>(null);
  const magnifyRef = useRef<{ value: number }>({ value: 1.0 });
  const storyCameraActiveRef = useRef(true);
  const hasAutoPlayedRef = useRef(false);
  const lastHandledBloomNonceRef = useRef(0);
  const lastHandledLangNonceRef = useRef(0);
  const lastSceneTriggeredRef = useRef(0);
  const lastPoeticCueRef = useRef<string | null>(null);
  const pausedRef = useRef(paused);
  const bobTimeRef = useRef(0);

  const onSceneChangeRef = useRef(onSceneChange);
  const onPoeticCueRef = useRef(onPoeticCueChange);
  const onBloomCompleteRef = useRef(onBloomComplete);
  const onHoveredPhraseRef = useRef(onHoveredPhraseChange);
  const onSelectedCatalogIdRef = useRef(onSelectedCatalogIdChange);

  const recordsByCatalogIdRef = useRef<Map<string, TranslationVerificationRecord>>(new Map());
  const recordsByCodeRef = useRef<Map<string, TranslationVerificationRecord>>(new Map());
  const selectedPhraseIndexRef = useRef<number>(-1);
  const petalSpecsMemo = useMemo(() => getLilyPetalSpecs(), []);

  const aspectScaleRef = useRef(1);
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    aspectScaleRef.current =
      aspect < 0.85
        ? Math.min(1.68, 0.96 / Math.max(0.5, aspect))
        : aspect < 1.15
          ? 1.18
          : 1.0;
  }, [size.width, size.height]);

  const [bundle, setBundle] = useState<SceneTextureBundle | null>(null);
  const activeBundleRef = useRef<SceneTextureBundle | null>(null);
  const [hoveredSelection, setHoveredSelection] = useState<ActivePhraseSelection | null>(null);
  const [activeSelection, setActiveSelection] = useState<ActivePhraseSelection | null>(null);
  const [selectedCloudInfo, setSelectedCloudInfo] = useState<SelectedPetalPhraseInfo | null>(null);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [infoVisible, setInfoVisible] = useState(false);
  const cinematicPlaying = startSequence && !bloomCompleted;

  const profile = QUALITY_PROFILES[resolvedQualityTier];
  const qualityMonitorRef = useRef<AdaptiveQualityMonitor>(
    new AdaptiveQualityMonitor(resolvedQualityTier, 0)
  );
  const lastFpsReportRef = useRef(0);

  useEffect(() => { pausedRef.current = paused; }, [paused]);
  useEffect(() => { onSceneChangeRef.current = onSceneChange; }, [onSceneChange]);
  useEffect(() => { onPoeticCueRef.current = onPoeticCueChange; }, [onPoeticCueChange]);
  useEffect(() => { onBloomCompleteRef.current = onBloomComplete; }, [onBloomComplete]);
  useEffect(() => { onHoveredPhraseRef.current = onHoveredPhraseChange; }, [onHoveredPhraseChange]);
  useEffect(() => { onSelectedCatalogIdRef.current = onSelectedCatalogIdChange; }, [onSelectedCatalogIdChange]);
  useEffect(() => {
    if (!cinematicPlaying) return;
    const blockCinematicKeys = (event: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "Enter", "Escape", "+", "-", "="].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", blockCinematicKeys, true);
    return () => window.removeEventListener("keydown", blockCinematicKeys, true);
  }, [cinematicPlaying]);
  useEffect(() => {
    qualityMonitorRef.current.setTier(
      resolvedQualityTier,
      typeof performance !== "undefined" ? performance.now() : Date.now()
    );
  }, [resolvedQualityTier]);
  useEffect(() => {
    const byId = new Map<string, TranslationVerificationRecord>();
    const byCode = new Map<string, TranslationVerificationRecord>();
    for (const r of sunRecords) {
      byId.set(r.catalogId.toLowerCase(), r);
      byCode.set(r.languageCode.toLowerCase(), r);
      if (r.iso639_1) byCode.set(r.iso639_1.toLowerCase(), r);
      if (r.iso639_2) byCode.set(r.iso639_2.toLowerCase(), r);
      if (r.geoLanguageCode) byCode.set(r.geoLanguageCode.toLowerCase(), r);
    }
    recordsByCatalogIdRef.current = byId;
    recordsByCodeRef.current = byCode;
  }, [sunRecords]);

  // Track pointer-down origin on WebGL canvas to separate orbiting drags from word clicks
  useEffect(() => {
    const dom = gl.domElement;
    const onDown = (e: PointerEvent) => {
      pointerDownRef.current = { x: e.clientX, y: e.clientY };
    };
    dom.addEventListener("pointerdown", onDown, { passive: true });
    return () => {
      dom.removeEventListener("pointerdown", onDown);
      if (typeof document !== "undefined") document.body.style.cursor = "";
    };
  }, [gl.domElement]);

  const handleRegisterRender = useCallback((fn: () => void) => {
    renderFrameFnRef.current = fn;
  }, []);

  useEffect(() => {
    if (!onRegisterExporter) return;
    onRegisterExporter(async () => {
      renderFrameFnRef.current?.();
      return exportLilyArtworkPng({
        glCanvas: gl.domElement,
        title: "MY LOVE LANGUAGE",
        subtitle: "Celestial Lily & Distant Language Sun · by Krish",
        caption: `${entries.length} “I love you” petal expressions · ${sunRecords.length} languages in the distant sun`,
      });
    });
  }, [onRegisterExporter, gl, entries.length, sunRecords.length]);

  const onReportChangeRef = useRef(onReportChange);
  const onPlacedIdsRef = useRef(onPlacedEntryIdsChange);
  const uploadedSignatureRef = useRef<string | null>(null);
  useEffect(() => { onReportChangeRef.current = onReportChange; }, [onReportChange]);
  useEffect(() => { onPlacedIdsRef.current = onPlacedEntryIdsChange; }, [onPlacedEntryIdsChange]);

  // Upload PRELOADED canvases to GPU textures ONCE per signature (ZERO generation during animation!)
  useEffect(() => {
    if (uploadedSignatureRef.current === preloadedAssets.signature) return;
    uploadedSignatureRef.current = preloadedAssets.signature;

    const maxAniso = Math.min(profile.maxAnisotropy, gl.capabilities.getMaxAnisotropy());
    const petalTextures = preloadedAssets.petalCanvases.map((c) => configureTexture(c, maxAniso));
    const sunRingsTex = configureTexture(preloadedAssets.sunRingsCanvas, maxAniso);
    const sunRaysTex = configureTexture(preloadedAssets.sunRaysCanvas, maxAniso);
    const sunHaloTex = configureTexture(preloadedAssets.sunHaloCanvas, 2);

    const uniqueSeen = new Set<string>();
    const uniquePetalSpots: PlacedPhraseSpot[] = [];
    for (const tileSpots of preloadedAssets.petalSpots) {
      for (const s of tileSpots) {
        if (!uniqueSeen.has(s.entryId) && s.isGuaranteed) {
          uniqueSeen.add(s.entryId);
          uniquePetalSpots.push(s);
        }
      }
    }
    if (uniquePetalSpots.length === 0) {
      for (const tileSpots of preloadedAssets.petalSpots) {
        for (const s of tileSpots) {
          if (!uniqueSeen.has(s.entryId)) {
            uniqueSeen.add(s.entryId);
            uniquePetalSpots.push(s);
          }
        }
      }
    }

    const newBundle: SceneTextureBundle = {
      petalTextures,
      petalSpots: preloadedAssets.petalSpots,
      uniquePetalSpots,
      sunRingsTex,
      sunRaysTex,
      sunHaloTex,
      placedPetalIds: preloadedAssets.placedPetalIds,
      skippedPetalIds: preloadedAssets.skippedPetalIds,
    };

    const prev = activeBundleRef.current;
    activeBundleRef.current = newBundle;
    const rafId = window.requestAnimationFrame(() => {
      setBundle(newBundle);
      onReportChangeRef.current?.(preloadedAssets.report);
      onPlacedIdsRef.current?.(preloadedAssets.placedPetalIds);
      if (prev) disposeSceneBundle(prev);
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [preloadedAssets, gl, scene, camera, profile.maxAnisotropy]);

  // Warm up GPU shaders once the actual preloaded meshes are committed to the scene graph
  useEffect(() => {
    if (!bundle) return;
    const rafId = window.requestAnimationFrame(() => {
      try {
        gl.compile(scene, camera);
      } catch {
        // Safe fallback on drivers that disallow pre-compile
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [bundle, gl, scene, camera]);

  useEffect(() => {
    return () => {
      storyTimelineRef.current?.kill();
      cameraTimelineRef.current?.kill();
      selectionTimelineRef.current?.kill();
      disposeSceneBundle(activeBundleRef.current);
      activeBundleRef.current = null;
    };
  }, []);

  const resolveRecordForEntryId = useCallback((entryId: string): TranslationVerificationRecord | null => {
    if (entryId.startsWith("verified:")) {
      const id = entryId.slice("verified:".length).toLowerCase();
      return recordsByCatalogIdRef.current.get(id) ?? null;
    }
    if (entryId.startsWith("live:")) {
      const code = entryId.slice("live:".length).toLowerCase();
      return recordsByCodeRef.current.get(code) ?? null;
    }
    return (
      recordsByCatalogIdRef.current.get(entryId.toLowerCase()) ??
      recordsByCodeRef.current.get(entryId.toLowerCase()) ??
      null
    );
  }, []);

  const focusPetalPhrase = useCallback(
    (sel: ActivePhraseSelection) => {
      if (!controlsRef.current) return;
      storyCameraActiveRef.current = false;
      cameraTimelineRef.current?.kill();
      const spec = petalSpecsMemo[sel.spot.tileIndex % petalSpecsMemo.length];
      const flowerRotY = lilyGroupRef.current?.rotation.y ?? 0;
      const bloomFactor = getPetalOpenValue(storyRef.current, sel.spot.tileIndex);
      const isNarrow = size.width / Math.max(1, size.height) < 0.92;
      const sc = aspectScaleRef.current > 1.1 ? 1.25 : 1.0;

      // Balanced distance keeps the lily, the hot-pink phrase on its curved petal,
      // AND the adjacent white cloud simultaneously visible without crowding!
      const rawPose = computePetalPhraseFocusPose(
        spec,
        sel.spot.u,
        sel.spot.v,
        sel.side,
        flowerRotY,
        bloomFactor,
        (isNarrow ? 4.4 : 3.95) * sc
      );

      // Gently offset target horizontally toward the white cloud's side so the
      // glowing hot-pink phrase sits cleanly in open space opposite the cloud!
      let pose = rawPose;
      if (!isNarrow) {
        const camPos = new THREE.Vector3(...rawPose.position);
        const tgt = new THREE.Vector3(...rawPose.target);
        const fwd = tgt.clone().sub(camPos).normalize();
        const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
        const sideSign = sel.spot.v > 0.56 ? -1 : 1;
        const shift = right.multiplyScalar(sideSign * 0.92);
        camPos.add(shift);
        tgt.add(shift);
        pose = {
          position: [camPos.x, camPos.y, camPos.z],
          target: [tgt.x, tgt.y, tgt.z],
        };
      }

      cameraTimelineRef.current = animateCameraAlongArc({
        camera,
        target: controlsRef.current.target,
        pose,
        durationSec: 1.28,
        onUpdate: () => controlsRef.current?.update(),
      });
    },
    [camera, petalSpecsMemo, size.width, size.height]
  );

  const handleHoverPhrase = useCallback(
    (sel: ActivePhraseSelection | null) => {
      if (cinematicPlaying) return;
      setHoveredSelection((prev) => {
        if (prev === null && sel === null) return prev;
        if (
          prev &&
          sel &&
          prev.spot.entryId === sel.spot.entryId &&
          prev.spot.tileIndex === sel.spot.tileIndex &&
          Math.abs(prev.spot.u - sel.spot.u) < 0.001 &&
          Math.abs(prev.spot.v - sel.spot.v) < 0.001 &&
          prev.side === sel.side
        ) {
          return prev;
        }
        return sel;
      });
      if (!sel) {
        onHoveredPhraseRef.current?.(null);
      } else {
        onHoveredPhraseRef.current?.({
          text: sel.spot.text,
          languageName: sel.spot.languageName,
          code: sel.spot.code,
          petalLabel: sel.spot.petalLabel,
          side: sel.side,
        });
      }
    },
    [cinematicPlaying]
  );

  const selectPetalPhrase = useCallback(
    (sel: ActivePhraseSelection, activeBundle: SceneTextureBundle, focusCamera = true) => {
      if (cinematicPlaying) return;
      const rec = resolveRecordForEntryId(sel.spot.entryId);
      if (!rec) return;

      selectionTimelineRef.current?.kill();
      getNarrationEngine().cancelAll();

      const idx = Math.max(
        0,
        activeBundle.uniquePetalSpots.findIndex((s) => s.entryId === sel.spot.entryId)
      );
      selectedPhraseIndexRef.current = idx;
      const { statusLabel, providerOrSource } = formatTruthfulStatus(rec);

      // Step 1: Immediately highlight hot pink on petal (cloud remains closed first!)
      setCloudOpen(false);
      setInfoVisible(false);
      magnifyRef.current.value = 1.0;
      setActiveSelection(sel);
      setSelectedCloudInfo({
        record: rec,
        spot: sel.spot,
        side: sel.side,
        index: idx,
        total: activeBundle.uniquePetalSpots.length,
        displayStatusLabel: statusLabel,
        providerOrSource,
      });
      onSelectedCatalogIdRef.current?.(rec.catalogId);

      // Step 2: Smooth curved-arc camera swoop straight toward exact petal phrase
      if (focusCamera) focusPetalPhrase(sel);

      // Steps 3–6: Magnify on curved petal (1.0 -> 1.72x) -> hold -> form 3D white cloud -> reveal info!
      const tl = gsap.timeline();
      tl.to(
        magnifyRef.current,
        { value: 1.72, duration: 0.9, ease: "power2.out" },
        0.42
      )
        .call(() => setCloudOpen(true), [], 1.76) // Step 5: 3D cloud forms after hold!
        .call(() => setInfoVisible(true), [], 2.24); // Step 6: info fades gently inside!
      selectionTimelineRef.current = tl;
    },
    [cinematicPlaying, resolveRecordForEntryId, focusPetalPhrase]
  );

  const closeDiscoveryCloud = useCallback(() => {
    selectionTimelineRef.current?.kill();
    getNarrationEngine().cancelAll();
    selectedPhraseIndexRef.current = -1;
    setInfoVisible(false);
    setCloudOpen(false);

    // Smoothly shrink phrase back to natural size & clear hot-pink highlight
    const tl = gsap.timeline({
      onComplete: () => {
        setActiveSelection(null);
        setSelectedCloudInfo(null);
      },
    });
    tl.to(magnifyRef.current, { value: 1.0, duration: 0.55, ease: "power2.inOut" }, 0);
    selectionTimelineRef.current = tl;
    onSelectedCatalogIdRef.current?.(null);
  }, []);

  const stepPetalSelection = useCallback(
    (delta: number) => {
      if (!bundle || bundle.uniquePetalSpots.length === 0) return;
      const total = bundle.uniquePetalSpots.length;
      const base = selectedPhraseIndexRef.current >= 0 ? selectedPhraseIndexRef.current : 0;
      const nextIdx = (base + delta + total) % total;
      const nextSpot = bundle.uniquePetalSpots[nextIdx];
      selectPetalPhrase({ spot: nextSpot, side: activeSelection?.side ?? "front" }, bundle, true);
    },
    [bundle, activeSelection, selectPetalPhrase]
  );

  const playSeedToLilyStory = useCallback(() => {
    storyTimelineRef.current?.kill();
    cameraTimelineRef.current?.kill();
    selectionTimelineRef.current?.kill();
    magnifyRef.current.value = 1.0;
    lastSceneTriggeredRef.current = 0;
    lastPoeticCueRef.current = null;
    storyCameraActiveRef.current = true;
    window.requestAnimationFrame(() => {
      setInfoVisible(false);
      setCloudOpen(false);
      setActiveSelection(null);
      setSelectedCloudInfo(null);
      onSelectedCatalogIdRef.current?.(null);
      handleHoverPhrase(null);
    });

    const tl = buildSeedToLilyTimeline(storyRef.current, {
      onSceneChange: (idx) => {
        if (lastSceneTriggeredRef.current === idx) return;
        lastSceneTriggeredRef.current = idx;
        onSceneChangeRef.current?.(idx);
      },
      onComplete: () => {
        storyCameraActiveRef.current = false;
        if (lastPoeticCueRef.current !== null) {
          lastPoeticCueRef.current = null;
          onPoeticCueRef.current?.(null);
        }
        onBloomCompleteRef.current?.();
      },
    });
    storyTimelineRef.current = tl;

    const initialPose = evaluateStoryCameraAtTime(0);
    const sc = aspectScaleRef.current;
    camera.position.set(
      initialPose.position[0] * sc,
      initialPose.position[1],
      initialPose.position[2] * sc
    );
    controlsRef.current?.target.set(...initialPose.target);
    controlsRef.current?.update();

    if (pausedRef.current) tl.pause(0);
    else tl.play(0);
  }, [camera, handleHoverPhrase]);

  useEffect(() => {
    if (!storyTimelineRef.current) return;
    if (paused) storyTimelineRef.current.pause();
    else if (storyTimelineRef.current.progress() < 1) storyTimelineRef.current.resume();
  }, [paused]);

  useEffect(() => {
    if (!bundle || !startSequence || hasAutoPlayedRef.current) return;
    hasAutoPlayedRef.current = true;
    playSeedToLilyStory();
  }, [bundle, startSequence, playSeedToLilyStory]);

  useEffect(() => {
    if (!bundle || bloomCommand.nonce === 0 || bloomCommand.nonce === lastHandledBloomNonceRef.current) {
      return;
    }
    lastHandledBloomNonceRef.current = bloomCommand.nonce;
    storyTimelineRef.current?.kill();
    if (bloomCommand.type === "replay") {
      playSeedToLilyStory();
    } else if (bloomCommand.type === "jump" && bloomCommand.sceneIndex) {
      storyCameraActiveRef.current = false;
      const chapter =
        STORY_CHAPTERS.find((c) => c.index === bloomCommand.sceneIndex) ?? STORY_CHAPTERS[8];
      const snapshotTime = chapter.index === 9 ? 32.0 : chapter.startSec + 2.4;
      const snap = evaluateSeedToLilyAtTime(snapshotTime);
      Object.assign(storyRef.current, snap);
      storyRef.current.sceneIndex = chapter.index;
      onSceneChangeRef.current?.(chapter.index);

      const pose = evaluateStoryCameraAtTime(snapshotTime);
      const sc = aspectScaleRef.current;
      if (controlsRef.current) {
        cameraTimelineRef.current?.kill();
        cameraTimelineRef.current = animateCameraToPose({
          camera,
          target: controlsRef.current.target,
          pose: {
            position: [pose.position[0] * sc, pose.position[1], pose.position[2] * sc],
            target: pose.target,
          },
          durationSec: 1.35,
          onUpdate: () => controlsRef.current?.update(),
        });
      }
      if (chapter.index === 9) onBloomCompleteRef.current?.();
    }
  }, [bloomCommand, bundle, playSeedToLilyStory, camera]);

  // Shared language search bar -> fly camera along curved arc straight to exact petal phrase!
  useEffect(() => {
    if (
      !bundle ||
      !languageSelectCommand ||
      languageSelectCommand.nonce === 0 ||
      languageSelectCommand.nonce === lastHandledLangNonceRef.current
    ) {
      return;
    }
    lastHandledLangNonceRef.current = languageSelectCommand.nonce;

    const rafId = window.requestAnimationFrame(() => {
      if (!languageSelectCommand.catalogId) {
        closeDiscoveryCloud();
        if (controlsRef.current && storyRef.current.sceneIndex >= 8) {
          const fullShot = getCameraShotById("full_reveal");
          const sc = aspectScaleRef.current;
          cameraTimelineRef.current?.kill();
          cameraTimelineRef.current = animateCameraToPose({
            camera,
            target: controlsRef.current.target,
            pose: {
              position: [fullShot.position[0] * sc, fullShot.position[1], fullShot.position[2] * sc],
              target: fullShot.target,
            },
            durationSec: 1.25,
            onUpdate: () => controlsRef.current?.update(),
          });
        }
        return;
      }

      const targetId = `verified:${languageSelectCommand.catalogId.toLowerCase()}`;
      const matchSpot =
        bundle.uniquePetalSpots.find((s) => s.entryId.toLowerCase() === targetId) ??
        bundle.uniquePetalSpots.find((s) => {
          const rec = resolveRecordForEntryId(s.entryId);
          return rec?.catalogId.toLowerCase() === languageSelectCommand.catalogId?.toLowerCase();
        });
      if (!matchSpot) return;

      // Pick front or back face depending on which surface currently faces closer to the viewer
      const spec = petalSpecsMemo[matchSpot.tileIndex % petalSpecsMemo.length];
      const flowerRotY = lilyGroupRef.current?.rotation.y ?? 0;
      const bloomFactor = getPetalOpenValue(storyRef.current, matchSpot.tileIndex);
      const frontPose = computePetalPhraseFocusPose(
        spec,
        matchSpot.u,
        matchSpot.v,
        "front",
        flowerRotY,
        bloomFactor,
        1.78
      );
      const backPose = computePetalPhraseFocusPose(
        spec,
        matchSpot.u,
        matchSpot.v,
        "back",
        flowerRotY,
        bloomFactor,
        1.78
      );
      const dFront = camera.position.distanceTo(new THREE.Vector3(...frontPose.position));
      const dBack = camera.position.distanceTo(new THREE.Vector3(...backPose.position));
      const chosenSide: "front" | "back" = dBack < dFront ? "back" : "front";

      selectPetalPhrase({ spot: matchSpot, side: chosenSide }, bundle, true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [
    languageSelectCommand,
    bundle,
    camera,
    petalSpecsMemo,
    resolveRecordForEntryId,
    selectPetalPhrase,
    closeDiscoveryCloud,
  ]);

  useEffect(() => {
    if (!controlsRef.current || cameraRequest.nonce === 0) return;
    storyCameraActiveRef.current = false;
    cameraTimelineRef.current?.kill();
    const shot = getCameraShotById(cameraRequest.shotId);
    const sc = aspectScaleRef.current;
    cameraTimelineRef.current = animateCameraToPose({
      camera,
      target: controlsRef.current.target,
      pose: {
        position: [shot.position[0] * sc, shot.position[1], shot.position[2] * sc],
        target: shot.target,
      },
      durationSec: shot.durationSec,
      onUpdate: () => controlsRef.current?.update(),
    });
  }, [cameraRequest, camera]);

  useEffect(() => {
    if (!controlsRef.current || zoomCommand.nonce === 0) return;
    storyCameraActiveRef.current = false;
    cameraTimelineRef.current?.kill();
    const tgt = controlsRef.current.target.clone();
    const offset = camera.position.clone().sub(tgt);
    const dist = offset.length() || 12;
    const nextDist = Math.max(
      0.78,
      Math.min(56, dist * (zoomCommand.direction === "in" ? 0.72 : 1.38))
    );
    const nextPos = tgt.clone().add(offset.normalize().multiplyScalar(nextDist));
    cameraTimelineRef.current = animateCameraToPose({
      camera,
      target: controlsRef.current.target,
      pose: {
        position: [nextPos.x, nextPos.y, nextPos.z],
        target: [tgt.x, tgt.y, tgt.z],
      },
      durationSec: 0.55,
      onUpdate: () => controlsRef.current?.update(),
    });
  }, [zoomCommand, camera]);

  useEffect(() => {
    if (!controlsRef.current) return;
    cameraTimelineRef.current?.kill();
    if (!tourPlaying) return;
    storyCameraActiveRef.current = false;
    cameraTimelineRef.current = buildCameraTourTimeline({
      camera,
      target: controlsRef.current.target,
      onShotChange,
      onUpdate: () => controlsRef.current?.update(),
      onComplete: onTourComplete,
    });
    return () => {
      cameraTimelineRef.current?.kill();
    };
  }, [tourPlaying, camera, onShotChange, onTourComplete]);

  useFrame((_, delta) => {
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!paused) {
      const nextTier = qualityMonitorRef.current.recordFrame(delta, nowMs);
      if (qualityMode === "auto" && nextTier) onAutoQualityChange?.(nextTier);
      if (nowMs - lastFpsReportRef.current > 1000) {
        lastFpsReportRef.current = nowMs;
        onFpsSample?.(qualityMonitorRef.current.getSmoothedFps());
      }
    }

    if (storyTimelineRef.current && storyTimelineRef.current.progress() < 1) {
      const tSec = storyTimelineRef.current.time();
      const cue =
        IMMERSIVE_POETIC_PHRASES.find((c) => tSec >= c.startSec && tSec <= c.endSec)?.text ?? null;
      if (cue !== lastPoeticCueRef.current) {
        lastPoeticCueRef.current = cue;
        onPoeticCueRef.current?.(cue);
      }

      if (storyCameraActiveRef.current && controlsRef.current) {
        const pose = evaluateStoryCameraAtTime(tSec);
        const sc = aspectScaleRef.current;
        const k = Math.min(1, delta * 3.0);
        camera.position.lerp(
          new THREE.Vector3(pose.position[0] * sc, pose.position[1], pose.position[2] * sc),
          k
        );
        controlsRef.current.target.lerp(new THREE.Vector3(...pose.target), k);
        controlsRef.current.update();
      }
    }

    if (!paused) bobTimeRef.current += delta;
    if (lilyGroupRef.current) {
      if (!paused && storyRef.current.sceneIndex >= 8 && autoRotate && !selectedCloudInfo) {
        lilyGroupRef.current.rotation.y += delta * 0.065;
      }
      lilyGroupRef.current.position.y =
        storyRef.current.sceneIndex >= 8 ? Math.sin(bobTimeRef.current * 0.65) * 0.025 : 0;
    }
  });

  if (!bundle) return null;

  return (
    <>
      <ambientLight intensity={0.56} color="#dcd0f2" />
      <directionalLight
        position={[4.5, 7.5, 6.2]}
        intensity={1.65}
        color="#faf6f8"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
      />
      <directionalLight position={[-4.5, 2.5, -3.5]} intensity={0.95} color="#ffd6c8" />
      <pointLight position={[0, -2.5, 2.8]} intensity={0.9} color="#76b88e" distance={8} />

      {/* 1. DISTANT ELEVATED CELESTIAL SUN — DECORATIVE LANGUAGE NAMES ONLY */}
      <TypographicSun
        ringsTexture={bundle.sunRingsTex}
        raysTexture={bundle.sunRaysTex}
        haloTexture={bundle.sunHaloTex}
        storyRef={storyRef}
        paused={paused}
      />

      {/* 2. ENCHANTED GARDEN ISLAND & 8 PLANET-NAME ROOTS */}
      <GrowthEnvironment storyRef={storyRef} paused={paused} />
      <PlanetRoots storyRef={storyRef} paused={paused} />

      {/* 3. FOREGROUND SIX-PETAL LILY — ONLY INTERACTIVE LANGUAGE PHRASES (BOTH SIDES!) */}
      <group ref={lilyGroupRef}>
        <DoubleSidedTypographicLilyAssembly
          petalTextures={bundle.petalTextures}
          petalSpots={bundle.petalSpots}
          storyRef={storyRef}
          magnifyRef={magnifyRef}
          isGenerating={isGenerating}
          paused={paused}
          hoveredSelection={hoveredSelection}
          activeSelection={activeSelection}
          pointerDownRef={pointerDownRef}
          onHoverPhrase={handleHoverPhrase}
          onSelectPhrase={(sel) => selectPetalPhrase(sel, bundle, true)}
        />
        <PollenAndSparkles
          key={`pollen-${profile.pollenCount}`}
          count={profile.pollenCount}
          isGenerating={isGenerating}
          paused={paused}
          storyRef={storyRef}
        />
      </group>

      {/* 4. TRUE 15-LOBE SCULPTED 3D FLUFFY WHITE CLOUD (forms AFTER phrase magnification!) */}
      <DiscoveryCloud3D
        selected={selectedCloudInfo}
        cloudOpen={cloudOpen}
        infoVisible={infoVisible}
        paused={paused}
        onPrev={() => stepPetalSelection(-1)}
        onNext={() => stepPetalSelection(1)}
        onFocusSpot={() => {
          if (activeSelection) focusPetalPhrase(activeSelection);
        }}
        onClose={() => {
          closeDiscoveryCloud();
          if (controlsRef.current) {
            const fullShot = getCameraShotById("full_reveal");
            const sc = aspectScaleRef.current;
            cameraTimelineRef.current?.kill();
            cameraTimelineRef.current = animateCameraToPose({
              camera,
              target: controlsRef.current.target,
              pose: {
                position: [fullShot.position[0] * sc, fullShot.position[1], fullShot.position[2] * sc],
                target: fullShot.target,
              },
              durationSec: 1.25,
              onUpdate: () => controlsRef.current?.update(),
            });
          }
        }}
      />

      <OrbitControls
        ref={controlsRef}
        enabled={!cinematicPlaying}
        enableDamping
        dampingFactor={0.055}
        minDistance={0.78}
        maxDistance={56}
        maxPolarAngle={Math.PI * 0.8}
        touches={{
          ONE: THREE.TOUCH.ROTATE,
          TWO: THREE.TOUCH.DOLLY_PAN,
        }}
        onStart={() => {
          if (cinematicPlaying) return;
          storyCameraActiveRef.current = false;
          cameraTimelineRef.current?.kill();
          onUserInteract?.();
        }}
      />

      <CinematicBloomComposer
        enabled={profile.bloomEnabled}
        onRegisterRender={handleRegisterRender}
      />
    </>
  );
}

export interface WordLilySceneProps extends InnerSceneProps {
  onWebGLContextLost?: () => void;
}

export function WordLilyScene(props: WordLilySceneProps) {
  const profile = QUALITY_PROFILES[props.resolvedQualityTier];
  return (
    <Canvas
      shadows="percentage"
      camera={{ position: [0.44, -1.85, 1.52], fov: 42, near: 0.05, far: 200 }}
      dpr={[1, profile.maxDpr]}
      gl={{
        alpha: false,
        antialias: profile.antialias,
        powerPreference: "high-performance",
        preserveDrawingBuffer: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.06,
      }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          props.onWebGLContextLost?.();
        });
      }}
    >
      <InnerWordLilyScene {...props} />
    </Canvas>
  );
}
