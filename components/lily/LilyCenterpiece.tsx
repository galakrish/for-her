"use client";

import React, { Component, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface LilyCenterpieceProps {
  isGenerating?: boolean;
  translatedCount?: number;
}

class WebGLErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function buildLilyPetalGeometry(length: number, maxWidth: number, recurve: number): THREE.BufferGeometry {
  const segU = 22;
  const segV = 16;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segU; i++) {
    const u = i / segU; // 0 = base, 1 = pointed tip
    // Tapered graceful oriental lily petal width profile
    const profile = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.78)), 0.85);
    const halfW = maxWidth * profile * 0.5;
    // Graceful recurve backward toward the tip
    const y = u * length;
    const zCurve = Math.sin(u * Math.PI * 0.72) * 0.36 - Math.pow(u, 2.35) * recurve;

    for (let j = 0; j <= segV; j++) {
      const v = j / segV; // 0..1 across width
      const s = v * 2 - 1; // -1..1
      const x = s * halfW;
      // Central midrib cup + gentle wavy lily petal margin
      const cup = Math.abs(s) * Math.abs(s) * 0.16 * (1 - u * 0.55);
      const midrib = -Math.exp(-s * s * 18) * 0.045 * (1 - u * 0.35);
      const ruffle = Math.sin(u * Math.PI * 5.2) * Math.pow(Math.abs(s), 2) * 0.042 * u;

      positions.push(x, y, zCurve + cup + midrib + ruffle);
      uvs.push(v, u);
    }
  }

  for (let i = 0; i < segU; i++) {
    for (let j = 0; j < segV; j++) {
      const a = i * (segV + 1) + j;
      const b = a + segV + 1;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildLanceolateLeafGeometry(length: number, maxWidth: number): THREE.BufferGeometry {
  const segU = 18;
  const segV = 8;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segU; i++) {
    const u = i / segU;
    const halfW = maxWidth * 0.5 * Math.sin(Math.PI * Math.pow(u, 0.72));
    const y = u * length * 0.85;
    const z = u * length * 0.58 - Math.pow(u, 2.2) * 0.42;

    for (let j = 0; j <= segV; j++) {
      const s = (j / segV) * 2 - 1;
      const x = s * halfW;
      const vCup = Math.abs(s) * 0.06 * (1 - u * 0.4);
      positions.push(x, y, z + vCup);
    }
  }

  for (let i = 0; i < segU; i++) {
    for (let j = 0; j < segV; j++) {
      const a = i * (segV + 1) + j;
      const b = a + segV + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function LilySculpture({ isGenerating = false }: { isGenerating?: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const bloomGroupRef = useRef<THREE.Group>(null);
  const heartLightRef = useRef<THREE.PointLight>(null);

  const geometries = useMemo(() => {
    const outerPetal = buildLilyPetalGeometry(1.78, 0.74, 0.86);
    const innerPetal = buildLilyPetalGeometry(1.66, 0.82, 0.7);
    const leaf = buildLanceolateLeafGeometry(1.18, 0.28);

    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -1.95, 0),
      new THREE.Vector3(0.06, -1.05, 0.05),
      new THREE.Vector3(-0.04, -0.35, 0.02),
      new THREE.Vector3(0, 0.14, 0),
    ]);
    const stem = new THREE.TubeGeometry(stemCurve, 28, 0.042, 10, false);

    const stamens = Array.from({ length: 6 }, (_, i) => {
      const angle = (i / 6) * Math.PI * 2 + 0.18;
      const r1 = 0.08;
      const r2 = 0.36;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.05, 0),
        new THREE.Vector3(Math.cos(angle) * r1, 0.62, Math.sin(angle) * r1),
        new THREE.Vector3(Math.cos(angle) * r2, 1.18, Math.sin(angle) * r2),
      ]);
      return {
        tube: new THREE.TubeGeometry(curve, 14, 0.011, 6, false),
        tip: curve.getPoint(1),
        angle,
      };
    });

    const pistilCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.05, 0),
      new THREE.Vector3(0.02, 0.68, 0.01),
      new THREE.Vector3(0, 1.32, 0),
    ]);
    const pistil = new THREE.TubeGeometry(pistilCurve, 14, 0.016, 6, false);

    return { outerPetal, innerPetal, leaf, stem, stamens, pistil };
  }, []);

  useEffect(() => {
    return () => {
      geometries.outerPetal.dispose();
      geometries.innerPetal.dispose();
      geometries.leaf.dispose();
      geometries.stem.dispose();
      geometries.pistil.dispose();
      geometries.stamens.forEach((s) => s.tube.dispose());
    };
  }, [geometries]);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();
    if (groupRef.current) {
      const targetRotY = t * (isGenerating ? 0.42 : 0.16) + state.pointer.x * 0.28;
      const targetRotX = 0.26 - state.pointer.y * 0.14 + Math.sin(t * 0.55) * 0.04;
      groupRef.current.rotation.y = THREE.MathUtils.lerp(
        groupRef.current.rotation.y,
        targetRotY,
        Math.min(1, delta * 3.5)
      );
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        targetRotX,
        Math.min(1, delta * 3.5)
      );
      groupRef.current.position.y = -0.18 + Math.sin(t * 0.8) * 0.07;
    }
    if (bloomGroupRef.current) {
      const pulse = isGenerating ? 1.03 + Math.sin(t * 4.2) * 0.035 : 1 + Math.sin(t * 0.9) * 0.015;
      bloomGroupRef.current.scale.setScalar(pulse);
    }
    if (heartLightRef.current) {
      heartLightRef.current.intensity = isGenerating
        ? 2.8 + Math.sin(t * 5) * 0.8
        : 1.65 + Math.sin(t * 1.1) * 0.25;
    }
  });

  const outerAngles = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
  const innerAngles = [Math.PI / 3, Math.PI, (Math.PI * 5) / 3];

  return (
    <group ref={groupRef} scale={0.96} position={[0, -0.18, 0]}>
      {/* Curved botanical-green stem */}
      <mesh geometry={geometries.stem}>
        <meshPhysicalMaterial
          color="#55876c"
          emissive="#1e382b"
          emissiveIntensity={0.45}
          roughness={0.58}
          metalness={0.05}
        />
      </mesh>

      {/* Lanceolate leaves */}
      <mesh
        geometry={geometries.leaf}
        position={[0.02, -1.05, 0.03]}
        rotation={[0.25, 0.65, -0.35]}
      >
        <meshPhysicalMaterial
          color="#6da184"
          emissive="#254735"
          emissiveIntensity={0.35}
          roughness={0.45}
          side={THREE.DoubleSide}
          transparent
          opacity={0.9}
        />
      </mesh>
      <mesh
        geometry={geometries.leaf}
        position={[-0.02, -0.82, 0.02]}
        rotation={[0.18, -2.35, 0.28]}
        scale={0.86}
      >
        <meshPhysicalMaterial
          color="#6da184"
          emissive="#254735"
          emissiveIntensity={0.35}
          roughness={0.45}
          side={THREE.DoubleSide}
          transparent
          opacity={0.86}
        />
      </mesh>

      {/* Bloom crown */}
      <group ref={bloomGroupRef} position={[0, 0.08, 0]}>
        <pointLight
          ref={heartLightRef}
          position={[0, 0.65, 0]}
          color="#f2b3c6"
          intensity={1.65}
          distance={5}
        />

        {/* Outer tepals */}
        {outerAngles.map((angle, idx) => (
          <group key={`outer-${idx}`} rotation={[0, angle, 0]}>
            <mesh geometry={geometries.outerPetal} rotation={[0.78, 0, 0]}>
              <meshPhysicalMaterial
                color="#f6d6e2"
                emissive="#a85575"
                emissiveIntensity={0.28}
                roughness={0.24}
                metalness={0.04}
                transmission={0.38}
                thickness={0.25}
                transparent
                opacity={0.88}
                side={THREE.DoubleSide}
              />
            </mesh>
            {/* Delicate glowing edge vein */}
            <mesh geometry={geometries.outerPetal} rotation={[0.78, 0, 0]} scale={1.004}>
              <meshBasicMaterial
                color="#f2b3c6"
                wireframe
                transparent
                opacity={0.14}
              />
            </mesh>
          </group>
        ))}

        {/* Inner petals */}
        {innerAngles.map((angle, idx) => (
          <group key={`inner-${idx}`} rotation={[0, angle, 0]}>
            <mesh geometry={geometries.innerPetal} rotation={[0.56, 0, 0]}>
              <meshPhysicalMaterial
                color="#faf6f8"
                emissive="#c6b2e8"
                emissiveIntensity={0.22}
                roughness={0.2}
                metalness={0.04}
                transmission={0.42}
                thickness={0.22}
                transparent
                opacity={0.92}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh geometry={geometries.innerPetal} rotation={[0.56, 0, 0]} scale={1.004}>
              <meshBasicMaterial
                color="#e6cfa0"
                wireframe
                transparent
                opacity={0.12}
              />
            </mesh>
          </group>
        ))}

        {/* Stamens with champagne-gold anthers */}
        {geometries.stamens.map((stamen, idx) => (
          <group key={`stamen-${idx}`}>
            <mesh geometry={stamen.tube}>
              <meshStandardMaterial color="#e6eee8" emissive="#c6b2e8" emissiveIntensity={0.2} />
            </mesh>
            <mesh position={stamen.tip} rotation={[0.3, stamen.angle, 0.8]}>
              <capsuleGeometry args={[0.028, 0.11, 4, 8]} />
              <meshStandardMaterial
                color="#e6cfa0"
                emissive="#e6cfa0"
                emissiveIntensity={0.85}
                roughness={0.35}
              />
            </mesh>
          </group>
        ))}

        {/* Central pistil */}
        <mesh geometry={geometries.pistil}>
          <meshStandardMaterial color="#9fc7af" emissive="#6da184" emissiveIntensity={0.35} />
        </mesh>
        <mesh position={[0, 1.34, 0]}>
          <sphereGeometry args={[0.042, 12, 12]} />
          <meshStandardMaterial color="#faf6f8" emissive="#f2b3c6" emissiveIntensity={0.65} />
        </mesh>
      </group>
    </group>
  );
}

