import * as THREE from 'three';
import {
  STAIRCASE_MATERIAL_PRESETS,
  getStaircaseLocalLayout,
  type FloorOpeningCutout,
} from '../lib/building';
import type { StaircaseConfig, StaircaseRailingStyle } from '../types/scene';

interface StairMats {
  tread: THREE.MeshPhysicalMaterial;
  accent: THREE.MeshStandardMaterial;
  rail: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
}

function makeStairMaterials(
  color: string,
  accentColor: string,
  material: StaircaseConfig['material'] = 'oak',
  previewMode = false,
  isSoftwareGl = false
): StairMats {
  const preset = STAIRCASE_MATERIAL_PRESETS[material] ?? STAIRCASE_MATERIAL_PRESETS.oak;
  const isStone = material === 'marble' || material === 'travertine';
  const isMetal = material === 'steel';
  const tread = new THREE.MeshPhysicalMaterial({
    color: color || preset.color,
    roughness: preset.roughness,
    metalness: preset.metalness,
    clearcoat: isStone ? 0.45 : material === 'oak' || material === 'walnut' ? 0.16 : isMetal ? 0.12 : 0,
    clearcoatRoughness: isStone ? 0.18 : 0.36,
    anisotropy: isMetal ? 0.72 : 0,
    envMapIntensity: isStone ? 1.2 : isMetal ? 1.35 : 0.95,
    ...(previewMode ? { transparent: true, opacity: 0.62 } : {}),
  });
  const accent = new THREE.MeshPhysicalMaterial({
    color: accentColor || preset.accentColor,
    roughness: 0.28,
    metalness: 0.85,
    anisotropy: 0.65,
    envMapIntensity: 1.3,
    ...(previewMode ? { transparent: true, opacity: 0.65 } : {}),
  });
  const rail = new THREE.MeshPhysicalMaterial({
    color: '#9A805F',
    roughness: 0.24,
    metalness: 0.92,
    anisotropy: 0.75,
    envMapIntensity: 1.4,
    ...(previewMode ? { transparent: true, opacity: 0.72 } : {}),
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#E8F2F6',
    roughness: 0.04,
    metalness: 0.0,
    ior: 1.52,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.45,
    transmission: previewMode || isSoftwareGl ? 0 : 0.88,
    thickness: 0.025,
    transparent: true,
    opacity: previewMode ? 0.2 : isSoftwareGl ? 0.32 : 0.96,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return { tread, accent, rail, glass };
}

function enableShadows(obj: THREE.Object3D, cast = true) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = true;
    }
  });
}

