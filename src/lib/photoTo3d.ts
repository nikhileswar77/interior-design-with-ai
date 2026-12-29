import {
  ASSET_CATALOG,
  CEILING_FINISHES,
  FLOOR_MATERIALS,
  LIGHTING_PRESETS,
  WALL_PALETTE,
  getAssetById,
} from './catalog';
import { formatInr, usdToInr } from './currency';
import { clamp, clampItemToRoom, createSceneItemFromAsset, isValidHexColor } from './sceneLogic';
import type {
  CeilingFinishId,
  FlooringMaterialId,
  LightingPreset,
  MaterialType,
  PhotoDetectedItem,
  PhotoDetectedOpening,
  PhotoMimeType,
  PhotoRoomAnalysis,
  PhotoTo3DResult,
  PhotoUploadItem,
  RoomCategory,
  SceneDocument,
  SceneItem,
  WallFinishId,
  WallOpening,
  WallSide,
  WallSurfaceType,
} from '../types/scene';

export const MAX_PHOTO_UPLOADS = 6;
export const MAX_PHOTO_RAW_BYTES = 12 * 1024 * 1024;
export const ALLOWED_PHOTO_MIMES: PhotoMimeType[] = ['image/jpeg', 'image/png', 'image/webp'];

const VALID_ROOM_TYPES = new Set<RoomCategory>([
  'living', 'bedroom', 'kitchen', 'dining', 'bathroom', 'office', 'study', 'studio',
]);
const VALID_WALL_SIDES = new Set<WallSide>(['north', 'south', 'east', 'west']);
const VALID_WALL_SURFACES = new Set<WallSurfaceType>([
  'plaster', 'wallpaper', 'marble', 'stone', 'wood', 'tiles', 'concrete',
]);
const VALID_FLOOR_IDS = new Set<FlooringMaterialId>(FLOOR_MATERIALS.map((f) => f.id));
const VALID_CEILING_IDS = new Set<CeilingFinishId>(CEILING_FINISHES.map((c) => c.id));
const VALID_LIGHTING_IDS = new Set<LightingPreset>(LIGHTING_PRESETS.map((l) => l.id));
const VALID_WALL_FINISH_IDS = new Set<WallFinishId>(WALL_PALETTE.map((w) => w.id));
const VALID_MATERIAL_TYPES = new Set<MaterialType>([
  'default', 'fabric', 'linen', 'velvet', 'suede', 'leather', 'wood',
  'brushed_metal', 'metal', 'glass', 'marble', 'granite', 'stone',
  'concrete', 'ceramic', 'tiles', 'painted',
]);

export const PHOTO_DESIGN_STYLES = [
  'Modern Luxury',
  'Minimalist',
  'Contemporary',
  'Scandinavian',
  'Industrial',
  'Japandi',
  'Modern Classic',
  'Traditional Indian',
];

export const PHOTO_STARTER_PROMPTS = [
  'Transform this room into a luxury modern living room.',
  'Use a beige L-shaped sofa, travertine flooring, warm lighting, and wooden furniture.',
  'Keep the existing windows and doors, but redesign the entire interior.',
  'Create a calm minimalist sanctuary with soft limewash walls and oak accents.',
];

