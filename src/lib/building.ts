import type {
  BuildingFloor,
  SceneDocument,
  StairValidationResult,
  StaircaseConfig,
  StaircaseMaterial,
  StaircaseRailingStyle,
  StaircaseType,
} from '../types/scene';

export const DEFAULT_SLAB_THICKNESS = 0.22;

export const STAIRCASE_TYPES: { id: StaircaseType; label: string; note: string }[] = [
  { id: 'straight', label: 'Straight', note: 'Single linear flight with stringers' },
  { id: 'l_shaped', label: 'L-Shaped', note: '90° turn with corner landing' },
  { id: 'u_shaped', label: 'U-Shaped', note: '180° switchback return landing' },
  { id: 'spiral', label: 'Spiral', note: 'Central column with radial treads' },
  { id: 'floating', label: 'Floating', note: 'Cantilevered open-riser treads' },
  { id: 'curved', label: 'Curved', note: 'Sweeping helical arc staircase' },
];

export const STAIRCASE_MATERIAL_PRESETS: Record<
  StaircaseMaterial,
  { label: string; color: string; accentColor: string; roughness: number; metalness: number }
> = {
  oak: { label: 'European Oak', color: '#C2A37D', accentColor: '#2E2B27', roughness: 0.56, metalness: 0.04 },
  walnut: { label: 'Smoked Walnut', color: '#6E513B', accentColor: '#292622', roughness: 0.5, metalness: 0.05 },
  travertine: { label: 'Honed Travertine', color: '#D8CFC2', accentColor: '#9C805E', roughness: 0.44, metalness: 0.04 },
  marble: { label: 'Calacatta Marble', color: '#EAE6DF', accentColor: '#8A7152', roughness: 0.26, metalness: 0.08 },
  concrete: { label: 'Architectural Concrete', color: '#9E9991', accentColor: '#2E2D2A', roughness: 0.84, metalness: 0.04 },
  steel: { label: 'Blackened Steel', color: '#3B3935', accentColor: '#9A805F', roughness: 0.34, metalness: 0.82 },
};

export const RAILING_STYLES: { id: StaircaseRailingStyle; label: string }[] = [
  { id: 'glass', label: 'Glass Panels' },
  { id: 'balusters', label: 'Balusters' },
  { id: 'minimal_cable', label: 'Cable Rail' },
  { id: 'none', label: 'Open / None' },
];

export type CardinalEdge = 'north' | 'south' | 'east' | 'west';

export interface WalkSegmentLanding {
  kind: 'landing';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
}

export interface WalkSegmentFlight {
  kind: 'flight';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  startY: number;
  endY: number;
  dir: 'posZ' | 'negZ' | 'posX' | 'negX';
}

export interface WalkSegmentSpiral {
  kind: 'spiral';
  innerR: number;
  outerR: number;
  totalAngle: number; // signed radians starting at angle 0 (+X)
  startY: number;
  endY: number;
}

export type WalkSegment = WalkSegmentLanding | WalkSegmentFlight | WalkSegmentSpiral;

/**
 * Single source of truth for staircase local geometry, bounding box, slab opening cutout,
 * exit edge (for upper-floor stairwell guardrails), and walkable collision segments.
 * Local coordinates are centered around (0, 0, 0) in XZ with bottom resting on y = 0
 * and top arrival landing flush at y = stair.totalHeight.
 */
export interface StairLocalLayout {
  type: StaircaseType;
  steps: number;
  riserH: number;
  width: number;
  depth: number;
  landingLen: number;
  turnSign: 1 | -1;
  offsetX: number;
  offsetZ: number;
  /** Exact local bounding rectangle of treads + landings */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Exact local cutout rectangle to punch into the destination upper floor slab */
  openingLocal: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Local side where user steps OFF onto the upper floor (no guardrail across this side) */
  exitEdgeLocal: CardinalEdge;
  /** Local side where user steps ON from the lower floor */
  entryEdgeLocal: CardinalEdge;
  /** Walkable surfaces in centered local space */
  walkSegments: WalkSegment[];
  /** Entry point in centered local XZ (on lower floor, just before first step) */
  entryLocal: { x: number; z: number };
  /** Exit point in centered local XZ (on upper floor, just past top step) */
  exitLocal: { x: number; z: number };
}

export interface FloorOpeningCutout {
  stairId: string;
  railingStyle: StaircaseRailingStyle;
  accentColor: string;
  color?: string;
  material?: StaircaseConfig['material'];
  x: number;
  z: number;
  width: number;
  depth: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Exact world-space polygon corners (4 points) for exact rotated slab cutouts */
  corners: Array<{ x: number; z: number }>;
  /** World-space edge that stays open for stepping between staircase and upper floor */
  exitEdgeWorld: { ax: number; az: number; bx: number; bz: number };
  /** Which 3 edge segments (index 0..3 of corners[i]->corners[(i+1)%4]) receive protective guardrails */
  guardEdges: Array<{ ax: number; az: number; bx: number; bz: number }>;
}

function cloneFloorSlice<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

export function localToWorldXZ(
  lx: number,
  lz: number,
  stair: Pick<StaircaseConfig, 'position' | 'rotationY'>
): { x: number; z: number } {
  const c = Math.cos(stair.rotationY);
  const s = Math.sin(stair.rotationY);
  return {
    x: stair.position.x + lx * c + lz * s,
    z: stair.position.z - lx * s + lz * c,
  };
}

export function worldToLocalXZ(
  wx: number,
  wz: number,
  stair: Pick<StaircaseConfig, 'position' | 'rotationY'>
): { lx: number; lz: number } {
  const dx = wx - stair.position.x;
  const dz = wz - stair.position.z;
  const c = Math.cos(stair.rotationY);
  const s = Math.sin(stair.rotationY);
  return {
    lx: dx * c - dz * s,
    lz: dx * s + dz * c,
  };
}

/**
 * Computes exact, zero-drift local layout shared by 3D staircase mesh builder,
 * floor slab hole cutter, protective stairwell guardrails, PDF plans, and Walk mode collider.
 */
