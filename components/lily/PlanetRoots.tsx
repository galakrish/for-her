"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { SeedToLilyState } from "@/lib/animation/seedToLilyTimeline";

interface PlanetRootSpec {
  name: string;
  color: string;
  accent: string;
  points: [number, number, number][];
  ribbonWidth: number;
  staggerOffset: number;
}

/**
 * All 8 planets forming the visible curved branching root architecture
 * descending directly out of the enchanted garden island beneath the lily stem!
 */
export const PLANET_ROOT_SPECS: readonly PlanetRootSpec[] = [
  {
    name: "MERCURY",
    color: "#f6e4bc",
    accent: "#b8905e",
    points: [
      [-0.08, -2.5, 0.14],
      [-0.42, -2.86, 0.24],
      [-0.78, -3.28, 0.28],
      [-1.08, -3.72, 0.2],
    ],
    ribbonWidth: 0.24,
    staggerOffset: 0.0,
  },
  {
    name: "VENUS",
    color: "#fae2c6",
    accent: "#d19b6a",
    points: [
      [0.08, -2.5, 0.16],
      [0.44, -2.82, 0.24],
      [0.84, -3.18, 0.26],
      [1.18, -3.62, 0.18],
    ],
    ribbonWidth: 0.24,
    staggerOffset: 0.06,
  },
  {
    name: "EARTH",
    color: "#dff6e8",
    accent: "#6db88c",
    points: [
      [-0.02, -2.5, 0.22],
      [-0.14, -2.96, 0.28],
      [-0.06, -3.48, 0.24],
      [-0.22, -4.08, 0.14],
    ],
    ribbonWidth: 0.26,
    staggerOffset: 0.12,
  },
  {
    name: "MARS",
    color: "#f9c6b4",
    accent: "#c96f5b",
    points: [
      [-0.18, -2.49, 0.04],
      [-0.72, -2.76, 0.08],
      [-1.28, -3.12, 0.12],
      [-1.82, -3.52, 0.06],
    ],
    ribbonWidth: 0.24,
    staggerOffset: 0.18,
  },
  {
    name: "JUPITER",
    color: "#f7dfb0",
    accent: "#cfa068",
    points: [
      [-0.22, -2.48, -0.08],
      [-0.86, -2.68, -0.14],
      [-1.62, -2.98, -0.08],
      [-2.38, -3.42, 0.02],
    ],
    ribbonWidth: 0.28,
    staggerOffset: 0.22,
  },
  {
    name: "SATURN",
    color: "#faecc8",
    accent: "#d6b87a",
    points: [
      [0.2, -2.48, -0.06],
      [0.82, -2.68, -0.12],
      [1.56, -2.98, -0.06],
      [2.28, -3.38, 0.04],
    ],
    ribbonWidth: 0.28,
    staggerOffset: 0.26,
  },
  {
    name: "URANUS",
    color: "#d4eef8",
    accent: "#72b3cc",
    points: [
      [0.06, -2.51, -0.1],
      [0.28, -3.02, -0.16],
      [0.54, -3.58, -0.1],
      [0.72, -4.18, -0.02],
    ],
    ribbonWidth: 0.25,
    staggerOffset: 0.3,
  },
  {
    name: "NEPTUNE",
    color: "#d4dcfa",
    accent: "#7e8fd4",
    points: [
      [-0.1, -2.52, -0.12],
      [-0.36, -3.08, -0.18],
      [-0.58, -3.72, -0.12],
      [-0.78, -4.38, -0.02],
    ],
    ribbonWidth: 0.25,
    staggerOffset: 0.34,
  },
] as const;

/**
 * Builds a clean front-facing curved ribbon BufferGeometry swept along a CatmullRomCurve3
 * so each planet name flows naturally along its organic root curve without twisting upside-down!
 */
function buildRootRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  width: number,
  segments = 48
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const viewForward = new THREE.Vector3(0, 0, 1);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPoint(t);
    const tangent = curve.getTangent(t).normalize();
    const side = new THREE.Vector3().crossVectors(tangent, viewForward).normalize();
    // Slight taper near root tip while keeping planet letters clearly legible!
    const halfW = width * 0.5 * (1.0 - 0.16 * Math.pow(t, 2.2));

    const left = p.clone().addScaledVector(side, -halfW);
    const right = p.clone().addScaledVector(side, halfW);

    positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
    uvs.push(t, 0, t, 1);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Renders a razor-sharp 1024×256 root ribbon CanvasTexture where the planet's name
 * forms the glowing root core itself, woven seamlessly with fine organic root veins!
 */
