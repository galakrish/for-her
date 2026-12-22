import * as THREE from "three";

export interface LilyPetalSpec {
  id: string;
  tier: "outer" | "inner";
  azimuth: number;
  tilt: number;
  length: number;
  maxWidth: number;
  recurve: number;
  cupDepth: number;
  ruffleAmp: number;
  radialOffset: number;
  elevation: number;
  tileIndex: number; // Unique 0..5 so all 6 petals get their own dedicated Ultra-HD texture!
  bloomDelay: number; // Staggered organic opening offset in Scene 8
}

export interface LilyLeafSpec {
  id: string;
  heightY: number;
  stemT: number; // Normalized height along stem curve (0..1) when leaf node emerges
  azimuth: number;
  tiltX: number;
  length: number;
  maxWidth: number;
  arch: number;
  tileIndex: number;
}

/**
 * Six botanically distinct Oriental Lily tepals — each with its own unique tileIndex (0..5)
 * and staggered organic opening timing in Scene 8.
 */
export function getLilyPetalSpecs(): LilyPetalSpec[] {
  return [
    // Outer whorl (0°, 120°, 240°) — slightly longer, narrower acuminate flare, opening first
    {
      id: "outer-0",
      tier: "outer",
      azimuth: 0,
      tilt: 1.02,
      length: 2.52,
      maxWidth: 1.08,
      recurve: 1.18,
      cupDepth: 0.22,
      ruffleAmp: 0.068,
      radialOffset: 0.1,
      elevation: 0.02,
      tileIndex: 0,
      bloomDelay: 0.0,
    },
    {
      id: "outer-1",
      tier: "outer",
      azimuth: (Math.PI * 2) / 3,
      tilt: 1.06,
      length: 2.46,
      maxWidth: 1.06,
      recurve: 1.24,
      cupDepth: 0.2,
      ruffleAmp: 0.062,
      radialOffset: 0.1,
      elevation: 0.02,
      tileIndex: 1,
      bloomDelay: 0.14,
    },
    {
      id: "outer-2",
      tier: "outer",
      azimuth: (Math.PI * 4) / 3,
      tilt: 0.99,
      length: 2.56,
      maxWidth: 1.1,
      recurve: 1.14,
      cupDepth: 0.23,
      ruffleAmp: 0.072,
      radialOffset: 0.1,
      elevation: 0.02,
      tileIndex: 2,
      bloomDelay: 0.08,
    },
    // Inner whorl (60°, 180°, 300°) — broader rounded belly, steeper trumpet cup, opening slightly after
    {
      id: "inner-0",
      tier: "inner",
      azimuth: Math.PI / 3,
      tilt: 0.76,
      length: 2.34,
      maxWidth: 1.28,
      recurve: 0.94,
      cupDepth: 0.26,
      ruffleAmp: 0.078,
      radialOffset: 0.062,
      elevation: 0.075,
      tileIndex: 3,
      bloomDelay: 0.26,
    },
    {
      id: "inner-1",
      tier: "inner",
      azimuth: Math.PI,
      tilt: 0.72,
      length: 2.38,
      maxWidth: 1.26,
      recurve: 0.98,
      cupDepth: 0.25,
      ruffleAmp: 0.072,
      radialOffset: 0.062,
      elevation: 0.075,
      tileIndex: 4,
      bloomDelay: 0.36,
    },
    {
      id: "inner-2",
      tier: "inner",
      azimuth: (Math.PI * 5) / 3,
      tilt: 0.79,
      length: 2.3,
      maxWidth: 1.32,
      recurve: 0.9,
      cupDepth: 0.27,
      ruffleAmp: 0.08,
      radialOffset: 0.062,
      elevation: 0.075,
      tileIndex: 5,
      bloomDelay: 0.31,
    },
  ];
}

export function getLilyLeafSpecs(): LilyLeafSpec[] {
  return [
    { id: "leaf-0", heightY: -1.86, stemT: 0.22, azimuth: 0.95, tiltX: 0.68, length: 1.18, maxWidth: 0.3, arch: 0.44, tileIndex: 0 },
    { id: "leaf-1", heightY: -1.5, stemT: 0.37, azimuth: -1.45, tiltX: 0.64, length: 1.44, maxWidth: 0.35, arch: 0.56, tileIndex: 1 },
    { id: "leaf-2", heightY: -1.12, stemT: 0.53, azimuth: 2.48, tiltX: 0.58, length: 1.66, maxWidth: 0.4, arch: 0.64, tileIndex: 0 },
    { id: "leaf-3", heightY: -0.74, stemT: 0.69, azimuth: 0.36, tiltX: 0.6, length: 1.54, maxWidth: 0.36, arch: 0.56, tileIndex: 1 },
    { id: "leaf-4", heightY: -0.4, stemT: 0.82, azimuth: -2.62, tiltX: 0.66, length: 1.24, maxWidth: 0.3, arch: 0.46, tileIndex: 0 },
  ];
}