export function getStaircaseLocalLayout(stair: StaircaseConfig): StairLocalLayout {
  const steps = Math.max(6, Math.min(36, Math.round(stair.stepCount)));
  const riserH = stair.totalHeight / steps;
  const width = Math.max(0.65, stair.width);
  const depth = Math.max(0.18, stair.stepDepth);
  const landingLen = Math.max(width, Math.max(0.85, stair.landingLength));
  const turnSign: 1 | -1 = stair.direction === 'counterclockwise' ? -1 : 1;
  const pad = 0.06;

  if (stair.type === 'straight' || stair.type === 'floating') {
    const run = steps * depth;
    const halfW = width / 2;
    const halfR = run / 2;
    return {
      type: stair.type,
      steps,
      riserH,
      width,
      depth,
      landingLen,
      turnSign,
      offsetX: 0,
      offsetZ: -halfR,
      bounds: { minX: -halfW, maxX: halfW, minZ: -halfR, maxZ: halfR },
      openingLocal: { minX: -halfW - pad, maxX: halfW + pad, minZ: -halfR - pad, maxZ: halfR },
      exitEdgeLocal: 'south',
      entryEdgeLocal: 'north',
      entryLocal: { x: 0, z: -halfR - 0.35 },
      exitLocal: { x: 0, z: halfR + 0.35 },
      walkSegments: [
        { kind: 'landing', minX: -halfW - 0.15, maxX: halfW + 0.15, minZ: -halfR - 0.55, maxZ: -halfR, y: 0 },
        {
          kind: 'flight',
          minX: -halfW - 0.05,
          maxX: halfW + 0.05,
          minZ: -halfR,
          maxZ: halfR,
          startY: 0,
          endY: stair.totalHeight,
          dir: 'posZ',
        },
        { kind: 'landing', minX: -halfW - 0.15, maxX: halfW + 0.15, minZ: halfR, maxZ: halfR + 0.55, y: stair.totalHeight },
      ],
    };
  }

  if (stair.type === 'l_shaped') {
    const s1 = Math.ceil(steps / 2);
    const s2 = steps - s1;
    const run1 = s1 * depth;
    const run2 = s2 * depth;
    const midY = s1 * riserH;
    const L = landingLen;

    // Raw coordinates before centering (built flush on outer back-corner when turnSign === 1):
    // Landing occupies x ∈ [-L/2, +L/2], z ∈ [run1, run1 + L]
    // Flight 1 hugs outer edge x ∈ [-L/2, -L/2 + w], z ∈ [0, run1], rises 0 -> midY along +Z
    // Flight 2 hugs outer back edge z ∈ [run1 + L - w, run1 + L], x ∈ [L/2, L/2 + run2], rises midY -> totalHeight along +X
    const rawMinX = turnSign === 1 ? -L / 2 : -L / 2 - run2;
    const rawMaxX = turnSign === 1 ? L / 2 + run2 : L / 2;
    const rawMinZ = 0;
    const rawMaxZ = run1 + L;
    const cx = (rawMinX + rawMaxX) / 2;
    const cz = (rawMinZ + rawMaxZ) / 2;

    const minX = rawMinX - cx;
    const maxX = rawMaxX - cx;
    const minZ = rawMinZ - cz;
    const maxZ = rawMaxZ - cz;

    const f1MinX = (turnSign === 1 ? -L / 2 : L / 2 - width) - cx;
    const f1MaxX = (turnSign === 1 ? -L / 2 + width : L / 2) - cx;
    const f1MinZ = 0 - cz;
    const f1MaxZ = run1 - cz;

    const lMinX = -L / 2 - cx;
    const lMaxX = L / 2 - cx;
    const lMinZ = run1 - cz;
    const lMaxZ = run1 + L - cz;

    const f2MinX = (turnSign === 1 ? L / 2 : -L / 2 - run2) - cx;
    const f2MaxX = (turnSign === 1 ? L / 2 + run2 : -L / 2) - cx;
    const f2MinZ = run1 + L - width - cz;
    const f2MaxZ = run1 + L - cz;

    const exitX = turnSign === 1 ? maxX + 0.35 : minX - 0.35;
    const exitZ = (f2MinZ + f2MaxZ) / 2;

    return {
      type: stair.type,
      steps,
      riserH,
      width,
      depth,
      landingLen: L,
      turnSign,
      offsetX: -cx,
      offsetZ: -cz,
      bounds: { minX, maxX, minZ, maxZ },
      openingLocal: {
        minX: turnSign === 1 ? minX - pad : minX,
        maxX: turnSign === 1 ? maxX : maxX + pad,
        minZ: minZ - pad,
        maxZ: maxZ + pad,
      },
      exitEdgeLocal: turnSign === 1 ? 'east' : 'west',
      entryEdgeLocal: 'north',
      entryLocal: { x: (f1MinX + f1MaxX) / 2, z: f1MinZ - 0.35 },
      exitLocal: { x: exitX, z: exitZ },
      walkSegments: [
        { kind: 'landing', minX: f1MinX - 0.1, maxX: f1MaxX + 0.1, minZ: f1MinZ - 0.55, maxZ: f1MinZ, y: 0 },
        {
          kind: 'flight',
          minX: f1MinX - 0.05,
          maxX: f1MaxX + 0.05,
          minZ: f1MinZ,
          maxZ: f1MaxZ,
          startY: 0,
          endY: midY,
          dir: 'posZ',
        },
        { kind: 'landing', minX: lMinX - 0.05, maxX: lMaxX + 0.05, minZ: lMinZ - 0.05, maxZ: lMaxZ + 0.05, y: midY },
        {
          kind: 'flight',
          minX: f2MinX,
          maxX: f2MaxX,
          minZ: f2MinZ - 0.05,
          maxZ: f2MaxZ + 0.05,
          startY: midY,
          endY: stair.totalHeight,
          dir: turnSign === 1 ? 'posX' : 'negX',
        },
        {
          kind: 'landing',
          minX: turnSign === 1 ? maxX : minX - 0.55,
          maxX: turnSign === 1 ? maxX + 0.55 : minX,
          minZ: f2MinZ - 0.15,
          maxZ: f2MaxZ + 0.15,
          y: stair.totalHeight,
        },
      ],
    };
  }

  if (stair.type === 'u_shaped') {
    const s1 = Math.ceil(steps / 2);
    const s2 = steps - s1;
    const run1 = s1 * depth;
    const run2 = s2 * depth;
    const maxRun = Math.max(run1, run2);
    const midY = s1 * riserH;
    const gap = 0.14;
    const totalW = width * 2 + gap;
    const cz = (maxRun + landingLen) / 2;

    const minX = -totalW / 2;
    const maxX = totalW / 2;
    const minZ = -cz;
    const maxZ = maxRun + landingLen - cz;

    const f1MinX = turnSign === 1 ? -totalW / 2 : gap / 2;
    const f1MaxX = turnSign === 1 ? -gap / 2 : totalW / 2;
    const f2MinX = turnSign === 1 ? gap / 2 : -totalW / 2;
    const f2MaxX = turnSign === 1 ? totalW / 2 : -gap / 2;

    const lMinZ = maxRun - cz;
    const lMaxZ = maxRun + landingLen - cz;
    const f1MinZ = maxRun - run1 - cz;
    const f1MaxZ = lMinZ;
    const f2MinZ = maxRun - run2 - cz;
    const f2MaxZ = lMinZ;

    return {
      type: stair.type,
      steps,
      riserH,
      width,
      depth,
      landingLen,
      turnSign,
      offsetX: 0,
      offsetZ: -cz,
      bounds: { minX, maxX, minZ, maxZ },
      openingLocal: { minX: minX - pad, maxX: maxX + pad, minZ, maxZ: maxZ + pad },
      exitEdgeLocal: 'north',
      entryEdgeLocal: 'north',
      entryLocal: { x: (f1MinX + f1MaxX) / 2, z: f1MinZ - 0.35 },
      exitLocal: { x: (f2MinX + f2MaxX) / 2, z: f2MinZ - 0.35 },
      walkSegments: [
        { kind: 'landing', minX: f1MinX - 0.1, maxX: f1MaxX + 0.1, minZ: f1MinZ - 0.55, maxZ: f1MinZ, y: 0 },
        { kind: 'flight', minX: f1MinX - 0.04, maxX: f1MaxX + 0.04, minZ: f1MinZ, maxZ: f1MaxZ, startY: 0, endY: midY, dir: 'posZ' },
        { kind: 'landing', minX: minX - 0.04, maxX: maxX + 0.04, minZ: lMinZ - 0.04, maxZ: lMaxZ + 0.04, y: midY },
        { kind: 'flight', minX: f2MinX - 0.04, maxX: f2MaxX + 0.04, minZ: f2MinZ, maxZ: f2MaxZ, startY: midY, endY: stair.totalHeight, dir: 'negZ' },
        { kind: 'landing', minX: f2MinX - 0.1, maxX: f2MaxX + 0.1, minZ: f2MinZ - 0.55, maxZ: f2MinZ, y: stair.totalHeight },
      ],
    };
  }

  if (stair.type === 'spiral') {
    const innerR = Math.max(0.14, Math.min(0.42, stair.radius ?? 0.18));
    const outerR = innerR + width;
    const totalAngle = Math.PI * 1.9 * turnSign;
    return {
      type: stair.type,
      steps,
      riserH,
      width,
      depth,
      landingLen,
      turnSign,
      offsetX: 0,
      offsetZ: 0,
      bounds: { minX: -outerR, maxX: outerR, minZ: -outerR, maxZ: outerR },
      openingLocal: { minX: -outerR - pad, maxX: outerR + pad, minZ: -outerR - pad, maxZ: outerR },
      exitEdgeLocal: 'south',
      entryEdgeLocal: 'east',
      entryLocal: { x: outerR + 0.25, z: 0 },
      exitLocal: { x: 0, z: outerR + 0.35 },
      walkSegments: [
        { kind: 'spiral', innerR: innerR * 0.8, outerR: outerR + 0.08, totalAngle, startY: 0, endY: stair.totalHeight },
        { kind: 'landing', minX: -width * 0.65, maxX: width * 0.65, minZ: outerR - 0.2, maxZ: outerR + 0.5, y: stair.totalHeight },
      ],
    };
  }

  // Curved staircase (exact bounds from tread positions)
  const innerR = Math.max(0.7, stair.radius ?? 0.95);
  const outerR = innerR + width;
  const totalArc = Math.PI * 0.92 * turnSign;
  const midR = (innerR + outerR) / 2;
  const shiftX = -midR * 0.5;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i <= 16; i++) {
    const a = -totalArc / 2 + (totalArc * i) / 16;
    for (const r of [innerR, outerR]) {
      const px = Math.cos(a) * r + shiftX;
      const pz = Math.sin(a) * r;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
  }
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const endA = totalArc / 2;
  const startA = -totalArc / 2;
  return {
    type: stair.type,
    steps,
    riserH,
    width,
    depth,
    landingLen,
    turnSign,
    offsetX: shiftX - cx,
    offsetZ: -cz,
    bounds: { minX: minX - cx, maxX: maxX - cx, minZ: minZ - cz, maxZ: maxZ - cz },
    openingLocal: { minX: minX - cx - pad, maxX: maxX - cx + pad, minZ: minZ - cz - pad, maxZ: maxZ - cz },
    exitEdgeLocal: turnSign === 1 ? 'south' : 'north',
    entryEdgeLocal: turnSign === 1 ? 'north' : 'south',
    entryLocal: { x: Math.cos(startA) * midR + shiftX - cx, z: Math.sin(startA) * midR - cz - 0.3 },
    exitLocal: { x: Math.cos(endA) * midR + shiftX - cx, z: Math.sin(endA) * midR - cz + 0.3 },
    walkSegments: [
      {
        kind: 'flight',
        minX: minX - cx - 0.08,
        maxX: maxX - cx + 0.08,
        minZ: minZ - cz - 0.08,
        maxZ: maxZ - cz + 0.08,
        startY: 0,
        endY: stair.totalHeight,
        dir: turnSign === 1 ? 'posZ' : 'negZ',
      },
    ],
  };
}

