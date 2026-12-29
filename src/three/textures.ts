import * as THREE from 'three';
import type { CeilingFinishId, FlooringMaterialId, WallSurfaceType } from '../types/scene';

export interface ProceduralTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Converts a grayscale height/bump canvas into a seamless tangent-space
 * OpenGL normal map (RGB = +X right, +Y up, +Z out) via 3x3 Sobel filter.
 */
export function heightToNormalCanvas(
  heightCanvas: HTMLCanvasElement,
  strength = 2.0
): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d');
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const dstCtx = out.getContext('2d');
  if (!srcCtx || !dstCtx) return out;

  const src = srcCtx.getImageData(0, 0, w, h).data;
  const dstImg = dstCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dZ = 1.0;
      const invLen = 1 / Math.hypot(dX, dY, dZ);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dX * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((dY * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dZ * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  dstCtx.putImageData(dstImg, 0, 0);
  return out;
}

/**
 * Generates an ambient occlusion canvas from a height/bump canvas so seams,
 * pores, grout lines, and recesses darken subtly under PBR lighting.
 */
export function heightToAoCanvas(
  heightCanvas: HTMLCanvasElement,
  contrast = 0.65
): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d');
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const dstCtx = out.getContext('2d');
  if (!srcCtx || !dstCtx) return out;

  const src = srcCtx.getImageData(0, 0, w, h).data;
  const dstImg = dstCtx.createImageData(w, h);
  const dst = dstImg.data;
  for (let i = 0; i < src.length; i += 4) {
    const hv = src[i] / 255;
    const ao = Math.max(0.32, Math.min(1, 1 - (1 - hv) * contrast));
    const v = Math.round(ao * 255);
    dst[i] = v;
    dst[i + 1] = v;
    dst[i + 2] = v;
    dst[i + 3] = 255;
  }
  dstCtx.putImageData(dstImg, 0, 0);
  return out;
}

