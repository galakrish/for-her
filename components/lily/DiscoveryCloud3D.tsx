"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { dispatchHeartBurstFromElement } from "@/components/particles/PinkHeartBursts";
import { getNarrationEngine } from "@/lib/audio/narrationEngine";
import { getSoundEngine } from "@/lib/audio/soundEngine";
import type { TranslationVerificationRecord } from "@/lib/three/phraseSource";
import type { PlacedPhraseSpot } from "@/lib/three/typographyAtlas";

export interface SelectedPetalPhraseInfo {
  record: TranslationVerificationRecord;
  spot: PlacedPhraseSpot;
  side: "front" | "back";
  index: number;
  total: number;
  displayStatusLabel: string;
  providerOrSource: string;
}

interface DiscoveryCloud3DProps {
  selected: SelectedPetalPhraseInfo | null;
  cloudOpen: boolean;
  infoVisible: boolean;
  paused: boolean;
  onPrev: () => void;
  onNext: () => void;
  onFocusSpot: () => void;
  onClose: () => void;
}

// Sculpted 15-lobe fluffy cumulus cloud layout (organic, uneven, unmistakably a cloud!)
const CLOUD_LOBES: ReadonlyArray<{
  pos: [number, number, number];
  scale: [number, number, number];
  seed: number;
}> = [
  // Core broad cumulus shelf (slightly flattened bottom, domed fluffy top)
  { pos: [-1.85, -0.32, -0.15], scale: [1.35, 1.02, 0.96], seed: 1.1 },
  { pos: [-0.82, -0.45, -0.08], scale: [1.62, 1.14, 1.08], seed: 2.3 },
  { pos: [0.32, -0.42, -0.05], scale: [1.68, 1.18, 1.1], seed: 3.7 },
  { pos: [1.45, -0.36, -0.12], scale: [1.45, 1.04, 0.98], seed: 4.9 },
  { pos: [2.22, -0.12, -0.2], scale: [1.02, 0.86, 0.82], seed: 5.4 },
  { pos: [-2.42, -0.02, -0.22], scale: [0.95, 0.82, 0.78], seed: 6.2 },
  // Mid fluffy billowing wall
  { pos: [-1.42, 0.52, -0.14], scale: [1.42, 1.16, 1.0], seed: 7.5 },
  { pos: [-0.18, 0.65, -0.08], scale: [1.66, 1.32, 1.14], seed: 8.8 },
  { pos: [1.08, 0.58, -0.12], scale: [1.5, 1.2, 1.02], seed: 9.1 },
  { pos: [1.96, 0.44, -0.24], scale: [1.06, 0.92, 0.84], seed: 10.6 },
  // Tall rounded sunlit crown puffs
  { pos: [-0.92, 1.36, -0.2], scale: [1.08, 0.92, 0.86], seed: 11.4 },
  { pos: [0.16, 1.56, -0.16], scale: [1.26, 1.04, 0.96], seed: 12.7 },
  { pos: [1.14, 1.24, -0.22], scale: [0.98, 0.82, 0.8], seed: 13.2 },
  // Soft trailing wisps on outer lower flanks
  { pos: [-1.92, -0.96, -0.26], scale: [1.12, 0.64, 0.7], seed: 14.5 },
  { pos: [0.85, -1.04, -0.22], scale: [1.42, 0.68, 0.76], seed: 15.8 },
];

const CLOUD_VERT = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

// Realistic sunlit cumulus shader: pearl-white crown, soft ivory body, gentle lavender/grey-white underside AO, blush rim!
const CLOUD_FRAG = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vWorldNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(vViewPos);
    vec3 L = normalize(vec3(0.28, 0.88, 0.56));
    float ndl = dot(N, L) * 0.5 + 0.5;
    float ndv = max(0.0, dot(N, V));
    float rim = pow(1.0 - ndv, 2.2);

    // Subtle organic surface shading simulating internal ambient occlusion between lobes
    float micro = 0.95 + 0.05 * sin(vLocalPos.x * 5.0 + vLocalPos.y * 4.2 + vLocalPos.z * 3.8);

    vec3 sunlitTop = vec3(1.0, 0.996, 0.985);    // pearl white
    vec3 ivoryMid = vec3(0.965, 0.945, 0.955);   // soft ivory
    vec3 lavShadow = vec3(0.84, 0.81, 0.91);     // gentle lavender-grey AO underside
    vec3 blushRim = vec3(0.985, 0.835, 0.905);   // whisper blush-pink illumination

    vec3 col = mix(lavShadow, ivoryMid, smoothstep(-0.35, 0.35, N.y) * 0.65 + ndl * 0.35);
    col = mix(col, sunlitTop, smoothstep(0.32, 0.92, ndl));
    col = mix(col, blushRim, rim * 0.24);
    col *= micro;

    // Soft semi-opaque appearance (~82–88% core) gently feathering at outer edges
    float alpha = clamp(uOpacity * mix(0.62, 0.94, pow(ndv, 0.45)), 0.0, 0.92);
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