/**
 * Returns exact rotated polygon cutout + 3 protective guardrail segments for a staircase opening
 * in its destination floor slab.
 */
export function getStaircaseSlabOpening(stair: StaircaseConfig): FloorOpeningCutout {
  const layout = getStaircaseLocalLayout(stair);
  const { minX, maxX, minZ, maxZ } = layout.openingLocal;
  // Ordered consistently CW around rectangle: 0=NW, 1=NE, 2=SE, 3=SW
  const localCorners: Array<{ x: number; z: number; edgeToNext: CardinalEdge }> = [
    { x: minX, z: minZ, edgeToNext: 'north' },
    { x: maxX, z: minZ, edgeToNext: 'east' },
    { x: maxX, z: maxZ, edgeToNext: 'south' },
    { x: minX, z: maxZ, edgeToNext: 'west' },
  ];

  const corners = localCorners.map((c) => localToWorldXZ(c.x, c.z, stair));
  const xs = corners.map((c) => c.x);
  const zs = corners.map((c) => c.z);
  const wMinX = Math.min(...xs);
  const wMaxX = Math.max(...xs);
  const wMinZ = Math.min(...zs);
  const wMaxZ = Math.max(...zs);

  let exitEdgeWorld = { ax: corners[2].x, az: corners[2].z, bx: corners[3].x, bz: corners[3].z };
  const guardEdges: Array<{ ax: number; az: number; bx: number; bz: number }> = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    const edgeName = localCorners[i].edgeToNext;
    if (edgeName === layout.exitEdgeLocal) {
      exitEdgeWorld = { ax: a.x, az: a.z, bx: b.x, bz: b.z };
    } else {
      guardEdges.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z });
    }
  }

  return {
    stairId: stair.id,
    railingStyle: stair.railingStyle,
    accentColor: stair.accentColor,
    color: stair.color,
    material: stair.material,
    x: Number(((wMinX + wMaxX) / 2).toFixed(3)),
    z: Number(((wMinZ + wMaxZ) / 2).toFixed(3)),
    width: Number((wMaxX - wMinX).toFixed(3)),
    depth: Number((wMaxZ - wMinZ).toFixed(3)),
    minX: wMinX,
    maxX: wMaxX,
    minZ: wMinZ,
    maxZ: wMaxZ,
    corners,
    exitEdgeWorld,
    guardEdges,
  };
}