/**
 * Exact normalized width profile (0..1) of an Oriental Lily petal at u ∈ [0, 1] (base -> tip).
 * Narrow claw base, lush rounded mid-belly (~0.42), and finely tapered acuminate tip.
 */
export function petalWidthProfile(u: number): number {
  const clamped = Math.max(0, Math.min(1, u));
  const baseLead = Math.pow(clamped, 0.72);
  const bell = Math.sin(Math.PI * baseLead);
  const waistBoost = 0.2 + 0.8 * Math.pow(bell, 0.88);
  const edgeFade = Math.sin(Math.PI * clamped);
  return Math.max(
    0,
    Math.min(
      1,
      0.14 * edgeFade +
        0.92 * Math.pow(bell, 0.92) * (clamped < 0.08 ? clamped / 0.08 : 1) * waistBoost
    )
  );
}

/**
 * Builds a high-density sculpted Oriental Lily petal geometry using **1:1 metric UV mapping**:
 * uv.x = 0.5 + x / spec.maxWidth  (ZERO horizontal squashing at base or tip!)
 * uv.y = u                        (0 = nectar base, 1 = pointed tip)
 */
export function buildSculptedLilyPetalGeometry(
  spec: LilyPetalSpec,
  normalOffset = 0,
  segU = 48,
  segV = 32,
  mirrorBackFace = false
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segU; i++) {
    const u = i / segU;
    const widthFrac = petalWidthProfile(u);
    const halfW = spec.maxWidth * 0.5 * widthFrac;

    const y = u * spec.length * (1 - 0.12 * Math.pow(u, 2.45));
    const zBase =
      Math.sin(u * Math.PI * 0.65) * 0.44 - Math.pow(u, 2.2) * spec.recurve;

    for (let j = 0; j <= segV; j++) {
      const v = j / segV;
      const s = v * 2 - 1;
      const x = s * halfW;

      // Crisp botanical nectar furrow + graceful transverse cup + organic undulating margin ruffle
      const midribGroove = -Math.exp(-s * s * 22) * 0.072 * (1 - u * 0.48);
      const transverseCup = s * s * spec.cupDepth * Math.sin(Math.PI * Math.pow(u, 0.7));
      const marginRipple =
        Math.sin(u * Math.PI * 6.2) *
        Math.pow(Math.abs(s), 2.15) *
        spec.ruffleAmp *
        (0.2 + 0.8 * u);
      const twist = s * Math.sin(u * Math.PI) * 0.036;

      const z = zBase + midribGroove + transverseCup + marginRipple + twist + normalOffset;
      positions.push(x, y, z);

      // Metric UV prevents horizontal text compression on tapered base & tip!
      // Mirror horizontally on back surface so text reads forward left-to-right from behind!
      const metricU = 0.5 + x / Math.max(0.001, spec.maxWidth);
      uvs.push(mirrorBackFace ? 1.0 - metricU : metricU, u);
    }
  }

  for (let i = 0; i < segU; i++) {
    for (let j = 0; j < segV; j++) {
      const a = i * (segV + 1) + j;
      const b = a + segV + 1;
      const c = b + 1;
      const d = a + 1;
      // Flip winding on back surface so FrontSide renders outward cleanly with zero z-fighting
      if (mirrorBackFace) {
        indices.push(a, d, b, b, d, c);
      } else {
        indices.push(a, b, d, b, c, d);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildLilyPetalMidribPoints(spec: LilyPetalSpec, samples = 40): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const y = u * spec.length * (1 - 0.12 * Math.pow(u, 2.45));
    const zBase =
      Math.sin(u * Math.PI * 0.65) * 0.44 - Math.pow(u, 2.2) * spec.recurve;
    const midribGroove = -0.068 * (1 - u * 0.48);
    pts.push(new THREE.Vector3(0, y, zBase + midribGroove));
  }
  return pts;
}

export function buildLilyPetalMarginPoints(
  spec: LilyPetalSpec,
  side: -1 | 1,
  samples = 40
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const halfW = spec.maxWidth * 0.5 * petalWidthProfile(u);
    const y = u * spec.length * (1 - 0.12 * Math.pow(u, 2.45));
    const zBase =
      Math.sin(u * Math.PI * 0.65) * 0.44 - Math.pow(u, 2.2) * spec.recurve;
    const cup = spec.cupDepth * Math.sin(Math.PI * Math.pow(u, 0.7));
    const ruffle = Math.sin(u * Math.PI * 6.2) * spec.ruffleAmp * (0.2 + 0.8 * u);
    const twist = side * Math.sin(u * Math.PI) * 0.036;
    pts.push(new THREE.Vector3(side * halfW, y, zBase + cup + ruffle + twist));
  }
  return pts;
}