export function detectPhotoMime(file: File): PhotoMimeType | null {
  if (ALLOWED_PHOTO_MIMES.includes(file.type as PhotoMimeType)) {
    return file.type as PhotoMimeType;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return null;
}

const SAFE_PASSTHROUGH_BYTES = 2_400_000;

/**
 * Preserves original uploaded image bytes, MIME type, quality, and aspect ratio whenever
 * the file fits inside the safe transport limit (<= 2.4 MB). Only gently resizes oversized
 * photos (max 1600px, quality 0.90, preserving exact aspect ratio) to prevent upload failures.
 */
export async function preparePhotoUpload(
  file: File,
  _targetBatchSize = 1
): Promise<PhotoUploadItem> {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const mime = detectPhotoMime(file);
  if (!mime) {
    throw new Error(`Unsupported file "${file.name}". Upload JPG, JPEG, PNG, or WEBP images.`);
  }
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty.`);
  }
  if (file.size > MAX_PHOTO_RAW_BYTES) {
    throw new Error(`"${file.name}" exceeds 12 MB. Please choose a smaller photograph.`);
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`"${file.name}" could not be decoded as an image.`));
    el.src = rawDataUrl;
  });

  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  // Preserve original quality, format, and aspect ratio untouched when already within safe upload size
  if (file.size <= SAFE_PASSTHROUGH_BYTES) {
    const commaIdx = rawDataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? rawDataUrl.slice(commaIdx + 1) : '';
    const finishedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      mimeType: mime,
      dataUrl: rawDataUrl,
      base64,
      sizeBytes: file.size,
      originalSizeBytes: file.size,
      compressionMs: Math.max(1, Math.round(finishedAt - startedAt)),
      skippedCompression: true,
      width: naturalWidth,
      height: naturalHeight,
    };
  }

  // Gently downscale oversized images while preserving aspect ratio and high visual quality
  const maxEdge = 1600;
  const scale = Math.min(1, maxEdge / Math.max(naturalWidth, naturalHeight, 1));
  const targetW = Math.max(1, Math.round(naturalWidth * scale));
  const targetH = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image processing.');
  }
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#F6F4F0';
    ctx.fillRect(0, 0, targetW, targetH);
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Preserve WebP/PNG format when possible; fall back to high-quality JPEG only if oversized
  let outMime: PhotoMimeType = mime;
  let dataUrl =
    outMime === 'image/png'
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL(outMime, 0.9);
  let commaIdx = dataUrl.indexOf(',');
  let base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';

  if (base64.length > 3_400_000) {
    outMime = 'image/jpeg';
    const jpgCanvas = document.createElement('canvas');
    jpgCanvas.width = targetW;
    jpgCanvas.height = targetH;
    const jpgCtx = jpgCanvas.getContext('2d');
    if (jpgCtx) {
      jpgCtx.fillStyle = '#F6F4F0';
      jpgCtx.fillRect(0, 0, targetW, targetH);
      jpgCtx.drawImage(canvas, 0, 0);
      dataUrl = jpgCanvas.toDataURL('image/jpeg', 0.9);
      commaIdx = dataUrl.indexOf(',');
      base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
    }
  }

  const estimatedBytes = Math.round((base64.length * 3) / 4);
  const finishedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    mimeType: outMime,
    dataUrl,
    base64,
    sizeBytes: estimatedBytes,
    originalSizeBytes: file.size,
    compressionMs: Math.max(1, Math.round(finishedAt - startedAt)),
    skippedCompression: false,
    width: targetW,
    height: targetH,
  };
}

function closestWallFinish(hex: string): WallFinishId {
  const toRgb = (h: string) => ({
    r: parseInt(h.slice(1, 3), 16),
    g: parseInt(h.slice(3, 5), 16),
    b: parseInt(h.slice(5, 7), 16),
  });
  const target = toRgb(isValidHexColor(hex) ? hex : '#ECE8E0');
  let best: WallFinishId = 'limewash_ivory';
  let bestDist = Infinity;
  for (const preset of WALL_PALETTE) {
    const p = toRgb(preset.color);
    const d = (p.r - target.r) ** 2 + (p.g - target.g) ** 2 + (p.b - target.b) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = preset.id;
    }
  }
  return best;
}

export function sanitizePhotoAnalysis(
  raw: unknown,
  userDimensions?: { width?: number; length?: number; height?: number }
): PhotoRoomAnalysis {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawDims = (obj.dimensions && typeof obj.dimensions === 'object'
    ? obj.dimensions
    : {}) as Record<string, unknown>;

  const hasUserW = typeof userDimensions?.width === 'number' && Number.isFinite(userDimensions.width);
  const hasUserL = typeof userDimensions?.length === 'number' && Number.isFinite(userDimensions.length);
  const hasUserH = typeof userDimensions?.height === 'number' && Number.isFinite(userDimensions.height);
  const userProvidedAll = hasUserW && hasUserL;

  const width = clamp(
    hasUserW ? userDimensions!.width! : Number(rawDims.width) || 5.2,
    3.0,
    14.0
  );
  const length = clamp(
    hasUserL ? userDimensions!.length! : Number(rawDims.length) || 4.6,
    3.0,
    14.0
  );
  const height = clamp(
    hasUserH ? userDimensions!.height! : Number(rawDims.height) || 2.85,
    2.4,
    4.8
  );

  const roomType: RoomCategory =
    typeof obj.roomType === 'string' && VALID_ROOM_TYPES.has(obj.roomType as RoomCategory)
      ? (obj.roomType as RoomCategory)
      : 'living';

  const rawWalls = (obj.walls && typeof obj.walls === 'object' ? obj.walls : {}) as Record<string, unknown>;
  const primaryColor = isValidHexColor(rawWalls.primaryColor) ? rawWalls.primaryColor.toUpperCase() : '#ECE8E0';
  const surfaceType: WallSurfaceType =
    typeof rawWalls.surfaceType === 'string' && VALID_WALL_SURFACES.has(rawWalls.surfaceType as WallSurfaceType)
      ? (rawWalls.surfaceType as WallSurfaceType)
      : 'plaster';

  const rawFloor = (obj.floor && typeof obj.floor === 'object' ? obj.floor : {}) as Record<string, unknown>;
  const floorMaterial: FlooringMaterialId =
    typeof rawFloor.material === 'string' && VALID_FLOOR_IDS.has(rawFloor.material as FlooringMaterialId)
      ? (rawFloor.material as FlooringMaterialId)
      : 'european_oak';

  const rawCeiling = (obj.ceiling && typeof obj.ceiling === 'object' ? obj.ceiling : {}) as Record<string, unknown>;
  const ceilingFinish: CeilingFinishId =
    typeof rawCeiling.finish === 'string' && VALID_CEILING_IDS.has(rawCeiling.finish as CeilingFinishId)
      ? (rawCeiling.finish as CeilingFinishId)
      : 'matte_white';
  const ceilingColor = isValidHexColor(rawCeiling.color) ? rawCeiling.color.toUpperCase() : '#F3F1EC';

  const rawLighting = (obj.lighting && typeof obj.lighting === 'object' ? obj.lighting : {}) as Record<string, unknown>;
  const lightingPreset: LightingPreset =
    typeof rawLighting.preset === 'string' && VALID_LIGHTING_IDS.has(rawLighting.preset as LightingPreset)
      ? (rawLighting.preset as LightingPreset)
      : 'morning_daylight';

  const rawOpenings = Array.isArray(obj.openings) ? obj.openings : [];
  const openings: PhotoDetectedOpening[] = rawOpenings
    .slice(0, 8)
    .map((entry, idx) => {
      const o = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      const type: 'window' | 'door' = o.type === 'door' ? 'door' : 'window';
      const wall: WallSide =
        typeof o.wall === 'string' && VALID_WALL_SIDES.has(o.wall as WallSide)
          ? (o.wall as WallSide)
          : type === 'window'
            ? 'west'
            : 'east';
      const span = wall === 'north' || wall === 'south' ? width : length;
      const w = clamp(Number(o.width) || (type === 'window' ? 1.8 : 0.95), 0.6, Math.max(0.8, span - 0.6));
      const h = clamp(Number(o.height) || (type === 'window' ? 1.6 : 2.1), 0.7, Math.max(0.9, height - 0.25));
      const maxOffset = Math.max(0, span / 2 - w / 2 - 0.2);
      return {
        id: `op_${type}_${idx + 1}`,
        type,
        wall,
        offset: Number(clamp(Number(o.offset) || 0, -maxOffset, maxOffset).toFixed(2)),
        width: Number(w.toFixed(2)),
        height: Number(h.toFixed(2)),
        sillHeight: type === 'door' ? 0 : Number(clamp(Number(o.sillHeight) ?? 0.7, 0, Math.max(0, height - h - 0.1)).toFixed(2)),
        confidence: o.confidence === 'detected' ? 'detected' : 'estimated',
        notes: typeof o.notes === 'string' ? o.notes.slice(0, 140) : undefined,
      };
    });

  const rawItems = Array.isArray(obj.detectedItems) ? obj.detectedItems : [];
  const detectedItems: PhotoDetectedItem[] = rawItems.slice(0, 18).map((entry, idx) => {
    const it = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const matched =
      typeof it.matchedAssetId === 'string' && getAssetById(it.matchedAssetId)?.modelId
        ? it.matchedAssetId
        : undefined;
    return {
      id: `det_${idx + 1}`,
      label: typeof it.label === 'string' && it.label.trim() ? it.label.trim().slice(0, 60) : `Item ${idx + 1}`,
      category: typeof it.category === 'string' && it.category.trim() ? it.category.trim().slice(0, 30) : 'furniture',
      approximateColor: isValidHexColor(it.approximateColor) ? it.approximateColor.toUpperCase() : undefined,
      approximateMaterial: typeof it.approximateMaterial === 'string' ? it.approximateMaterial.slice(0, 40) : undefined,
      action: it.action === 'preserve' || it.action === 'remove' ? it.action : 'replace',
      matchedAssetId: matched,
      confidence: it.confidence === 'detected' ? 'detected' : 'estimated',
    };
  });

  const warnings = Array.isArray(obj.uncertaintyWarnings)
    ? obj.uncertaintyWarnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0).slice(0, 6)
    : [];

  if (!userProvidedAll && !warnings.some((w) => /dimension|measure|estimate/i.test(w))) {
    warnings.unshift('Dimensions are estimated from visual perspective. Please confirm width, length, and ceiling height before generating the 3D room.');
  }

  return {
    roomType,
    roomTypeConfidence: obj.roomTypeConfidence === 'detected' ? 'detected' : 'estimated',
    dimensions: {
      width: Number(width.toFixed(2)),
      length: Number(length.toFixed(2)),
      height: Number(height.toFixed(2)),
      source: userProvidedAll ? 'user' : 'estimated',
      confidence: userProvidedAll
        ? 'high'
        : rawDims.confidence === 'medium' || rawDims.confidence === 'high'
          ? rawDims.confidence
          : 'low',
      note:
        typeof rawDims.note === 'string' && rawDims.note.trim()
          ? rawDims.note.slice(0, 220)
          : userProvidedAll
            ? 'Using user-provided room measurements.'
            : 'Approximate size inferred from visible architectural cues.',
    },
    walls: {
      primaryColor,
      surfaceType,
      notes: typeof rawWalls.notes === 'string' ? rawWalls.notes.slice(0, 180) : undefined,
    },
    floor: {
      material: floorMaterial,
      colorTint: isValidHexColor(rawFloor.colorTint) ? rawFloor.colorTint.toUpperCase() : undefined,
      notes: typeof rawFloor.notes === 'string' ? rawFloor.notes.slice(0, 180) : undefined,
    },
    ceiling: {
      finish: ceilingFinish,
      color: ceilingColor,
      notes: typeof rawCeiling.notes === 'string' ? rawCeiling.notes.slice(0, 180) : undefined,
    },
    lighting: {
      preset: lightingPreset,
      sources: Array.isArray(rawLighting.sources)
        ? rawLighting.sources.filter((s): s is string => typeof s === 'string').slice(0, 6)
        : [],
    },
    openings,
    detectedItems,
    architecturalFeatures: Array.isArray(obj.architecturalFeatures)
      ? obj.architecturalFeatures.filter((f): f is string => typeof f === 'string').slice(0, 8)
      : [],
    cornersVisible: Math.max(0, Math.min(4, Math.round(Number(obj.cornersVisible) || 0))),
    summary:
      typeof obj.summary === 'string' && obj.summary.trim()
        ? obj.summary.slice(0, 320)
        : 'Analysed room structure, finishes, lighting, and visible furnishings.',
    uncertaintyWarnings: warnings,
    dimensionConfirmationNeeded: !userProvidedAll || Boolean(obj.dimensionConfirmationNeeded),
  };
}

/**
 * Validates AI-generated scene JSON against the real GRUHABUDDY asset catalog
 * and returns a fully editable SceneDocument.
 */
export function buildEditableSceneFromPhotoSpec(
  rawSpec: unknown,
  analysis: PhotoRoomAnalysis,
  fallbackName = 'Photo-to-3D Room'
): PhotoTo3DResult {
  const spec = (rawSpec && typeof rawSpec === 'object' ? rawSpec : {}) as Record<string, unknown>;
  const dims = {
    width: clamp(analysis.dimensions.width, 3.0, 14.0),
    length: clamp(analysis.dimensions.length, 3.0, 14.0),
    height: clamp(analysis.dimensions.height, 2.4, 4.8),
  };

  const openings: WallOpening[] = analysis.openings.map((op) => {
    const span = op.wall === 'north' || op.wall === 'south' ? dims.width : dims.length;
    const w = clamp(op.width, 0.6, Math.max(0.8, span - 0.5));
    const h = clamp(op.height, 0.7, Math.max(0.9, dims.height - 0.2));
    const maxOffset = Math.max(0, span / 2 - w / 2 - 0.15);
    return {
      id: op.id,
      type: op.type,
      wall: op.wall,
      offset: Number(clamp(op.offset, -maxOffset, maxOffset).toFixed(2)),
      width: Number(w.toFixed(2)),
      height: Number(h.toFixed(2)),
      sillHeight: op.type === 'door' ? 0 : Number(clamp(op.sillHeight, 0, Math.max(0, dims.height - h - 0.1)).toFixed(2)),
    };
  });

  const rawSurfaces = (spec.surfaces && typeof spec.surfaces === 'object'
    ? spec.surfaces
    : {}) as Record<string, unknown>;

  const wallColor = isValidHexColor(rawSurfaces.wallColor)
    ? rawSurfaces.wallColor.toUpperCase()
    : analysis.walls.primaryColor;
  const wallFinish: WallFinishId =
    typeof rawSurfaces.wallFinish === 'string' && VALID_WALL_FINISH_IDS.has(rawSurfaces.wallFinish as WallFinishId)
      ? (rawSurfaces.wallFinish as WallFinishId)
      : closestWallFinish(wallColor);
  const wallSurfaceType: WallSurfaceType =
    typeof rawSurfaces.wallSurfaceType === 'string' &&
    VALID_WALL_SURFACES.has(rawSurfaces.wallSurfaceType as WallSurfaceType)
      ? (rawSurfaces.wallSurfaceType as WallSurfaceType)
      : analysis.walls.surfaceType;

  const floorMaterial: FlooringMaterialId =
    typeof rawSurfaces.floorMaterial === 'string' &&
    VALID_FLOOR_IDS.has(rawSurfaces.floorMaterial as FlooringMaterialId)
      ? (rawSurfaces.floorMaterial as FlooringMaterialId)
      : analysis.floor.material;
  const floorPreset = FLOOR_MATERIALS.find((f) => f.id === floorMaterial) ?? FLOOR_MATERIALS[0];
  const floorColorTint = isValidHexColor(rawSurfaces.floorColorTint)
    ? rawSurfaces.floorColorTint.toUpperCase()
    : analysis.floor.colorTint ?? floorPreset.defaultTint;

  const ceilingFinish: CeilingFinishId =
    typeof rawSurfaces.ceilingFinish === 'string' &&
    VALID_CEILING_IDS.has(rawSurfaces.ceilingFinish as CeilingFinishId)
      ? (rawSurfaces.ceilingFinish as CeilingFinishId)
      : analysis.ceiling.finish;
  const ceilingPreset = CEILING_FINISHES.find((c) => c.id === ceilingFinish) ?? CEILING_FINISHES[0];

  const perWallOverrides: Partial<Record<WallSide, { color: string; surfaceType?: WallSurfaceType; roughness?: number }>> = {};
  if (rawSurfaces.walls && typeof rawSurfaces.walls === 'object') {
    for (const side of ['north', 'south', 'east', 'west'] as WallSide[]) {
      const cfg = (rawSurfaces.walls as Record<string, unknown>)[side] as Record<string, unknown> | undefined;
      if (cfg && isValidHexColor(cfg.color)) {
        perWallOverrides[side] = {
          color: cfg.color.toUpperCase(),
          ...(typeof cfg.surfaceType === 'string' && VALID_WALL_SURFACES.has(cfg.surfaceType as WallSurfaceType)
            ? { surfaceType: cfg.surfaceType as WallSurfaceType }
            : {}),
          ...(typeof cfg.roughness === 'number' && Number.isFinite(cfg.roughness)
            ? { roughness: clamp(cfg.roughness, 0.1, 1) }
            : {}),
        };
      }
    }
  }

  const rawLighting = (spec.lighting && typeof spec.lighting === 'object'
    ? spec.lighting
    : {}) as Record<string, unknown>;
  const lightingPreset: LightingPreset =
    typeof rawLighting.preset === 'string' && VALID_LIGHTING_IDS.has(rawLighting.preset as LightingPreset)
      ? (rawLighting.preset as LightingPreset)
      : analysis.lighting.preset;
  const lightBase = LIGHTING_PRESETS.find((l) => l.id === lightingPreset) ?? LIGHTING_PRESETS[0];

  const items: SceneItem[] = [];
  const warnings: string[] = [...analysis.uncertaintyWarnings];
  const rawItems = Array.isArray(spec.items) ? spec.items : [];
  let rejectedCount = 0;
  let deduplicatedCount = 0;

  rawItems.slice(0, 26).forEach((entry, idx) => {
    const it = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const assetId = typeof it.assetId === 'string' ? it.assetId.trim() : '';
    const asset = getAssetById(assetId);
    if (!asset || !asset.modelId) {
      rejectedCount += 1;
      return;
    }

    const baseItem = createSceneItemFromAsset(asset.id, dims, {
      id: `photo_item_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
      x: typeof it.x === 'number' && Number.isFinite(it.x) ? it.x : 0,
      y: typeof it.y === 'number' && Number.isFinite(it.y) ? it.y : undefined,
      z: typeof it.z === 'number' && Number.isFinite(it.z) ? it.z : 0,
      rotationY: typeof it.rotationY === 'number' && Number.isFinite(it.rotationY) ? it.rotationY : 0,
      scale: typeof it.scale === 'number' && Number.isFinite(it.scale) ? clamp(it.scale, 0.7, 1.35) : 1,
      variantId: typeof it.variantId === 'string' ? it.variantId : undefined,
    });
    if (!baseItem) return;

    if (isValidHexColor(it.color)) {
      baseItem.color = it.color.toUpperCase();
    }
    if (isValidHexColor(it.secondaryColor)) {
      baseItem.secondaryColor = it.secondaryColor.toUpperCase();
    }
    if (typeof it.materialType === 'string' && VALID_MATERIAL_TYPES.has(it.materialType as MaterialType)) {
      baseItem.materialOverride = { materialType: it.materialType as MaterialType };
    }
    const clamped = clampItemToRoom(baseItem, dims);
    const isDuplicateOverlap = items.some(
      (existing) =>
        existing.assetId === clamped.assetId &&
        Math.abs(existing.position.x - clamped.position.x) < 0.15 &&
        Math.abs(existing.position.y - clamped.position.y) < 0.15 &&
        Math.abs(existing.position.z - clamped.position.z) < 0.15
    );
    if (isDuplicateOverlap) {
      deduplicatedCount += 1;
      return;
    }
    items.push(clamped);
  });

  if (rejectedCount > 0) {
    warnings.push(`${rejectedCount} suggested object(s) did not match a valid 3D catalog asset and were omitted.`);
  }
  if (deduplicatedCount > 0) {
    warnings.push(`${deduplicatedCount} duplicate overlapping object(s) were removed automatically.`);
  }

  const roomType: RoomCategory =
    typeof spec.roomType === 'string' && VALID_ROOM_TYPES.has(spec.roomType as RoomCategory)
      ? (spec.roomType as RoomCategory)
      : analysis.roomType;

  const scene: SceneDocument = {
    id: `scene_photo_${Date.now()}`,
    name: typeof spec.name === 'string' && spec.name.trim() ? spec.name.trim().slice(0, 64) : fallbackName,
    roomType,
    dimensions: dims,
    openings,
    surfaces: {
      wallColor,
      wallFinish,
      wallSurfaceType,
      wallRoughness:
        typeof rawSurfaces.wallRoughness === 'number' && Number.isFinite(rawSurfaces.wallRoughness)
          ? clamp(rawSurfaces.wallRoughness, 0.15, 1)
          : 0.86,
      ...(Object.keys(perWallOverrides).length > 0 ? { walls: perWallOverrides } : {}),
      floorMaterial,
      floorColorTint,
      floorRoughness:
        typeof rawSurfaces.floorRoughness === 'number' && Number.isFinite(rawSurfaces.floorRoughness)
          ? clamp(rawSurfaces.floorRoughness, 0.1, 0.95)
          : 0.52,
      ceilingFinish,
      ceilingColor: isValidHexColor(rawSurfaces.ceilingColor)
        ? rawSurfaces.ceilingColor.toUpperCase()
        : ceilingPreset.color,
      showCeiling: true,
    },
    lighting: {
      preset: lightingPreset,
      brightness:
        typeof rawLighting.brightness === 'number' && Number.isFinite(rawLighting.brightness)
          ? clamp(rawLighting.brightness, 0.55, 1.5)
          : lightBase.brightness,
      exposure:
        typeof rawLighting.exposure === 'number' && Number.isFinite(rawLighting.exposure)
          ? clamp(rawLighting.exposure, 0.8, 1.35)
          : lightBase.exposure,
      warmth:
        typeof rawLighting.warmth === 'number' && Number.isFinite(rawLighting.warmth)
          ? clamp(rawLighting.warmth, 0, 1)
          : lightBase.warmth,
    },
    items,
    updatedAt: new Date().toISOString(),
  };

  const estimatedCostUsd = items.reduce((sum, item) => sum + item.priceUsd, 0);

  return {
    scene,
    rationale:
      typeof spec.rationale === 'string' && spec.rationale.trim()
        ? spec.rationale.trim()
        : 'Generated an editable 3D room from your uploaded photo analysis and real GRUHABUDDY catalog furniture.',
    warnings,
    budgetNote: typeof spec.budgetNote === 'string' ? spec.budgetNote : undefined,
    estimatedCostUsd,
    placedAssetCount: items.length,
    preservedOpeningsCount: openings.length,
  };
}

