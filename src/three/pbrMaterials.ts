import * as THREE from 'three';
import type { MaterialType } from '../types/scene';
import {
  configureTexture,
  heightToAoCanvas,
  heightToNormalCanvas,
} from './textures';

export interface ObjectPbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface PbrMaterialPreset {
  label: string;
  group: 'textiles' | 'natural' | 'mineral' | 'finish';
  roughness: number;
  metalness: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheen?: number;
  sheenRoughness?: number;
  ior?: number;
  transmission?: number;
  thickness?: number;
  attenuationDistance?: number;
  anisotropy?: number;
  anisotropyRotation?: number;
  normalScale: number;
  aoIntensity: number;
  defaultRepeat: number;
  envMapIntensity: number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
}

export const PBR_MATERIAL_PRESETS: Record<MaterialType, PbrMaterialPreset> = {
  default: {
    label: 'Original',
    group: 'finish',
    roughness: 0.65,
    metalness: 0.04,
    normalScale: 0.5,
    aoIntensity: 0.35,
    defaultRepeat: 1,
    envMapIntensity: 0.9,
  },
  fabric: {
    label: 'Fabric',
    group: 'textiles',
    roughness: 0.92,
    metalness: 0.0,
    sheen: 0.55,
    sheenRoughness: 0.82,
    normalScale: 0.85,
    aoIntensity: 0.55,
    defaultRepeat: 3,
    envMapIntensity: 0.72,
  },
  linen: {
    label: 'Linen',
    group: 'textiles',
    roughness: 0.95,
    metalness: 0.0,
    sheen: 0.4,
    sheenRoughness: 0.9,
    normalScale: 0.95,
    aoIntensity: 0.6,
    defaultRepeat: 3.5,
    envMapIntensity: 0.68,
  },
  velvet: {
    label: 'Velvet',
    group: 'textiles',
    roughness: 0.82,
    metalness: 0.0,
    sheen: 1.0,
    sheenRoughness: 0.42,
    normalScale: 0.55,
    aoIntensity: 0.5,
    defaultRepeat: 2.5,
    envMapIntensity: 0.82,
  },
  suede: {
    label: 'Suede',
    group: 'textiles',
    roughness: 0.9,
    metalness: 0.0,
    sheen: 0.68,
    sheenRoughness: 0.72,
    normalScale: 0.65,
    aoIntensity: 0.52,
    defaultRepeat: 3,
    envMapIntensity: 0.75,
  },
  leather: {
    label: 'Leather',
    group: 'textiles',
    roughness: 0.44,
    metalness: 0.03,
    clearcoat: 0.28,
    clearcoatRoughness: 0.44,
    normalScale: 1.15,
    aoIntensity: 0.55,
    defaultRepeat: 2.4,
    envMapIntensity: 1.12,
  },
  wood: {
    label: 'Wood',
    group: 'natural',
    roughness: 0.52,
    metalness: 0.02,
    clearcoat: 0.14,
    clearcoatRoughness: 0.36,
    normalScale: 0.8,
    aoIntensity: 0.45,
    defaultRepeat: 1.8,
    envMapIntensity: 1.0,
  },
  brushed_metal: {
    label: 'Brushed Metal',
    group: 'natural',
    roughness: 0.26,
    metalness: 0.96,
    anisotropy: 0.85,
    anisotropyRotation: 0,
    normalScale: 0.45,
    aoIntensity: 0.35,
    defaultRepeat: 2,
    envMapIntensity: 1.4,
  },
  metal: {
    label: 'Polished Metal',
    group: 'natural',
    roughness: 0.14,
    metalness: 0.98,
    clearcoat: 0.2,
    clearcoatRoughness: 0.18,
    normalScale: 0.18,
    aoIntensity: 0.2,
    defaultRepeat: 1.5,
    envMapIntensity: 1.55,
  },
  glass: {
    label: 'Glass',
    group: 'finish',
    roughness: 0.04,
    metalness: 0.0,
    ior: 1.52,
    transmission: 0.92,
    thickness: 0.09,
    attenuationDistance: 1.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    normalScale: 0.05,
    aoIntensity: 0.0,
    defaultRepeat: 1,
    envMapIntensity: 1.45,
    transparent: true,
    opacity: 1,
    depthWrite: true,
  },
  marble: {
    label: 'Marble',
    group: 'mineral',
    roughness: 0.18,
    metalness: 0.02,
    clearcoat: 0.65,
    clearcoatRoughness: 0.14,
    normalScale: 0.35,
    aoIntensity: 0.25,
    defaultRepeat: 1.4,
    envMapIntensity: 1.25,
  },
  granite: {
    label: 'Granite',
    group: 'mineral',
    roughness: 0.26,
    metalness: 0.04,
    clearcoat: 0.42,
    clearcoatRoughness: 0.22,
    normalScale: 0.6,
    aoIntensity: 0.4,
    defaultRepeat: 2,
    envMapIntensity: 1.18,
  },
  stone: {
    label: 'Stone',
    group: 'mineral',
    roughness: 0.78,
    metalness: 0.01,
    normalScale: 1.15,
    aoIntensity: 0.65,
    defaultRepeat: 2,
    envMapIntensity: 0.85,
  },
  concrete: {
    label: 'Concrete',
    group: 'mineral',
    roughness: 0.82,
    metalness: 0.02,
    normalScale: 0.85,
    aoIntensity: 0.58,
    defaultRepeat: 1.6,
    envMapIntensity: 0.88,
  },
  ceramic: {
    label: 'Ceramic',
    group: 'finish',
    roughness: 0.22,
    metalness: 0.03,
    clearcoat: 0.82,
    clearcoatRoughness: 0.1,
    normalScale: 0.28,
    aoIntensity: 0.28,
    defaultRepeat: 1.5,
    envMapIntensity: 1.25,
  },
  tiles: {
    label: 'Tiles',
    group: 'finish',
    roughness: 0.3,
    metalness: 0.02,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
    normalScale: 1.05,
    aoIntensity: 0.65,
    defaultRepeat: 2.2,
    envMapIntensity: 1.15,
  },
  painted: {
    label: 'Painted',
    group: 'finish',
    roughness: 0.58,
    metalness: 0.0,
    clearcoat: 0.18,
    clearcoatRoughness: 0.42,
    normalScale: 0.25,
    aoIntensity: 0.25,
    defaultRepeat: 2,
    envMapIntensity: 0.92,
  },
};

