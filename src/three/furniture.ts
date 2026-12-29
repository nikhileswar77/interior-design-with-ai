import * as THREE from 'three';
import type { SceneItem } from '../types/scene';
import { createArtworkTexture, createRugTexture } from './textures';
import { buildExtendedFurnitureGroup } from './furnitureExtended';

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
  opacity = 0.52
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
  roughness = 0.65,
  metalness = 0.04,
  extras?: Partial<THREE.MeshStandardMaterialParameters>
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extras });
}

export function buildFurnitureGroup(
  item: SceneItem,
  contactShadowTex: THREE.CanvasTexture
): THREE.Group {
  const root = new THREE.Group();
  root.userData.itemId = item.id;

  const primary = item.color;
  const secondary = item.secondaryColor ?? '#6F5844';

  const fabricMat = new THREE.MeshPhysicalMaterial({
    color: primary,
    roughness: 0.9,
    metalness: 0.0,
    sheen: 0.35,
    sheenRoughness: 0.82,
    sheenColor: new THREE.Color(primary).offsetHSL(0, -0.04, 0.08),
  });
  const pillowMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(primary).offsetHSL(0, -0.02, 0.04),
    roughness: 0.92,
    metalness: 0.0,
    sheen: 0.3,
    sheenRoughness: 0.85,
    sheenColor: new THREE.Color(primary).offsetHSL(0, -0.04, 0.1),
  });
  const accentPillowMat = new THREE.MeshPhysicalMaterial({
    color: '#6F7259',
    roughness: 0.92,
    metalness: 0.0,
    userData: { __isPrimary: false },
  });
  const woodMat = stdMat(secondary, 0.56, 0.04, { userData: { __isPrimary: false } });
  const darkMetalMat = stdMat('#2F2D29', 0.34, 0.86, { userData: { __isPrimary: false } });
  const bronzeMat = stdMat('#8E7454', 0.28, 0.92, { userData: { __isPrimary: false } });
  const stoneMat = stdMat(primary, 0.72, 0.05);

  switch (item.modelId) {
    case 'sofa_l_sectional': {
      // Plinth base (walnut/oak)
      const mainBase = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.14, 0.92), woodMat);
      mainBase.position.set(0, 0.07, -0.5);
      root.add(mainBase);
      const chaiseBase = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.14, 1.04), woodMat);
      chaiseBase.position.set(-0.94, 0.07, 0.48);
      root.add(chaiseBase);

      // Deep seat cushions
      for (let i = 0; i < 3; i++) {
        const seat = new THREE.Mesh(makeRoundedBox(0.92, 0.24, 0.84, 0.06), fabricMat);
        seat.position.set(-0.92 + i * 0.92, 0.26, -0.44);
        root.add(seat);
      }
      const chaiseSeat = new THREE.Mesh(makeRoundedBox(0.94, 0.24, 1.02, 0.06), fabricMat);
      chaiseSeat.position.set(-0.94, 0.26, 0.46);
      root.add(chaiseSeat);

      // Backrest & wide architectural arms
      const backrest = new THREE.Mesh(makeRoundedBox(2.9, 0.58, 0.22, 0.05), fabricMat);
      backrest.position.set(0, 0.44, -0.87);
      root.add(backrest);

      const leftArm = new THREE.Mesh(makeRoundedBox(0.22, 0.52, 1.9, 0.045), fabricMat);
      leftArm.position.set(-1.38, 0.4, 0.0);
      root.add(leftArm);

      const rightArm = new THREE.Mesh(makeRoundedBox(0.22, 0.48, 0.96, 0.045), fabricMat);
      rightArm.position.set(1.38, 0.38, -0.48);
      root.add(rightArm);

      // Back cushions + accent throws
      for (let i = 0; i < 3; i++) {
        const backC = new THREE.Mesh(makeRoundedBox(0.84, 0.38, 0.18, 0.06), pillowMat);
        backC.position.set(-0.88 + i * 0.88, 0.56, -0.68);
        backC.rotation.x = -0.14;
        root.add(backC);
      }
      const accent1 = new THREE.Mesh(makeRoundedBox(0.42, 0.36, 0.14, 0.05), accentPillowMat);
      accent1.position.set(-1.12, 0.53, -0.44);
      accent1.rotation.set(-0.18, 0.55, 0.05);
      root.add(accent1);

      const accent2 = new THREE.Mesh(makeRoundedBox(0.4, 0.34, 0.14, 0.05), accentPillowMat);
      accent2.position.set(1.1, 0.52, -0.48);
      accent2.rotation.set(-0.15, -0.45, -0.05);
      root.add(accent2);

      addContactShadow(root, 3.05, 2.05, contactShadowTex, 0.48);
      break;
    }

    case 'sofa_three_seat': {
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.11, 0.84), woodMat);
      base.position.set(0, 0.2, 0);
      root.add(base);
      const legOffsets = [
        [-1.02, -0.34],
        [1.02, -0.34],
        [-1.02, 0.34],
        [1.02, 0.34],
      ];
      for (const [lx, lz] of legOffsets) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.18, 12), woodMat);
        leg.position.set(lx, 0.09, lz);
        root.add(leg);
      }
      for (let i = 0; i < 3; i++) {
        const seat = new THREE.Mesh(makeRoundedBox(0.68, 0.2, 0.78, 0.05), fabricMat);
        seat.position.set(-0.68 + i * 0.68, 0.35, 0.04);
        root.add(seat);
        const back = new THREE.Mesh(makeRoundedBox(0.66, 0.38, 0.18, 0.055), pillowMat);
        back.position.set(-0.68 + i * 0.68, 0.61, -0.26);
        back.rotation.x = -0.15;
        root.add(back);
      }
      const backFrame = new THREE.Mesh(makeRoundedBox(2.28, 0.56, 0.16, 0.04), fabricMat);
      backFrame.position.set(0, 0.48, -0.38);
      root.add(backFrame);
      for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(makeRoundedBox(0.18, 0.42, 0.88, 0.04), fabricMat);
        arm.position.set(side * 1.07, 0.42, 0);
        root.add(arm);
      }
      addContactShadow(root, 2.4, 1.0, contactShadowTex, 0.45);
      break;
    }

    case 'armchair_boucle': {
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.35, 0.22, 24), fabricMat);
      seat.position.set(0, 0.35, 0.02);
      root.add(seat);
      // Curved wrap backrest
      const back = new THREE.Mesh(
        new THREE.CylinderGeometry(0.41, 0.39, 0.44, 24, 1, true, Math.PI * 0.7, Math.PI * 1.6),
        new THREE.MeshPhysicalMaterial({
          color: primary,
          roughness: 0.94,
          side: THREE.DoubleSide,
          sheen: 0.45,
        })
      );
      back.position.set(0, 0.56, -0.02);
      root.add(back);
      // Top rim torus
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.39, 0.065, 10, 28, Math.PI * 1.55),
        fabricMat
      );
      rim.rotation.set(Math.PI / 2, 0, Math.PI * 0.72);
      rim.position.set(0, 0.72, -0.02);
      root.add(rim);
      for (const [lx, lz] of [
        [-0.24, -0.22],
        [0.24, -0.22],
        [-0.24, 0.24],
        [0.24, 0.24],
      ]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.02, 0.26, 12), woodMat);
        leg.position.set(lx, 0.13, lz);
        root.add(leg);
      }
      addContactShadow(root, 0.95, 0.95, contactShadowTex, 0.42);
      break;
    }

    case 'dining_chair': {
      const seat = new THREE.Mesh(makeRoundedBox(0.48, 0.08, 0.46, 0.03), fabricMat);
      seat.position.set(0, 0.45, 0);
      root.add(seat);
      const back = new THREE.Mesh(makeRoundedBox(0.5, 0.26, 0.1, 0.04), fabricMat);
      back.position.set(0, 0.68, -0.2);
      back.rotation.x = -0.1;
      root.add(back);
      for (const [lx, lz] of [
        [-0.2, -0.18],
        [0.2, -0.18],
        [-0.2, 0.18],
        [0.2, 0.18],
      ]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.013, 0.45, 10), woodMat);
        leg.position.set(lx, 0.225, lz);
        root.add(leg);
      }
      // Side uprights
      for (const s of [-0.21, 0.21]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.25, 10), woodMat);
        post.position.set(s, 0.56, -0.19);
        root.add(post);
      }
      addContactShadow(root, 0.62, 0.62, contactShadowTex, 0.35);
      break;
    }

    case 'office_chair': {
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.42, 14), bronzeMat);
      hub.position.set(0, 0.24, 0);
      root.add(hub);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.028, 0.032), bronzeMat);
        arm.position.set(Math.cos(ang) * 0.15, 0.06, Math.sin(ang) * 0.15);
        arm.rotation.y = -ang;
        root.add(arm);
        const caster = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.022, 10), darkMetalMat);
        caster.rotation.x = Math.PI / 2;
        caster.position.set(Math.cos(ang) * 0.29, 0.026, Math.sin(ang) * 0.29);
        root.add(caster);
      }
      const seat = new THREE.Mesh(makeRoundedBox(0.54, 0.1, 0.5, 0.04), fabricMat);
      seat.position.set(0, 0.47, 0.02);
      root.add(seat);
      const back = new THREE.Mesh(makeRoundedBox(0.5, 0.46, 0.1, 0.04), fabricMat);
      back.position.set(0, 0.72, -0.2);
      back.rotation.x = -0.1;
      root.add(back);
      addContactShadow(root, 0.72, 0.72, contactShadowTex, 0.38);
      break;
    }

    case 'coffee_table_travertine': {
      const top = new THREE.Mesh(makeRoundedBox(1.36, 0.09, 0.82, 0.025), stoneMat);
      top.position.set(0, 0.315, 0);
      root.add(top);
      const plinth = new THREE.Mesh(makeRoundedBox(1.06, 0.27, 0.58, 0.02), stoneMat);
      plinth.position.set(0, 0.135, 0);
      root.add(plinth);
      // Decor art book stack + ceramic bowl
      const book1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.032, 0.22), stdMat('#EDE8DF', 0.85, 0));
      book1.position.set(-0.28, 0.376, 0.08);
      book1.rotation.y = 0.08;
      root.add(book1);
      const book2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.19), stdMat('#726A5E', 0.88, 0));
      book2.position.set(-0.28, 0.406, 0.08);
      book2.rotation.y = -0.05;
      root.add(book2);
      const bowl = new THREE.Mesh(
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0.0, 0),
            new THREE.Vector2(0.06, 0),
            new THREE.Vector2(0.11, 0.04),
            new THREE.Vector2(0.13, 0.085),
            new THREE.Vector2(0.115, 0.088),
          ],
          20
        ),
        stdMat('#C6BEB1', 0.58, 0.05)
      );
      bowl.position.set(0.32, 0.36, -0.06);
      root.add(bowl);
      addContactShadow(root, 1.48, 0.94, contactShadowTex, 0.52);
      break;
    }

    case 'side_table_plinth': {
      const body = new THREE.Mesh(makeRoundedBox(0.45, 0.52, 0.45, 0.018), stoneMat);
      body.position.set(0, 0.26, 0);
      root.add(body);
      const recess = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 0.38), stdMat('#4C4740', 0.82, 0.05));
      recess.position.set(0, 0.02, 0);
      root.add(recess);
      addContactShadow(root, 0.58, 0.58, contactShadowTex, 0.44);
      break;
    }

    case 'dining_table_oak': {
      const top = new THREE.Mesh(makeRoundedBox(2.35, 0.065, 1.0, 0.025), stoneMat);
      top.position.set(0, 0.728, 0);
      root.add(top);
      for (const sx of [-0.76, 0.76]) {
        const leg = new THREE.Mesh(makeRoundedBox(0.12, 0.7, 0.72, 0.02), stoneMat);
        leg.position.set(sx, 0.35, 0);
        root.add(leg);
      }
      const vase = new THREE.Mesh(
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0.0, 0),
            new THREE.Vector2(0.06, 0),
            new THREE.Vector2(0.09, 0.09),
            new THREE.Vector2(0.065, 0.2),
            new THREE.Vector2(0.038, 0.26),
          ],
          18
        ),
        stdMat('#DCD4C8', 0.65, 0.04)
      );
      vase.position.set(0, 0.76, 0);
      root.add(vase);
      addContactShadow(root, 2.45, 1.15, contactShadowTex, 0.45);
      break;
    }

    case 'writing_desk': {
      const topMat = stdMat(primary, 0.52, 0.06);
      const top = new THREE.Mesh(makeRoundedBox(1.65, 0.055, 0.76, 0.015), topMat);
      top.position.set(0, 0.725, 0);
      root.add(top);
      const apron = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.09, 0.66), topMat);
      apron.position.set(0, 0.655, 0);
      root.add(apron);
      for (const [lx, lz] of [
        [-0.73, -0.3],
        [0.73, -0.3],
        [-0.73, 0.3],
        [0.73, 0.3],
      ]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.019, 0.7, 12), topMat);
        leg.position.set(lx, 0.35, lz);
        root.add(leg);
      }
      const handle1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.014, 0.022), bronzeMat);
      handle1.position.set(-0.38, 0.655, 0.34);
      root.add(handle1);
      const handle2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.014, 0.022), bronzeMat);
      handle2.position.set(0.38, 0.655, 0.34);
      root.add(handle2);
      // Desk blotter & laptop hint
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.008, 0.38), stdMat('#49423B', 0.85, 0));
      pad.position.set(0, 0.757, 0.06);
      root.add(pad);
      addContactShadow(root, 1.75, 0.88, contactShadowTex, 0.4);
      break;
    }

    case 'bed_platform_king': {
      const frame = new THREE.Mesh(makeRoundedBox(2.12, 0.24, 2.22, 0.03), woodMat);
      frame.position.set(0, 0.14, 0);
      root.add(frame);
      const headboard = new THREE.Mesh(makeRoundedBox(2.26, 0.96, 0.14, 0.04), woodMat);
      headboard.position.set(0, 0.56, -1.08);
      root.add(headboard);
      const mattress = new THREE.Mesh(
        makeRoundedBox(1.94, 0.26, 2.02, 0.05),
        stdMat('#F4F1EC', 0.92, 0, { userData: { __isPrimary: false } })
      );
      mattress.position.set(0, 0.39, 0.02);
      root.add(mattress);
      const duvet = new THREE.Mesh(makeRoundedBox(1.98, 0.16, 1.48, 0.06), fabricMat);
      duvet.position.set(0, 0.49, 0.3);
      root.add(duvet);
      const throwBlanket = new THREE.Mesh(
        makeRoundedBox(2.0, 0.08, 0.52, 0.04),
        stdMat('#9C907F', 0.95, 0, { userData: { __isPrimary: false } })
      );
      throwBlanket.position.set(0, 0.55, 0.72);
      root.add(throwBlanket);
      for (const px of [-0.52, 0.52]) {
        const pillow = new THREE.Mesh(
          makeRoundedBox(0.76, 0.18, 0.42, 0.06),
          stdMat('#F7F5F0', 0.94, 0, { userData: { __isPrimary: false } })
        );
        pillow.position.set(px, 0.6, -0.72);
        pillow.rotation.x = 0.28;
        root.add(pillow);
      }
      addContactShadow(root, 2.35, 2.4, contactShadowTex, 0.48);
      break;
    }

    case 'wardrobe_tall': {
      const bodyMat = stdMat(primary, 0.58, 0.05);
      const carcass = new THREE.Mesh(new THREE.BoxGeometry(1.85, 2.34, 0.62), bodyMat);
      carcass.position.set(0, 1.17, 0);
      root.add(carcass);
      for (let i = 0; i < 4; i++) {
        const dx = -0.68 + i * 0.453;
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.43, 2.26, 0.03), bodyMat);
        door.position.set(dx, 1.17, 0.32);
        root.add(door);
        const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.44, 8), bronzeMat);
        pull.position.set(dx + (i % 2 === 0 ? 0.16 : -0.16), 1.12, 0.35);
        root.add(pull);
      }
      addContactShadow(root, 2.0, 0.78, contactShadowTex, 0.42);
      break;
    }

    case 'media_console_tv': {
      const consoleMat = stdMat(primary, 0.54, 0.05);
      const cabinet = new THREE.Mesh(makeRoundedBox(2.4, 0.46, 0.42, 0.018), consoleMat);
      cabinet.position.set(0, 0.35, 0);
      root.add(cabinet);
      for (const lx of [-1.05, 0, 1.05]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.3), darkMetalMat);
        leg.position.set(lx, 0.06, 0);
        root.add(leg);
      }
      // Subtle vertical slats across console front
      for (let s = -10; s <= 10; s++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.38, 0.02), consoleMat);
        slat.position.set(s * 0.108, 0.35, 0.215);
        root.add(slat);
      }
      // Minimalist 65" flat display above console
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.92, 0.04), darkMetalMat);
      bezel.position.set(0, 1.24, -0.06);
      root.add(bezel);
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(1.56, 0.86),
        new THREE.MeshPhysicalMaterial({
          color: '#19191B',
          roughness: 0.14,
          metalness: 0.25,
          clearcoat: 0.8,
        })
      );
      screen.position.set(0, 1.24, -0.038);
      root.add(screen);
      addContactShadow(root, 2.55, 0.62, contactShadowTex, 0.46);
      break;
    }

    case 'bookshelf_arch': {
      const shelfMat = stdMat(primary, 0.56, 0.05);
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 0.04), shelfMat);
      back.position.set(0, 1.1, -0.16);
      root.add(back);
      for (const sx of [-0.73, 0, 0.73]) {
        const upright = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.2, 0.36), shelfMat);
        upright.position.set(sx, 1.1, 0);
        root.add(upright);
      }
      const shelfHeights = [0.1, 0.56, 1.0, 1.44, 1.88, 2.18];
      for (const sy of shelfHeights) {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.036, 0.36), shelfMat);
        shelf.position.set(0, sy, 0);
        root.add(shelf);
      }
      // Curated ceramic objects & books
      const bookColors = ['#DFD8CD', '#5E5B53', '#8B7963', '#6E7259', '#C8BEB0'];
      for (let r = 1; r <= 3; r++) {
        const sy = shelfHeights[r] + 0.018;
        for (let b = 0; b < 4; b++) {
          const bh = 0.22 + ((b + r) % 3) * 0.04;
          const book = new THREE.Mesh(
            new THREE.BoxGeometry(0.045, bh, 0.21),
            stdMat(bookColors[(b + r) % bookColors.length], 0.88, 0)
          );
          book.position.set(-0.56 + b * 0.052 + (r % 2) * 0.72, sy + bh / 2, 0.02);
          root.add(book);
        }
        const urn = new THREE.Mesh(
          new THREE.CylinderGeometry(0.075, 0.055, 0.2, 16),
          stdMat(secondary, 0.7, 0.04)
        );
        urn.position.set(r % 2 === 0 ? -0.35 : 0.35, sy + 0.1, 0.02);
        root.add(urn);
      }
      addContactShadow(root, 1.65, 0.52, contactShadowTex, 0.4);
      break;
    }

    case 'kitchen_island': {
      const counter = new THREE.Mesh(makeRoundedBox(2.55, 0.9, 1.05, 0.03), stoneMat);
      counter.position.set(0, 0.45, 0);
      root.add(counter);
      const overhang = new THREE.Mesh(makeRoundedBox(2.6, 0.06, 1.12, 0.02), stoneMat);
      overhang.position.set(0, 0.9, 0.02);
      root.add(overhang);
      // Inset sink & bronze gooseneck faucet
      const sink = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.03, 0.42), stdMat('#45433E', 0.42, 0.65));
      sink.position.set(-0.25, 0.922, -0.05);
      root.add(sink);
      const faucetStem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.32, 12), bronzeMat);
      faucetStem.position.set(-0.25, 1.08, -0.22);
      root.add(faucetStem);
      const spout = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.014, 10, 18, Math.PI), bronzeMat);
      spout.rotation.y = Math.PI / 2;
      spout.position.set(-0.25, 1.24, -0.13);
      root.add(spout);
      addContactShadow(root, 2.7, 1.22, contactShadowTex, 0.48);
      break;
    }

    case 'kitchen_cabinet_run': {
      const cabMat = stdMat(primary, 0.55, 0.05);
      const stoneTopMat = stdMat(secondary, 0.68, 0.05);
      const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.88, 0.62), cabMat);
      base.position.set(0, 0.44, 0);
      root.add(base);
      const top = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.05, 0.65), stoneTopMat);
      top.position.set(0, 0.9, 0.015);
      root.add(top);
      const backsplash = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.72, 0.04), stoneTopMat);
      backsplash.position.set(0, 1.28, -0.29);
      root.add(backsplash);
      // Cooktop
      const cooktop = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 0.015, 0.48),
        stdMat('#22211E', 0.2, 0.4)
      );
      cooktop.position.set(0, 0.932, 0.02);
      root.add(cooktop);
      // Side upper cabinets + sculpted plaster hood
      for (const sx of [-1.2, 1.2]) {
        const upper = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.8, 0.4), cabMat);
        upper.position.set(sx, 2.0, -0.11);
        root.add(upper);
      }
      const hood = new THREE.Mesh(makeRoundedBox(1.0, 0.78, 0.46, 0.08), stoneTopMat);
      hood.position.set(0, 2.02, -0.08);
      root.add(hood);
      addContactShadow(root, 3.5, 0.82, contactShadowTex, 0.4);
      break;
    }

    case 'fridge_tall': {
      const fMat = stdMat(primary, 0.36, 0.42);
      const body = new THREE.Mesh(makeRoundedBox(0.92, 2.1, 0.72, 0.02), fMat);
      body.position.set(0, 1.05, 0);
      root.add(body);
      const seamV = new THREE.Mesh(new THREE.BoxGeometry(0.012, 1.4, 0.02), darkMetalMat);
      seamV.position.set(0, 1.38, 0.365);
      root.add(seamV);
      const seamH = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.012, 0.02), darkMetalMat);
      seamH.position.set(0, 0.68, 0.365);
      root.add(seamH);
      for (const hx of [-0.07, 0.07]) {
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.56, 8), bronzeMat);
        handle.position.set(hx, 1.25, 0.39);
        root.add(handle);
      }
      addContactShadow(root, 1.06, 0.86, contactShadowTex, 0.4);
      break;
    }

    case 'bathroom_vanity': {
      const vanityMat = stdMat(primary, 0.66, 0.06);
      const cabinet = new THREE.Mesh(makeRoundedBox(1.5, 0.48, 0.5, 0.02), woodMat);
      cabinet.position.set(0, 0.62, 0);
      root.add(cabinet);
      const counter = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.06, 0.52), vanityMat);
      counter.position.set(0, 0.89, 0);
      root.add(counter);
      const basin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.16, 0.13, 24),
        stdMat('#F2EFE9', 0.35, 0.05)
      );
      basin.position.set(0, 0.985, 0.02);
      root.add(basin);
      const mirror = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.025, 32),
        stdMat('#D6DADF', 0.08, 0.95)
      );
      mirror.rotation.x = Math.PI / 2;
      mirror.position.set(0, 1.48, -0.22);
      root.add(mirror);
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.018, 10, 32), bronzeMat);
      frame.position.set(0, 1.48, -0.215);
      root.add(frame);
      addContactShadow(root, 1.62, 0.65, contactShadowTex, 0.34);
      break;
    }

    case 'bathtub_freestanding': {
      const tubMat = stdMat(primary, 0.38, 0.04);
      const outer = new THREE.Mesh(makeRoundedBox(1.75, 0.6, 0.85, 0.24, 5), tubMat);
      outer.position.set(0, 0.3, 0);
      root.add(outer);
      const inner = new THREE.Mesh(
        makeRoundedBox(1.56, 0.12, 0.68, 0.2, 4),
        stdMat('#D8D4CD', 0.28, 0.06)
      );
      inner.position.set(0, 0.56, 0);
      root.add(inner);
      const filler = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.9, 12), bronzeMat);
      filler.position.set(0.95, 0.45, 0);
      root.add(filler);
      addContactShadow(root, 1.9, 1.0, contactShadowTex, 0.46);
      break;
    }

    case 'floor_lamp_arc': {
      const stemMat = stdMat(primary, 0.28, 0.9);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.06, 20), stdMat('#CFC5B6', 0.72, 0.04));
      base.position.set(0, 0.03, 0);
      root.add(base);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.06, 0),
        new THREE.Vector3(0, 1.25, 0),
        new THREE.Vector3(0.18, 1.65, 0.08),
        new THREE.Vector3(0.45, 1.62, 0.18),
      ]);
      const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.014, 10, false), stemMat);
      root.add(stem);
      const shade = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.21, 0.24, 24, 1, true),
        new THREE.MeshStandardMaterial({
          color: secondary,
          roughness: 0.9,
          side: THREE.DoubleSide,
          emissive: '#FFE8BF',
          emissiveIntensity: 0.42,
        })
      );
      shade.position.set(0.45, 1.48, 0.18);
      root.add(shade);
      addContactShadow(root, 0.56, 0.56, contactShadowTex, 0.4);
      break;
    }

    case 'pendant_alabaster': {
      const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 16), bronzeMat);
      canopy.position.set(0, 0.78, 0);
      root.add(canopy);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.56, 8), darkMetalMat);
      cord.position.set(0, 0.5, 0);
      root.add(cord);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
        new THREE.MeshStandardMaterial({
          color: primary,
          roughness: 0.42,
          side: THREE.DoubleSide,
          emissive: '#FFE2B3',
          emissiveIntensity: 0.55,
        })
      );
      dome.position.set(0, 0.12, 0);
      root.add(dome);
      break;
    }

    case 'table_lamp_ceramic': {
      const base = new THREE.Mesh(
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0, 0),
            new THREE.Vector2(0.09, 0),
            new THREE.Vector2(0.13, 0.12),
            new THREE.Vector2(0.09, 0.24),
            new THREE.Vector2(0.035, 0.28),
          ],
          20
        ),
        stdMat(primary, 0.74, 0.04)
      );
      root.add(base);
      const shade = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.16, 0.2, 24, 1, true),
        new THREE.MeshStandardMaterial({
          color: secondary,
          roughness: 0.9,
          side: THREE.DoubleSide,
          emissive: '#FFE6BE',
          emissiveIntensity: 0.35,
        })
      );
      shade.position.set(0, 0.38, 0);
      root.add(shade);
      break;
    }

    case 'plant_olive_tree': {
      const pot = new THREE.Mesh(
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0, 0),
            new THREE.Vector2(0.17, 0),
            new THREE.Vector2(0.23, 0.26),
            new THREE.Vector2(0.21, 0.42),
            new THREE.Vector2(0.18, 0.42),
          ],
          20
        ),
        stdMat(secondary, 0.84, 0.02)
      );
      root.add(pot);
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 16), stdMat('#483E33', 0.98, 0));
      soil.position.y = 0.39;
      root.add(soil);
      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.38, 0),
        new THREE.Vector3(0.03, 0.78, -0.02),
        new THREE.Vector3(-0.04, 1.15, 0.03),
      ]);
      const trunkMat = stdMat('#695542', 0.9, 0);
      root.add(new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 12, 0.028, 8, false), trunkMat));
      const leafShades = [
        stdMat(primary, 0.78, 0.0),
        stdMat(new THREE.Color(primary).offsetHSL(0.02, -0.05, 0.07).getStyle(), 0.75, 0.0),
        stdMat(new THREE.Color(primary).offsetHSL(-0.02, 0.04, -0.07).getStyle(), 0.82, 0.0),
      ];
      const clusters = [
        [0, 1.38, 0, 0.21, 0],
        [-0.2, 1.24, 0.11, 0.16, 1],
        [0.21, 1.31, -0.08, 0.17, 2],
        [0.08, 1.54, 0.09, 0.15, 1],
        [-0.14, 1.46, -0.12, 0.16, 2],
        [0.16, 1.15, 0.15, 0.13, 0],
        [-0.18, 1.14, -0.14, 0.13, 1],
        [0.02, 1.66, -0.04, 0.11, 0],
      ];
      for (const [cx, cy, cz, r, matIdx] of clusters) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), leafShades[matIdx]);
        puff.position.set(cx, cy, cz);
        puff.scale.set(1.18, 0.68, 1.0);
        puff.rotation.set(cx * 2, cy, cz * 2);
        root.add(puff);
      }
      addContactShadow(root, 0.76, 0.76, contactShadowTex, 0.44);
      break;
    }

    case 'rug_woven': {
      const rugTex = createRugTexture(primary, secondary);
      const rug = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, 0.022, 2.5),
        stdMat('#FFFFFF', 0.96, 0, { map: rugTex })
      );
      rug.position.y = 0.014;
      rug.receiveShadow = true;
      rug.castShadow = false;
      root.add(rug);
      return root;
    }

    case 'wall_art_linen': {
      const frameMat = stdMat(secondary, 0.48, 0.06);
      const backing = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.08, 0.05), frameMat);
      root.add(backing);
      const artTex = createArtworkTexture(primary);
      const canvasMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1.26, 0.96),
        stdMat('#FFFFFF', 0.88, 0, { map: artTex })
      );
      canvasMesh.position.z = 0.028;
      root.add(canvasMesh);
      break;
    }

    default: {
      const extended = buildExtendedFurnitureGroup(item, contactShadowTex);
      if (extended) return extended;
      break;
    }
  }

  setShadowFlags(root, true, true);
  return root;
}

export function disposeGroup(group: THREE.Object3D): void {
  const seenTex = new Set<THREE.Texture>();
  const maybeDispose = (tex: THREE.Texture | null | undefined, requireCloneFlag = false) => {
    if (!tex || seenTex.has(tex)) return;
    if (tex.userData?.__isCachedSingleton) return;
    if (requireCloneFlag && !tex.userData?.__isClonedTex) return;
    seenTex.add(tex);
    tex.dispose();
  };

  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshStandardMaterial;
        // Skip disposing the shared contact shadow canvas texture
        if (mesh.name !== '__contact_shadow') {
          if (std.map && std.map.image) maybeDispose(std.map, false);
          maybeDispose(std.normalMap, true);
          maybeDispose(std.roughnessMap, true);
          maybeDispose(std.aoMap, true);
          maybeDispose(std.bumpMap, true);
          maybeDispose(std.emissiveMap, true);
        }
        std.dispose();
      }
    }
  });
}