function createDisplacedLobeGeometry(seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Gentle deterministic organic surface bumps so lobes look naturally billowed
    const noise =
      Math.sin(x * 2.7 + seed) * Math.cos(y * 2.3 - seed * 0.6) * 0.08 +
      Math.sin(z * 3.1 + x * 1.9 + seed * 1.3) * 0.045;
    const scale = 1.0 + noise;
    // Slightly flatten bottom face for natural cumulus shelf
    const flatY = y < -0.25 ? y * 0.84 : y;
    pos.setXYZ(i, x * scale, flatY * scale, z * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * PART 19 — Real 3D Multi-Lobe Fluffy White Cumulus Cloud:
 * - 15 interconnected organically displaced 3D cloud lobes (NOT a sphere, NOT a rectangle, NOT a purple blob!)
 * - Forms ONLY AFTER the selected petal phrase magnifies & holds (`cloudOpen`)
 * - Reveals borderless dark-plum information typography gently upward once formed (`infoVisible`)
 * - Includes honest per-language `PLAY PRONUNCIATION` button!
 */
export function DiscoveryCloud3D({
  selected,
  cloudOpen,
  infoVisible,
  paused,
  onPrev,
  onNext,
  onFocusSpot,
  onClose,
}: DiscoveryCloud3DProps) {
  const { size, camera } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const particlesRef = useRef<THREE.InstancedMesh>(null);
  const particleMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const cloudMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const prevCloudOpenRef = useRef(false);

  const [displayInfo, setDisplayInfo] = useState<SelectedPetalPhraseInfo | null>(selected);
  const [pronNote, setPronNote] = useState<string | null>(null);
  const formRef = useRef(0);
  const timeRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const cloudMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: CLOUD_VERT,
        fragmentShader: CLOUD_FRAG,
        uniforms: { uOpacity: { value: 0 } },
        transparent: true,
        depthTest: false,
        depthWrite: true,
      }),
    []
  );

  const lobeGeometries = useMemo(
    () => CLOUD_LOBES.map((l) => createDisplacedLobeGeometry(l.seed)),
    []
  );

  useEffect(() => {
    cloudMatRef.current = cloudMaterial;
    return () => {
      cloudMatRef.current = null;
      lobeGeometries.forEach((g) => g.dispose());
      cloudMaterial.dispose();
    };
  }, [lobeGeometries, cloudMaterial]);

  useEffect(() => {
    if (cloudOpen && !prevCloudOpenRef.current) {
      getSoundEngine().playCloudOpen();
    } else if (!cloudOpen && prevCloudOpenRef.current) {
      getSoundEngine().playCloudClose();
    }
    prevCloudOpenRef.current = cloudOpen;

    if (selected) {
      const rafId = window.requestAnimationFrame(() => {
        setDisplayInfo(selected);
        setPronNote(null);
      });
      return () => window.cancelAnimationFrame(rafId);
    }
    const timer = window.setTimeout(() => {
      setDisplayInfo(null);
      setPronNote(null);
    }, 520);
    return () => window.clearTimeout(timer);
  }, [selected, cloudOpen]);

  // Delicate white cloud-dissolve particles drifting around perimeter
  const mistSeeds = useMemo(
    () =>
      Array.from({ length: 42 }, (_, i) => ({
        ang: (i / 42) * Math.PI * 2 + (i % 7) * 0.21,
        distX: 2.55 + (((i * 29) % 100) / 100) * 1.1,
        distY: 1.55 + (((i * 19) % 100) / 100) * 0.85,
        speed: 0.18 + (((i * 11) % 100) / 100) * 0.3,
        size: 0.024 + (((i * 13) % 100) / 100) * 0.036,
        phase: i * 0.77,
      })),
    []
  );

  useEffect(() => {
    if (!particlesRef.current) return;
    const white = new THREE.Color("#ffffff");
    const ivory = new THREE.Color("#fbf5ee");
    const lav = new THREE.Color("#eae4f6");
    const pal = [white, white, ivory, lav];
    mistSeeds.forEach((_, i) => particlesRef.current!.setColorAt(i, pal[i % pal.length]));
    if (particlesRef.current.instanceColor) particlesRef.current.instanceColor.needsUpdate = true;
  }, [mistSeeds]);

  useFrame((_, delta) => {
    if (!paused) timeRef.current += delta;
    const t = timeRef.current;

    const targetForm = cloudOpen ? 1 : 0;
    formRef.current += (targetForm - formRef.current) * Math.min(1, delta * (cloudOpen ? 3.8 : 4.6));
    const f = formRef.current;

    const grp = groupRef.current;
    if (!grp) return;

    grp.visible = f > 0.015 || cloudOpen;
    if (!grp.visible) return;

    const aspect = size.width / Math.max(1, size.height);
    const isNarrow = aspect < 0.92;
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
    const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();

    const active = selected ?? displayInfo;
    const preferLeft = active ? active.spot.v > 0.56 : false;
    const sideSign = preferLeft ? -1 : 1;

    const dist = 9.0;
    const breatheY = Math.sin(t * 0.72) * 0.048;
    const desired = camera.position
      .clone()
      .addScaledVector(forward, dist)
      .addScaledVector(right, isNarrow ? 0 : sideSign * Math.min(dist * 0.36, 3.25))
      .addScaledVector(camUp, isNarrow ? -dist * 0.17 + breatheY : breatheY + 0.08);

    if (grp.position.lengthSq() < 0.001) grp.position.copy(desired);
    else grp.position.lerp(desired, Math.min(1, delta * 5.6));

    grp.quaternion.copy(camera.quaternion);
    const expandScale = (isNarrow ? 0.64 : 0.78) * (0.58 + 0.42 * f);
    grp.scale.setScalar(expandScale);

    if (cloudMatRef.current) {
      cloudMatRef.current.uniforms.uOpacity.value = 0.86 * f;
    }

    if (particlesRef.current && particleMatRef.current) {
      particleMatRef.current.opacity = 0.58 * (cloudOpen ? 0.25 + (1 - f) * 0.75 : f);
      const spread = 1.0 + (1 - f) * 1.25;
      for (let i = 0; i < mistSeeds.length; i++) {
        const m = mistSeeds[i];
        const a = m.ang + t * m.speed * 0.16;
        dummy.position.set(
          Math.cos(a) * m.distX * spread,
          Math.sin(a) * m.distY * spread + Math.sin(t * m.speed + m.phase) * 0.09,
          0.12 + Math.sin(t + m.phase) * 0.08
        );
        dummy.scale.setScalar(m.size * (0.7 + 0.35 * Math.sin(t * 1.8 + m.phase)));
        dummy.updateMatrix();
        particlesRef.current.setMatrixAt(i, dummy.matrix);
      }
      particlesRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  if (!displayInfo && !cloudOpen) return null;
  const info = selected ?? displayInfo;
  if (!info) return null;

  const { record, spot, side, index, total, displayStatusLabel, providerOrSource } = info;
  const hasCiteUrl =
    Boolean(record.sourceCitation) && /^https?:\/\//i.test(record.sourceCitation ?? "");
  const sideLabel = side === "front" ? "Front face" : "Back face";
  const heightPct = Math.round(spot.u * 100);
  const canSpeakPhrase = Boolean(record.translatedPhrase);

  const handlePlayPronunciation = (e: React.MouseEvent<HTMLButtonElement>) => {
    dispatchHeartBurstFromElement(e.currentTarget, 5);
    if (!record.translatedPhrase) {
      setPronNote(`No verified ${record.languageName} translation is available to speak.`);
      return;
    }
    const res = getNarrationEngine().speakTranslation(
      record.translatedPhrase,
      record.languageCode,
      record.languageName
    );
    if (res.ok) {
      setPronNote(`Playing via ${res.voiceName}`);
    } else {
      setPronNote(res.reason ?? `No ${record.languageName} voice available.`);
    }
  };

  return (
    <group ref={groupRef} renderOrder={24}>
      {/* True 15-lobe sculpted 3D fluffy white cumulus cloud geometry */}
      <group renderOrder={24} scale={0.78}>
        {CLOUD_LOBES.map((lobe, idx) => (
          <mesh
            key={`lobe-${idx}`}
            geometry={lobeGeometries[idx]}
            material={cloudMaterial}
            position={lobe.pos}
            scale={lobe.scale}
            renderOrder={24}
          />
        ))}
      </group>

      {/* Delicate white mist particles swirling on cloud formation & dissolve */}
      <instancedMesh ref={particlesRef} args={[undefined, undefined, mistSeeds.length]} renderOrder={26}>
        <sphereGeometry args={[1, 6, 6]} />
        <meshBasicMaterial ref={particleMatRef} transparent opacity={0} depthWrite={false} />
      </instancedMesh>

      {/* Borderless crisp dark-plum information integrated directly inside the 3D cumulus cloud! */}
      <Html
        center
        zIndexRange={[60, 0]}
        style={{
          pointerEvents: infoVisible && cloudOpen ? "auto" : "none",
        }}
      >
        <div
          className={`cloud3d-text-flow ${infoVisible && cloudOpen ? "is-visible" : ""}`}
          role="dialog"
          aria-label={`Petal phrase details for ${record.languageName}`}
        >
          <div className="cloud3d-eyebrow">
            Lily Petal &middot; Phrase {index + 1} of {total}
          </div>

          <h3 className="cloud3d-lang">{record.languageName}</h3>
          {record.nativeName && (
            <p
              className="cloud3d-native"
              dir={record.direction === "rtl" ? "rtl" : undefined}
            >
              {record.nativeName}
            </p>
          )}

          <p
            className={`cloud3d-translation ${record.translatedPhrase ? "" : "is-missing"}`}
            dir={record.direction === "rtl" ? "rtl" : undefined}
          >
            {record.translatedPhrase ?? spot.text}
          </p>

          {canSpeakPhrase && (
            <div className="cloud3d-pron-row">
              <button
                type="button"
                className="cloud3d-btn is-pron"
                onClick={handlePlayPronunciation}
              >
                &#9654; Play Pronunciation
              </button>
              {pronNote && <span className="cloud3d-pron-note">{pronNote}</span>}
            </div>
          )}

          <dl className="cloud3d-fields">
            <div>
              <dt>Original Phrase</dt>
              <dd>I love you</dd>
            </div>
            <div>
              <dt>Code</dt>
              <dd>
                <code>{record.languageCode}</code>
              </dd>
            </div>
            <div>
              <dt>Provider / Source</dt>
              <dd>
                {providerOrSource}
                {hasCiteUrl && (
                  <>
                    {" "}
                    <a
                      href={record.sourceCitation ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                      className="cloud3d-link"
                    >
                      (source)
                    </a>
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <span className="cloud3d-status">{displayStatusLabel}</span>
              </dd>
            </div>
            <div>
              <dt>Petal Position</dt>
              <dd>
                {spot.petalLabel} &middot; {sideLabel} &middot; {heightPct}% up
              </dd>
            </div>
          </dl>

          <div className="cloud3d-actions">
            <button
              type="button"
              className="cloud3d-btn"
              onClick={(e) => {
                dispatchHeartBurstFromElement(e.currentTarget, 4);
                onPrev();
              }}
            >
              &larr; Previous Word
            </button>
            <button
              type="button"
              className="cloud3d-btn"
              onClick={(e) => {
                dispatchHeartBurstFromElement(e.currentTarget, 4);
                onNext();
              }}
            >
              Next Word &rarr;
            </button>
            <button
              type="button"
              className="cloud3d-btn is-accent"
              onClick={(e) => {
                dispatchHeartBurstFromElement(e.currentTarget, 6);
                onFocusSpot();
              }}
            >
              Focus Spot
            </button>
            <button
              type="button"
              className="cloud3d-btn"
              onClick={onClose}
              aria-label="Close phrase cloud"
            >
              Close &times;
            </button>
          </div>
        </div>
      </Html>
    </group>
  );
}