function SvgLilyFallback() {
  return (
    <svg
      viewBox="0 0 360 360"
      width="100%"
      height="100%"
      role="img"
      aria-label="Luminous botanical lily centerpiece"
      style={{ maxWidth: 360, margin: "0 auto", display: "block" }}
    >
      <defs>
        <linearGradient id="svgLilyPetalA" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="rgba(250,246,248,0.95)" />
          <stop offset="55%" stopColor="rgba(242,179,198,0.72)" />
          <stop offset="100%" stopColor="rgba(198,178,232,0.22)" />
        </linearGradient>
        <linearGradient id="svgLilyPetalB" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="rgba(250,246,248,0.98)" />
          <stop offset="55%" stopColor="rgba(232,190,214,0.68)" />
          <stop offset="100%" stopColor="rgba(110,72,126,0.25)" />
        </linearGradient>
        <radialGradient id="svgLilyCore" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(230,207,160,0.9)" />
          <stop offset="100%" stopColor="rgba(242,179,198,0)" />
        </radialGradient>
      </defs>
      {/* Stem & leaves */}
      <path d="M180 185 Q184 252 178 338" stroke="#6da184" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M181 268 Q132 238 112 204 Q152 216 181 258" fill="rgba(109,161,132,0.58)" />
      <path d="M181 286 Q228 256 250 220 Q208 236 181 276" fill="rgba(109,161,132,0.52)" />
      {/* 6 layered lily tepals */}
      <path d="M180 180 C138 130, 126 68, 180 34 C234 68, 222 130, 180 180 Z" fill="url(#svgLilyPetalA)" opacity="0.88" />
      <path d="M180 180 C138 130, 126 68, 180 34 C234 68, 222 130, 180 180 Z" fill="url(#svgLilyPetalB)" opacity="0.82" transform="rotate(60 180 165)" />
      <path d="M180 180 C138 130, 126 68, 180 34 C234 68, 222 130, 180 180 Z" fill="url(#svgLilyPetalB)" opacity="0.82" transform="rotate(-60 180 165)" />
      <path d="M180 180 C142 136, 134 84, 180 56 C226 84, 218 136, 180 180 Z" fill="url(#svgLilyPetalA)" opacity="0.92" transform="rotate(120 180 168)" />
      <path d="M180 180 C142 136, 134 84, 180 56 C226 84, 218 136, 180 180 Z" fill="url(#svgLilyPetalA)" opacity="0.92" transform="rotate(-120 180 168)" />
      <circle cx="180" cy="158" r="34" fill="url(#svgLilyCore)" opacity="0.55" />
      {/* Stamens */}
      {[[-24, -46], [-10, -56], [10, -56], [24, -46]].map(([dx, dy], i) => (
        <g key={i}>
          <path d={`M180 165 Q${180 + dx * 0.45} ${165 + dy * 0.6} ${180 + dx} ${165 + dy}`} stroke="#faf6f8" strokeWidth="1.4" fill="none" />
          <ellipse cx={180 + dx} cy={165 + dy} rx="5" ry="2.6" fill="#e6cfa0" transform={`rotate(${dx * 1.4} ${180 + dx} ${165 + dy})`} />
        </g>
      ))}
    </svg>
  );
}