export function getFloorOpeningCutouts(doc: SceneDocument, floorId: string): FloorOpeningCutout[] {
  return (doc.staircases ?? [])
    .filter((s) => s.toFloorId === floorId)
    .map((s) => getStaircaseSlabOpening(s));
}

/** Point-in-convex-quad test for exact rotated stairwell void checks. */
export function isPointInCutout(wx: number, wz: number, cutout: FloorOpeningCutout, shrink = 0.04): boolean {
  const pts = cutout.corners;
  let hasPos = false;
  let hasNeg = false;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len = Math.hypot(ex, ez) || 1;
    // Signed distance to inward side
    const cross = (ex * (wz - a.z) - ez * (wx - a.x)) / len;
    if (cross > shrink) hasPos = true;
    if (cross < -shrink) hasNeg = true;
  }
  return !(hasPos && hasNeg);
}

/**
 * Evaluates the walkable floor/stair/landing surface height at world (wx, wz)
 * relative to the walker's current foot elevation. Supports smooth step-by-step
 * climbing upstairs and walking downstairs in Walk mode!
 */
export function getWalkableSurfaceAt(
  doc: SceneDocument,
  wx: number,
  wz: number,
  currentFootY: number
): { y: number; floorId: string | null; onStairId: string | null } | null {
  const elevs = getFloorElevations(doc);
  const stairs = doc.staircases ?? [];
  const candidates: Array<{ y: number; floorId: string | null; onStairId: string | null; dist: number }> = [];
  const maxStepUp = 0.62;
  const maxStepDown = 0.68;

  // 1. Check all connecting staircases first (allows climbing continuously between floors)
  for (const stair of stairs) {
    const fromElev = elevs.find((e) => e.floor.id === stair.fromFloorId);
    const toElev = elevs.find((e) => e.floor.id === stair.toFloorId);
    if (!fromElev) continue;
    const baseY = fromElev.baseY;
    const topY = toElev && toElev.baseY > baseY ? toElev.baseY : baseY + stair.totalHeight;
    const actualRise = Math.max(0.5, topY - baseY);
    const scaleY = actualRise / Math.max(0.5, stair.totalHeight);

    const layout = getStaircaseLocalLayout(stair);
    const { lx, lz } = worldToLocalXZ(wx, wz, stair);

    for (const seg of layout.walkSegments) {
      let localY: number | null = null;
      if (seg.kind === 'landing') {
        if (lx >= seg.minX && lx <= seg.maxX && lz >= seg.minZ && lz <= seg.maxZ) {
          localY = seg.y;
        }
      } else if (seg.kind === 'flight') {
        if (lx >= seg.minX && lx <= seg.maxX && lz >= seg.minZ && lz <= seg.maxZ) {
          let t = 0;
          if (seg.dir === 'posZ') t = (lz - seg.minZ) / Math.max(0.01, seg.maxZ - seg.minZ);
          else if (seg.dir === 'negZ') t = (seg.maxZ - lz) / Math.max(0.01, seg.maxZ - seg.minZ);
          else if (seg.dir === 'posX') t = (lx - seg.minX) / Math.max(0.01, seg.maxX - seg.minX);
          else t = (seg.maxX - lx) / Math.max(0.01, seg.maxX - seg.minX);
          t = Math.min(1, Math.max(0, t));
          localY = seg.startY + t * (seg.endY - seg.startY);
        }
      } else if (seg.kind === 'spiral') {
        const r = Math.hypot(lx, lz);
        if (r >= seg.innerR && r <= seg.outerR) {
          let ang = Math.atan2(lz, lx);
          const sign = seg.totalAngle >= 0 ? 1 : -1;
          if (sign > 0 && ang < 0) ang += Math.PI * 2;
          if (sign < 0 && ang > 0) ang -= Math.PI * 2;
          const t = Math.min(1, Math.max(0, ang / seg.totalAngle));
          localY = seg.startY + t * (seg.endY - seg.startY);
        }
      }

      if (localY !== null) {
        const wy = baseY + localY * scaleY;
        const delta = wy - currentFootY;
        if (delta <= maxStepUp && delta >= -maxStepDown) {
          candidates.push({ y: wy, floorId: null, onStairId: stair.id, dist: Math.abs(delta) });
        }
      }
    }
  }

  // 2. Check all solid floor slabs (excluding punched stairwell voids!)
  for (const e of elevs) {
    const hw = e.floor.dimensions.width / 2 - 0.12;
    const hl = e.floor.dimensions.length / 2 - 0.12;
    if (Math.abs(wx) > hw || Math.abs(wz) > hl) continue;
    const delta = e.baseY - currentFootY;
    if (delta > maxStepUp || delta < -maxStepDown) continue;

    // Exclude void cutout areas on upper floors (user steps into stair flight instead)
    const cutouts = getFloorOpeningCutouts(doc, e.floor.id);
    const inVoid = cutouts.some((c) => isPointInCutout(wx, wz, c, 0.08));
    if (inVoid) continue;

    candidates.push({ y: e.baseY, floorId: e.floor.id, onStairId: null, dist: Math.abs(delta) });
  }

  if (candidates.length === 0) return null;

  // If the walker is standing within the footprint of an active staircase tread/landing
  // that lies within step-up/down reach, always prefer the stair surface over a floor slab
  // underneath it (prevents snapping through risers onto the Ground Floor slab while climbing).
  const stairCandidates = candidates.filter((c) => c.onStairId !== null);
  const floorCandidates = candidates.filter((c) => c.onStairId === null);

  if (stairCandidates.length > 0) {
    stairCandidates.sort((a, b) => a.dist - b.dist);
    const bestStair = stairCandidates[0];
    if (floorCandidates.length === 0) {
      return { y: bestStair.y, floorId: null, onStairId: bestStair.onStairId };
    }
    floorCandidates.sort((a, b) => a.dist - b.dist);
    const bestFloor = floorCandidates[0];
    // Stay on the upper floor slab when already standing near its level, or take the stair
    // whenever it climbs above the lower floor slab beneath the staircase.
    if (bestStair.y > bestFloor.y + 0.04) {
      return { y: bestStair.y, floorId: null, onStairId: bestStair.onStairId };
    }
    // Otherwise (entry/exit threshold flush with floor slab), pick whichever is closest vertically
    const pick = bestFloor.dist <= bestStair.dist ? bestFloor : bestStair;
    return { y: pick.y, floorId: pick.floorId, onStairId: pick.onStairId };
  }

  floorCandidates.sort((a, b) => a.dist - b.dist);
  const best = floorCandidates[0];
  return { y: best.y, floorId: best.floorId, onStairId: null };
}