export const MATERIAL_TYPE_LIST: Array<{ id: MaterialType; label: string; group: PbrMaterialPreset['group'] }> = (
  Object.keys(PBR_MATERIAL_PRESETS) as MaterialType[]
).map((id) => ({ id, label: PBR_MATERIAL_PRESETS[id].label, group: PBR_MATERIAL_PRESETS[id].group }));

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function drawSeamlessCircle(
  ctx: CanvasRenderingContext2D,
  size: number,
  x: number,
  y: number,
  r: number,
  draw: (ox: number, oy: number) => void
) {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      if (x + dx + r >= 0 && x + dx - r <= size && y + dy + r >= 0 && y + dy - r <= size) {
        draw(x + dx, y + dy);
      }
    }
  }
}

function buildObjectPbrCanvases(type: Exclude<MaterialType, 'default' | 'glass'>, size: number) {
  const [albedoC, aCtx] = makeCanvas(size);
  const [heightC, hCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rand = seededRandom(type.charCodeAt(0) * 193 + type.length * 73 + (type.charCodeAt(1) || 17) * 29);

  // Neutral near-white albedo so material.color tints cleanly without muddy darkening
  aCtx.fillStyle = '#EFEFEF';
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(140,140,140)';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(150,150,150)';
  rCtx.fillRect(0, 0, size, size);

  if (type === 'leather') {
    // Organic pebbled leather grain + fine pores + soft hide creases
    const cell = Math.max(8, Math.round(size / 26));
    const cols = Math.ceil(size / cell);
    for (let gy = 0; gy < cols; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const px = gx * cell + (rand() - 0.5) * cell * 0.65;
        const py = gy * cell + (rand() - 0.5) * cell * 0.65;
        const rad = cell * (0.42 + rand() * 0.24);
        const shade = Math.round(230 + (rand() - 0.5) * 22);
        drawSeamlessCircle(aCtx, size, px, py, rad, (ox, oy) => {
          aCtx.fillStyle = `rgb(${shade},${shade - 2},${shade - 4})`;
          aCtx.beginPath();
          aCtx.ellipse(ox, oy, rad, rad * (0.72 + rand() * 0.28), rand() * Math.PI, 0, Math.PI * 2);
          aCtx.fill();
        });
        drawSeamlessCircle(hCtx, size, px, py, rad, (ox, oy) => {
          const g = hCtx.createRadialGradient(ox, oy, rad * 0.1, ox, oy, rad);
          g.addColorStop(0, 'rgb(225,225,225)');
          g.addColorStop(0.75, 'rgb(155,155,155)');
          g.addColorStop(1, 'rgb(65,65,65)');
          hCtx.fillStyle = g;
          hCtx.beginPath();
          hCtx.arc(ox, oy, rad, 0, Math.PI * 2);
          hCtx.fill();
        });
        drawSeamlessCircle(rCtx, size, px, py, rad, (ox, oy) => {
          const rv = Math.round(112 + rand() * 48);
          rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.65)`;
          rCtx.beginPath();
          rCtx.arc(ox, oy, rad * 0.85, 0, Math.PI * 2);
          rCtx.fill();
        });
      }
    }
    // Fine natural leather pores
    const pores = Math.round(size * 2.2);
    for (let i = 0; i < pores; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const pr = 0.8 + rand() * 1.4;
      hCtx.fillStyle = 'rgb(35,35,35)';
      hCtx.beginPath();
      hCtx.arc(x, y, pr, 0, Math.PI * 2);
      hCtx.fill();
      aCtx.fillStyle = 'rgba(130,115,105,0.22)';
      aCtx.beginPath();
      aCtx.arc(x, y, pr, 0, Math.PI * 2);
      aCtx.fill();
      rCtx.fillStyle = 'rgba(225,225,225,0.55)';
      rCtx.beginPath();
      rCtx.arc(x, y, pr * 1.2, 0, Math.PI * 2);
      rCtx.fill();
    }
    // Subtle natural hide crease lines
    for (let c = 0; c < 18; c++) {
      let cx = rand() * size;
      let cy = rand() * size;
      hCtx.strokeStyle = 'rgba(65,65,65,0.26)';
      hCtx.lineWidth = 1.2 + rand() * 1.6;
      aCtx.strokeStyle = 'rgba(165,155,148,0.18)';
      aCtx.lineWidth = 1.1;
      hCtx.beginPath();
      aCtx.beginPath();
      hCtx.moveTo(cx, cy);
      aCtx.moveTo(cx, cy);
      for (let s = 0; s < 4; s++) {
        cx += (rand() - 0.5) * size * 0.16;
        cy += (rand() - 0.5) * size * 0.16;
        hCtx.lineTo(cx, cy);
        aCtx.lineTo(cx, cy);
      }
      hCtx.stroke();
      aCtx.stroke();
    }
  } else if (type === 'wood') {
    rCtx.fillStyle = 'rgb(138,138,138)';
    rCtx.fillRect(0, 0, size, size);
    const lines = Math.round(size * 0.42);
    for (let i = 0; i < lines; i++) {
      const yBase = (i / lines) * size;
      const amp = 2 + rand() * 6;
      const freq = (1 + Math.floor(rand() * 3)) * ((Math.PI * 2) / size);
      const phase = rand() * Math.PI * 2;
      const dark = rand() > 0.32;
      const alpha = 0.08 + rand() * 0.16;
      aCtx.strokeStyle = dark ? `rgba(145,126,108,${alpha})` : `rgba(255,252,246,${alpha * 0.9})`;
      aCtx.lineWidth = 1 + rand() * 2.2;
      hCtx.strokeStyle = dark ? `rgba(88,88,88,${alpha * 1.8})` : `rgba(202,202,202,${alpha * 1.4})`;
      hCtx.lineWidth = 1 + rand() * 1.8;
      rCtx.strokeStyle = dark ? `rgba(182,182,182,0.34)` : `rgba(104,104,104,0.3)`;
      rCtx.lineWidth = 1.4 + rand() * 1.6;
      aCtx.beginPath();
      hCtx.beginPath();
      rCtx.beginPath();
      for (let x = 0; x <= size; x += 4) {
        const y = yBase + Math.sin(x * freq + phase) * amp;
        if (x === 0) {
          aCtx.moveTo(x, y);
          hCtx.moveTo(x, y);
          rCtx.moveTo(x, y);
        } else {
          aCtx.lineTo(x, y);
          hCtx.lineTo(x, y);
          rCtx.lineTo(x, y);
        }
      }
      aCtx.stroke();
      hCtx.stroke();
      rCtx.stroke();
    }
    // Wood vascular pores
    for (let p = 0; p < Math.round(size * 0.8); p++) {
      const px = rand() * size;
      const py = rand() * size;
      const len = 4 + rand() * 16;
      hCtx.fillStyle = 'rgba(55,55,55,0.45)';
      hCtx.fillRect(px, py, len, 1);
      aCtx.fillStyle = 'rgba(130,115,100,0.22)';
      aCtx.fillRect(px, py, len, 1);
    }
  } else if (type === 'fabric' || type === 'linen') {
    const step = type === 'linen' ? 6 : 5;
    rCtx.fillStyle = 'rgb(228,228,228)';
    rCtx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += step) {
      const slub = type === 'linen' ? (rand() - 0.5) * 26 : (rand() - 0.5) * 14;
      const v = Math.round(234 + slub);
      aCtx.fillStyle = `rgb(${v},${v},${v})`;
      aCtx.fillRect(0, y, size, step - 1);
      hCtx.fillStyle = `rgb(${Math.round(168 + slub * 0.8)},${Math.round(168 + slub * 0.8)},${Math.round(168 + slub * 0.8)})`;
      hCtx.fillRect(0, y, size, step - 1);
    }
    for (let x = 0; x < size; x += step) {
      for (let y = 0; y < size; y += step) {
        const over = ((Math.floor(x / step) + Math.floor(y / step)) % 2) === 0;
        const slub = (rand() - 0.5) * (type === 'linen' ? 28 : 16);
        const shade = Math.round((over ? 248 : 212) + slub);
        aCtx.fillStyle = `rgba(${shade},${shade},${shade},0.72)`;
        aCtx.fillRect(x, y, step - 1, step - 1);
        const hv = Math.round((over ? 225 : 88) + slub * 0.5);
        hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hCtx.fillRect(x, y, step - 1, step - 1);
        const rv = over ? 215 : 246;
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(x, y, step - 1, step - 1);
      }
    }
  } else if (type === 'velvet' || type === 'suede') {
    rCtx.fillStyle = type === 'velvet' ? 'rgb(200,200,200)' : 'rgb(228,228,228)';
    rCtx.fillRect(0, 0, size, size);
    const clouds = type === 'velvet' ? 140 : 220;
    for (let i = 0; i < clouds; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 16 + rand() * 48;
      const light = rand() > 0.5;
      drawSeamlessCircle(aCtx, size, x, y, r, (ox, oy) => {
        const g = aCtx.createRadialGradient(ox, oy, 0, ox, oy, r);
        const v = light ? 255 : 214;
        g.addColorStop(0, `rgba(${v},${v},${v},0.16)`);
        g.addColorStop(1, `rgba(${v},${v},${v},0)`);
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.arc(ox, oy, r, 0, Math.PI * 2);
        aCtx.fill();
      });
      drawSeamlessCircle(hCtx, size, x, y, r, (ox, oy) => {
        const g = hCtx.createRadialGradient(ox, oy, 0, ox, oy, r);
        const hv = light ? 195 : 105;
        g.addColorStop(0, `rgba(${hv},${hv},${hv},0.22)`);
        g.addColorStop(1, `rgba(${hv},${hv},${hv},0)`);
        hCtx.fillStyle = g;
        hCtx.beginPath();
        hCtx.arc(ox, oy, r, 0, Math.PI * 2);
        hCtx.fill();
      });
    }
    // Fine micro-nap grain
    for (let i = 0; i < Math.round(size * 3.5); i++) {
      const px = rand() * size;
      const py = rand() * size;
      const v = rand() > 0.5 ? 210 : 95;
      hCtx.fillStyle = `rgba(${v},${v},${v},0.3)`;
      hCtx.fillRect(px, py, 2, 1.5);
    }
  } else if (type === 'marble') {
    aCtx.fillStyle = '#FAFAFA';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(44,44,44)';
    rCtx.fillRect(0, 0, size, size);
    // Soft mineral clouds
    for (let i = 0; i < 48; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 24 + rand() * 88;
      drawSeamlessCircle(aCtx, size, x, y, rad, (ox, oy) => {
        const g = aCtx.createRadialGradient(ox, oy, 0, ox, oy, rad);
        g.addColorStop(0, 'rgba(205,202,196,0.22)');
        g.addColorStop(1, 'rgba(205,202,196,0)');
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.arc(ox, oy, rad, 0, Math.PI * 2);
        aCtx.fill();
      });
    }
    // Flowing Calacatta-style veins
    for (let v = 0; v < 16; v++) {
      let x = rand() * size;
      let y = rand() * size;
      const main = v < 5;
      aCtx.strokeStyle = main ? `rgba(115,110,104,${0.34 + rand() * 0.22})` : `rgba(155,150,142,${0.18 + rand() * 0.16})`;
      aCtx.lineWidth = main ? 2.4 + rand() * 3.8 : 0.8 + rand() * 1.8;
      rCtx.strokeStyle = `rgba(128,128,128,${main ? 0.55 : 0.3})`;
      rCtx.lineWidth = aCtx.lineWidth * 1.4;
      hCtx.strokeStyle = `rgba(110,110,110,${main ? 0.45 : 0.2})`;
      hCtx.lineWidth = aCtx.lineWidth;
      aCtx.beginPath();
      rCtx.beginPath();
      hCtx.beginPath();
      aCtx.moveTo(x, y);
      rCtx.moveTo(x, y);
      hCtx.moveTo(x, y);
      for (let s = 0; s < 10; s++) {
        x += (rand() - 0.1) * (size * 0.14);
        y += (rand() - 0.45) * (size * 0.12);
        aCtx.lineTo(x, y);
        rCtx.lineTo(x, y);
        hCtx.lineTo(x, y);
      }
      aCtx.stroke();
      rCtx.stroke();
      hCtx.stroke();
    }
  } else if (type === 'granite') {
    aCtx.fillStyle = '#E6E4E0';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(75,75,75)';
    rCtx.fillRect(0, 0, size, size);
    const specks = Math.round(size * 6.5);
    const palette = ['#FFFFFF', '#D2CEC7', '#9F9B94', '#6E6B66', '#4A4844'];
    for (let i = 0; i < specks; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1 + rand() * 3.4;
      const idx = Math.floor(rand() * palette.length);
      aCtx.fillStyle = palette[idx];
      aCtx.fillRect(x, y, r, r * (0.7 + rand() * 0.6));
      const hv = idx === 0 ? 210 : idx === 4 ? 75 : 145;
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, y, r, r);
      const rv = idx === 0 ? 32 : idx === 4 ? 135 : 80;
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, r, r);
    }
  } else if (type === 'stone' || type === 'concrete') {
    const isStone = type === 'stone';
    rCtx.fillStyle = isStone ? 'rgb(202,202,202)' : 'rgb(212,212,212)';
    rCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 240; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 10 + rand() * 44;
      const bright = rand() > 0.5;
      drawSeamlessCircle(aCtx, size, x, y, r, (ox, oy) => {
        const g = aCtx.createRadialGradient(ox, oy, 0, ox, oy, r);
        const v = bright ? 250 : 196;
        g.addColorStop(0, `rgba(${v},${v},${v},0.16)`);
        g.addColorStop(1, `rgba(${v},${v},${v},0)`);
        aCtx.fillStyle = g;
        aCtx.beginPath();
        aCtx.arc(ox, oy, r, 0, Math.PI * 2);
        aCtx.fill();
      });
      drawSeamlessCircle(hCtx, size, x, y, r, (ox, oy) => {
        const g = hCtx.createRadialGradient(ox, oy, 0, ox, oy, r);
        const hv = bright ? 215 : 88;
        g.addColorStop(0, `rgba(${hv},${hv},${hv},0.22)`);
        g.addColorStop(1, `rgba(${hv},${hv},${hv},0)`);
        hCtx.fillStyle = g;
        hCtx.beginPath();
        hCtx.arc(ox, oy, r, 0, Math.PI * 2);
        hCtx.fill();
      });
    }
    // Pitted mineral pores / air pinholes
    for (let p = 0; p < (isStone ? 520 : 280); p++) {
      const x = rand() * size;
      const y = rand() * size;
      const rx = 1 + rand() * (isStone ? 5 : 2.2);
      const ry = 0.8 + rand() * 2;
      hCtx.fillStyle = 'rgb(38,38,38)';
      hCtx.fillRect(x, y, rx, ry);
      aCtx.fillStyle = 'rgba(130,126,120,0.34)';
      aCtx.fillRect(x, y, rx, ry);
      rCtx.fillStyle = 'rgb(245,245,245)';
      rCtx.fillRect(x, y, rx + 1, ry + 1);
    }
  } else if (type === 'brushed_metal' || type === 'metal') {
    const isBrushed = type === 'brushed_metal';
    aCtx.fillStyle = '#F2F2F2';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = isBrushed ? 'rgb(74,74,74)' : 'rgb(36,36,36)';
    rCtx.fillRect(0, 0, size, size);
    const streaks = isBrushed ? Math.round(size * 2.2) : Math.round(size * 0.3);
    for (let i = 0; i < streaks; i++) {
      const y = rand() * size;
      const alpha = isBrushed ? 0.08 + rand() * 0.14 : 0.03 + rand() * 0.05;
      const bright = rand() > 0.5;
      aCtx.fillStyle = bright ? `rgba(255,255,255,${alpha})` : `rgba(175,175,175,${alpha})`;
      aCtx.fillRect(0, y, size, 1);
      hCtx.fillStyle = bright ? `rgba(195,195,195,${alpha * 2})` : `rgba(95,95,95,${alpha * 2})`;
      hCtx.fillRect(0, y, size, 1);
      rCtx.fillStyle = bright ? `rgba(52,52,52,${alpha * 2})` : `rgba(128,128,128,${alpha * 2})`;
      rCtx.fillRect(0, y, size, 1);
    }
  } else if (type === 'tiles') {
    rCtx.fillStyle = 'rgb(72,72,72)';
    rCtx.fillRect(0, 0, size, size);
    const rows = 4;
    const cols = 4;
    const tw = size / cols;
    const th = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const v = Math.round(240 + (rand() - 0.5) * 16);
        aCtx.fillStyle = `rgb(${v},${v},${v})`;
        aCtx.fillRect(c * tw + 4, r * th + 4, tw - 8, th - 8);
        hCtx.fillStyle = 'rgb(220,220,220)';
        hCtx.fillRect(c * tw + 4, r * th + 4, tw - 8, th - 8);
      }
    }
    // Recessed matte grout lines
    aCtx.strokeStyle = '#BAB6AE';
    aCtx.lineWidth = 6;
    hCtx.strokeStyle = 'rgb(36,36,36)';
    hCtx.lineWidth = 6;
    rCtx.strokeStyle = 'rgb(235,235,235)';
    rCtx.lineWidth = 7;
    for (let i = 0; i <= rows; i++) {
      aCtx.beginPath(); aCtx.moveTo(0, i * th); aCtx.lineTo(size, i * th); aCtx.stroke();
      hCtx.beginPath(); hCtx.moveTo(0, i * th); hCtx.lineTo(size, i * th); hCtx.stroke();
      rCtx.beginPath(); rCtx.moveTo(0, i * th); rCtx.lineTo(size, i * th); rCtx.stroke();
    }
    for (let j = 0; j <= cols; j++) {
      aCtx.beginPath(); aCtx.moveTo(j * tw, 0); aCtx.lineTo(j * tw, size); aCtx.stroke();
      hCtx.beginPath(); hCtx.moveTo(j * tw, 0); hCtx.lineTo(j * tw, size); hCtx.stroke();
      rCtx.beginPath(); rCtx.moveTo(j * tw, 0); rCtx.lineTo(j * tw, size); rCtx.stroke();
    }
  } else {
    // ceramic & painted: subtle glaze ripple / eggshell orange-peel micro-texture
    const isCeramic = type === 'ceramic';
    rCtx.fillStyle = isCeramic ? 'rgb(52,52,52)' : 'rgb(148,148,148)';
    rCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < (isCeramic ? 90 : 420); i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = isCeramic ? 12 + rand() * 34 : 2 + rand() * 6;
      const v = rand() > 0.5 ? 168 : 118;
      hCtx.fillStyle = `rgba(${v},${v},${v},0.18)`;
      hCtx.beginPath();
      hCtx.arc(x, y, rad, 0, Math.PI * 2);
      hCtx.fill();
    }
  }

  return { albedoC, heightC, roughC };
}

// Singleton GPU-safe cache keyed by `${type}|${size}`
const _pbrCache = new Map<string, ObjectPbrTextureSet>();

export function getObjectPbrTextureSet(
  type: MaterialType,
  anisotropy = 4,
  highRes = false
): ObjectPbrTextureSet | null {
  if (type === 'default' || type === 'glass') return null;
  if (typeof document === 'undefined') return null;
  const size = highRes ? 512 : 256;
  const key = `${type}|${size}`;
  const cached = _pbrCache.get(key);
  if (cached) return cached;

  const { albedoC, heightC, roughC } = buildObjectPbrCanvases(type, size);
  const normalStrength =
    type === 'leather' || type === 'stone' || type === 'tiles'
      ? 2.8
      : type === 'fabric' || type === 'linen' || type === 'wood'
        ? 2.2
        : 1.4;
  const aoContrast = type === 'tiles' || type === 'stone' || type === 'leather' ? 0.72 : 0.45;
  const normalC = heightToNormalCanvas(heightC, normalStrength);
  const aoC = heightToAoCanvas(heightC, aoContrast);

  const preset = PBR_MATERIAL_PRESETS[type];
  const rep = preset.defaultRepeat;

  const map = configureTexture(albedoC, true, anisotropy, rep, rep);
  const normalMap = configureTexture(normalC, false, anisotropy, rep, rep);
  const roughnessMap = configureTexture(roughC, false, anisotropy, rep, rep);
  const aoMap = configureTexture(aoC, false, anisotropy, rep, rep);
  // Use UV channel 0 so AO renders immediately on every procedural box/lathe/extrude/imported mesh
  aoMap.channel = 0;
  for (const t of [map, normalMap, roughnessMap, aoMap]) {
    t.userData = { ...(t.userData ?? {}), __isCachedSingleton: true };
  }

  const set: ObjectPbrTextureSet = {
    map,
    normalMap,
    roughnessMap,
    aoMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      aoMap.dispose();
    },
  };
  _pbrCache.set(key, set);
  return set;
}

export function disposeObjectPbrCache(): void {
  for (const set of _pbrCache.values()) {
    set.dispose();
  }
  _pbrCache.clear();
}