/** Builds a straight flight running along +Z from (0,0,0) upward to (0,rise,run) */
function addStraightFlight(
  parent: THREE.Group,
  opts: {
    steps: number;
    width: number;
    stepDepth: number;
    riserHeight: number;
    mats: StairMats;
    floating?: boolean;
    railingStyle: StaircaseConfig['railingStyle'];
    railSides: ('left' | 'right')[];
    solidRisers?: boolean;
  }
) {
  const { steps, width, stepDepth, riserHeight, mats, floating, railingStyle, railSides } = opts;
  const treadThick = floating ? 0.068 : 0.048;
  const totalRun = steps * stepDepth;
  const totalRise = steps * riserHeight;

  for (let i = 0; i < steps; i++) {
    const yTop = (i + 1) * riserHeight;
    const zCenter = i * stepDepth + stepDepth / 2;

    const treadMesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, treadThick, stepDepth + 0.028),
      mats.tread
    );
    treadMesh.position.set(0, yTop - treadThick / 2, zCenter);
    parent.add(treadMesh);

    if (opts.solidRisers && !floating) {
      const riserMesh = new THREE.Mesh(
        new THREE.BoxGeometry(width - 0.02, riserHeight, 0.026),
        mats.accent
      );
      riserMesh.position.set(0, yTop - riserHeight / 2, i * stepDepth + 0.013);
      parent.add(riserMesh);
    }

    if (floating) {
      const bracket = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.036, stepDepth * 0.62),
        mats.accent
      );
      bracket.position.set(-width / 2 - 0.04, yTop - treadThick / 2, zCenter);
      parent.add(bracket);
    }
  }

  // Structural stringers or floating spine beam anchored down to floor
  if (floating) {
    const spineLen = Math.hypot(totalRun, totalRise);
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, spineLen), mats.accent);
    const angle = Math.atan2(totalRise, totalRun);
    spine.position.set(-width / 2 - 0.09, totalRise / 2 - 0.09, totalRun / 2);
    spine.rotation.x = -angle;
    parent.add(spine);
  } else {
    const diagLen = Math.hypot(totalRun, totalRise) + 0.08;
    const slopeAngle = Math.atan2(totalRise, totalRun);
    for (const side of [-1, 1]) {
      const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, diagLen), mats.accent);
      stringer.position.set(side * (width / 2 + 0.025), totalRise / 2 - 0.09, totalRun / 2);
      stringer.rotation.x = -slopeAngle;
      parent.add(stringer);
    }
  }

  // Railing along specified sides
  if (railingStyle !== 'none') {
    const railH = 0.94;
    for (const sideName of railSides) {
      const sx = sideName === 'left' ? -width / 2 + 0.03 : width / 2 - 0.03;
      const startPt = new THREE.Vector3(sx, riserHeight + railH, stepDepth * 0.25);
      const endPt = new THREE.Vector3(sx, totalRise + railH, totalRun - stepDepth * 0.1);
      const handrail = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.LineCurve3(startPt, endPt), 6, 0.024, 10, false),
        mats.rail
      );
      parent.add(handrail);

      if (railingStyle === 'glass') {
        const panelShape = new THREE.Shape();
        panelShape.moveTo(0, 0);
        panelShape.lineTo(totalRun, totalRise);
        panelShape.lineTo(totalRun, totalRise + railH - 0.02);
        panelShape.lineTo(0, railH - 0.02);
        panelShape.closePath();
        const panel = new THREE.Mesh(
          new THREE.ExtrudeGeometry(panelShape, { depth: 0.014, bevelEnabled: false }),
          mats.glass
        );
        panel.rotation.y = -Math.PI / 2;
        panel.position.set(sx + 0.007, riserHeight * 0.65, 0);
        parent.add(panel);

        const pinCount = Math.max(2, Math.floor(steps / 3));
        for (let p = 0; p <= pinCount; p++) {
          const t = p / pinCount;
          const pin = new THREE.Mesh(
            new THREE.CylinderGeometry(0.015, 0.015, 0.055, 8),
            mats.rail
          );
          pin.rotation.z = Math.PI / 2;
          pin.position.set(sx, riserHeight + t * (totalRise - riserHeight) + 0.16, t * totalRun);
          parent.add(pin);
        }
      } else if (railingStyle === 'balusters') {
        const stride = steps > 12 ? 2 : 1;
        for (let i = 0; i < steps; i += stride) {
          const yBase = (i + 1) * riserHeight;
          const z = i * stepDepth + stepDepth * 0.5;
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.012, 0.012, railH, 8),
            mats.accent
          );
          post.position.set(sx, yBase + railH / 2, z);
          parent.add(post);
        }
      } else if (railingStyle === 'minimal_cable') {
        const posts = Math.max(2, Math.floor(steps / 3));
        for (let p = 0; p <= posts; p++) {
          const t = p / posts;
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, railH, 0.03), mats.accent);
          post.position.set(sx, riserHeight + t * (totalRise - riserHeight) + railH / 2, t * totalRun);
          parent.add(post);
        }
        for (const frac of [0.28, 0.5, 0.72]) {
          const cable = new THREE.Mesh(
            new THREE.TubeGeometry(
              new THREE.LineCurve3(
                new THREE.Vector3(sx, riserHeight + railH * frac, 0.04),
                new THREE.Vector3(sx, totalRise + railH * frac, totalRun - 0.04)
              ),
              4,
              0.005,
              6,
              false
            ),
            mats.rail
          );
          parent.add(cable);
        }
      }
    }
  }
}