export function getFloorLabelByIndex(idx: number): string {
  if (idx === 0) return 'Ground Floor';
  if (idx === 1) return 'First Floor';
  if (idx === 2) return 'Second Floor';
  if (idx === 3) return 'Third Floor';
  return `Level ${idx + 1}`;
}

export function getBuildingSlabThickness(scene: SceneDocument): number {
  return typeof scene.slabThickness === 'number' && scene.slabThickness >= 0.1 && scene.slabThickness <= 0.6
    ? scene.slabThickness
    : DEFAULT_SLAB_THICKNESS;
}

export function isMultiFloor(scene: SceneDocument): boolean {
  return Array.isArray(scene.floors) && scene.floors.length > 0;
}

export function ensureMultiFloorBuilding(scene: SceneDocument): SceneDocument {
  if (Array.isArray(scene.floors) && scene.floors.length > 0) {
    const activeId =
      scene.activeFloorId && scene.floors.some((f) => f.id === scene.activeFloorId)
        ? scene.activeFloorId
        : scene.floors[0].id;
    return {
      ...scene,
      activeFloorId: activeId,
      slabThickness: getBuildingSlabThickness(scene),
      staircases: scene.staircases ?? [],
    };
  }
  const slab = getBuildingSlabThickness(scene);
  const ground: BuildingFloor = {
    id: 'floor_ground',
    name: 'Ground Floor',
    levelIndex: 0,
    dimensions: cloneFloorSlice(scene.dimensions),
    floorToFloorHeight: Number((scene.dimensions.height + slab).toFixed(2)),
    openings: cloneFloorSlice(scene.openings),
    surfaces: cloneFloorSlice(scene.surfaces),
    items: cloneFloorSlice(scene.items),
    visible: true,
    sharedWalls: true,
  };
  return {
    ...scene,
    floors: [ground],
    activeFloorId: ground.id,
    slabThickness: slab,
    staircases: scene.staircases ?? [],
  };
}

export function syncActiveFloorIntoBuilding(scene: SceneDocument): SceneDocument {
  if (!Array.isArray(scene.floors) || scene.floors.length === 0) return scene;
  const activeId = scene.activeFloorId ?? scene.floors[0].id;
  const slab = getBuildingSlabThickness(scene);
  const nextFloors = scene.floors.map((f) => {
    if (f.id !== activeId) return f;
    const minF2F = Number((scene.dimensions.height + slab).toFixed(2));
    return {
      ...f,
      dimensions: cloneFloorSlice(scene.dimensions),
      openings: cloneFloorSlice(scene.openings),
      surfaces: cloneFloorSlice(scene.surfaces),
      items: cloneFloorSlice(scene.items),
      floorToFloorHeight:
        f.floorToFloorHeight && f.floorToFloorHeight >= minF2F ? f.floorToFloorHeight : minF2F,
    };
  });
  return {
    ...scene,
    floors: nextFloors,
  };
}

export interface FloorElevationInfo {
  floor: BuildingFloor;
  baseY: number;
  topY: number;
  floorToFloorHeight: number;
}

export function getFloorElevations(scene: SceneDocument): FloorElevationInfo[] {
  const slab = getBuildingSlabThickness(scene);
  const floors =
    Array.isArray(scene.floors) && scene.floors.length > 0
      ? [...scene.floors].sort((a, b) => a.levelIndex - b.levelIndex)
      : [
          {
            id: 'floor_ground',
            name: 'Ground Floor',
            levelIndex: 0,
            dimensions: scene.dimensions,
            floorToFloorHeight: scene.dimensions.height + slab,
            openings: scene.openings,
            surfaces: scene.surfaces,
            items: scene.items,
            visible: true,
            sharedWalls: true,
          },
        ];

  let cursorY = 0;
  return floors.map((floor) => {
    const f2f = Math.max(
      floor.dimensions.height + slab,
      floor.floorToFloorHeight ?? floor.dimensions.height + slab
    );
    const info: FloorElevationInfo = {
      floor,
      baseY: Number(cursorY.toFixed(3)),
      topY: Number((cursorY + f2f).toFixed(3)),
      floorToFloorHeight: Number(f2f.toFixed(3)),
    };
    cursorY += f2f;
    return info;
  });
}

