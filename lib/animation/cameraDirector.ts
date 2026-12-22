import gsap from "gsap";
import * as THREE from "three";
import {
  evaluateLilyPetalWorldPoint,
  type LilyPetalSpec,
} from "../three/lilyGeometry";
import { STORY_TOTAL_DURATION_SEC } from "./seedToLilyTimeline";

export type CameraShotId =
  | "seed_macro"
  | "roots_closeup"
  | "sprout_closeup"
  | "stem_tracking"
  | "bud_closeup"
  | "petal_forming"
  | "typography_macro"
  | "flower_center"
  | "stem_leaves"
  | "full_reveal";

export interface CameraShotSpec {
  id: CameraShotId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  durationSec: number;
}

export const CINEMATIC_CAMERA_SHOTS: readonly CameraShotSpec[] = [
  {
    id: "seed_macro",
    label: "Seed Macro",
    position: [0.36, -1.96, 1.48],
    target: [0, -2.28, 0.04],
    durationSec: 1.6,
  },
  {
    id: "roots_closeup",
    label: "Planet Roots",
    position: [0.42, -3.22, 5.25],
    target: [0, -3.38, 0.04],
    durationSec: 1.8,
  },
  {
    id: "sprout_closeup",
    label: "Sprout",
    position: [0.46, -1.72, 1.78],
    target: [0, -2.08, 0.04],
    durationSec: 1.7,
  },
  {
    id: "stem_tracking",
    label: "Stem",
    position: [1.85, -0.82, 3.35],
    target: [0, -1.05, 0],
    durationSec: 1.8,
  },
  {
    id: "bud_closeup",
    label: "Bud",
    position: [0.95, 1.05, 2.55],
    target: [0, 0.78, 0],
    durationSec: 1.8,
  },
  {
    id: "petal_forming",
    label: "Petals",
    position: [1.45, 1.42, 3.25],
    target: [0.08, 0.92, 0.08],
    durationSec: 1.8,
  },
  {
    id: "typography_macro",
    label: "Language Sun",
    position: [1.6, 7.6, -2.5],
    target: [2.8, 8.2, -21.0],
    durationSec: 2.0,
  },
  {
    id: "flower_center",
    label: "Flower Centre",
    position: [0.22, 4.1, 1.75],
    target: [0, 0.76, 0],
    durationSec: 1.9,
  },
  {
    id: "stem_leaves",
    label: "Island and Leaves",
    position: [2.25, -1.18, 4.15],
    target: [0, -1.45, 0],
    durationSec: 1.8,
  },
  {
    id: "full_reveal",
    label: "Full Universe",
    position: [0.45, 0.75, 20.6],
    target: [0.35, 1.45, -3.5],
    durationSec: 2.1,
  },
] as const;

export function getCameraShotById(id: CameraShotId): CameraShotSpec {
  return CINEMATIC_CAMERA_SHOTS.find((s) => s.id === id) ?? CINEMATIC_CAMERA_SHOTS[9];
}

interface CameraKeyframe {
  timeSec: number;
  position: [number, number, number];
  target: [number, number, number];
}

// Continuous smooth camera film script synced precisely to the 9 celestial Seed-to-Lily scenes (0..32s)
const STORY_CAMERA_KEYFRAMES: readonly CameraKeyframe[] = [
  { timeSec: 0.0, position: [0.44, -1.85, 1.52], target: [0, -2.26, 0.04] }, // Soil & seed arrival
  { timeSec: 2.8, position: [0.34, -2.02, 1.38], target: [0, -2.3, 0.04] },
  { timeSec: 4.2, position: [0.48, -3.15, 5.1], target: [0, -3.32, 0.04] }, // Planet-name roots reveal!
  { timeSec: 6.2, position: [0.38, -2.85, 4.4], target: [0, -2.92, 0.04] },
  { timeSec: 7.4, position: [0.48, -1.78, 1.88], target: [0, -2.08, 0.04] }, // First sprout & golden light
  { timeSec: 9.4, position: [0.95, -1.45, 2.55], target: [0, -1.75, 0.04] },
  { timeSec: 11.6, position: [1.65, -0.68, 3.45], target: [0, -0.82, 0.0] }, // Growing stem & leaves
  { timeSec: 13.6, position: [1.18, 0.95, 2.95], target: [0, 0.65, 0.0] }, // Lily bud close-up
  { timeSec: 16.0, position: [0.95, 1.05, 3.1], target: [0, 0.78, 0.0] },
  { timeSec: 18.8, position: [1.4, 2.4, 14.5], target: [1.2, 3.8, -10.5] }, // Distant elevated diagonal sun awakens!
  { timeSec: 21.8, position: [1.1, 1.25, 7.2], target: [0.05, 0.9, -0.8] }, // Multilingual petals awaken
  { timeSec: 24.8, position: [0.85, 1.38, 5.4], target: [0.0, 0.9, -0.6] }, // Great bloom unfolds
  { timeSec: 27.6, position: [0.95, 1.4, 14.8], target: [0.25, 1.25, -2.5] },
  { timeSec: 30.2, position: [0.55, 0.92, 19.2], target: [0.32, 1.4, -3.2] }, // Full celestial universe reveal
  { timeSec: 32.0, position: [0.45, 0.75, 20.6], target: [0.35, 1.45, -3.5] },
];

