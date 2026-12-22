"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { SeedToLilyState } from "@/lib/animation/seedToLilyTimeline";
import {
  evaluateLilyPetalWorldPoint,
  getLilyPetalSpecs,
} from "@/lib/three/lilyGeometry";

interface TextFormationSwarmProps {
  atlasTexture: THREE.CanvasTexture;
  cols: number;
  rows: number;
  storyRef: React.MutableRefObject<SeedToLilyState>;
  count?: number;
  paused?: boolean;
  isReflection?: boolean;
}

const VERTEX_SHADER = /* glsl */ `
  attribute vec2 aUvOffset;
  attribute vec2 aUvScale;
  attribute vec3 aStartPos;
  attribute vec3 aMidPos;
  attribute vec3 aTargetPos;
  attribute vec3 aColor;
  attribute float aDelay;
  attribute float aKind;
  attribute float aSeed;
  attribute float aScale;

  uniform float uTime;
  uniform float uFormation;
  uniform float uVisibility;
  uniform float uBurstFade;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float localT = clamp((uFormation - aDelay * 0.42) / max(0.001, 1.0 - aDelay * 0.42), 0.0, 1.0);
    float smoothT = localT * localT * (3.0 - 2.0 * localT);

    vec3 startDrift = aStartPos;
    float streamDrift = sin(uTime * (0.45 + aSeed * 0.35) + aSeed * 12.0);
    if (aKind < 0.28) {
      // Horizontal graceful lanes
      startDrift.x += streamDrift * 1.4;
      startDrift.y += cos(uTime * 0.35 + aSeed * 8.0) * 0.16;
    } else if (aKind < 0.56) {
      // Diagonal sweeping lanes
      startDrift.x += streamDrift * 0.95;
      startDrift.y += streamDrift * 0.62;
    } else if (aKind < 0.8) {
      // Towards camera depth lane
      startDrift.z += streamDrift * 1.45;
      startDrift.y += cos(uTime * 0.38 + aSeed * 6.0) * 0.2;
    } else {
      // Behind the flower depth lane
      startDrift.z -= abs(streamDrift) * 1.65;
      startDrift.x += sin(uTime * 0.32 + aSeed * 11.0) * 0.48;
    }

    float orbitAng = uTime * (0.095 + aSeed * 0.08) * (1.0 - smoothT * 0.78);
    float cA = cos(orbitAng);
    float sA = sin(orbitAng);
    vec3 midSwirl = vec3(
      aMidPos.x * cA - aMidPos.z * sA,
      aMidPos.y + sin(uTime * 0.65 + aSeed * 9.0) * 0.14,
      aMidPos.x * sA + aMidPos.z * cA
    );

    float inv = 1.0 - smoothT;
    vec3 center = inv * inv * startDrift + 2.0 * inv * smoothT * midSwirl + smoothT * smoothT * aTargetPos;

    float ambientFlag = step(0.84, aSeed);
    center.x += ambientFlag * sin(uTime * 0.38 + aSeed * 15.0) * (0.35 + 0.3 * (1.0 - smoothT));
    center.y += ambientFlag * cos(uTime * 0.33 + aSeed * 11.0) * 0.28;
    center.z += ambientFlag * sin(uTime * 0.28 + aSeed * 17.0) * 0.32;

    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

    float sizeScale = aScale * mix(1.0, 0.56 + ambientFlag * 0.58, smoothT);
    vec2 quad = position.xy * sizeScale;
    float tilt = (aKind > 0.28 && aKind < 0.56 ? -0.2 : 0.03 * sin(aSeed * 20.0)) * inv;
    float ct = cos(tilt);
    float st = sin(tilt);
    vec2 rotQuad = vec2(quad.x * ct - quad.y * st, quad.x * st + quad.y * ct);

    vec3 worldPos = center + camRight * rotQuad.x + camUp * rotQuad.y;

    vUv = aUvOffset + uv * aUvScale;
    vColor = aColor;

    // Converging petals fade cleanly once seated; ambient echoes linger gently in final scene
    float stayEcho = mix(uBurstFade * 0.3, max(uBurstFade, 0.72), ambientFlag);
    float distFade = 1.0 - smoothstep(11.0, 19.0, length(center));
    float flicker = 0.85 + 0.15 * sin(uTime * 1.4 + aSeed * 23.0);
    vAlpha = uVisibility * mix(1.0, stayEcho, smoothT * smoothT) * distFade * flicker;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uOpacityMultiplier;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 tex = texture2D(uAtlas, vUv);
    float a = tex.a * vAlpha * uOpacityMultiplier;
    if (a < 0.05) discard;
    // Preserve crisp dark edge contrast — NO muddy additive washout!
    vec3 col = mix(vColor, tex.rgb * vColor, 0.45);
    gl_FragColor = vec4(col, a);
  }
`;