export function selectBuildingFloor(scene: SceneDocument, floorId: string): SceneDocument {
  if (!Array.isArray(scene.floors) || scene.floors.length === 0) return scene;
  const synced = syncActiveFloorIntoBuilding(scene);
  const target = synced.floors!.find((f) => f.id === floorId);
  if (!target) return synced;
  return {
    ...synced,
    activeFloorId: target.id,
    dimensions: cloneFloorSlice(target.dimensions),
    openings: cloneFloorSlice(target.openings),
    surfaces: cloneFloorSlice(target.surfaces),
    items: cloneFloorSlice(target.items),
    updatedAt: new Date().toISOString(),
  };
}

export function getStaircaseFootprint(stair: StaircaseConfig): {
  footprintWidth: number;
  footprintDepth: number;
  openingRect: { x: number; z: number; width: number; depth: number };
} {
  const op = getStaircaseSlabOpening(stair);
  return {
    footprintWidth: op.width,
    footprintDepth: op.depth,
    openingRect: {
      x: op.x,
      z: op.z,
      width: op.width,
      depth: op.depth,
    },
  };
}

/**
 * Automatically anchors a newly created staircase flush against the North-West / North-East
 * architectural wall corner instead of floating diagonally across the living room.
 */
export function findBestCornerStairPlacement(
  floor: BuildingFloor,
  stair: StaircaseConfig
): { position: { x: number; z: number }; rotationY: number } {
  const fp = getStaircaseSlabOpening({ ...stair, position: { x: 0, z: 0 }, rotationY: 0 });
  const hw = floor.dimensions.width / 2;
  const hl = floor.dimensions.length / 2;
  const margin = 0.08;

  // Candidate corner placements aligned orthogonally along room walls
  const candidates: Array<{ x: number; z: number; rot: number }> = [
    // Rear-right corner (flush with North & East walls)
    {
      x: hw - fp.width / 2 - margin,
      z: -hl + fp.depth / 2 + margin,
      rot: stair.type === 'l_shaped' ? Math.PI : 0,
    },
    // Rear-left corner (flush with North & West walls)
    {
      x: -hw + fp.width / 2 + margin,
      z: -hl + fp.depth / 2 + margin,
      rot: 0,
    },
    // East wall center
    {
      x: hw - fp.width / 2 - margin,
      z: 0,
      rot: 0,
    },
  ];

  // Score by minimal furniture overlap
  let best = candidates[0];
  let bestScore = Infinity;
  for (const c of candidates) {
    const testOp = getStaircaseSlabOpening({ ...stair, position: { x: c.x, z: c.z }, rotationY: c.rot });
    let overlapScore = 0;
    for (const item of floor.items) {
      if (item.hidden || item.ceilingMounted || item.wallMounted || item.modelId === 'rug_woven') continue;
      const iw = (item.dimensions.width * item.scale) / 2;
      const id = (item.dimensions.depth * item.scale) / 2;
      const ox = Math.max(0, Math.min(testOp.maxX, item.position.x + iw) - Math.max(testOp.minX, item.position.x - iw));
      const oz = Math.max(0, Math.min(testOp.maxZ, item.position.z + id) - Math.max(testOp.minZ, item.position.z - id));
      overlapScore += ox * oz;
    }
    if (overlapScore < bestScore) {
      bestScore = overlapScore;
      best = c;
    }
  }

  return {
    position: { x: Number(best.x.toFixed(2)), z: Number(best.z.toFixed(2)) },
    rotationY: best.rot,
  };
}

export function validateStaircase(
  stair: StaircaseConfig,
  fromFloor: BuildingFloor | undefined,
  toFloor: BuildingFloor | undefined,
  slabThickness = DEFAULT_SLAB_THICKNESS
): StairValidationResult {
  const warnings: string[] = [];
  const stepCount = Math.max(6, Math.round(stair.stepCount));
  const riserHeight = stair.totalHeight / stepCount;
  const comfortValue = 2 * riserHeight + stair.stepDepth;
  const op = getStaircaseSlabOpening(stair);
  const layout = getStaircaseLocalLayout(stair);

  if (!fromFloor || !toFloor) {
    warnings.push('Connect this staircase to two existing floors.');
  } else if (fromFloor.id === toFloor.id) {
    warnings.push('Start and destination floors must be different.');
  } else if (toFloor.levelIndex <= fromFloor.levelIndex) {
    warnings.push('Destination floor should be above the starting floor.');
  }

  const expectedRise = fromFloor
    ? (fromFloor.floorToFloorHeight ?? fromFloor.dimensions.height + slabThickness)
    : stair.totalHeight;
  if (Math.abs(stair.totalHeight - expectedRise) > 0.08) {
    warnings.push(
      `Total stair height (${stair.totalHeight.toFixed(2)} m) differs from floor-to-floor height (${expectedRise.toFixed(2)} m).`
    );
  }

  if (riserHeight > 0.21) {
    warnings.push(`Riser height (${(riserHeight * 100).toFixed(1)} cm) is steep; target 15–20 cm.`);
  } else if (riserHeight < 0.13) {
    warnings.push(`Riser height (${(riserHeight * 100).toFixed(1)} cm) is very shallow; consider fewer steps.`);
  }

  if (stair.type !== 'spiral' && stair.stepDepth < 0.22) {
    warnings.push(`Tread depth (${(stair.stepDepth * 100).toFixed(0)} cm) is below 24 cm recommended.`);
  }

  if (stair.type !== 'spiral' && (comfortValue < 0.56 || comfortValue > 0.68)) {
    warnings.push(`Step proportion (2R+G = ${(comfortValue * 100).toFixed(0)} cm) outside 58–66 cm comfort range.`);
  }

  if (stair.width < 0.8) {
    warnings.push(`Stair width (${stair.width.toFixed(2)} m) is narrow; 0.90–1.20 m recommended.`);
  }

  const estimatedHeadroom = fromFloor
    ? Math.max(1.4, Number((fromFloor.dimensions.height - Math.max(0.18, riserHeight * 1.15)).toFixed(2)))
    : 2.4;
  if (estimatedHeadroom < 2.0) {
    warnings.push(`Estimated headroom (${estimatedHeadroom.toFixed(2)} m) is under the 2.00 m clearance target.`);
  }

  // Lower floor boundary & furniture check
  if (fromFloor) {
    const hw = fromFloor.dimensions.width / 2;
    const hl = fromFloor.dimensions.length / 2;
    if (op.minX < -hw - 0.08 || op.maxX > hw + 0.08 || op.minZ < -hl - 0.08 || op.maxZ > hl + 0.08) {
      warnings.push('Staircase footprint extends outside the room walls — move or resize.');
    }

    // Check entry landing clearance inside lower floor
    const entryWorld = localToWorldXZ(layout.entryLocal.x, layout.entryLocal.z, stair);
    if (Math.abs(entryWorld.x) > hw + 0.05 || Math.abs(entryWorld.z) > hl + 0.05) {
      warnings.push('Bottom landing access is blocked by a wall — rotate or shift staircase.');
    }

    for (const item of fromFloor.items) {
      if (item.hidden || item.ceilingMounted || item.wallMounted || item.modelId === 'rug_woven') continue;
      const iw = (item.dimensions.width * item.scale) / 2;
      const id = (item.dimensions.depth * item.scale) / 2;
      if (
        Math.abs(item.position.x - op.x) < iw + op.width / 2 - 0.14 &&
        Math.abs(item.position.z - op.z) < id + op.depth / 2 - 0.14
      ) {
        warnings.push(`May intersect "${item.name}" on ${fromFloor.name}.`);
        break;
      }
    }
  }

  // Upper floor exit landing accessibility check
  if (toFloor) {
    const hw = toFloor.dimensions.width / 2;
    const hl = toFloor.dimensions.length / 2;
    const exitWorld = localToWorldXZ(layout.exitLocal.x, layout.exitLocal.z, stair);
    if (Math.abs(exitWorld.x) > hw + 0.05 || Math.abs(exitWorld.z) > hl + 0.05) {
      warnings.push('Top landing exit is blocked by an upper wall — rotate or shift staircase.');
    }
    for (const item of toFloor.items) {
      if (item.hidden || item.ceilingMounted || item.wallMounted || item.modelId === 'rug_woven') continue;
      const iw = (item.dimensions.width * item.scale) / 2;
      const id = (item.dimensions.depth * item.scale) / 2;
      if (
        Math.abs(item.position.x - op.x) < iw + op.width / 2 - 0.14 &&
        Math.abs(item.position.z - op.z) < id + op.depth / 2 - 0.14
      ) {
        warnings.push(`Upper stairwell opening overlaps "${item.name}" on ${toFloor.name}.`);
        break;
      }
    }
  }

  return {
    valid: warnings.length === 0,
    riserHeight: Number(riserHeight.toFixed(3)),
    stepDepth: Number(stair.stepDepth.toFixed(3)),
    comfortValue: Number(comfortValue.toFixed(3)),
    estimatedHeadroom,
    footprintWidth: op.width,
    footprintDepth: op.depth,
    openingRect: { x: op.x, z: op.z, width: op.width, depth: op.depth },
    warnings,
  };
}