export function listCatalogSummaryForPrompt(): string {
  return ASSET_CATALOG.filter((a) => Boolean(a.modelId))
    .map(
      (a) =>
        `${a.id} | ${a.category} | "${a.name}" | est.${formatInr(usdToInr(a.priceUsd))} | ${a.dimensions.width}x${a.dimensions.depth}x${a.dimensions.height}m`
    )
    .join('\n');
}

/** Ultra-compact catalog string for fast vision room-analysis matching. */
export function buildCompactAnalysisCatalog(): string {
  return ASSET_CATALOG.filter((a) => Boolean(a.modelId))
    .map((a) => `${a.id}:${a.category}`)
    .join(', ');
}

/** Compact catalog string with dimensions & estimated INR price for fast scene JSON generation. */
export function buildCompactCatalogForPrompt(): string {
  return ASSET_CATALOG.filter((a) => Boolean(a.modelId))
    .map(
      (a) =>
        `${a.id}|${a.category}|${a.dimensions.width}x${a.dimensions.depth}x${a.dimensions.height}|est.${formatInr(usdToInr(a.priceUsd))}`
    )
    .join('\n');
}

const FINISHING_CATEGORIES = new Set(['lighting', 'decor']);

/**
 * Builds the immediate Stage 1-3 editable 3D room shell (dimensions, floor, walls,
 * ceiling, doors, and windows) from verified photo analysis with zero AI wait.
 */
