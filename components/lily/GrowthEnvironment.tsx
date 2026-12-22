"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { SeedToLilyState } from "@/lib/animation/seedToLilyTimeline";
import {
  buildCotyledonGeometry,
  buildLilyBudGeometry,
  buildLilySeedGeometry,
  buildSoilMoundGeometry,
} from "@/lib/three/lilyGeometry";

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform float uBloomLight;
  varying vec3 vWorldPos;
  void main() {
    float h = normalize(vWorldPos).y * 0.5 + 0.5;
    vec3 bottom = vec3(0.022, 0.011, 0.036);
    vec3 mid = mix(vec3(0.052, 0.024, 0.078), vec3(0.118, 0.052, 0.145), uBloomLight);
    vec3 top = vec3(0.016, 0.009, 0.028);
    vec3 col = mix(bottom, mid, smoothstep(0.18, 0.52, h));
    col = mix(col, top, smoothstep(0.55, 0.92, h));
    // Soft celestial golden-rose atmospheric haze around the typographic sun horizon
    float crownGlow = pow(max(0.0, 1.0 - abs(h - 0.54) * 3.0), 3.0) * 0.095 * uBloomLight;
    col += vec3(0.95, 0.72, 0.66) * crownGlow;
    gl_FragColor = vec4(col, 1.0);
  }