export function createDefaultStaircase(
  fromFloor: BuildingFloor,
  toFloor: BuildingFloor,
  slabThickness = DEFAULT_SLAB_THICKNESS,
  type: StaircaseType = 'l_shaped'
): StaircaseConfig {
  const totalHeight = Number(
    (fromFloor.floorToFloorHeight ?? fromFloor.dimensions.height + slabThickness).toFixed(2)
  );
  const stepCount = Math.max(14, Math.round(totalHeight / 0.18));
  const mat = STAIRCASE_MATERIAL_PRESETS.oak;
  const baseStair: StaircaseConfig = {
    id: `stair_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: `${fromFloor.name} → ${toFloor.name}`,
    type,
    fromFloorId: fromFloor.id,
    toFloorId: toFloor.id,
    totalHeight,
    stepCount,
    stepDepth: type === 'spiral' ? 0.25 : 0.26,
    width: type === 'spiral' ? 0.9 : 1.0,
    landingLength: 1.0,
    material: 'oak',
    color: mat.color,
    accentColor: mat.accentColor,
    railingStyle: 'glass',
    position: { x: 0, z: 0 },
    rotationY: 0,
    radius: type === 'spiral' ? 0.18 : 0.9,
    direction: 'clockwise',
  };

  const placed = findBestCornerStairPlacement(fromFloor, baseStair);
  return {
    ...baseStair,
    position: placed.position,
    rotationY: placed.rotationY,
  };
}

export function addBuildingFloor(
  scene: SceneDocument,
  options?: { duplicateActive?: boolean; autoConnectStair?: boolean; stairType?: StaircaseType }
): SceneDocument {
  const ensured = syncActiveFloorIntoBuilding(ensureMultiFloorBuilding(scene));
  const floors = [...ensured.floors!];
  const topFloor = floors[floors.length - 1];
  const nextIndex = floors.length;
  const slab = getBuildingSlabThickness(ensured);

  const newFloor: BuildingFloor = {
    id: `floor_${Date.now().toString(36)}_${nextIndex}`,
    name: getFloorLabelByIndex(nextIndex),
    levelIndex: nextIndex,
    dimensions: cloneFloorSlice(topFloor.dimensions),
    floorToFloorHeight: Number((topFloor.dimensions.height + slab).toFixed(2)),
    openings: options?.duplicateActive
      ? cloneFloorSlice(topFloor.openings)
      : [
          {
            id: `win_f${nextIndex}_1`,
            type: 'window',
            wall: 'west',
            offset: 0,
            width: Math.min(2.8, topFloor.dimensions.length * 0.48),
            height: Math.min(2.15, topFloor.dimensions.height - 0.65),
            sillHeight: 0.42,
          },
        ],
    surfaces: cloneFloorSlice(topFloor.surfaces),
    items: options?.duplicateActive ? cloneFloorSlice(topFloor.items) : [],
    visible: true,
    sharedWalls: true,
  };

  const nextFloors = [...floors, newFloor];
  const nextStairs = [...(ensured.staircases ?? [])];
  if (options?.autoConnectStair !== false) {
    nextStairs.push(
      createDefaultStaircase(topFloor, newFloor, slab, options?.stairType ?? 'l_shaped')
    );
  }

  return selectBuildingFloor(
    {
      ...ensured,
      floors: nextFloors,
      staircases: nextStairs,
      updatedAt: new Date().toISOString(),
    },
    newFloor.id
  );
}

export function duplicateBuildingFloor(scene: SceneDocument, floorId: string): SceneDocument {
  const ensured = syncActiveFloorIntoBuilding(ensureMultiFloorBuilding(scene));
  const src = ensured.floors!.find((f) => f.id === floorId);
  if (!src) return ensured;
  const floors = [...ensured.floors!];
  const insertAt = floors.findIndex((f) => f.id === floorId) + 1;
  const copy: BuildingFloor = {
    ...cloneFloorSlice(src),
    id: `floor_${Date.now().toString(36)}_dup`,
    name: `${src.name} (Copy)`,
  };
  floors.splice(insertAt, 0, copy);
  const reindexed = floors.map((f, idx) => ({ ...f, levelIndex: idx }));
  return selectBuildingFloor({ ...ensured, floors: reindexed }, copy.id);
}

export function renameBuildingFloor(scene: SceneDocument, floorId: string, name: string): SceneDocument {
  if (!Array.isArray(scene.floors)) return scene;
  const trimmed = name.trim();
  if (!trimmed) return scene;
  return {
    ...scene,
    floors: scene.floors.map((f) => (f.id === floorId ? { ...f, name: trimmed } : f)),
    updatedAt: new Date().toISOString(),
  };
}

export function reorderBuildingFloor(
  scene: SceneDocument,
  floorId: string,
  direction: 'up' | 'down'
): SceneDocument {
  const ensured = syncActiveFloorIntoBuilding(ensureMultiFloorBuilding(scene));
  const floors = [...ensured.floors!].sort((a, b) => a.levelIndex - b.levelIndex);
  const idx = floors.findIndex((f) => f.id === floorId);
  if (idx === -1) return ensured;
  const swapWith = direction === 'up' ? idx + 1 : idx - 1;
  if (swapWith < 0 || swapWith >= floors.length) return ensured;
  [floors[idx], floors[swapWith]] = [floors[swapWith], floors[idx]];
  const reindexed = floors.map((f, i) => ({ ...f, levelIndex: i }));
  return { ...ensured, floors: reindexed, updatedAt: new Date().toISOString() };
}

export function removeBuildingFloor(scene: SceneDocument, floorId: string): SceneDocument {
  if (!Array.isArray(scene.floors) || scene.floors.length <= 1) return scene;
  const synced = syncActiveFloorIntoBuilding(scene);
  const remaining = synced
    .floors!.filter((f) => f.id !== floorId)
    .sort((a, b) => a.levelIndex - b.levelIndex)
    .map((f, i) => ({ ...f, levelIndex: i }));
  const validIds = new Set(remaining.map((f) => f.id));
  const remainingStairs = (synced.staircases ?? []).filter(
    (s) => validIds.has(s.fromFloorId) && validIds.has(s.toFloorId)
  );
  const nextActiveId = validIds.has(synced.activeFloorId ?? '')
    ? synced.activeFloorId!
    : remaining[0].id;
  const target = remaining.find((f) => f.id === nextActiveId) ?? remaining[0];
  return {
    ...synced,
    floors: remaining,
    staircases: remainingStairs,
    activeFloorId: target.id,
    dimensions: cloneFloorSlice(target.dimensions),
    openings: cloneFloorSlice(target.openings),
    surfaces: cloneFloorSlice(target.surfaces),
    items: cloneFloorSlice(target.items),
    updatedAt: new Date().toISOString(),
  };
}

export function updateFloorMeta(
  scene: SceneDocument,
  floorId: string,
  patch: Partial<Pick<BuildingFloor, 'visible' | 'floorToFloorHeight' | 'sharedWalls'>>
): SceneDocument {
  const ensured = syncActiveFloorIntoBuilding(ensureMultiFloorBuilding(scene));
  const slab = getBuildingSlabThickness(ensured);
  const nextFloors = ensured.floors!.map((f) => {
    if (f.id !== floorId) return f;
    const minH = f.dimensions.height + slab;
    return {
      ...f,
      ...patch,
      ...(patch.floorToFloorHeight !== undefined
        ? { floorToFloorHeight: Number(Math.max(minH, Math.min(6, patch.floorToFloorHeight)).toFixed(2)) }
        : {}),
    };
  });
  const nextStairs = (ensured.staircases ?? []).map((st) => {
    const ff = nextFloors.find((f) => f.id === st.fromFloorId);
    if (!ff || ff.id !== floorId || patch.floorToFloorHeight === undefined) return st;
    return { ...st, totalHeight: ff.floorToFloorHeight ?? ff.dimensions.height + slab };
  });
  return {
    ...ensured,
    floors: nextFloors,
    staircases: nextStairs,
    updatedAt: new Date().toISOString(),
  };
}

export function addStaircaseToBuilding(scene: SceneDocument, type: StaircaseType = 'l_shaped'): SceneDocument {
  const ensured = syncActiveFloorIntoBuilding(ensureMultiFloorBuilding(scene));
  const floors = [...ensured.floors!].sort((a, b) => a.levelIndex - b.levelIndex);
  if (floors.length < 2) return ensured;
  const activeIdx = floors.findIndex((f) => f.id === ensured.activeFloorId);
  const fromFloor = activeIdx >= 0 && activeIdx < floors.length - 1 ? floors[activeIdx] : floors[0];
  const toFloor = floors[fromFloor.levelIndex + 1] ?? floors[1];
  const created = createDefaultStaircase(fromFloor, toFloor, getBuildingSlabThickness(ensured), type);
  return {
    ...ensured,
    staircases: [...(ensured.staircases ?? []), created],
    updatedAt: new Date().toISOString(),
  };
}

export function updateStaircaseInBuilding(
  scene: SceneDocument,
  stairId: string,
  patch: Partial<StaircaseConfig>
): SceneDocument {
  if (!Array.isArray(scene.staircases)) return scene;
  const ensured = syncActiveFloorIntoBuilding(ensureMultiFloorBuilding(scene));
  return {
    ...ensured,
    staircases: ensured.staircases!.map((st) => {
      if (st.id !== stairId) return st;
      const merged: StaircaseConfig = { ...st, ...patch };
      if (patch.material && !patch.color && !patch.accentColor) {
        const preset = STAIRCASE_MATERIAL_PRESETS[patch.material];
        merged.color = preset.color;
        merged.accentColor = preset.accentColor;
      }
      return merged;
    }),
    updatedAt: new Date().toISOString(),
  };
}

export function removeStaircaseFromBuilding(scene: SceneDocument, stairId: string): SceneDocument {
  if (!Array.isArray(scene.staircases)) return scene;
  return {
    ...scene,
    staircases: scene.staircases.filter((s) => s.id !== stairId),
    updatedAt: new Date().toISOString(),
  };
}
