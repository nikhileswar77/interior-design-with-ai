import * as THREE from 'three';
import type { MaterialSampleType, SceneItem } from '../types/scene';

function makeRoundedBox(
  w: number,
  h: number,
  d: number,
  radius = 0.04,
  smoothness = 3
): THREE.BufferGeometry {
  const r = Math.min(radius, w * 0.45, h * 0.45, d * 0.45);
  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -d / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + d - r);
  shape.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  shape.lineTo(x + r, y + d);
  shape.quadraticCurveTo(x, y + d, x, y + d - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.005, h - r * 0.5),
    bevelEnabled: true,
    bevelSegments: smoothness,
    steps: 1,
    bevelSize: r * 0.32,
    bevelThickness: r * 0.25,
  });
  geo.rotateX(Math.PI / 2);
  geo.center();
  return geo;
}

function addContactShadow(
  group: THREE.Group,
  width: number,
  depth: number,
  shadowTex: THREE.CanvasTexture,
  opacity = 0.5
) {
  const geo = new THREE.PlaneGeometry(width * 1.18, depth * 1.18);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const plane = new THREE.Mesh(geo, mat);
  plane.position.y = 0.008;
  plane.name = '__contact_shadow';
  plane.renderOrder = 1;
  group.add(plane);
}

function setShadowFlags(group: THREE.Group, cast = true, receive = true) {
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.name !== '__contact_shadow') {
      obj.castShadow = cast;
      obj.receiveShadow = receive;
    }
  });
}

function stdMat(
  color: string | number,
  roughness = 0.6,
  metalness = 0.04,
  extras?: Partial<THREE.MeshStandardMaterialParameters>
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extras });
}

function makeArchShape(width: number, height: number): THREE.Shape {
  const r = width / 2;
  const straightH = Math.max(0.1, height - r);
  const s = new THREE.Shape();
  s.moveTo(-r, 0);
  s.lineTo(r, 0);
  s.lineTo(r, straightH);
  s.absarc(0, straightH, r, 0, Math.PI, false);
  s.lineTo(-r, 0);
  return s;
}