`;

interface GrowthEnvironmentProps {
  storyRef: React.MutableRefObject<SeedToLilyState>;
  paused: boolean;
}

export function GrowthEnvironment({ storyRef, paused }: GrowthEnvironmentProps) {
  const skyMatRef = useRef<THREE.ShaderMaterial>(null);
  const soilMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const mossMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const islandGroupRef = useRef<THREE.Group>(null);
  const islandBaseGlowRef = useRef<THREE.MeshBasicMaterial>(null);
  const tinyFloraRef = useRef<THREE.Group>(null);
  const seedRef = useRef<THREE.Mesh>(null);
  const seedMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const seedLightRef = useRef<THREE.PointLight>(null);
  const sproutGroupRef = useRef<THREE.Group>(null);
  const cotLeftRef = useRef<THREE.Mesh>(null);
  const cotRightRef = useRef<THREE.Mesh>(null);
  const sunConeMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const budGroupRef = useRef<THREE.Group>(null);
  const budMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const goldenDustRef = useRef<THREE.InstancedMesh>(null);
  const goldenDustMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const timeRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const assets = useMemo(() => {
    const soilGeo = buildSoilMoundGeometry(1.06);
    const seedGeo = buildLilySeedGeometry();
    const budGeo = buildLilyBudGeometry();
    const cotGeo = buildCotyledonGeometry();

    // Soft sculpted emerald moss cushion crowning the enchanted garden island
    const mossGeo = new THREE.SphereGeometry(0.98, 42, 22, 0, Math.PI * 2, 0, Math.PI * 0.44);
    const mPos = mossGeo.getAttribute("position");
    for (let i = 0; i < mPos.count; i++) {
      const x = mPos.getX(i);
      const y = mPos.getY(i);
      const z = mPos.getZ(i);
      const bump = Math.sin(x * 8.4) * Math.cos(z * 7.6) * 0.025 + Math.cos(x * 14 + z * 10) * 0.01;
      mPos.setY(i, y * 0.28 + bump);
    }
    mossGeo.computeVertexNormals();

    // Tiny glowing wildflower blossoms & delicate grass blades carpeting the miniature island
    const tinyBlossoms = Array.from({ length: 14 }, (_, i) => {
      const ang = (i / 14) * Math.PI * 2 + (i % 3) * 0.22;
      const rad = 0.24 + ((i * 37) % 100) / 100 * 0.62;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const y = -2.28 + (1 - rad) * 0.095;
      const colors = ["#f9c2d6", "#fff6fa", "#f6dca4", "#dcc4f4"];
      return { x, y, z, color: colors[i % colors.length], scale: 0.72 + (i % 4) * 0.16 };
    });

    const tinyBlades = Array.from({ length: 22 }, (_, i) => {
      const ang = (i / 22) * Math.PI * 2 + 0.13;
      const rad = 0.18 + ((i * 23) % 100) / 100 * 0.68;
      return {
        x: Math.cos(ang) * rad,
        y: -2.32 + (1 - rad) * 0.08,
        z: Math.sin(ang) * rad,
        rotY: ang,
        tilt: 0.24 + (i % 5) * 0.09,
        scaleY: 0.75 + (i % 4) * 0.28,
      };
    });

    const sproutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -2.35, 0.04),
      new THREE.Vector3(0.02, -2.2, 0.05),
      new THREE.Vector3(-0.01, -2.02, 0.04),
    ]);
    const sproutTubular = 24;
    const sproutRadial = 10;
    const sproutGeo = new THREE.TubeGeometry(sproutCurve, sproutTubular, 0.022, sproutRadial, false);

    // Rich dark soil micro-texture canvas
    const soilCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
    let soilTex: THREE.CanvasTexture | null = null;
    if (soilCanvas) {
      soilCanvas.width = 512;
      soilCanvas.height = 512;
      const sctx = soilCanvas.getContext("2d");
      if (sctx) {
        sctx.fillStyle = "#1c120d";
        sctx.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 6500; i++) {
          const sx = (Math.sin(i * 12.9898) * 43758.5453) % 1;
          const sy = (Math.sin(i * 78.233) * 19283.4712) % 1;
          const x = Math.abs(sx) * 512;
          const y = Math.abs(sy) * 512;
          const r = 0.8 + (i % 4) * 0.85;
          sctx.fillStyle = i % 5 === 0 ? "#422c1e" : i % 3 === 0 ? "#2c1c14" : "#140c08";
          sctx.beginPath();
          sctx.arc(x, y, r, 0, Math.PI * 2);
          sctx.fill();
        }
        soilTex = new THREE.CanvasTexture(soilCanvas);
        soilTex.colorSpace = THREE.SRGBColorSpace;
        soilTex.wrapS = THREE.RepeatWrapping;
        soilTex.wrapT = THREE.RepeatWrapping;
      }
    }

    // Soft mossy velvet micro-texture
    const mossCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
    let mossTex: THREE.CanvasTexture | null = null;
    if (mossCanvas) {
      mossCanvas.width = 512;
      mossCanvas.height = 512;
      const mctx = mossCanvas.getContext("2d");
      if (mctx) {
        mctx.fillStyle = "#2d5f3e";
        mctx.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 5500; i++) {
          const x = Math.abs(Math.sin(i * 21.13) * 43758.5453 % 1) * 512;
          const y = Math.abs(Math.sin(i * 53.71) * 19283.4712 % 1) * 512;
          mctx.fillStyle = i % 4 === 0 ? "#5fa86e" : i % 2 === 0 ? "#3f7d52" : "#224a31";
          mctx.beginPath();
          mctx.arc(x, y, 1.1 + (i % 3) * 0.9, 0, Math.PI * 2);
          mctx.fill();
        }
        mossTex = new THREE.CanvasTexture(mossCanvas);
        mossTex.colorSpace = THREE.SRGBColorSpace;
      }
    }

    const dustCount = 110;
    const dustSeeds = Array.from({ length: dustCount }, (_, i) => ({
      x: Math.sin(i * 3.17) * 2.1,
      y: -3.2 + Math.abs(Math.cos(i * 2.31)) * 4.4,
      z: Math.cos(i * 4.19) * 1.9,
      speed: 0.22 + (i % 7) * 0.07,
      scale: 0.009 + (i % 4) * 0.004,
      phase: i * 0.83,
    }));

    return {
      soilGeo,
      mossGeo,
      seedGeo,
      budGeo,
      cotGeo,
      sproutGeo,
      sproutTubular,
      sproutRadial,
      soilTex,
      mossTex,
      tinyBlossoms,
      tinyBlades,
      dustCount,
      dustSeeds,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.soilGeo.dispose();
      assets.mossGeo.dispose();
      assets.seedGeo.dispose();
      assets.budGeo.dispose();
      assets.cotGeo.dispose();
      assets.sproutGeo.dispose();
      assets.soilTex?.dispose();
      assets.mossTex?.dispose();
    };
  }, [assets]);

  useFrame((_, delta) => {
    if (!paused) timeRef.current += delta;
    const t = timeRef.current;
    const st = storyRef.current;

    if (skyMatRef.current) {
      skyMatRef.current.uniforms.uBloomLight.value = st.bloomLighting;
    }

    // Miniature enchanted garden island stays permanently anchored beneath the stem!
    if (islandGroupRef.current && soilMatRef.current && mossMatRef.current) {
      const baseVis = Math.max(0.0, st.soilOpacity);
      islandGroupRef.current.visible = baseVis > 0.01;
      const cutaway = 1 - st.soilCutaway * 0.42;
      soilMatRef.current.opacity = baseVis * cutaway;
      mossMatRef.current.opacity = baseVis * Math.min(1, 0.35 + st.sproutGrowth * 0.8);
      if (islandBaseGlowRef.current) {
        islandBaseGlowRef.current.opacity = baseVis * (0.24 + st.bloomLighting * 0.16);
      }
      if (tinyFloraRef.current) {
        const flScale = Math.max(0.001, Math.min(1, st.leafGrowth * 1.15));
        tinyFloraRef.current.scale.setScalar(flScale);
        tinyFloraRef.current.visible = st.sproutGrowth > 0.3;
      }
    }

    if (seedRef.current && seedMatRef.current) {
      const visible = st.seedOpacity * (1 - st.sproutGrowth * 0.9);
      seedRef.current.visible = visible > 0.01;
      seedMatRef.current.opacity = visible;
      const startY = -1.68;
      const endY = -2.31;
      seedRef.current.position.set(0, startY + (endY - startY) * st.seedDrop, 0.04);
      seedRef.current.rotation.z = (1 - st.seedDrop) * 0.45 + Math.sin(t * 0.8) * 0.04;
      seedMatRef.current.emissiveIntensity = 0.22 + st.soilCutaway * 0.55;
    }

    if (seedLightRef.current) {
      seedLightRef.current.intensity =
        st.soilOpacity * 0.65 + st.soilCutaway * 0.8 + st.sunlightShaft * 1.0 + st.bloomLighting * 0.45;
    }

    if (sproutGroupRef.current) {
      sproutGroupRef.current.visible = st.sproutGrowth > 0.01 && st.stemDraw < 0.95;
    }
    const sproutCount =
      Math.floor(st.sproutGrowth * assets.sproutTubular) * assets.sproutRadial * 6;
    assets.sproutGeo.setDrawRange(0, sproutCount);

    if (cotLeftRef.current && cotRightRef.current) {
      const s = Math.max(0.001, st.cotyledonOpen);
      const openAngle = 0.15 + st.cotyledonOpen * 1.02;
      cotLeftRef.current.scale.setScalar(s);
      cotRightRef.current.scale.setScalar(s);
      cotLeftRef.current.rotation.set(0.2, 0.2, openAngle);
      cotRightRef.current.rotation.set(0.2, -0.2, -openAngle);
      cotLeftRef.current.visible = st.cotyledonOpen > 0.02;
      cotRightRef.current.visible = st.cotyledonOpen > 0.02;
    }

    if (sunConeMatRef.current) {
      sunConeMatRef.current.opacity = st.sunlightShaft * 0.12;
    }

    if (budGroupRef.current && budMatRef.current) {
      const vis = st.budOpacity * st.budScale;
      budGroupRef.current.visible = vis > 0.01;
      budGroupRef.current.scale.set(
        Math.max(0.01, st.budScale * 0.95),
        Math.max(0.01, st.budScale),
        Math.max(0.01, st.budScale * 0.95)
      );
      budGroupRef.current.rotation.z = Math.sin(t * 1.05) * 0.045;
      budGroupRef.current.rotation.x = Math.cos(t * 0.85) * 0.028;
      budMatRef.current.opacity = st.budOpacity;
      const c = new THREE.Color("#73ad88").lerp(new THREE.Color("#f6c2d4"), st.budBlush * 0.72);
      budMatRef.current.color.copy(c);
      budMatRef.current.emissive.set(st.budBlush > 0.15 ? "#b9557d" : "#224a33");
      budMatRef.current.emissiveIntensity = 0.2 + st.budBlush * 0.4;
    }

    if (goldenDustRef.current && goldenDustMatRef.current) {
      goldenDustMatRef.current.opacity = st.goldenDustOpacity * 0.82;
      assets.dustSeeds.forEach((d, i) => {
        const y = d.y + Math.sin(t * d.speed + d.phase) * 0.24;
        const x = d.x + Math.cos(t * d.speed * 0.6 + d.phase) * 0.18;
        dummy.position.set(x, y, d.z);
        dummy.scale.setScalar(d.scale * (0.7 + 0.45 * Math.sin(t * 1.9 + d.phase)));
        dummy.updateMatrix();
        goldenDustRef.current!.setMatrixAt(i, dummy.matrix);
      });
      goldenDustRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const skyUniforms = useMemo(() => ({ uBloomLight: { value: 0 } }), []);

  return (
    <group>
      {/* Deep midnight-plum atmospheric sky dome enclosing the distant elevated sun & full zoom-out */}
      <mesh scale={[-78, 78, 78]}>
        <sphereGeometry args={[1, 32, 24]} />
        <shaderMaterial
          ref={skyMatRef}
          vertexShader={SKY_VERT}
          fragmentShader={SKY_FRAG}
          uniforms={skyUniforms}
          side={THREE.BackSide}
          depthWrite={false}
        />
      </mesh>

      {/* Soft golden volumetric light shaft in Scene 3 */}
      <mesh position={[0.18, -0.45, 0.04]} rotation={[0, 0, -0.08]}>
        <coneGeometry args={[1.45, 4.2, 32, 1, true]} />
        <meshBasicMaterial
          ref={sunConeMatRef}
          color="#f7dfb0"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Miniature Enchanted Garden Island (soil base + lush moss cap + wildflowers + illuminated rim!) */}
      <group ref={islandGroupRef}>
        <mesh position={[0, -2.56, 0.04]} geometry={assets.soilGeo} receiveShadow>
          <meshStandardMaterial
            ref={soilMatRef}
            map={assets.soilTex ?? undefined}
            color="#3e2a1e"
            roughness={0.94}
            metalness={0.04}
            transparent
            opacity={0}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Soft rounded dark rocky underside of the floating garden island */}
        <mesh position={[0, -2.56, 0.04]} scale={[1.05, 0.24, 1.05]}>
          <sphereGeometry args={[0.98, 32, 16, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5]} />
          <meshStandardMaterial color="#1f1510" roughness={0.95} side={THREE.DoubleSide} />
        </mesh>

        {/* Lush velvety green moss crown */}
        <mesh position={[0, -2.47, 0.04]} geometry={assets.mossGeo} receiveShadow>
          <meshStandardMaterial
            ref={mossMatRef}
            map={assets.mossTex ?? undefined}
            color="#6cb87d"
            emissive="#1e442b"
            emissiveIntensity={0.28}
            roughness={0.86}
            transparent
            opacity={0}
          />
        </mesh>

        {/* Gentle glowing mist halo cradling the island base & illuminating planet roots below */}
        <mesh position={[0, -2.55, 0.04]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.2, 1.48, 48]} />
          <meshBasicMaterial
            ref={islandBaseGlowRef}
            color="#d8c0f0"
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Tiny wildflowers & delicate moss blades */}
        <group ref={tinyFloraRef}>
          {assets.tinyBlossoms.map((b, i) => (
            <group key={`fl-${i}`} position={[b.x, b.y, b.z]} scale={b.scale}>
              <mesh>
                <sphereGeometry args={[0.026, 8, 8]} />
                <meshBasicMaterial color={b.color} toneMapped={false} />
              </mesh>
              <mesh position={[0, -0.024, 0]}>
                <cylinderGeometry args={[0.004, 0.005, 0.05, 6]} />
                <meshStandardMaterial color="#5ca66f" roughness={0.6} />
              </mesh>
            </group>
          ))}
          {assets.tinyBlades.map((bl, i) => (
            <mesh
              key={`bl-${i}`}
              position={[bl.x, bl.y, bl.z]}
              rotation={[bl.tilt, bl.rotY, 0]}
              scale={[1, bl.scaleY, 1]}
            >
              <coneGeometry args={[0.014, 0.14, 5]} />
              <meshStandardMaterial color="#67b47c" emissive="#1c4028" emissiveIntensity={0.2} roughness={0.6} />
            </mesh>
          ))}
        </group>
      </group>

      {/* Sculpted teardrop lily seed */}
      <mesh ref={seedRef} geometry={assets.seedGeo} castShadow>
        <meshStandardMaterial
          ref={seedMatRef}
          color="#e4c28f"
          emissive="#c4944e"
          emissiveIntensity={0.28}
          roughness={0.42}
          metalness={0.14}
          transparent
          opacity={0}
        />
      </mesh>
      <pointLight
        ref={seedLightRef}
        position={[0.15, -2.05, 0.52]}
        color="#f5d398"
        intensity={0}
        distance={5.5}
      />

      {/* Emerging fresh green sprout & two unfolding cotyledon starter leaves */}
      <group ref={sproutGroupRef}>
        <mesh geometry={assets.sproutGeo}>
          <meshStandardMaterial color="#7cc490" emissive="#2a5f3b" emissiveIntensity={0.38} roughness={0.48} />
        </mesh>
        <mesh ref={cotLeftRef} geometry={assets.cotGeo} position={[-0.01, -2.02, 0.04]}>
          <meshPhysicalMaterial
            color="#88cf9b"
            emissive="#2d633f"
            emissiveIntensity={0.32}
            roughness={0.38}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh ref={cotRightRef} geometry={assets.cotGeo} position={[-0.01, -2.02, 0.04]}>
          <meshPhysicalMaterial
            color="#88cf9b"
            emissive="#2d633f"
            emissiveIntensity={0.32}
            roughness={0.38}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* Sculpted ribbed closed lily bud swelling at stem tip */}
      <group ref={budGroupRef} position={[0, 0.04, 0]}>
        <mesh geometry={assets.budGeo} castShadow>
          <meshPhysicalMaterial
            ref={budMatRef}
            color="#73ad88"
            emissive="#224a33"
            emissiveIntensity={0.25}
            roughness={0.3}
            metalness={0.04}
            clearcoat={0.28}
            clearcoatRoughness={0.4}
            transparent
            opacity={0}
          />
        </mesh>
      </group>

      {/* Warm golden & pearl celestial dust particles drifting across island, roots & lily */}
      <instancedMesh ref={goldenDustRef} args={[undefined, undefined, assets.dustCount]}>
        <sphereGeometry args={[1, 8, 8]} />
        <meshBasicMaterial
          ref={goldenDustMatRef}
          color="#f3d8a0"
          transparent
          opacity={0}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </instancedMesh>
    </group>
  );
}