function seeded(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function TextFormationSwarm({
  atlasTexture,
  cols,
  rows,
  storyRef,
  count = 2800,
  paused = false,
  isReflection = false,
}: TextFormationSwarmProps) {
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const timeRef = useRef(0);

  const geometry = useMemo(() => {
    const base = new THREE.PlaneGeometry(1.05, 0.52);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.attributes.position = base.attributes.position;
    geo.attributes.uv = base.attributes.uv;
    geo.instanceCount = count;
    base.dispose();

    const uvOffset = new Float32Array(count * 2);
    const uvScale = new Float32Array(count * 2);
    const startPos = new Float32Array(count * 3);
    const midPos = new Float32Array(count * 3);
    const targetPos = new Float32Array(count * 3);
    const color = new Float32Array(count * 3);
    const delay = new Float32Array(count);
    const kind = new Float32Array(count);
    const seed = new Float32Array(count);
    const scale = new Float32Array(count);

    const petalSpecs = getLilyPetalSpecs();
    const cellCount = cols * rows;

    const palette = [
      new THREE.Color("#f9b8cf"), // blush pink
      new THREE.Color("#fffafc"), // crisp pearl white
      new THREE.Color("#fddae6"), // soft rose-pearl
      new THREE.Color("#df8eb0"), // velvet rose
      new THREE.Color("#f0d8a8"), // champagne gold
      new THREE.Color("#d6c2f4"), // gentle lavender
    ];

    for (let i = 0; i < count; i++) {
      const s1 = seeded(i * 1.13 + 0.3);
      const s2 = seeded(i * 2.71 + 1.1);
      const s3 = seeded(i * 3.97 + 2.4);
      const s4 = seeded(i * 5.21 + 3.7);
      const s5 = seeded(i * 7.09 + 4.9);

      const cell = i % cellCount;
      const col = cell % cols;
      const row = Math.floor(cell / cols);
      uvOffset[i * 2] = col / cols;
      uvOffset[i * 2 + 1] = 1 - (row + 1) / rows;
      uvScale[i * 2] = 1 / cols;
      uvScale[i * 2 + 1] = 1 / rows;

      // Converge directly onto the 6 curved lily petals (metric UV!)
      const spec = petalSpecs[i % petalSpecs.length];
      const u = 0.08 + s1 * 0.86;
      const metricV = 0.16 + s2 * 0.68;
      const pTarget = evaluateLilyPetalWorldPoint(spec, u, metricV, 0.18, 0.02);

      if (s5 >= 0.84) {
        const ang = s3 * Math.PI * 2;
        const rad = 1.9 + s4 * 2.3;
        targetPos[i * 3] = Math.cos(ang) * rad;
        targetPos[i * 3 + 1] = -0.25 + s1 * 3.2;
        targetPos[i * 3 + 2] = Math.sin(ang) * rad;
      } else {
        targetPos[i * 3] = pTarget.x;
        targetPos[i * 3 + 1] = pTarget.y;
        targetPos[i * 3 + 2] = pTarget.z;
      }

      const lane = s3;
      kind[i] = lane;

      if (lane < 0.28) {
        startPos[i * 3] = (s1 - 0.5) * 14.0;
        startPos[i * 3 + 1] = (s2 - 0.5) * 4.2 + 0.7;
        startPos[i * 3 + 2] = (s4 - 0.5) * 4.8;
      } else if (lane < 0.56) {
        const diag = (s1 - 0.5) * 12.0;
        startPos[i * 3] = diag;
        startPos[i * 3 + 1] = diag * 0.4 + (s2 - 0.5) * 3.0 + 0.6;
        startPos[i * 3 + 2] = (s4 - 0.5) * 5.8;
      } else if (lane < 0.8) {
        // Toward camera
        startPos[i * 3] = (s1 - 0.5) * 6.5;
        startPos[i * 3 + 1] = (s2 - 0.5) * 3.8 + 0.65;
        startPos[i * 3 + 2] = 2.8 + s4 * 6.2;
      } else {
        // Behind flower
        startPos[i * 3] = (s1 - 0.5) * 7.2;
        startPos[i * 3 + 1] = (s2 - 0.5) * 4.0 + 0.75;
        startPos[i * 3 + 2] = -2.8 - s4 * 6.2;
      }

      const midAng = s1 * Math.PI * 2;
      const midR = 0.82 + s2 * 2.1;
      midPos[i * 3] = Math.cos(midAng) * midR;
      midPos[i * 3 + 1] = 0.15 + s4 * 2.25;
      midPos[i * 3 + 2] = Math.sin(midAng) * midR;

      const c =
        s5 > 0.94
          ? palette[4]
          : s5 > 0.87
            ? palette[5]
            : s5 > 0.58
              ? palette[1]
              : s5 > 0.28
                ? palette[0]
                : s5 > 0.12
                  ? palette[2]
                  : palette[3];
      color[i * 3] = c.r;
      color[i * 3 + 1] = c.g;
      color[i * 3 + 2] = c.b;

      delay[i] = seeded(i * 9.17 + 0.8);
      seed[i] = s5;
      scale[i] = 0.34 + s4 * 0.44;
    }

    geo.setAttribute("aUvOffset", new THREE.InstancedBufferAttribute(uvOffset, 2));
    geo.setAttribute("aUvScale", new THREE.InstancedBufferAttribute(uvScale, 2));
    geo.setAttribute("aStartPos", new THREE.InstancedBufferAttribute(startPos, 3));
    geo.setAttribute("aMidPos", new THREE.InstancedBufferAttribute(midPos, 3));
    geo.setAttribute("aTargetPos", new THREE.InstancedBufferAttribute(targetPos, 3));
    geo.setAttribute("aColor", new THREE.InstancedBufferAttribute(color, 3));
    geo.setAttribute("aDelay", new THREE.InstancedBufferAttribute(delay, 1));
    geo.setAttribute("aKind", new THREE.InstancedBufferAttribute(kind, 1));
    geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 1));
    geo.setAttribute("aScale", new THREE.InstancedBufferAttribute(scale, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 22);
    return geo;
  }, [cols, rows, count]);

  const uniforms = useMemo(
    () => ({
      uAtlas: { value: null as THREE.CanvasTexture | null },
      uTime: { value: 0 },
      uFormation: { value: 0 },
      uVisibility: { value: 0 },
      uBurstFade: { value: 1 },
      uOpacityMultiplier: { value: isReflection ? 0.24 : 0.96 },
    }),
    [isReflection]
  );

  useEffect(() => {
    if (materialRef.current) {
      materialRef.current.uniforms.uAtlas.value = atlasTexture;
    }
  }, [atlasTexture]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useFrame((_, delta) => {
    const mat = materialRef.current;
    if (!mat) return;
    if (!paused) timeRef.current += delta;
    const st = storyRef.current;
    mat.uniforms.uTime.value = timeRef.current;
    mat.uniforms.uFormation.value = st.swarmGather;
    mat.uniforms.uVisibility.value = st.swarmVisibility;
    mat.uniforms.uBurstFade.value = st.swarmEchoFade;
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      frustumCulled={false}
      renderOrder={isReflection ? 1 : 5}
    >
      <shaderMaterial
        ref={materialRef}
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.NormalBlending}
      />
    </mesh>
  );
}