function renderPlanetRootTexture(spec: PlanetRootSpec): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const w = 1024;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);

  // Subtle tapered woody-gold root spine gradient behind the letters
  const spineGrad = ctx.createLinearGradient(0, 0, w, 0);
  spineGrad.addColorStop(0, "rgba(116, 84, 52, 0.72)");
  spineGrad.addColorStop(0.55, "rgba(168, 128, 84, 0.42)");
  spineGrad.addColorStop(1, "rgba(128, 92, 58, 0.1)");
  ctx.fillStyle = spineGrad;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.34);
  ctx.quadraticCurveTo(w * 0.5, h * 0.42, w, h * 0.49);
  ctx.quadraticCurveTo(w * 0.5, h * 0.58, 0, h * 0.66);
  ctx.closePath();
  ctx.fill();

  // Flowing organic root vein fibers hugging top & bottom of the planet name
  ctx.strokeStyle = spec.accent;
  ctx.globalAlpha = 0.52;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.28);
  ctx.bezierCurveTo(w * 0.33, h * 0.16, w * 0.68, h * 0.38, w, h * 0.5);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, h * 0.72);
  ctx.bezierCurveTo(w * 0.33, h * 0.84, w * 0.68, h * 0.62, w, h * 0.5);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Spell out the planet name clearly along the root spine (tracked serif capitals!)
  const label = spec.name.split("").join(" ");
  ctx.font = '600 96px "Cormorant Garamond", Georgia, "Palatino Linotype", serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(18, 10, 6, 0.88)";
  ctx.lineWidth = 9;

  // Flip horizontally on leftward-growing roots so every planet reads cleanly left-to-right!
  const goingLeft = spec.points[spec.points.length - 1][0] < spec.points[0][0];
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  if (goingLeft) ctx.scale(-1, -1);
  ctx.strokeText(label, 0, 0, w - 76);
  ctx.fillStyle = spec.color;
  ctx.fillText(label, 0, 0, w - 76);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

interface PlanetRootsProps {
  storyRef: React.MutableRefObject<SeedToLilyState>;
  paused: boolean;
}

export function PlanetRoots({ storyRef, paused }: PlanetRootsProps) {
  const ribbonMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const tendrilMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const glowRef = useRef<THREE.Group>(null);
  const timeRef = useRef(0);

  const built = useMemo(() => {
    const segments = 48;
    return PLANET_ROOT_SPECS.map((spec) => {
      const curve = new THREE.CatmullRomCurve3(
        spec.points.map(([x, y, z]) => new THREE.Vector3(x, y, z))
      );
      const ribbonGeo = buildRootRibbonGeometry(curve, spec.ribbonWidth, segments);
      const texture = renderPlanetRootTexture(spec);

      // Subtle glowing fine rootlet branching downward from mid-curve
      const mid = curve.getPoint(0.62);
      const end = curve.getPoint(1.0);
      const tendrilCurve = new THREE.CatmullRomCurve3([
        mid,
        new THREE.Vector3(mid.x * 1.12, mid.y - 0.28, mid.z + 0.08),
        new THREE.Vector3(end.x * 0.92, end.y - 0.42, end.z),
      ]);
      const tendrilGeo = new THREE.TubeGeometry(tendrilCurve, 22, 0.0085, 8, false);

      return { spec, ribbonGeo, texture, tendrilGeo, segments };
    });
  }, []);

  useEffect(() => {
    return () => {
      built.forEach((b) => {
        b.ribbonGeo.dispose();
        b.tendrilGeo.dispose();
        b.texture?.dispose();
      });
    };
  }, [built]);

  useFrame((_, delta) => {
    if (!paused) timeRef.current += delta;
    const t = timeRef.current;
    const st = storyRef.current;

    // Grow roots organically tip-by-tip during Scene 2 and keep them visible beneath the island!
    built.forEach((b, i) => {
      const localProgress = Math.max(
        0,
        Math.min(1, (st.rootGrowth - b.spec.staggerOffset) / 0.66)
      );
      const idxCount = Math.floor(localProgress * b.segments) * 6;
      b.ribbonGeo.setDrawRange(0, idxCount);

      const tIdxCount = Math.floor(Math.max(0, (localProgress - 0.35) / 0.65) * 22) * 8 * 6;
      b.tendrilGeo.setDrawRange(0, tIdxCount);

      const mat = ribbonMatRefs.current[i];
      if (mat) {
        const breathe = 0.92 + 0.08 * Math.sin(t * 1.2 + i * 0.8);
        mat.opacity = (localProgress > 0.01 ? 0.98 : 0) * breathe;
      }
      const tMat = tendrilMatRefs.current[i];
      if (tMat) {
        tMat.opacity = localProgress > 0.35 ? 0.68 : 0;
      }
    });

    if (glowRef.current) {
      glowRef.current.visible = st.rootGrowth > 0.05;
    }
  });

  return (
    <group ref={glowRef}>
      {built.map((b, i) => (
        <group key={b.spec.name}>
          <mesh geometry={b.ribbonGeo} renderOrder={2}>
            <meshBasicMaterial
              ref={(el) => {
                ribbonMatRefs.current[i] = el;
              }}
              map={b.texture ?? undefined}
              transparent
              opacity={0}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh geometry={b.tendrilGeo}>
            <meshStandardMaterial
              ref={(el) => {
                tendrilMatRefs.current[i] = el;
              }}
              color={b.spec.accent}
              emissive={b.spec.color}
              emissiveIntensity={0.28}
              roughness={0.62}
              transparent
              opacity={0}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}