/**
 * Lanceolate botanical lily leaf with 1:1 metric UV mapping so green typographic words stay crisp.
 */
export function buildLanceolateLeafGeometry(spec: LilyLeafSpec): THREE.BufferGeometry {
  const segU = 32;
  const segV = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segU; i++) {
    const u = i / segU;
    const halfW = spec.maxWidth * 0.5 * Math.sin(Math.PI * Math.pow(u, 0.74));
    const y = u * spec.length * 0.66 - Math.pow(u, 2.05) * spec.arch;
    const z = u * spec.length * 0.78;

    for (let j = 0; j <= segV; j++) {
      const v = j / segV;
      const s = v * 2 - 1;
      const x = s * halfW;
      const keel = Math.abs(s) * 0.072 * Math.sin(Math.PI * u);
      positions.push(x, y + keel, z);
      const metricU = 0.5 + x / Math.max(0.001, spec.maxWidth);
      uvs.push(metricU, u);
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
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildLeafMidribPoints(spec: LilyLeafSpec, samples = 28): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const y = u * spec.length * 0.66 - Math.pow(u, 2.05) * spec.arch;
    const z = u * spec.length * 0.78;
    pts.push(new THREE.Vector3(0, y + 0.009, z));
  }
  return pts;
}

export function buildStemCurve(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -2.35, 0.04),
    new THREE.Vector3(0.08, -1.65, -0.02),
    new THREE.Vector3(-0.06, -0.92, 0.05),
    new THREE.Vector3(0.03, -0.3, 0.02),
    new THREE.Vector3(0, 0.08, 0),
  ]);
}

/**
 * Exact local-space point on a sculpted lily petal given:
 *   u ∈ [0, 1] (base -> pointed tip)
 *   metricV ∈ [0, 1] (left -> right across spec.maxWidth canvas!)
 */
export function evaluateLilyPetalLocalPoint(
  spec: LilyPetalSpec,
  u: number,
  metricV: number,
  normalOffset = 0
): THREE.Vector3 {
  const widthFrac = Math.max(0.001, petalWidthProfile(u));
  const halfW = spec.maxWidth * 0.5 * widthFrac;
  const rawX = (metricV - 0.5) * spec.maxWidth;
  const x = Math.max(-halfW, Math.min(halfW, rawX));
  const s = x / halfW;

  const y = u * spec.length * (1 - 0.12 * Math.pow(u, 2.45));
  const zBase =
    Math.sin(u * Math.PI * 0.65) * 0.44 - Math.pow(u, 2.2) * spec.recurve;
  const midribGroove = -Math.exp(-s * s * 22) * 0.072 * (1 - u * 0.48);
  const transverseCup = s * s * spec.cupDepth * Math.sin(Math.PI * Math.pow(u, 0.7));
  const marginRipple =
    Math.sin(u * Math.PI * 6.2) *
    Math.pow(Math.abs(s), 2.15) *
    spec.ruffleAmp *
    (0.2 + 0.8 * u);
  const twist = s * Math.sin(u * Math.PI) * 0.036;
  return new THREE.Vector3(
    x,
    y,
    zBase + midribGroove + transverseCup + marginRipple + twist + normalOffset
  );
}

export function computePetalBloomTilt(spec: LilyPetalSpec, bloomFactor: number): number {
  const clamped = Math.max(0, Math.min(1, bloomFactor));
  const budTilt = spec.tier === "outer" ? 0.2 : 0.11;
  return budTilt + (spec.tilt - budTilt) * clamped;
}