/** Adds a crisp horizontal railing along an arbitrary XZ edge segment at elevation y */
function addHorizontalRailingSegment(
  parent: THREE.Group,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  y: number,
  mats: StairMats,
  railingStyle: StaircaseRailingStyle
) {
  if (railingStyle === 'none') return;
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 0.16) return;
  const railH = 0.94;
  const midX = (ax + bx) / 2;
  const midZ = (az + bz) / 2;
  const angle = Math.atan2(dx, dz);

  const grp = new THREE.Group();
  grp.position.set(midX, y, midZ);
  grp.rotation.y = angle;

  // Top handrail bar
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.036, len), mats.rail);
  topBar.position.y = railH;
  grp.add(topBar);

  // Subtle base shoe curb
  const curb = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.05, len), mats.accent);
  curb.position.y = 0.025;
  grp.add(curb);

  if (railingStyle === 'glass') {
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.014, railH - 0.06, len - 0.04), mats.glass);
    glass.position.y = 0.04 + (railH - 0.06) / 2;
    grp.add(glass);
    for (const endZ of [-len / 2 + 0.03, len / 2 - 0.03]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.036, railH, 0.036), mats.accent);
      p.position.set(0, railH / 2, endZ);
      grp.add(p);
    }
  } else if (railingStyle === 'balusters') {
    const count = Math.max(2, Math.floor(len / 0.16));
    for (let i = 0; i <= count; i++) {
      const z = -len / 2 + (len * i) / count;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, railH, 8), mats.accent);
      post.position.set(0, railH / 2, z);
      grp.add(post);
    }
  } else {
    // minimal_cable
    const posts = Math.max(2, Math.ceil(len / 0.85));
    for (let i = 0; i <= posts; i++) {
      const z = -len / 2 + (len * i) / posts;
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.03, railH, 0.03), mats.accent);
      p.position.set(0, railH / 2, z);
      grp.add(p);
    }
    for (const frac of [0.28, 0.5, 0.72]) {
      const cable = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, len - 0.04), mats.rail);
      cable.position.y = railH * frac;
      grp.add(cable);
    }
  }

  parent.add(grp);
}

/**
 * Builds protective stairwell guardrails around the 3 non-exit edges of an upper-floor slab opening.
 */
export function buildStairwellGuardrails(
  cutout: FloorOpeningCutout,
  yElevation: number,
  isSoftwareGl = false
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = `stairwell_guard_${cutout.stairId}`;
  if (cutout.railingStyle === 'none') return grp;

  const mats = makeStairMaterials(
    cutout.color ?? '#C2A37D',
    cutout.accentColor,
    cutout.material ?? 'oak',
    false,
    isSoftwareGl
  );
  for (const edge of cutout.guardEdges) {
    addHorizontalRailingSegment(
      grp,
      edge.ax,
      edge.az,
      edge.bx,
      edge.bz,
      yElevation,
      mats,
      cutout.railingStyle
    );
  }
  enableShadows(grp, false);
  return grp;
}