export function evaluateStoryCameraAtTime(timeSec: number): {
  position: [number, number, number];
  target: [number, number, number];
} {
  const t = Math.max(0, Math.min(STORY_TOTAL_DURATION_SEC, timeSec));
  let idx = 0;
  while (
    idx < STORY_CAMERA_KEYFRAMES.length - 2 &&
    STORY_CAMERA_KEYFRAMES[idx + 1].timeSec < t
  ) {
    idx++;
  }
  const a = STORY_CAMERA_KEYFRAMES[idx];
  const b = STORY_CAMERA_KEYFRAMES[idx + 1];
  const span = Math.max(0.001, b.timeSec - a.timeSec);
  const raw = Math.max(0, Math.min(1, (t - a.timeSec) / span));
  // Smooth cubic Hermite ease inside each segment
  const s = raw * raw * (3 - 2 * raw);

  return {
    position: [
      a.position[0] + (b.position[0] - a.position[0]) * s,
      a.position[1] + (b.position[1] - a.position[1]) * s,
      a.position[2] + (b.position[2] - a.position[2]) * s,
    ],
    target: [
      a.target[0] + (b.target[0] - a.target[0]) * s,
      a.target[1] + (b.target[1] - a.target[1]) * s,
      a.target[2] + (b.target[2] - a.target[2]) * s,
    ],
  };
}

export function computePetalFocusCameraPose(
  spec: LilyPetalSpec,
  flowerRotationY: number,
  bloomFactor = 1,
  distance = 2.05
): { position: [number, number, number]; target: [number, number, number] } {
  const focus = evaluateLilyPetalWorldPoint(spec, 0.54, 0.5, bloomFactor, 0.02);
  const rotatedFocus = focus.clone();
  const cosY = Math.cos(flowerRotationY);
  const sinY = Math.sin(flowerRotationY);

  const rx = rotatedFocus.x * cosY + rotatedFocus.z * sinY;
  const rz = -rotatedFocus.x * sinY + rotatedFocus.z * cosY;
  rotatedFocus.set(rx, rotatedFocus.y, rz);

  const outLen = Math.hypot(rotatedFocus.x, rotatedFocus.z) || 1;
  const outX = rotatedFocus.x / outLen;
  const outZ = rotatedFocus.z / outLen;

  return {
    target: [rotatedFocus.x, rotatedFocus.y, rotatedFocus.z],
    position: [
      rotatedFocus.x + outX * distance,
      rotatedFocus.y + 0.55,
      rotatedFocus.z + outZ * distance,
    ],
  };
}

/**
 * Exact camera focus pose for an individual translated phrase on EITHER the front
 * or mirrored back surface of a curved lily petal. Computes local outward normal
 * from finite differences so both faces read straight-on and crisply!
 */
export function computePetalPhraseFocusPose(
  spec: LilyPetalSpec,
  u: number,
  canvasV: number,
  side: "front" | "back",
  flowerRotationY: number,
  bloomFactor = 1,
  distance = 1.72
): { position: [number, number, number]; target: [number, number, number] } {
  // Back geometry uses mirrored UV: canvasV maps to (1 - canvasV) in physical petal space!
  const worldMetricV = side === "front" ? canvasV : 1.0 - canvasV;
  const normalOffset = side === "front" ? 0.01 : -0.01;
  const p = evaluateLilyPetalWorldPoint(spec, u, worldMetricV, bloomFactor, normalOffset);
  const pu = evaluateLilyPetalWorldPoint(
    spec,
    Math.min(0.99, u + 0.02),
    worldMetricV,
    bloomFactor,
    normalOffset
  );
  const pv = evaluateLilyPetalWorldPoint(
    spec,
    u,
    Math.min(0.99, worldMetricV + 0.02),
    bloomFactor,
    normalOffset
  );
  const tangentU = pu.sub(p);
  const tangentV = pv.sub(p);
  const localNormal = new THREE.Vector3().crossVectors(tangentV, tangentU);
  if (localNormal.lengthSq() < 1e-8) localNormal.set(0, 0.5, 0.85);
  localNormal.normalize();
  if (side === "back") localNormal.negate();

  const cosY = Math.cos(flowerRotationY);
  const sinY = Math.sin(flowerRotationY);
  const rotVec = (v: THREE.Vector3) =>
    new THREE.Vector3(v.x * cosY + v.z * sinY, v.y, -v.x * sinY + v.z * cosY);

  const worldP = rotVec(p);
  const worldN = rotVec(localNormal).normalize();
  const camPos = worldP.clone().addScaledVector(worldN, distance);
  camPos.y += 0.14;

  return {
    target: [worldP.x, worldP.y, worldP.z],
    position: [camPos.x, camPos.y, camPos.z],
  };
}