export function evaluateLilyPetalWorldPoint(
  spec: LilyPetalSpec,
  u: number,
  metricV: number,
  bloomFactor = 1,
  normalOffset = 0
): THREE.Vector3 {
  const p = evaluateLilyPetalLocalPoint(spec, u, metricV, normalOffset);
  const tilt = computePetalBloomTilt(spec, bloomFactor);
  p.applyAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
  p.y += spec.elevation;
  p.z += spec.radialOffset;
  p.applyAxisAngle(new THREE.Vector3(0, 1, 0), spec.azimuth);
  return p;
}

/* =========================================================================
   SEED-TO-LILY BOTANICAL GROWTH GEOMETRIES (PART 9 SCENES 1–5)
   ========================================================================= */

/**
 * Five branching organic subterranean root tendrils growing downward from the lily seed.
 */
export function buildRootCurves(): THREE.CatmullRomCurve3[] {
  return [
    // Primary taproot
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -2.35, 0.04),
      new THREE.Vector3(0.03, -2.52, 0.06),
      new THREE.Vector3(-0.04, -2.74, 0.02),
      new THREE.Vector3(0.02, -2.98, 0.05),
    ]),
    // Lateral root 1
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.01, -2.42, 0.05),
      new THREE.Vector3(0.14, -2.54, 0.16),
      new THREE.Vector3(0.28, -2.68, 0.22),
      new THREE.Vector3(0.42, -2.84, 0.24),
    ]),
    // Lateral root 2
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.01, -2.44, 0.04),
      new THREE.Vector3(-0.16, -2.55, 0.1),
      new THREE.Vector3(-0.32, -2.66, 0.02),
      new THREE.Vector3(-0.46, -2.8, -0.08),
    ]),
    // Lateral root 3
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, -2.48, 0.03),
      new THREE.Vector3(0.08, -2.6, -0.14),
      new THREE.Vector3(0.18, -2.72, -0.28),
      new THREE.Vector3(0.24, -2.88, -0.34),
    ]),
    // Fine rootlet branching off taproot
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.03, -2.68, 0.03),
      new THREE.Vector3(-0.14, -2.78, 0.14),
      new THREE.Vector3(-0.24, -2.92, 0.2),
    ]),
  ];
}

/**
 * Organic bumpy dark humus soil mound centered at y = -2.35.
 */
export function buildSoilMoundGeometry(radius = 0.85): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 48, 28, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const hump =
      Math.sin(x * 7.2) * Math.cos(z * 6.4) * 0.022 +
      Math.sin(x * 16.5 + z * 12.1) * 0.008;
    // Slight soft dimple right at center crown where seed nestles
    const dimple = -Math.exp(-r * r * 28) * 0.045;
    pos.setY(i, y * 0.36 + hump + dimple);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted teardrop lily seed / miniature bulb profile using LatheGeometry.
 */
export function buildLilySeedGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.095),
    new THREE.Vector2(0.045, -0.075),
    new THREE.Vector2(0.072, -0.025),
    new THREE.Vector2(0.068, 0.035),
    new THREE.Vector2(0.042, 0.078),
    new THREE.Vector2(0.015, 0.115),
    new THREE.Vector2(0.0, 0.132),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted ribbed closed lily bud (swells gracefully at the stem tip in Scene 5).
 */
export function buildLilyBudGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.09, 0.1),
    new THREE.Vector2(0.24, 0.36),
    new THREE.Vector2(0.32, 0.72),
    new THREE.Vector2(0.28, 1.06),
    new THREE.Vector2(0.16, 1.38),
    new THREE.Vector2(0.05, 1.56),
    new THREE.Vector2(0.0, 1.62),
  ];
  const geo = new THREE.LatheGeometry(pts, 48);
  // Subtle 6-petal botanical rib flutes around circumference
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    const flute = 1 + Math.cos(ang * 6) * 0.055 * Math.sin(Math.min(1, y / 1.62) * Math.PI);
    pos.setX(i, Math.cos(ang) * r * flute);
    pos.setZ(i, Math.sin(ang) * r * flute);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Delicate emerging cotyledon leaf for Scene 3 ("The First Sprout").
 */
export function buildCotyledonGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.09, 0.08, 0.1, 0.24, 0, 0.34);
  shape.bezierCurveTo(-0.1, 0.24, -0.09, 0.08, 0, 0);
  const geo = new THREE.ShapeGeometry(shape, 18);
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setZ(i, -Math.pow(y / 0.34, 2) * 0.065);
  }
  geo.computeVertexNormals();
  return geo;
}