export function LilyCenterpiece({ isGenerating = false, translatedCount = 0 }: LilyCenterpieceProps) {
  const [contextLost, setContextLost] = useState(false);

  return (
    <div className="lily-stage-frame" aria-label="Interactive 3D lily centerpiece">
      <div className="lily-stage-halo" aria-hidden="true" />
      <div className="lily-stage-floor-glow" aria-hidden="true" />
      <div className="lily-canvas-wrap">
        <WebGLErrorBoundary fallback={<SvgLilyFallback />}>
          {contextLost ? (
            <SvgLilyFallback />
          ) : (
            <Canvas
              camera={{ position: [0, 0.72, 4.95], fov: 38 }}
              dpr={[1, 2]}
              gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
              onCreated={({ gl }) => {
                const canvas = gl.domElement;
                canvas.addEventListener("webglcontextlost", (e) => {
                  e.preventDefault();
                  setContextLost(true);
                });
              }}
            >
              <ambientLight intensity={0.48} color="#c6b2e8" />
              <directionalLight position={[3, 5, 4]} intensity={1.35} color="#faf6f8" />
              <directionalLight position={[-4, 2, -2]} intensity={0.75} color="#f2b3c6" />
              <pointLight position={[0, -2.5, 1.8]} intensity={0.55} color="#6da184" />
              <LilySculpture isGenerating={isGenerating} />
            </Canvas>
          )}
        </WebGLErrorBoundary>
      </div>
      <span className="lily-stage-caption">
        {isGenerating
          ? "Gathering translations…"
          : translatedCount > 0
            ? `${translatedCount} live translations gathered`
            : "Lily of a Thousand Words"}
      </span>
    </div>
  );
}