/** Procedural canvas texture for marble, granite, tiles, wood, wallpaper, concrete, fabric */
export function createMaterialSampleTexture(
  sampleType: MaterialSampleType,
  primaryHex: string,
  secondaryHex?: string
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(primaryHex);
  const accent = new THREE.Color(
    secondaryHex ??
      base.clone().offsetHSL(0, -0.04, base.getHSL({ h: 0, s: 0, l: 0 }).l > 0.55 ? -0.18 : 0.16)
  );

  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, size, size);

  let seed = (primaryHex.charCodeAt(1) || 17) * 997 + sampleType.length * 131;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  if (sampleType === 'marble') {
    for (let v = 0; v < 14; v++) {
      ctx.beginPath();
      let x = rand() * size;
      let y = rand() * size;
      ctx.moveTo(x, y);
      for (let s = 0; s < 18; s++) {
        x += (rand() - 0.15) * 44;
        y += (rand() - 0.45) * 34;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${Math.round(accent.r * 255)},${Math.round(accent.g * 255)},${Math.round(accent.b * 255)},${(0.08 + rand() * 0.24).toFixed(3)})`;
      ctx.lineWidth = 0.8 + rand() * 4.5;
      ctx.stroke();
    }
  } else if (sampleType === 'granite') {
    for (let i = 0; i < 4200; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const r = 0.8 + rand() * 2.4;
      const t = rand();
      ctx.fillStyle =
        t < 0.35
          ? 'rgba(28,27,25,0.28)'
          : t < 0.7
            ? `rgba(${Math.round(accent.r * 255)},${Math.round(accent.g * 255)},${Math.round(accent.b * 255)},0.34)`
            : 'rgba(255,252,245,0.3)';
      ctx.fillRect(px, py, r, r);
    }
  } else if (sampleType === 'wood') {
    const planks = 6;
    const ph = size / planks;
    for (let p = 0; p < planks; p++) {
      const y0 = p * ph;
      const shade = (rand() - 0.5) * 0.08;
      const c = base.clone().offsetHSL(0, 0, shade);
      ctx.fillStyle = `#${c.getHexString()}`;
      ctx.fillRect(0, y0, size, ph);
      for (let g = 0; g < 22; g++) {
        const gy = y0 + (g / 22) * ph;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        for (let x = 0; x <= size; x += 32) {
          ctx.lineTo(x, gy + Math.sin(x * 0.02 + p * 3 + g) * 2.4);
        }
        ctx.strokeStyle = `rgba(${Math.round(accent.r * 255)},${Math.round(accent.g * 255)},${Math.round(accent.b * 255)},${(0.08 + rand() * 0.14).toFixed(3)})`;
        ctx.lineWidth = 1 + rand() * 1.4;
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(20,16,12,0.22)';
      ctx.fillRect(0, y0, size, 2);
    }
  } else if (sampleType === 'concrete') {
    for (let i = 0; i < 60; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const r = 24 + rand() * 90;
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      const dark = rand() > 0.45;
      grad.addColorStop(0, dark ? 'rgba(35,33,30,0.08)' : 'rgba(248,244,236,0.09)');
      grad.addColorStop(1, 'rgba(128,128,128,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(24,22,20,0.14)' : 'rgba(255,255,255,0.12)';
      ctx.fillRect(rand() * size, rand() * size, 1.8, 1.8);
    }
  } else if (sampleType === 'tiles') {
    ctx.fillStyle = '#CFC8BC';
    ctx.fillRect(0, 0, size, size);
    const cols = 4;
    const rows = 8;
    const tw = size / cols;
    const th = size / rows;
    for (let r = 0; r < rows; r++) {
      const shift = (r % 2) * (tw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const shade = (rand() - 0.5) * 0.08;
        const tc = base.clone().offsetHSL(0, (rand() - 0.5) * 0.05, shade);
        ctx.fillStyle = `#${tc.getHexString()}`;
        ctx.fillRect(c * tw + shift + 3, r * th + 3, tw - 6, th - 6);
        const sheen = ctx.createLinearGradient(
          c * tw + shift,
          r * th,
          c * tw + shift + tw,
          r * th + th
        );
        sheen.addColorStop(0, 'rgba(255,255,255,0.14)');
        sheen.addColorStop(1, 'rgba(0,0,0,0.06)');
        ctx.fillStyle = sheen;
        ctx.fillRect(c * tw + shift + 3, r * th + 3, tw - 6, th - 6);
      }
    }
  } else if (sampleType === 'wallpaper') {
    for (let x = 0; x < size; x += 64) {
      ctx.strokeStyle = `rgba(${Math.round(accent.r * 255)},${Math.round(accent.g * 255)},${Math.round(accent.b * 255)},0.25)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 32, 0);
      ctx.lineTo(x + 32, size);
      ctx.stroke();
      for (let y = 0; y < size; y += 64) {
        ctx.beginPath();
        ctx.arc(x + 32, y + 32, 24, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${Math.round(accent.r * 255)},${Math.round(accent.g * 255)},${Math.round(accent.b * 255)},0.32)`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  } else if (sampleType === 'fabric') {
    for (let y = 0; y < size; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(20,18,15,0.08)';
      ctx.fillRect(0, y, size, 3);
    }
    for (let x = 0; x < size; x += 6) {
      ctx.fillStyle = x % 12 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(20,18,15,0.07)';
      ctx.fillRect(x, 0, 3, size);
    }
  } else if (sampleType === 'ceramic') {
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(${Math.round(accent.r * 255)},${Math.round(accent.g * 255)},${Math.round(accent.b * 255)},0.18)`;
      ctx.fillRect(rand() * size, rand() * size, 1.5 + rand() * 1.5, 1.5 + rand() * 1.5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Builds a sculpted 3D architectural material sample block for the Materials & Textures category */
export function buildMaterialSampleGroup(
  sampleType: MaterialSampleType,
  primary: string,
  secondary?: string
): THREE.Group {
  const root = new THREE.Group();
  const basePlate = new THREE.Mesh(
    makeRoundedBox(0.92, 0.045, 0.92, 0.02),
    stdMat('#2C2A26', 0.55, 0.08)
  );
  basePlate.position.y = 0.0225;
  root.add(basePlate);

  if (sampleType === 'glass') {
    const pane = new THREE.Mesh(
      makeRoundedBox(0.76, 0.58, 0.055, 0.015),
      new THREE.MeshPhysicalMaterial({
        color: primary,
        roughness: 0.08,
        metalness: 0.05,
        transmission: 0.72,
        thickness: 0.14,
        ior: 1.52,
        transparent: true,
        opacity: 0.82,
      })
    );
    pane.position.set(0, 0.36, 0);
    pane.rotation.x = -0.14;
    root.add(pane);

    const frameMat = stdMat(secondary ?? '#2F2D29', 0.3, 0.85);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.045, 0.095), frameMat);
    bar.position.set(0, 0.068, 0);
    root.add(bar);
    setShadowFlags(root, true, true);
    return root;
  }

  const tex = createMaterialSampleTexture(sampleType, primary, secondary);
  if (sampleType === 'fabric') {
    // Draped rounded cushion swatch
    const mat = new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      map: tex,
      roughness: 0.92,
      metalness: 0,
      sheen: 0.65,
      sheenRoughness: 0.7,
    });
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.34, 0.08, -0.22),
      new THREE.Vector3(-0.18, 0.24, -0.05),
      new THREE.Vector3(0.0, 0.14, 0.12),
      new THREE.Vector3(0.22, 0.28, -0.04),
      new THREE.Vector3(0.36, 0.12, 0.22),
    ]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.16, 16, false), mat);
    tube.scale.set(1.0, 0.55, 1.35);
    tube.position.y = 0.08;
    root.add(tube);
    const swatch = new THREE.Mesh(makeRoundedBox(0.76, 0.12, 0.72, 0.04), mat);
    swatch.position.y = 0.1;
    root.add(swatch);
  } else if (sampleType === 'ceramic') {
    // Glazed ceramic slab + miniature lathe cup sample
    const mat = new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      map: tex,
      roughness: 0.28,
      clearcoat: 0.55,
      clearcoatRoughness: 0.18,
    });
    const slab = new THREE.Mesh(makeRoundedBox(0.76, 0.09, 0.76, 0.02), mat);
    slab.position.y = 0.09;
    root.add(slab);
    const profile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.14, 0.0),
      new THREE.Vector2(0.18, 0.14),
      new THREE.Vector2(0.15, 0.34),
      new THREE.Vector2(0.11, 0.4),
      new THREE.Vector2(0.12, 0.44),
    ];
    const vessel = new THREE.Mesh(new THREE.LatheGeometry(profile, 32), mat);
    vessel.position.set(0.0, 0.135, 0.0);
    root.add(vessel);
  } else {
    const rough =
      sampleType === 'marble'
        ? 0.2
        : sampleType === 'granite'
          ? 0.28
          : sampleType === 'tiles'
            ? 0.24
            : sampleType === 'wood'
              ? 0.54
              : 0.78;
    const clearcoat = sampleType === 'marble' || sampleType === 'tiles' ? 0.42 : 0;
    const mat = new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      map: tex,
      roughness: rough,
      metalness: 0.02,
      clearcoat,
    });
    // Stepped bevelled architectural slab + upright sample card
    const slab = new THREE.Mesh(makeRoundedBox(0.78, 0.11, 0.78, 0.02), mat);
    slab.position.y = 0.1;
    root.add(slab);

    const upright = new THREE.Mesh(makeRoundedBox(0.56, 0.46, 0.055, 0.015), mat);
    upright.position.set(0, 0.34, -0.14);
    upright.rotation.x = -0.22;
    root.add(upright);
  }

  setShadowFlags(root, true, true);
  return root;
}

export function buildExtendedFurnitureGroup(
  item: SceneItem,
  contactShadowTex: THREE.CanvasTexture
): THREE.Group | null {
  const root = new THREE.Group();
  root.userData.itemId = item.id;

  const primary = item.color;
  const secondary = item.secondaryColor ?? '#6F5844';

  const fabricMat = new THREE.MeshPhysicalMaterial({
    color: primary,
    roughness: 0.88,
    metalness: 0.0,
    sheen: 0.32,
    sheenRoughness: 0.82,
    sheenColor: new THREE.Color(primary).offsetHSL(0, -0.04, 0.08),
  });
  const woodMat = stdMat(secondary, 0.54, 0.04, { userData: { __isPrimary: false } });
  const darkMetalMat = stdMat('#2D2C29', 0.32, 0.86, { userData: { __isPrimary: false } });
  const bronzeMat = stdMat('#9A7E5A', 0.26, 0.92, { userData: { __isPrimary: false } });
  const ceramicMat = new THREE.MeshPhysicalMaterial({
    color: primary,
    roughness: 0.24,
    metalness: 0.02,
    clearcoat: 0.55,
    clearcoatRoughness: 0.16,
  });
  const mirrorMat = stdMat('#DCE2E6', 0.04, 0.98);

  switch (item.modelId) {
    case 'recliner_lounge': {
      // Sculpted mid-century lounge recliner + angled ottoman
      const baseStar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.04, 5), darkMetalMat);
      baseStar.position.set(0, 0.02, -0.06);
      root.add(baseStar);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.26, 16), bronzeMat);
      stem.position.set(0, 0.16, -0.06);
      root.add(stem);

      // Bentwood outer shell
      const shellSeat = new THREE.Mesh(makeRoundedBox(0.76, 0.09, 0.68, 0.04), woodMat);
      shellSeat.position.set(0, 0.31, -0.02);
      shellSeat.rotation.x = -0.18;
      root.add(shellSeat);
      const shellBack = new THREE.Mesh(makeRoundedBox(0.74, 0.68, 0.08, 0.04), woodMat);
      shellBack.position.set(0, 0.66, -0.34);
      shellBack.rotation.x = -0.34;
      root.add(shellBack);

      // Tufted leather/linen cushions
      const seat = new THREE.Mesh(makeRoundedBox(0.68, 0.13, 0.6, 0.05), fabricMat);
      seat.position.set(0, 0.39, 0.0);
      seat.rotation.x = -0.16;
      root.add(seat);
      const back = new THREE.Mesh(makeRoundedBox(0.66, 0.56, 0.13, 0.05), fabricMat);
      back.position.set(0, 0.68, -0.26);
      back.rotation.x = -0.34;
      root.add(back);
      const headrest = new THREE.Mesh(makeRoundedBox(0.54, 0.18, 0.12, 0.05), fabricMat);
      headrest.position.set(0, 0.96, -0.36);
      headrest.rotation.x = -0.2;
      root.add(headrest);

      // Armrests
      for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(makeRoundedBox(0.11, 0.09, 0.52, 0.03), fabricMat);
        arm.position.set(side * 0.38, 0.54, -0.06);
        arm.rotation.x = -0.12;
        root.add(arm);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.08), darkMetalMat);
        post.position.set(side * 0.38, 0.41, -0.08);
        root.add(post);
      }

      // Matching ottoman
      const ottoStem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.22, 14), bronzeMat);
      ottoStem.position.set(0, 0.14, 0.58);
      root.add(ottoStem);
      const ottoBase = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.03, 4), darkMetalMat);
      ottoBase.position.set(0, 0.015, 0.58);
      root.add(ottoBase);
      const ottoShell = new THREE.Mesh(makeRoundedBox(0.56, 0.06, 0.42, 0.03), woodMat);
      ottoShell.position.set(0, 0.26, 0.58);
      root.add(ottoShell);
      const ottoCushion = new THREE.Mesh(makeRoundedBox(0.54, 0.11, 0.4, 0.04), fabricMat);
      ottoCushion.position.set(0, 0.33, 0.58);
      root.add(ottoCushion);

      addContactShadow(root, 0.9, 1.15, contactShadowTex, 0.48);
      break;
    }

    case 'bar_stool_leather': {
      // Slender tapered dark metal frame + saddle leather seat
      const legOffsets: [number, number][] = [
        [-0.17, -0.17],
        [0.17, -0.17],
        [-0.19, 0.19],
        [0.19, 0.19],
      ];
      for (const [lx, lz] of legOffsets) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.011, 0.68, 12), darkMetalMat);
        leg.position.set(lx * 0.9, 0.34, lz * 0.9);
        leg.rotation.z = lx > 0 ? 0.06 : -0.06;
        leg.rotation.x = lz > 0 ? -0.06 : 0.06;
        root.add(leg);
      }
      // Footrest ring
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.009, 10, 28), bronzeMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.24;
      root.add(ring);

      const seatMat = new THREE.MeshPhysicalMaterial({
        color: primary,
        roughness: 0.46,
        metalness: 0.02,
        clearcoat: 0.2,
      });
      const seat = new THREE.Mesh(makeRoundedBox(0.4, 0.075, 0.38, 0.03), seatMat);
      seat.position.y = 0.69;
      root.add(seat);

      const lowBack = new THREE.Mesh(makeRoundedBox(0.38, 0.18, 0.065, 0.028), seatMat);
      lowBack.position.set(0, 0.84, -0.16);
      lowBack.rotation.x = -0.14;
      root.add(lowBack);
      for (const sx of [-0.12, 0.12]) {
        const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.18, 10), darkMetalMat);
        spine.position.set(sx, 0.76, -0.155);
        root.add(spine);
      }
      addContactShadow(root, 0.46, 0.46, contactShadowTex, 0.4);
      break;
    }

    case 'dressing_table_mirror': {
      const topMat = stdMat(primary, 0.36, 0.03);
      // Two fluted pedestals + central drawer apron
      for (const sx of [-0.46, 0.46]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.022, 0.72, 16), woodMat);
        leg.position.set(sx, 0.36, -0.16);
        root.add(leg);
        const legF = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.022, 0.72, 16), woodMat);
        legF.position.set(sx, 0.36, 0.16);
        root.add(legF);
      }
      const apron = new THREE.Mesh(makeRoundedBox(1.18, 0.13, 0.46, 0.016), woodMat);
      apron.position.set(0, 0.67, 0);
      root.add(apron);
      // Brass drawer pulls
      for (const px of [-0.28, 0.28]) {
        const pull = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.016, 0.024), bronzeMat);
        pull.position.set(px, 0.67, 0.24);
        root.add(pull);
      }
      const top = new THREE.Mesh(makeRoundedBox(1.22, 0.036, 0.5, 0.012), topMat);
      top.position.set(0, 0.75, 0);
      root.add(top);

      // Arched brass-framed tabletop vanity mirror
      const archGeo = new THREE.ExtrudeGeometry(makeArchShape(0.56, 0.7), {
        depth: 0.025,
        bevelEnabled: true,
        bevelSize: 0.012,
        bevelThickness: 0.012,
      });
      const mFrame = new THREE.Mesh(archGeo, bronzeMat);
      mFrame.position.set(0, 0.77, -0.18);
      root.add(mFrame);

      const glassGeo = new THREE.ShapeGeometry(makeArchShape(0.51, 0.65));
      const mGlass = new THREE.Mesh(glassGeo, mirrorMat);
      mGlass.position.set(0, 0.79, -0.14);
      root.add(mGlass);

      // Accompanying upholstered vanity stool tucked slightly forward
      const stoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.08, 24), stdMat('#EAE4D9', 0.88, 0));
      stoolSeat.position.set(0, 0.44, 0.26);
      root.add(stoolSeat);
      const stoolBase = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.38, 20), bronzeMat);
      stoolBase.position.set(0, 0.21, 0.26);
      root.add(stoolBase);

      addContactShadow(root, 1.3, 0.75, contactShadowTex, 0.48);
      break;
    }

    case 'floor_mirror_arch': {
      // Lean-style full-length arched floor mirror with chamfered bronze/wood frame
      const frameColor = stdMat(primary, 0.3, 0.72);
      const archGeo = new THREE.ExtrudeGeometry(makeArchShape(0.76, 1.88), {
        depth: 0.04,
        bevelEnabled: true,
        bevelSize: 0.016,
        bevelThickness: 0.012,
      });
      const mirrorFrame = new THREE.Mesh(archGeo, frameColor);
      mirrorFrame.position.set(0, 0.0, -0.04);
      mirrorFrame.rotation.x = -0.08;
      root.add(mirrorFrame);

      const mirrorFace = new THREE.Mesh(new THREE.ShapeGeometry(makeArchShape(0.68, 1.8)), mirrorMat);
      mirrorFace.position.set(0, 0.03, 0.016);
      mirrorFace.rotation.x = -0.08;
      root.add(mirrorFace);

      // Rear stabilizing foot
      const backLeg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.28), darkMetalMat);
      backLeg.position.set(0, 0.02, -0.18);
      root.add(backLeg);
      addContactShadow(root, 0.85, 0.45, contactShadowTex, 0.42);
      break;
    }

    case 'oven_built_in': {
      // Architectural tall appliance tower with built-in oven & warming drawer
      const cabinet = new THREE.Mesh(makeRoundedBox(0.72, 2.08, 0.62, 0.014), woodMat);
      cabinet.position.y = 1.04;
      root.add(cabinet);

      const steelMat = stdMat(primary, 0.24, 0.86);
      const glassDoor = new THREE.MeshPhysicalMaterial({
        color: '#191918',
        roughness: 0.08,
        metalness: 0.2,
        clearcoat: 0.9,
      });

      // Lower oven door
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.58, 0.04), glassDoor);
      door.position.set(0, 0.98, 0.31);
      root.add(door);
      const trimTop = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.11, 0.035), steelMat);
      trimTop.position.set(0, 1.32, 0.31);
      root.add(trimTop);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.52, 12), bronzeMat);
      handle.rotation.z = Math.PI / 2;
      handle.position.set(0, 1.2, 0.355);
      root.add(handle);

      // Upper speed oven / microwave
      const upperDoor = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.36, 0.04), glassDoor);
      upperDoor.position.set(0, 1.59, 0.31);
      root.add(upperDoor);
      const handleU = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.52, 12), bronzeMat);
      handleU.rotation.z = Math.PI / 2;
      handleU.position.set(0, 1.72, 0.35);
      root.add(handleU);

      // Subtle glowing control knobs
      for (const kx of [-0.2, 0.2]) {
        const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.025, 16), bronzeMat);
        knob.rotation.x = Math.PI / 2;
        knob.position.set(kx, 1.32, 0.34);
        root.add(knob);
      }

      addContactShadow(root, 0.82, 0.72, contactShadowTex, 0.52);
      break;
    }

    case 'toilet_minimal': {
      // Sculptural skirted modern toilet with concealed cistern look
      const bowl = new THREE.Mesh(makeRoundedBox(0.38, 0.41, 0.56, 0.08), ceramicMat);
      bowl.position.set(0, 0.205, 0.07);
      root.add(bowl);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.17, 0.035, 24), ceramicMat);
      rim.scale.set(0.95, 1, 1.25);
      rim.position.set(0, 0.415, 0.14);
      root.add(rim);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.178, 0.178, 0.022, 24), stdMat(primary, 0.22, 0.04));
      lid.scale.set(0.94, 1, 1.22);
      lid.position.set(0, 0.44, 0.13);
      root.add(lid);

      const tank = new THREE.Mesh(makeRoundedBox(0.38, 0.76, 0.2, 0.03), ceramicMat);
      tank.position.set(0, 0.38, -0.22);
      root.add(tank);
      const flushPlate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.012), bronzeMat);
      flushPlate.position.set(0, 0.78, -0.115);
      root.add(flushPlate);

      addContactShadow(root, 0.48, 0.72, contactShadowTex, 0.42);
      break;
    }

    case 'shower_enclosure': {
      // Frameless fluted glass walk-in shower with stone curb, rainfall head & bronze mixer
      const stoneMat = stdMat(secondary, 0.7, 0.04);
      const tray = new THREE.Mesh(makeRoundedBox(1.22, 0.06, 1.05, 0.015), stoneMat);
      tray.position.y = 0.03;
      root.add(tray);

      const drain = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.008, 0.06), darkMetalMat);
      drain.position.set(0, 0.062, -0.34);
      root.add(drain);

      const glassMat = new THREE.MeshPhysicalMaterial({
        color: '#E9F0F0',
        roughness: 0.08,
        metalness: 0.05,
        transmission: 0.78,
        thickness: 0.04,
        ior: 1.5,
        transparent: true,
        opacity: 0.48,
      });
      const panelFront = new THREE.Mesh(new THREE.BoxGeometry(0.76, 2.08, 0.022), glassMat);
      panelFront.position.set(-0.22, 1.08, 0.51);
      root.add(panelFront);

      const frameMat = stdMat(primary, 0.28, 0.88);
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.1, 0.036), frameMat);
      postL.position.set(-0.6, 1.08, 0.51);
      root.add(postL);
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.79, 0.03, 0.034), frameMat);
      topRail.position.set(-0.22, 2.12, 0.51);
      root.add(topRail);
      const stabilizer = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.0, 10), frameMat);
      stabilizer.rotation.x = Math.PI / 2;
      stabilizer.position.set(0.16, 2.12, 0.01);
      root.add(stabilizer);

      // Rainfall shower column + wide disc head
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.15, 12), bronzeMat);
      pipe.position.set(0, 1.55, -0.45);
      root.add(pipe);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.024, 0.34), bronzeMat);
      arm.position.set(0, 2.12, -0.29);
      root.add(arm);
      const rainHead = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.02, 28), bronzeMat);
      rainHead.position.set(0, 2.08, -0.14);
      root.add(rainHead);
      const mixer = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.04), bronzeMat);
      mixer.position.set(0, 1.08, -0.45);
      root.add(mixer);

      addContactShadow(root, 1.32, 1.15, contactShadowTex, 0.36);
      break;
    }

    case 'outdoor_lounger': {
      // Teak slatted poolside sun lounger with adjustable linen mattress & bolster
      for (const sx of [-0.34, 0.34]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 1.98), woodMat);
        rail.position.set(sx, 0.28, 0);
        root.add(rail);
        for (const sz of [-0.82, 0.82]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.06), woodMat);
          leg.position.set(sx, 0.14, sz);
          root.add(leg);
        }
      }
      for (let z = -0.9; z <= 0.9; z += 0.14) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.025, 0.09), woodMat);
        slat.position.set(0, 0.285, z);
        root.add(slat);
      }
      const mattFlat = new THREE.Mesh(makeRoundedBox(0.68, 0.1, 1.24, 0.03), fabricMat);
      mattFlat.position.set(0, 0.36, 0.34);
      root.add(mattFlat);

      const mattBack = new THREE.Mesh(makeRoundedBox(0.68, 0.1, 0.68, 0.03), fabricMat);
      mattBack.position.set(0, 0.52, -0.56);
      mattBack.rotation.x = 0.5;
      root.add(mattBack);

      const bolster = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.56, 18), stdMat('#6F7359', 0.9, 0));
      bolster.rotation.z = Math.PI / 2;
      bolster.position.set(0, 0.69, -0.73);
      root.add(bolster);

      addContactShadow(root, 0.88, 2.08, contactShadowTex, 0.48);
      break;
    }

    case 'outdoor_planter_tall': {
      // Ribbed architectural stone planter with sculpted agave / rosemary foliage
      const potMat = stdMat(secondary, 0.78, 0.03);
      const profile = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.18, 0.0),
        new THREE.Vector2(0.24, 0.56),
        new THREE.Vector2(0.26, 0.72),
        new THREE.Vector2(0.23, 0.76),
      ];
      const pot = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), potMat);
      root.add(pot);
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 20), stdMat('#3A3129', 0.95, 0));
      soil.position.y = 0.71;
      root.add(soil);

      const leafMat = stdMat(primary, 0.62, 0.0);
      const leafMatLight = stdMat(new THREE.Color(primary).offsetHSL(0.01, -0.04, 0.07).getStyle(), 0.6, 0);
      for (let i = 0; i < 14; i++) {
        const angle = (i / 14) * Math.PI * 2;
        const tilt = 0.35 + (i % 3) * 0.24;
        const h = 0.44 + (i % 2) * 0.16;
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.055, h, 5), i % 2 === 0 ? leafMat : leafMatLight);
        blade.position.set(Math.cos(angle) * 0.07, 0.72 + h * 0.34, Math.sin(angle) * 0.07);
        blade.rotation.set(Math.sin(angle) * tilt, -angle, -Math.cos(angle) * tilt);
        root.add(blade);
      }
      addContactShadow(root, 0.66, 0.66, contactShadowTex, 0.45);
      break;
    }

    case 'chandelier_linear': {
      // Modern suspended linear brass bar chandelier with frosted alabaster globes
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.04, 0.09), bronzeMat);
      canopy.position.set(0, 0.72, 0);
      root.add(canopy);
      for (const rx of [-0.28, 0.28]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.56, 12), bronzeMat);
        rod.position.set(rx, 0.44, 0);
        root.add(rod);
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.48, 16), stdMat(secondary, 0.26, 0.92));
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 0.16, 0);
      root.add(bar);

      const globeMat = new THREE.MeshStandardMaterial({
        color: primary,
        emissive: '#FFE8C2',
        emissiveIntensity: 0.75,
        roughness: 0.32,
      });
      const globePositions: [number, number, number][] = [
        [-0.58, 0.23, 0.07],
        [-0.29, 0.09, -0.07],
        [0.0, 0.24, 0.08],
        [0.29, 0.09, -0.06],
        [0.58, 0.22, 0.07],
      ];
      for (const [gx, gy, gz] of globePositions) {
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 8), bronzeMat);
        arm.rotation.x = Math.PI / 2;
        arm.position.set(gx, 0.16, gz * 0.5);
        root.add(arm);
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.095, 22, 16), globeMat);
        globe.position.set(gx, gy, gz);
        root.add(globe);
      }
      break;
    }

    case 'wall_sconce_brass': {
      // Architectural fluted brass backplate with warm alabaster cylinder diffuser
      const backplate = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.025, 20), stdMat(secondary, 0.26, 0.92));
      backplate.rotation.x = Math.PI / 2;
      backplate.position.set(0, 0, 0.015);
      root.add(backplate);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.07, 16), stdMat(secondary, 0.26, 0.92));
      collar.position.set(0, 0, 0.08);
      root.add(collar);
      const diffuserMat = new THREE.MeshStandardMaterial({
        color: primary,
        emissive: '#FFE4B8',
        emissiveIntensity: 0.72,
        roughness: 0.36,
      });
      const topTube = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.22, 20), diffuserMat);
      topTube.position.set(0, 0.145, 0.08);
      root.add(topTube);
      const botTube = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.22, 20), diffuserMat);
      botTube.position.set(0, -0.145, 0.08);
      root.add(botTube);
      break;
    }

    case 'fiddle_leaf_fig': {
      // Sculptural ribbed ceramic pot + organic branching trunk + glossy broad fiddle leaves
      const potProfile = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.16, 0.0),
        new THREE.Vector2(0.24, 0.14),
        new THREE.Vector2(0.25, 0.34),
        new THREE.Vector2(0.21, 0.42),
      ];
      const pot = new THREE.Mesh(new THREE.LatheGeometry(potProfile, 26), stdMat(secondary, 0.65, 0.04));
      root.add(pot);
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 18), stdMat('#3B3128', 0.96, 0));
      soil.position.y = 0.38;
      root.add(soil);

      const trunkMat = stdMat('#5B4A38', 0.82, 0.0);
      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.38, 0),
        new THREE.Vector3(0.04, 0.82, -0.02),
        new THREE.Vector3(-0.02, 1.32, 0.04),
        new THREE.Vector3(0.03, 1.62, 0.0),
      ]);
      const trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 18, 0.024, 10, false), trunkMat);
      root.add(trunk);

      const leafMat = new THREE.MeshPhysicalMaterial({
        color: primary,
        roughness: 0.4,
        metalness: 0.0,
        clearcoat: 0.25,
      });
      const leafMatDark = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(primary).offsetHSL(0.01, 0.03, -0.06).getStyle(),
        roughness: 0.44,
        clearcoat: 0.2,
      });
      const leafGeo = new THREE.SphereGeometry(0.16, 12, 10);
      leafGeo.scale(0.85, 0.14, 1.25);

      const leafNodes: [number, number, number, number, number][] = [
        [0.14, 1.04, 0.08, 0.4, 0.6],
        [-0.16, 1.12, -0.04, 2.2, 0.45],
        [0.06, 1.24, -0.18, 3.6, 0.4],
        [-0.12, 1.32, 0.16, 5.2, 0.42],
        [0.2, 1.38, 0.02, 1.1, 0.38],
        [-0.18, 1.48, -0.12, 2.9, 0.34],
        [0.11, 1.56, 0.15, 0.25, 0.32],
        [-0.08, 1.64, -0.14, 4.1, 0.28],
        [0.16, 1.68, -0.04, 1.7, 0.24],
        [-0.02, 1.78, 0.04, 5.6, 0.14],
      ];
      leafNodes.forEach(([x, y, z, yaw, pitch], idx) => {
        const leaf = new THREE.Mesh(leafGeo, idx % 2 === 0 ? leafMat : leafMatDark);
        leaf.position.set(x, y, z);
        leaf.rotation.set(pitch, yaw, (idx % 3 - 1) * 0.14);
        root.add(leaf);
      });
      addContactShadow(root, 0.72, 0.72, contactShadowTex, 0.44);
      break;
    }

    case 'curtain_linen_pair': {
      // Floor-to-ceiling sheer linen drapes on a brushed bronze track rod
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.52, 14), bronzeMat);
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, 2.42, 0.06);
      root.add(rod);
      for (const fx of [-1.26, 1.26]) {
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), bronzeMat);
        finial.position.set(fx, 2.42, 0.06);
        root.add(finial);
      }

      const drapeMat = new THREE.MeshPhysicalMaterial({
        color: primary,
        roughness: 0.94,
        metalness: 0.0,
        sheen: 0.55,
        side: THREE.DoubleSide,
      });

      // Soft sinusoidal pleated curtain panels (left and right)
      for (const side of [-1, 1]) {
        const pleats = 8;
        const panelW = 0.68;
        const startX = side < 0 ? -1.16 : 0.48;
        for (let i = 0; i < pleats; i++) {
          const t = i / pleats;
          const x = startX + t * panelW;
          const z = 0.06 + (i % 2 === 0 ? 0.045 : -0.025);
          const fold = new THREE.Mesh(
            new THREE.CylinderGeometry(0.048, 0.064, 2.4, 10, 1, false),
            drapeMat
          );
          fold.position.set(x, 1.2, z);
          fold.scale.set(1.0, 1.0, 1.25);
          root.add(fold);
        }
      }
      addContactShadow(root, 2.4, 0.3, contactShadowTex, 0.25);
      break;
    }

    case 'sculpture_ceramic_vase': {
      // Paired sculptural stoneware amphora + organic ceramic arch sculpture on plinth
      const plinth = new THREE.Mesh(makeRoundedBox(0.46, 0.04, 0.26, 0.01), stdMat('#CFC7BA', 0.65, 0.02));
      plinth.position.y = 0.02;
      root.add(plinth);

      const profile = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.08, 0.0),
        new THREE.Vector2(0.135, 0.14),
        new THREE.Vector2(0.125, 0.26),
        new THREE.Vector2(0.058, 0.36),
        new THREE.Vector2(0.068, 0.42),
        new THREE.Vector2(0.052, 0.43),
      ];
      const vase = new THREE.Mesh(new THREE.LatheGeometry(profile, 32), ceramicMat);
      vase.position.set(-0.09, 0.04, 0);
      root.add(vase);

      const archRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.095, 0.028, 16, 36, Math.PI * 1.15),
        stdMat(secondary, 0.72, 0.04)
      );
      archRing.position.set(0.12, 0.11, 0.02);
      archRing.rotation.z = -0.22;
      root.add(archRing);

      // Dried architectural stem branches
      const stemMat = stdMat('#5A4C3C', 0.85, 0);
      for (const [dx, dz, rz] of [
        [-0.02, 0.01, 0.14],
        [0.02, -0.02, -0.18],
      ]) {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.42, 6), stemMat);
        stem.position.set(-0.09 + dx, 0.56, dz);
        stem.rotation.z = rz;
        root.add(stem);
      }
      addContactShadow(root, 0.52, 0.34, contactShadowTex, 0.38);
      break;
    }

    case 'fluted_wall_panel': {
      // Floor-to-ceiling vertical timber acoustic slat wall panel
      const backer = new THREE.Mesh(new THREE.BoxGeometry(1.22, 2.55, 0.025), stdMat(secondary, 0.88, 0.0));
      backer.position.set(0, 1.275, -0.012);
      root.add(backer);
      const slatMat = stdMat(primary, 0.52, 0.04);
      const count = 18;
      const spacing = 1.18 / count;
      for (let i = 0; i < count; i++) {
        const sx = -0.59 + spacing * (i + 0.5);
        const slat = new THREE.Mesh(new THREE.BoxGeometry(spacing * 0.62, 2.55, 0.032), slatMat);
        slat.position.set(sx, 1.275, 0.015);
        root.add(slat);
      }
      break;
    }

    case 'arch_column_plinth': {
      // Classical minimalist travertine/plaster architectural column with square base & capital
      const colMat = stdMat(primary, 0.68, 0.03);
      const trimMat = stdMat(secondary, 0.62, 0.04);
      const base = new THREE.Mesh(makeRoundedBox(0.46, 0.14, 0.46, 0.012), trimMat);
      base.position.y = 0.07;
      root.add(base);
      const torusBase = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.07, 24), colMat);
      torusBase.position.y = 0.175;
      root.add(torusBase);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.175, 2.22, 24), colMat);
      shaft.position.y = 1.32;
      root.add(shaft);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.08, 24), trimMat);
      neck.position.y = 2.47;
      root.add(neck);
      const cap = new THREE.Mesh(makeRoundedBox(0.46, 0.12, 0.46, 0.012), trimMat);
      cap.position.y = 2.56;
      root.add(cap);
      addContactShadow(root, 0.62, 0.62, contactShadowTex, 0.46);
      break;
    }

    default:
      return null;
  }

  setShadowFlags(root, true, true);
  return root;
}