export function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 2,
  repeatY = 2
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createFloorTextureSet(
  material: FlooringMaterialId,
  anisotropy: number,
  roomWidth: number,
  roomLength: number,
  highRes = false
): ProceduralTextureSet {
  const size = highRes ? 1024 : 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = 'rgb(155,155,155)';
  rCtx.fillRect(0, 0, size, size);

  const rand = seededRandom(
    material === 'european_oak'
      ? 101
      : material === 'smoked_walnut'
        ? 202
        : material === 'herringbone_oak'
          ? 303
          : material === 'honed_travertine'
            ? 404
            : material === 'terrazzo_stone'
              ? 505
              : 606
  );

  let repeatX = Math.max(1, Math.round(roomWidth / 2.2));
  let repeatY = Math.max(1, Math.round(roomLength / 2.2));

  if (material === 'european_oak' || material === 'smoked_walnut') {
    const isWalnut = material === 'smoked_walnut';
    const plankCount = 8;
    const plankH = size / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const y = i * plankH;
      // Keep base near neutral-warm white/grey when tinted or preserve rich hardwood grain
      const base = isWalnut ? 112 : 210;
      const toneShift = (rand() - 0.5) * 24;
      const r = Math.min(255, Math.round(base + toneShift + (isWalnut ? 12 : 10)));
      const g = Math.min(255, Math.round(base + toneShift + (isWalnut ? -2 : 2)));
      const b = Math.min(255, Math.round(base + toneShift - (isWalnut ? 14 : 12)));
      cCtx.fillStyle = `rgb(${r},${g},${b})`;
      cCtx.fillRect(0, y, size, plankH);

      bCtx.fillStyle = `rgb(180,180,180)`;
      bCtx.fillRect(0, y, size, plankH);

      const plankRough = Math.round(135 + rand() * 35);
      rCtx.fillStyle = `rgb(${plankRough},${plankRough},${plankRough})`;
      rCtx.fillRect(0, y, size, plankH);

      for (let gLine = 0; gLine < 28; gLine++) {
        const gy = y + rand() * plankH;
        const alpha = 0.05 + rand() * 0.09;
        cCtx.strokeStyle =
          rand() > 0.45 ? `rgba(45,28,16,${alpha})` : `rgba(255,248,236,${alpha * 0.7})`;
        cCtx.lineWidth = 1 + rand() * 1.6;
        cCtx.beginPath();
        cCtx.moveTo(0, gy);
        cCtx.bezierCurveTo(
          size * 0.3,
          gy + (rand() - 0.5) * 5,
          size * 0.65,
          gy + (rand() - 0.5) * 5,
          size,
          gy + (rand() - 0.5) * 3
        );
        cCtx.stroke();

        bCtx.strokeStyle = `rgba(115,115,115,${alpha * 1.8})`;
        bCtx.beginPath();
        bCtx.moveTo(0, gy);
        bCtx.lineTo(size, gy + (rand() - 0.5) * 3);
        bCtx.stroke();

        rCtx.strokeStyle = rand() > 0.5 ? 'rgba(95,95,95,0.22)' : 'rgba(205,205,205,0.22)';
        rCtx.beginPath();
        rCtx.moveTo(0, gy);
        rCtx.lineTo(size, gy + (rand() - 0.5) * 3);
        rCtx.stroke();
      }

      // Plank seams (rough matte recesses)
      cCtx.fillStyle = isWalnut ? 'rgba(26,18,12,0.55)' : 'rgba(92,70,48,0.34)';
      cCtx.fillRect(0, y, size, 2);
      bCtx.fillStyle = 'rgb(50,50,50)';
      bCtx.fillRect(0, y, size, 2.5);
      rCtx.fillStyle = 'rgb(235,235,235)';
      rCtx.fillRect(0, y, size, 3);

      const stagger = (i * 173 + Math.floor(rand() * 80)) % size;
      cCtx.fillRect(stagger, y, 2, plankH);
      bCtx.fillRect(stagger, y, 2.5, plankH);
      rCtx.fillRect(stagger, y, 3, plankH);
    }
  } else if (material === 'herringbone_oak') {
    cCtx.fillStyle = '#C9B396';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(175,175,175)';
    bCtx.fillRect(0, 0, size, size);
    const step = size / 8;
    const strokeW = Math.max(1.5, size / 256);
    for (let row = -2; row < size / step + 4; row++) {
      for (let col = -2; col < size / step + 4; col++) {
        const x = col * step;
        const y = row * step;
        const even = (row + col) % 2 === 0;
        const shift = (rand() - 0.5) * 26;
        cCtx.fillStyle = `rgb(${Math.round(212 + shift)},${Math.round(190 + shift * 0.85)},${Math.round(162 + shift * 0.7)})`;
        cCtx.strokeStyle = 'rgba(84,62,40,0.32)';
        cCtx.lineWidth = strokeW;
        const rv = Math.round(125 + rand() * 45);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        if (even) {
          cCtx.fillRect(x, y, step * 2, step);
          cCtx.strokeRect(x, y, step * 2, step);
          bCtx.strokeStyle = 'rgb(65,65,65)';
          bCtx.strokeRect(x, y, step * 2, step);
          rCtx.fillRect(x + 2, y + 2, step * 2 - 4, step - 4);
        } else {
          cCtx.fillRect(x, y, step, step * 2);
          cCtx.strokeRect(x, y, step, step * 2);
          bCtx.strokeStyle = 'rgb(65,65,65)';
          bCtx.strokeRect(x, y, step, step * 2);
          rCtx.fillRect(x + 2, y + 2, step - 4, step * 2 - 4);
        }
      }
    }
    repeatX = Math.max(2, Math.round(roomWidth / 1.8));
    repeatY = Math.max(2, Math.round(roomLength / 1.8));
  } else if (material === 'honed_travertine') {
    cCtx.fillStyle = '#E6E0D6';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(185,185,185)';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(100,100,100)';
    rCtx.fillRect(0, 0, size, size);

    const tile = size / 2;
    for (let ry = 0; ry < 2; ry++) {
      for (let rx = 0; rx < 2; rx++) {
        const ox = rx * tile;
        const oy = ry * tile;
        const delta = (rand() - 0.5) * 14;
        cCtx.fillStyle = `rgb(${Math.round(228 + delta)},${Math.round(222 + delta)},${Math.round(212 + delta)})`;
        cCtx.fillRect(ox + 2, oy + 2, tile - 4, tile - 4);
        for (let v = 0; v < 28; v++) {
          const vy = oy + rand() * tile;
          cCtx.fillStyle = `rgba(145,134,120,${0.05 + rand() * 0.09})`;
          cCtx.fillRect(ox + 2, vy, tile - 4, 1 + rand() * 4);
          bCtx.fillStyle = `rgba(120,120,120,${0.1 + rand() * 0.1})`;
          bCtx.fillRect(ox + 2, vy, tile - 4, 1 + rand() * 2);
          rCtx.fillStyle = `rgba(170,170,170,${0.12 + rand() * 0.12})`;
          rCtx.fillRect(ox + 2, vy, tile - 4, 1 + rand() * 3);
        }
      }
    }
    // Diagonal marble-like veins
    cCtx.strokeStyle = 'rgba(130,120,108,0.18)';
    cCtx.lineWidth = 1.6;
    for (let k = 0; k < 6; k++) {
      cCtx.beginPath();
      let vx = rand() * size;
      let vy = rand() * size;
      cCtx.moveTo(vx, vy);
      for (let s = 0; s < 5; s++) {
        vx += 35 + rand() * 45;
        vy += (rand() - 0.5) * 42;
        cCtx.lineTo(vx, vy);
      }
      cCtx.stroke();
    }
    cCtx.strokeStyle = 'rgba(138,128,112,0.45)';
    cCtx.lineWidth = 4;
    bCtx.strokeStyle = 'rgb(75,75,75)';
    bCtx.lineWidth = 4;
    rCtx.strokeStyle = 'rgb(225,225,225)';
    rCtx.lineWidth = 5;
    for (const [tx, ty] of [
      [0, 0],
      [tile, 0],
      [0, tile],
      [tile, tile],
    ]) {
      cCtx.strokeRect(tx, ty, tile, tile);
      bCtx.strokeRect(tx, ty, tile, tile);
      rCtx.strokeRect(tx, ty, tile, tile);
    }
    repeatX = Math.max(2, Math.round(roomWidth / 1.9));
    repeatY = Math.max(2, Math.round(roomLength / 1.9));
  } else if (material === 'terrazzo_stone') {
    cCtx.fillStyle = '#E2DDD4';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(190,190,190)';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(120,120,120)';
    rCtx.fillRect(0, 0, size, size);
    const chipPalette = ['#8A7C6A', '#B5A897', '#5E5B55', '#EFECE5', '#9BA08E', '#7E6B5A'];
    const chipScale = size / 512;
    for (let i = 0; i < 460; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const rad = (2 + rand() * 8) * chipScale;
      cCtx.fillStyle = chipPalette[Math.floor(rand() * chipPalette.length)];
      cCtx.beginPath();
      const sides = 4 + Math.floor(rand() * 3);
      for (let s = 0; s < sides; s++) {
        const ang = (s / sides) * Math.PI * 2;
        const r = rad * (0.6 + rand() * 0.5);
        const px = cx + Math.cos(ang) * r;
        const py = cy + Math.sin(ang) * r;
        if (s === 0) cCtx.moveTo(px, py);
        else cCtx.lineTo(px, py);
      }
      cCtx.closePath();
      cCtx.fill();

      // Stone chips are glossier than cement binder
      rCtx.fillStyle = 'rgb(65,65,65)';
      rCtx.beginPath();
      rCtx.arc(cx, cy, rad * 0.7, 0, Math.PI * 2);
      rCtx.fill();
    }
    repeatX = Math.max(2, Math.round(roomWidth / 1.8));
    repeatY = Math.max(2, Math.round(roomLength / 1.8));
  } else {
    // microcement
    cCtx.fillStyle = '#CEC9C0';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(180,180,180)';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(165,165,165)';
    rCtx.fillRect(0, 0, size, size);
    const blotScale = size / 512;
    for (let i = 0; i < 240; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const r = (18 + rand() * 64) * blotScale;
      const grad = cCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
      const tone = rand() > 0.5 ? '220,216,208' : '160,155,147';
      grad.addColorStop(0, `rgba(${tone},0.14)`);
      grad.addColorStop(1, `rgba(${tone},0)`);
      cCtx.fillStyle = grad;
      cCtx.beginPath();
      cCtx.arc(cx, cy, r, 0, Math.PI * 2);
      cCtx.fill();

      const rv = rand() > 0.5 ? 140 : 205;
      const rGrad = rCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
      rGrad.addColorStop(0, `rgba(${rv},${rv},${rv},0.18)`);
      rGrad.addColorStop(1, `rgba(${rv},${rv},${rv},0)`);
      rCtx.fillStyle = rGrad;
      rCtx.beginPath();
      rCtx.arc(cx, cy, r, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  const normalCanvas = heightToNormalCanvas(bumpCanvas, material === 'honed_travertine' ? 2.4 : 1.9);
  const aoCanvas = heightToAoCanvas(bumpCanvas, 0.55);

  const map = configureTexture(colorCanvas, true, anisotropy, repeatX, repeatY);
  const bumpMap = configureTexture(bumpCanvas, false, anisotropy, repeatX, repeatY);
  const normalMap = configureTexture(normalCanvas, false, anisotropy, repeatX, repeatY);
  const aoMap = configureTexture(aoCanvas, false, anisotropy, repeatX, repeatY);
  aoMap.channel = 0;
  const roughnessMap = configureTexture(roughCanvas, false, anisotropy, repeatX, repeatY);
  return {
    map,
    bumpMap,
    normalMap,
    aoMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export function createWallTextureSet(
  surfaceType: WallSurfaceType,
  anisotropy: number,
  highRes = false
): ProceduralTextureSet {
  const size = highRes ? 512 : 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const rand = seededRandom(surfaceType.length * 137 + surfaceType.charCodeAt(0) * 31);

  cCtx.fillStyle = '#F2F0EC';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(180,180,180)';
  bCtx.fillRect(0, 0, size, size);

  let rx = 3;
  let ry = 2;

  if (surfaceType === 'plaster') {
    for (let i = 0; i < 360; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 10 + rand() * 32;
      const g = bCtx.createRadialGradient(x, y, 0, x, y, r);
      const v = rand() > 0.5 ? 215 : 140;
      g.addColorStop(0, `rgba(${v},${v},${v},0.16)`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      bCtx.fillStyle = g;
      bCtx.beginPath();
      bCtx.arc(x, y, r, 0, Math.PI * 2);
      bCtx.fill();

      const cg = cCtx.createRadialGradient(x, y, 0, x, y, r);
      const cv = rand() > 0.5 ? 255 : 225;
      cg.addColorStop(0, `rgba(${cv},${cv},${cv},0.14)`);
      cg.addColorStop(1, `rgba(${cv},${cv},${cv},0)`);
      cCtx.fillStyle = cg;
      cCtx.beginPath();
      cCtx.arc(x, y, r, 0, Math.PI * 2);
      cCtx.fill();
    }
  } else if (surfaceType === 'wallpaper') {
    rx = 4;
    ry = 3;
    // Woven grasscloth + subtle vertical geometric linen pinstripe
    for (let y = 0; y < size; y += 3) {
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(130,120,105,0.06)' : 'rgba(255,255,255,0.08)';
      cCtx.fillRect(0, y, size, 1.5);
    }
    for (let x = 0; x < size; x += 24) {
      cCtx.fillStyle = 'rgba(100,90,78,0.12)';
      cCtx.fillRect(x, 0, 1.5, size);
      bCtx.fillStyle = 'rgb(145,145,145)';
      bCtx.fillRect(x, 0, 2, size);
    }
    cCtx.strokeStyle = 'rgba(120,110,95,0.14)';
    cCtx.lineWidth = 1;
    for (let y = 0; y < size; y += 32) {
      for (let x = 0; x < size; x += 32) {
        cCtx.beginPath();
        cCtx.moveTo(x + 16, y + 4);
        cCtx.lineTo(x + 28, y + 16);
        cCtx.lineTo(x + 16, y + 28);
        cCtx.lineTo(x + 4, y + 16);
        cCtx.closePath();
        cCtx.stroke();
      }
    }
  } else if (surfaceType === 'marble') {
    rx = 2;
    ry = 1;
    cCtx.fillStyle = '#F7F5F2';
    cCtx.fillRect(0, 0, size, size);
    for (let v = 0; v < 14; v++) {
      let x = rand() * size;
      let y = rand() * size;
      cCtx.strokeStyle = `rgba(98,92,86,${0.12 + rand() * 0.24})`;
      cCtx.lineWidth = 1 + rand() * 2.8;
      cCtx.beginPath();
      cCtx.moveTo(x, y);
      for (let s = 0; s < 6; s++) {
        x += (rand() - 0.15) * 48;
        y += (rand() - 0.5) * 42;
        cCtx.lineTo(x, y);
      }
      cCtx.stroke();
      bCtx.strokeStyle = 'rgba(145,145,145,0.22)';
      bCtx.stroke();
    }
  } else if (surfaceType === 'tiles') {
    rx = 4;
    ry = 3;
    const rows = 8;
    const cols = 4;
    const th = size / rows;
    const tw = size / cols;
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 0 ? 0 : tw / 2;
      for (let c = -1; c <= cols; c++) {
        const shade = Math.round(234 + (rand() - 0.5) * 20);
        cCtx.fillStyle = `rgb(${shade},${shade - 2},${shade - 5})`;
        cCtx.fillRect(c * tw + offset + 2, r * th + 2, tw - 4, th - 4);
        bCtx.fillStyle = 'rgb(210,210,210)';
        bCtx.fillRect(c * tw + offset + 2, r * th + 2, tw - 4, th - 4);
      }
    }
    bCtx.strokeStyle = 'rgb(90,90,90)';
    bCtx.lineWidth = 2;
    for (let r = 0; r <= rows; r++) {
      bCtx.beginPath();
      bCtx.moveTo(0, r * th);
      bCtx.lineTo(size, r * th);
      bCtx.stroke();
    }
  } else if (surfaceType === 'wood') {
    rx = 3;
    ry = 1;
    const slats = 12;
    const sw = size / slats;
    for (let i = 0; i < slats; i++) {
      const v = Math.round(220 + (rand() - 0.5) * 24);
      cCtx.fillStyle = `rgb(${v},${v - 8},${v - 18})`;
      cCtx.fillRect(i * sw + 2, 0, sw - 4, size);
      cCtx.fillStyle = 'rgba(40,30,22,0.45)';
      cCtx.fillRect(i * sw, 0, 2, size);
      bCtx.fillStyle = 'rgb(215,215,215)';
      bCtx.fillRect(i * sw + 2, 0, sw - 4, size);
      bCtx.fillStyle = 'rgb(55,55,55)';
      bCtx.fillRect(i * sw, 0, 3, size);
    }
  } else if (surfaceType === 'stone') {
    rx = 3;
    ry = 2;
    const blockH = size / 6;
    for (let r = 0; r < 6; r++) {
      const off = r % 2 === 0 ? 0 : 42;
      for (let x = -64; x < size + 64; x += 84) {
        const shade = Math.round(212 + (rand() - 0.5) * 28);
        cCtx.fillStyle = `rgb(${shade},${shade - 3},${shade - 8})`;
        cCtx.fillRect(x + off + 2, r * blockH + 2, 80, blockH - 4);
        bCtx.fillStyle = `rgb(${Math.round(170 + (rand() - 0.5) * 30)},${Math.round(170 + (rand() - 0.5) * 30)},170)`;
        bCtx.fillRect(x + off + 2, r * blockH + 2, 80, blockH - 4);
      }
    }
  } else {
    // concrete
    rx = 2;
    ry = 2;
    cCtx.fillStyle = '#DBD8D2';
    cCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 8 + rand() * 30;
      const v = rand() > 0.5 ? 235 : 175;
      cCtx.fillStyle = `rgba(${v},${v},${v},0.11)`;
      cCtx.beginPath();
      cCtx.arc(x, y, rad, 0, Math.PI * 2);
      cCtx.fill();
      bCtx.fillStyle = `rgba(${v},${v},${v},0.18)`;
      bCtx.fill();
    }
    // Architectural tie-rod holes (scaled proportionally with texture resolution)
    const s = size / 256;
    cCtx.fillStyle = 'rgba(75,72,68,0.28)';
    for (const [hx, hy] of [
      [64 * s, 64 * s],
      [192 * s, 64 * s],
      [64 * s, 192 * s],
      [192 * s, 192 * s],
    ]) {
      cCtx.beginPath();
      cCtx.arc(hx, hy, 3 * s, 0, Math.PI * 2);
      cCtx.fill();
    }
  }

  const normalCanvas = heightToNormalCanvas(bumpCanvas, surfaceType === 'stone' || surfaceType === 'tiles' ? 2.6 : 1.6);
  const aoCanvas = heightToAoCanvas(bumpCanvas, surfaceType === 'tiles' || surfaceType === 'wood' ? 0.62 : 0.42);
  const map = configureTexture(colorCanvas, true, anisotropy, rx, ry);
  const bumpMap = configureTexture(bumpCanvas, false, anisotropy, rx, ry);
  const normalMap = configureTexture(normalCanvas, false, anisotropy, rx, ry);
  const aoMap = configureTexture(aoCanvas, false, anisotropy, rx, ry);
  aoMap.channel = 0;
  return {
    map,
    bumpMap,
    normalMap,
    aoMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      normalMap.dispose();
      aoMap.dispose();
    },
  };
}

export function createPlasterBumpTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(808);
  ctx.fillStyle = 'rgb(180,180,180)';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 360; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 10 + rand() * 34;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const v = rand() > 0.5 ? 210 : 145;
    g.addColorStop(0, `rgba(${v},${v},${v},0.14)`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureTexture(canvas, false, anisotropy, 3, 2);
}

export function createCeilingTexture(
  finish: CeilingFinishId,
  anisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (finish === 'oak_slats') {
    ctx.fillStyle = '#5B4735';
    ctx.fillRect(0, 0, size, size);
    const slatW = 16;
    for (let x = 0; x < size; x += slatW) {
      ctx.fillStyle = x % 32 === 0 ? '#C7A984' : '#BC9D76';
      ctx.fillRect(x + 2, 0, slatW - 5, size);
    }
    return configureTexture(canvas, true, anisotropy, 4, 4);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);
  return configureTexture(canvas, true, anisotropy, 2, 2);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(20,18,15,0.46)');
  grad.addColorStop(0.55, 'rgba(20,18,15,0.18)');
  grad.addColorStop(1, 'rgba(20,18,15,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createArtworkTexture(primaryHex: string): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#EAE4DA';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = primaryHex;
  ctx.fillRect(42, 36, 240, 290);

  ctx.fillStyle = '#8C7B68';
  ctx.globalAlpha = 0.72;
  ctx.fillRect(245, 75, 220, 210);

  ctx.fillStyle = '#2B2A27';
  ctx.globalAlpha = 0.85;
  ctx.fillRect(298, 220, 128, 120);

  ctx.globalAlpha = 0.9;
  ctx.fillStyle = '#F3EFE8';
  ctx.beginPath();
  ctx.arc(178, 198, 86, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.25;
  ctx.strokeStyle = '#3B362E';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(240, 175, 110, Math.PI * 0.1, Math.PI * 1.15);
  ctx.stroke();

  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createRugTexture(baseHex: string, borderHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRandom(999);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(60,52,44,0.07)';
    ctx.fillRect(0, y, size, 1.5);
  }
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, size - 20, size - 20);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