export function buildInitialShellResult(
  analysis: PhotoRoomAnalysis,
  fallbackName?: string,
  roomTypeOverride?: RoomCategory
): PhotoTo3DResult {
  const dims = {
    width: clamp(analysis.dimensions.width, 3.0, 14.0),
    length: clamp(analysis.dimensions.length, 3.0, 14.0),
    height: clamp(analysis.dimensions.height, 2.4, 4.8),
  };

  const openings: WallOpening[] = analysis.openings.map((op) => {
    const span = op.wall === 'north' || op.wall === 'south' ? dims.width : dims.length;
    const w = clamp(op.width, 0.6, Math.max(0.8, span - 0.5));
    const h = clamp(op.height, 0.7, Math.max(0.9, dims.height - 0.2));
    const maxOffset = Math.max(0, span / 2 - w / 2 - 0.15);
    return {
      id: op.id,
      type: op.type,
      wall: op.wall,
      offset: Number(clamp(op.offset, -maxOffset, maxOffset).toFixed(2)),
      width: Number(w.toFixed(2)),
      height: Number(h.toFixed(2)),
      sillHeight: op.type === 'door' ? 0 : Number(clamp(op.sillHeight, 0, Math.max(0, dims.height - h - 0.1)).toFixed(2)),
    };
  });

  const floorPreset = FLOOR_MATERIALS.find((f) => f.id === analysis.floor.material) ?? FLOOR_MATERIALS[0];
  const ceilingPreset = CEILING_FINISHES.find((c) => c.id === analysis.ceiling.finish) ?? CEILING_FINISHES[0];
  const lightBase = LIGHTING_PRESETS.find((l) => l.id === analysis.lighting.preset) ?? LIGHTING_PRESETS[0];
  const resolvedRoomType = roomTypeOverride ?? analysis.roomType;
  const label = `${resolvedRoomType[0].toUpperCase()}${resolvedRoomType.slice(1)}`;

  const scene: SceneDocument = {
    id: `scene_photo_${Date.now()}`,
    name: fallbackName ?? `${label} Room Shell`,
    roomType: resolvedRoomType,
    dimensions: dims,
    openings,
    surfaces: {
      wallColor: isValidHexColor(analysis.walls.primaryColor) ? analysis.walls.primaryColor.toUpperCase() : '#ECE8E0',
      wallFinish: closestWallFinish(analysis.walls.primaryColor),
      wallSurfaceType: analysis.walls.surfaceType,
      wallRoughness: 0.86,
      floorMaterial: floorPreset.id,
      floorColorTint: isValidHexColor(analysis.floor.colorTint)
        ? analysis.floor.colorTint.toUpperCase()
        : floorPreset.defaultTint,
      floorRoughness: 0.52,
      ceilingFinish: ceilingPreset.id,
      ceilingColor: isValidHexColor(analysis.ceiling.color)
        ? analysis.ceiling.color.toUpperCase()
        : ceilingPreset.color,
      showCeiling: true,
    },
    lighting: {
      preset: lightBase.id,
      brightness: lightBase.brightness,
      exposure: lightBase.exposure,
      warmth: lightBase.warmth,
    },
    items: [],
    updatedAt: new Date().toISOString(),
  };

  return {
    scene,
    rationale: 'Building your room shell first—furniture, materials, lighting, and decor are being placed progressively.',
    warnings: [...analysis.uncertaintyWarnings],
    estimatedCostUsd: 0,
    placedAssetCount: 0,
    preservedOpeningsCount: openings.length,
  };
}