export function animateCameraToPose(params: {
  camera: THREE.Camera;
  target: THREE.Vector3;
  pose: { position: [number, number, number]; target: [number, number, number] };
  durationSec: number;
  onUpdate?: () => void;
  onComplete?: () => void;
}): gsap.core.Timeline {
  const tl = gsap.timeline({ onComplete: params.onComplete });
  tl.to(
    params.camera.position,
    {
      x: params.pose.position[0],
      y: params.pose.position[1],
      z: params.pose.position[2],
      duration: params.durationSec,
      ease: "power2.inOut",
      onUpdate: params.onUpdate,
    },
    0
  ).to(
    params.target,
    {
      x: params.pose.target[0],
      y: params.pose.target[1],
      z: params.pose.target[2],
      duration: params.durationSec,
      ease: "power2.inOut",
      onUpdate: params.onUpdate,
    },
    0
  );
  return tl;
}

/**
 * Smooth quadratic Bezier curved camera swoop preventing clipping through the
 * lily when travelling between petals or from the front face to the back face!
 */
export function animateCameraAlongArc(params: {
  camera: THREE.Camera;
  target: THREE.Vector3;
  pose: { position: [number, number, number]; target: [number, number, number] };
  durationSec: number;
  onUpdate?: () => void;
  onComplete?: () => void;
}): gsap.core.Timeline {
  const startPos = params.camera.position.clone();
  const endPos = new THREE.Vector3(...params.pose.position);
  const startTgt = params.target.clone();
  const endTgt = new THREE.Vector3(...params.pose.target);

  // Midpoint pushes smoothly outward around the flower crown if crossing sides
  const midPos = startPos.clone().lerp(endPos, 0.5);
  const chordDist = startPos.distanceTo(endPos);
  const midHorizR = Math.hypot(midPos.x, midPos.z);
  const minClearR = Math.max(3.1, Math.min(Math.hypot(startPos.x, startPos.z), Math.hypot(endPos.x, endPos.z)) * 0.92);

  if (chordDist > 1.2 && midHorizR < minClearR) {
    if (midHorizR < 0.15) {
      // Directly across center — swing smoothly around sideways perpendicular to chord
      const chord = endPos.clone().sub(startPos);
      const perp = new THREE.Vector3(-chord.z, 0, chord.x).normalize();
      midPos.addScaledVector(perp, minClearR);
    } else {
      const boost = minClearR / midHorizR;
      midPos.x *= boost;
      midPos.z *= boost;
    }
    midPos.y += 0.45;
  }

  const proxy = { t: 0 };
  const tmpPos = new THREE.Vector3();
  const tmpTgt = new THREE.Vector3();

  const tl = gsap.timeline({ onComplete: params.onComplete });
  tl.to(proxy, {
    t: 1,
    duration: params.durationSec,
    ease: "power2.inOut",
    onUpdate: () => {
      const u = proxy.t;
      const inv = 1 - u;
      // Quadratic Bezier curve for camera position + smooth linear target lerp
      tmpPos.set(
        inv * inv * startPos.x + 2 * inv * u * midPos.x + u * u * endPos.x,
        inv * inv * startPos.y + 2 * inv * u * midPos.y + u * u * endPos.y,
        inv * inv * startPos.z + 2 * inv * u * midPos.z + u * u * endPos.z
      );
      tmpTgt.lerpVectors(startTgt, endTgt, u);
      params.camera.position.copy(tmpPos);
      params.target.copy(tmpTgt);
      params.onUpdate?.();
    },
  });
  return tl;
}

export function buildCameraTourTimeline(params: {
  camera: THREE.Camera;
  target: THREE.Vector3;
  onShotChange?: (shotId: CameraShotId) => void;
  onUpdate?: () => void;
  onComplete?: () => void;
}): gsap.core.Timeline {
  const tl = gsap.timeline({ onComplete: params.onComplete });
  const tourShots: CameraShotId[] = [
    "full_reveal",
    "bud_closeup",
    "petal_forming",
    "typography_macro",
    "flower_center",
    "stem_leaves",
    "full_reveal",
  ];
  for (const id of tourShots) {
    const shot = getCameraShotById(id);
    tl.call(() => params.onShotChange?.(shot.id))
      .to(
        params.camera.position,
        {
          x: shot.position[0],
          y: shot.position[1],
          z: shot.position[2],
          duration: shot.durationSec,
          ease: "power2.inOut",
          onUpdate: params.onUpdate,
        },
        ">"
      )
      .to(
        params.target,
        {
          x: shot.target[0],
          y: shot.target[1],
          z: shot.target[2],
          duration: shot.durationSec,
          ease: "power2.inOut",
          onUpdate: params.onUpdate,
        },
        "<"
      )
      .to({}, { duration: 0.55 });
  }
  return tl;
}

export function isValidVec3(v: [number, number, number]): boolean {
  return v.length === 3 && v.every(Number.isFinite) && !Number.isNaN(new THREE.Vector3(...v).length());
}