export function buildStaircaseGroup(
  stair: StaircaseConfig,
  options?: { preview?: boolean; isSoftwareGl?: boolean }
): THREE.Group {
  const root = new THREE.Group();
  root.userData.stairId = stair.id;
  root.name = `staircase_${stair.id}`;

  const preview = Boolean(options?.preview);
  const mats = makeStairMaterials(
    stair.color,
    stair.accentColor,
    stair.material,
    preview,
    Boolean(options?.isSoftwareGl)
  );
  const layout = getStaircaseLocalLayout(stair);
  const { steps, riserH, width, depth, landingLen: L, turnSign, offsetX, offsetZ } = layout;

  if (stair.type === 'straight' || stair.type === 'floating') {
    const run = steps * depth;
    const flight = new THREE.Group();
    addStraightFlight(flight, {
      steps,
      width,
      stepDepth: depth,
      riserHeight: riserH,
      mats,
      floating: stair.type === 'floating',
      railingStyle: stair.railingStyle,
      railSides: stair.type === 'floating' ? ['right'] : ['left', 'right'],
      solidRisers: stair.type === 'straight',
    });
    flight.position.set(offsetX, 0, offsetZ);
    root.add(flight);

    // Ground floor entry threshold plate
    const entryPad = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.022, 0.28), mats.tread);
    entryPad.position.set(0, 0.011, -run / 2 - 0.14);
    root.add(entryPad);

    // Top arrival collar flush with upper floor slab at y = totalHeight
    const topPad = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.08, 0.22), mats.tread);
    topPad.position.set(0, stair.totalHeight - 0.04, run / 2 + 0.08);
    root.add(topPad);
  } else if (stair.type === 'l_shaped') {
    const s1 = Math.ceil(steps / 2);
    const s2 = steps - s1;
    const run1 = s1 * depth;
    const run2 = s2 * depth;
    const midY = s1 * riserH;

    // Flight 1 anchored flush along outer corner edge
    const flight1X = turnSign === 1 ? -L / 2 + width / 2 : L / 2 - width / 2;
    const flight1 = new THREE.Group();
    addStraightFlight(flight1, {
      steps: s1,
      width,
      stepDepth: depth,
      riserHeight: riserH,
      mats,
      railingStyle: stair.railingStyle,
      railSides: turnSign === 1 ? ['left', 'right'] : ['left', 'right'],
      solidRisers: true,
    });
    flight1.position.set(flight1X + offsetX, 0, offsetZ);
    root.add(flight1);

    // Bottom entry threshold pad
    const entryPad = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.022, 0.28), mats.tread);
    entryPad.position.set(flight1X + offsetX, 0.011, offsetZ - 0.14);
    root.add(entryPad);

    // Flush intermediate corner landing slab + structural steel frame
    const landingThick = 0.14;
    const landing = new THREE.Mesh(new THREE.BoxGeometry(L, landingThick, L), mats.tread);
    landing.position.set(offsetX, midY - landingThick / 2, run1 + L / 2 + offsetZ);
    root.add(landing);

    const fascia = new THREE.Mesh(new THREE.BoxGeometry(L + 0.04, 0.06, L + 0.04), mats.accent);
    fascia.position.set(offsetX, midY - landingThick - 0.03, run1 + L / 2 + offsetZ);
    root.add(fascia);

    // Corner architectural support columns reaching cleanly down to ground floor y=0
    const colH = Math.max(0.2, midY - landingThick);
    for (const [cx, cz] of [
      [-L / 2 + 0.07, run1 + L - 0.07],
      [L / 2 - 0.07, run1 + L - 0.07],
    ]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.1, colH, 0.1), mats.accent);
      col.position.set(cx + offsetX, colH / 2, cz + offsetZ);
      root.add(col);
    }

    // Outer back-edge railing on intermediate landing
    if (stair.railingStyle !== 'none') {
      addHorizontalRailingSegment(
        root,
        -L / 2 + offsetX + 0.03,
        run1 + L + offsetZ - 0.03,
        L / 2 + offsetX - 0.03,
        run1 + L + offsetZ - 0.03,
        midY,
        mats,
        stair.railingStyle
      );
    }

    // Flight 2 flush against back outer corner, rising to exact totalHeight
    const flight2Z = run1 + L - width / 2;
    const flight2 = new THREE.Group();
    addStraightFlight(flight2, {
      steps: s2,
      width,
      stepDepth: depth,
      riserHeight: riserH,
      mats,
      railingStyle: stair.railingStyle,
      railSides: ['left', 'right'],
      solidRisers: true,
    });
    flight2.rotation.y = turnSign * (Math.PI / 2);
    flight2.position.set(turnSign * (L / 2) + offsetX, midY, flight2Z + offsetZ);
    root.add(flight2);

    // Flush upper-floor arrival landing bridge collar at exact y = totalHeight
    const topCollarX = turnSign === 1 ? L / 2 + run2 + 0.09 : -L / 2 - run2 - 0.09;
    const topCollar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, width + 0.1), mats.tread);
    topCollar.position.set(topCollarX + offsetX, stair.totalHeight - 0.04, flight2Z + offsetZ);
    root.add(topCollar);
  } else if (stair.type === 'u_shaped') {
    const s1 = Math.ceil(steps / 2);
    const s2 = steps - s1;
    const run1 = s1 * depth;
    const run2 = s2 * depth;
    const maxRun = Math.max(run1, run2);
    const midY = s1 * riserH;
    const gap = 0.14;
    const totalW = width * 2 + gap;

    const f1X = -turnSign * (width / 2 + gap / 2);
    const f2X = turnSign * (width / 2 + gap / 2);

    const flight1 = new THREE.Group();
    addStraightFlight(flight1, {
      steps: s1,
      width,
      stepDepth: depth,
      riserHeight: riserH,
      mats,
      railingStyle: stair.railingStyle,
      railSides: ['left', 'right'],
      solidRisers: true,
    });
    flight1.position.set(f1X + offsetX, 0, maxRun - run1 + offsetZ);
    root.add(flight1);

    const landingThick = 0.14;
    const landing = new THREE.Mesh(new THREE.BoxGeometry(totalW + 0.06, landingThick, L), mats.tread);
    landing.position.set(offsetX, midY - landingThick / 2, maxRun + L / 2 + offsetZ);
    root.add(landing);

    const colH = Math.max(0.2, midY - landingThick);
    for (const px of [-totalW / 2 + 0.08, totalW / 2 - 0.08]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.1, colH, 0.1), mats.accent);
      col.position.set(px + offsetX, colH / 2, maxRun + L - 0.08 + offsetZ);
      root.add(col);
    }

    if (stair.railingStyle !== 'none') {
      addHorizontalRailingSegment(
        root,
        -totalW / 2 + offsetX + 0.03,
        maxRun + L + offsetZ - 0.03,
        totalW / 2 + offsetX - 0.03,
        maxRun + L + offsetZ - 0.03,
        midY,
        mats,
        stair.railingStyle
      );
    }

    const flight2 = new THREE.Group();
    addStraightFlight(flight2, {
      steps: s2,
      width,
      stepDepth: depth,
      riserHeight: riserH,
      mats,
      railingStyle: stair.railingStyle,
      railSides: ['left', 'right'],
      solidRisers: true,
    });
    flight2.rotation.y = Math.PI;
    flight2.position.set(f2X + offsetX, midY, maxRun + offsetZ);
    root.add(flight2);

    const topCollar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.08, 0.22), mats.tread);
    topCollar.position.set(f2X + offsetX, stair.totalHeight - 0.04, maxRun - run2 - 0.09 + offsetZ);
    root.add(topCollar);
  } else if (stair.type === 'spiral') {
    const innerR = Math.max(0.14, Math.min(0.42, stair.radius ?? 0.18));
    const outerR = innerR + width;
    const totalAngle = Math.PI * 1.9 * turnSign;
    const stepAngle = totalAngle / steps;

    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(innerR, innerR * 1.05, stair.totalHeight + 0.95, 24),
      mats.accent
    );
    col.position.y = (stair.totalHeight + 0.95) / 2;
    root.add(col);

    const baseFlange = new THREE.Mesh(
      new THREE.CylinderGeometry(innerR * 1.65, innerR * 1.75, 0.06, 24),
      mats.rail
    );
    baseFlange.position.y = 0.03;
    root.add(baseFlange);

    const railPts: THREE.Vector3[] = [];
    const wedgeShape = new THREE.Shape();
    const angSpan = Math.abs(stepAngle) * 1.18;
    wedgeShape.absarc(0, 0, outerR, -angSpan / 2, angSpan / 2, false);
    wedgeShape.absarc(0, 0, innerR * 0.92, angSpan / 2, -angSpan / 2, true);
    wedgeShape.closePath();
    const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, {
      depth: 0.052,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    wedgeGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < steps; i++) {
      const a = i * stepAngle;
      const yTop = (i + 1) * riserH;
      const tread = new THREE.Mesh(wedgeGeo, mats.tread);
      tread.position.y = yTop - 0.052;
      tread.rotation.y = a;
      root.add(tread);

      const postX = Math.cos(-a) * (outerR - 0.06);
      const postZ = Math.sin(-a) * (outerR - 0.06);
      railPts.push(new THREE.Vector3(postX, yTop + 0.94, postZ));

      if (stair.railingStyle !== 'none') {
        const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.94, 8), mats.accent);
        spindle.position.set(postX, yTop + 0.47, postZ);
        root.add(spindle);
      }
    }

    // Flush arrival bridge at top of spiral opening
    const topBridge = new THREE.Mesh(new THREE.BoxGeometry(width + 0.14, 0.09, 0.42), mats.tread);
    topBridge.position.set(0, stair.totalHeight - 0.045, outerR - 0.06);
    root.add(topBridge);

    if (stair.railingStyle !== 'none' && railPts.length > 2) {
      const handrail = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), steps * 3, 0.025, 10, false),
        mats.rail
      );
      root.add(handrail);
    }
  } else {
    // CURVED architectural staircase using exact centered offsets from layout
    const innerR = Math.max(0.7, stair.radius ?? 0.95);
    const outerR = innerR + width;
    const totalArc = Math.PI * 0.92 * turnSign;
    const dAng = totalArc / steps;
    const midR = (innerR + outerR) / 2;

    const innerRailPts: THREE.Vector3[] = [];
    const outerRailPts: THREE.Vector3[] = [];
    const outerStringPts: THREE.Vector3[] = [];
    const innerStringPts: THREE.Vector3[] = [];

    for (let i = 0; i < steps; i++) {
      const a = -totalArc / 2 + (i + 0.5) * dAng;
      const yTop = (i + 1) * riserH;
      const treadD = Math.max(0.24, Math.abs(dAng) * midR * 1.16);
      const tx = Math.cos(a) * midR + offsetX;
      const tz = Math.sin(a) * midR + offsetZ;

      const tread = new THREE.Mesh(new THREE.BoxGeometry(width, 0.056, treadD), mats.tread);
      tread.position.set(tx, yTop - 0.028, tz);
      tread.rotation.y = -a;
      root.add(tread);

      const inX = Math.cos(a) * (innerR + 0.04) + offsetX;
      const inZ = Math.sin(a) * (innerR + 0.04) + offsetZ;
      const outX = Math.cos(a) * (outerR - 0.04) + offsetX;
      const outZ = Math.sin(a) * (outerR - 0.04) + offsetZ;

      innerStringPts.push(new THREE.Vector3(inX, yTop - 0.14, inZ));
      outerStringPts.push(new THREE.Vector3(outX, yTop - 0.14, outZ));
      innerRailPts.push(new THREE.Vector3(inX, yTop + 0.94, inZ));
      outerRailPts.push(new THREE.Vector3(outX, yTop + 0.94, outZ));

      if (stair.railingStyle !== 'none' && i % 2 === 0) {
        for (const [px, pz] of [
          [inX, inZ],
          [outX, outZ],
        ]) {
          const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.94, 8), mats.accent);
          sp.position.set(px, yTop + 0.47, pz);
          root.add(sp);
        }
      }
    }

    if (innerStringPts.length > 2) {
      root.add(
        new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(innerStringPts), steps * 3, 0.055, 8, false),
          mats.accent
        )
      );
      root.add(
        new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outerStringPts), steps * 3, 0.055, 8, false),
          mats.accent
        )
      );
    }

    if (stair.railingStyle !== 'none' && outerRailPts.length > 2) {
      root.add(
        new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(innerRailPts), steps * 3, 0.024, 10, false),
          mats.rail
        )
      );
      root.add(
        new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outerRailPts), steps * 3, 0.024, 10, false),
          mats.rail
        )
      );
    }
  }

  root.position.set(stair.position.x, 0, stair.position.z);
  root.rotation.y = stair.rotationY;
  enableShadows(root, !preview);
  return root;
}