/**
 * Produces a Stage 4 intermediate result containing the room shell and core
 * furniture items while holding back finishing decor/lighting/material overrides
 * for Stage 5 progressive refinement.
 */
export function buildStage4PartialResult(full: PhotoTo3DResult): PhotoTo3DResult {
  const coreItems = full.scene.items
    .filter((item) => !FINISHING_CATEGORIES.has(item.category) && item.assetId !== 'asset_rug' && item.assetId !== 'asset_curtain')
    .map((item) => ({
      ...item,
      // Apply raw catalog default appearance in Stage 4; refined overrides arrive in Stage 5
      materialOverride: undefined,
    }));

  return {
    ...full,
    scene: {
      ...full.scene,
      items: coreItems,
      updatedAt: new Date().toISOString(),
    },
    rationale: 'Core furniture layout is placed. Applying final materials, lighting, and decorative styling…',
    estimatedCostUsd: coreItems.reduce((sum, item) => sum + item.priceUsd, 0),
    placedAssetCount: coreItems.length,
  };
}

/**
 * Merges a newer progressive Photo-to-3D result into the currently displayed editable
 * scene while preserving any item transforms the user has already tweaked inline.
 */
export function mergeProgressiveResult(
  current: PhotoTo3DResult | null,
  incoming: PhotoTo3DResult,
  userEditedItemIds: ReadonlySet<string>
): PhotoTo3DResult {
  if (!current || userEditedItemIds.size === 0) {
    return incoming;
  }
  const currentById = new Map(current.scene.items.map((it) => [it.id, it]));
  const mergedItems = incoming.scene.items.map((item) => {
    if (!userEditedItemIds.has(item.id)) return item;
    const edited = currentById.get(item.id);
    if (!edited) return item;
    return {
      ...item,
      position: edited.position,
      rotationY: edited.rotationY,
      scale: edited.scale,
    };
  });

  return {
    ...incoming,
    scene: {
      ...incoming.scene,
      id: current.scene.id,
      items: mergedItems,
      updatedAt: new Date().toISOString(),
    },
  };
}

