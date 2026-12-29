import {
  ASSET_CATALOG,
  CEILING_FINISHES,
  FLOOR_MATERIALS,
  LIGHTING_PRESETS,
  WALL_PALETTE,
  getAssetById,
} from './catalog';
import {
  DEFAULT_CURRENCY,
  DEFAULT_CURRENCY_SYMBOL,
  buildBudgetSummaryJson,
  getItemUnitPriceInr,
  hasCustomItemPrice,
  inrToUsd,
  usdToInr,
  type BudgetSummaryJson,
} from './currency';
import type {
  AssetCategory,
  BudgetAlternative,
  BudgetBreakdown,
  BudgetLineItem,
  CeilingFinishId,
  DesignCommand,
  FlooringMaterialId,
  LightingPreset,
  MaterialType,
  MeasurementUnit,
  PlotPlanInput,
  PlotPlanResult,
  RoomCategory,
  RoomDimensions,
  SceneDocument,
  SceneItem,
  WallFinishId,
  WallOpening,
  WallSide,
  WallSurfaceType,
} from '../types/scene';

const VALID_WALL_SURFACES = new Set<WallSurfaceType>([
  'plaster', 'wallpaper', 'marble', 'stone', 'wood', 'tiles', 'concrete',
]);
const VALID_MATERIAL_TYPES = new Set<MaterialType>([
  'default', 'fabric', 'linen', 'velvet', 'suede', 'leather', 'wood',
  'brushed_metal', 'metal', 'glass', 'marble', 'granite', 'stone',
  'concrete', 'ceramic', 'tiles', 'painted',
]);

const VALID_FLOOR_IDS = new Set<FlooringMaterialId>(FLOOR_MATERIALS.map((f) => f.id));
const VALID_WALL_IDS = new Set<WallFinishId>(WALL_PALETTE.map((w) => w.id));
const VALID_CEILING_IDS = new Set<CeilingFinishId>(CEILING_FINISHES.map((c) => c.id));
const VALID_LIGHTING_IDS = new Set<LightingPreset>(LIGHTING_PRESETS.map((l) => l.id));
const VALID_WALL_SIDES = new Set<WallSide>(['north', 'south', 'east', 'west']);
const VALID_CATEGORIES = new Set<AssetCategory>([
  'sofas', 'chairs', 'tables', 'beds', 'wardrobes', 'cabinets',
  'appliances', 'lighting', 'decor', 'openings', 'flooring', 'walls',
]);

export function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function formatDimension(meters: number, unit: MeasurementUnit): string {
  if (unit === 'imperial') {
    const feet = meters * 3.28084;
    return `${feet.toFixed(1)} ft`;
  }
  return `${meters.toFixed(2)} m`;
}

export function formatArea(sqm: number, unit: MeasurementUnit): string {
  if (unit === 'imperial') {
    return `${Math.round(sqm * 10.7639)} sq ft`;
  }
  return `${sqm.toFixed(1)} m²`;
}

export function clampItemToRoom(item: SceneItem, dims: RoomDimensions): SceneItem {
  const halfW = dims.width / 2;
  const halfL = dims.length / 2;
  const scale = clamp(item.scale, 0.6, 1.6);

  const cos = Math.abs(Math.cos(item.rotationY));
  const sin = Math.abs(Math.sin(item.rotationY));
  const effHalfW = ((item.dimensions.width * cos + item.dimensions.depth * sin) * scale) / 2;
  const effHalfD = ((item.dimensions.width * sin + item.dimensions.depth * cos) * scale) / 2;

  const pad = 0.08;
  const maxX = Math.max(0, halfW - Math.min(effHalfW, halfW - 0.1) - pad);
  const maxZ = Math.max(0, halfL - Math.min(effHalfD, halfL - 0.1) - pad);

  const nextX = clamp(item.position.x, -maxX, maxX);
  const nextZ = clamp(item.position.z, -maxZ, maxZ);

  let nextY = 0;
  if (item.ceilingMounted) {
    nextY = Math.max(1.85, dims.height - item.dimensions.height * scale * 0.9);
  } else if (item.wallMounted) {
    nextY = clamp(item.position.y, 0.4, Math.max(1.1, dims.height - 0.35));
  } else if (Number.isFinite(item.position.y)) {
    nextY = clamp(item.position.y, 0, Math.max(0.2, dims.height - 0.3));
  }

  return {
    ...item,
    scale,
    position: {
      x: Number(nextX.toFixed(3)),
      y: Number(nextY.toFixed(3)),
      z: Number(nextZ.toFixed(3)),
    },
  };
}

export function createSceneItemFromAsset(
  assetId: string,
  dims: RoomDimensions,
  options?: {
    id?: string;
    x?: number;
    y?: number;
    z?: number;
    rotationY?: number;
    scale?: number;
    variantId?: string;
  }
): SceneItem | null {
  const asset = getAssetById(assetId);
  if (!asset || !asset.modelId) return null;

  const variant =
    asset.variants.find((v) => v.id === options?.variantId) ?? asset.variants[0];

  const defaultY = asset.ceilingMounted
    ? dims.height - asset.dimensions.height * 0.9
    : asset.wallMounted
      ? 1.55
      : 0;

  const defaultZ = asset.wallMounted ? -dims.length / 2 + 0.06 : 0;

  const raw: SceneItem = {
    id: options?.id ?? `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    assetId: asset.id,
    modelId: asset.modelId,
    name: asset.name,
    category: asset.category,
    position: {
      x: options?.x ?? 0,
      y: options?.y ?? defaultY,
      z: options?.z ?? defaultZ,
    },
    rotationY: options?.rotationY ?? 0,
    scale: options?.scale ?? 1,
    variantId: variant.id,
    color: variant.color,
    secondaryColor: variant.secondaryColor,
    originalColor: variant.color,
    originalSecondaryColor: variant.secondaryColor,
    dimensions: { ...asset.dimensions },
    priceUsd: asset.priceUsd,
    wallMounted: asset.wallMounted,
    ceilingMounted: asset.ceilingMounted,
  };

  return clampItemToRoom(raw, dims);
}

export function createCustomRoomScene(params: {
  name: string;
  roomType: RoomCategory;
  width: number;
  length: number;
  height: number;
  windowCount: number;
  doorCount: number;
  wallFinish: WallFinishId;
  floorMaterial: FlooringMaterialId;
}): SceneDocument {
  const width = clamp(params.width, 3.0, 14.0);
  const length = clamp(params.length, 3.0, 14.0);
  const height = clamp(params.height, 2.4, 4.8);

  const openings: WallOpening[] = [];
  const winCount = clamp(Math.round(params.windowCount), 0, 3);
  for (let i = 0; i < winCount; i++) {
    const spread = winCount === 1 ? 0 : (i - (winCount - 1) / 2) * (length * 0.42);
    openings.push({
      id: `win_${i + 1}`,
      type: 'window',
      wall: 'west',
      offset: Number(clamp(spread, -length / 2 + 1.1, length / 2 - 1.1).toFixed(2)),
      width: Math.min(2.2, length * 0.36),
      height: Math.min(2.0, height - 0.55),
      sillHeight: 0.35,
    });
  }

  const doorCount = clamp(Math.round(params.doorCount), 0, 2);
  for (let i = 0; i < doorCount; i++) {
    const wall: WallSide = i === 0 ? 'east' : 'south';
    openings.push({
      id: `door_${i + 1}`,
      type: 'door',
      wall,
      offset: wall === 'east' ? length * 0.22 : -width * 0.22,
      width: 0.95,
      height: Math.min(2.15, height - 0.35),
      sillHeight: 0,
    });
  }

  const wallPreset = WALL_PALETTE.find((w) => w.id === params.wallFinish) ?? WALL_PALETTE[0];
  const floorPreset = FLOOR_MATERIALS.find((f) => f.id === params.floorMaterial) ?? FLOOR_MATERIALS[0];

  return {
    id: `scene_custom_${Date.now()}`,
    name: params.name.trim() || 'Custom Studio Room',
    roomType: params.roomType,
    dimensions: { width, length, height },
    openings,
    surfaces: {
      wallColor: wallPreset.color,
      wallFinish: wallPreset.id,
      floorMaterial: floorPreset.id,
      floorColorTint: floorPreset.defaultTint,
      ceilingFinish: 'matte_white',
      ceilingColor: '#F3F1EC',
      showCeiling: true,
    },
    lighting: {
      preset: 'morning_daylight',
      brightness: 1.12,
      exposure: 1.08,
      warmth: 0.38,
    },
    items: [],
    updatedAt: new Date().toISOString(),
  };
}

export function validateDesignCommand(raw: unknown): DesignCommand | null {
  if (!raw || typeof raw !== 'object') return null;
  const cmd = raw as Record<string, unknown>;
  const type = cmd.type;

  switch (type) {
    case 'set_wall_color': {
      if (!isValidHexColor(cmd.color)) return null;
      const result: Extract<DesignCommand, { type: 'set_wall_color' }> = {
        type: 'set_wall_color',
        color: cmd.color.trim(),
      };
      if (typeof cmd.finish === 'string' && VALID_WALL_IDS.has(cmd.finish as WallFinishId)) {
        result.finish = cmd.finish as WallFinishId;
      }
      if (typeof cmd.wallSide === 'string' && VALID_WALL_SIDES.has(cmd.wallSide as WallSide)) {
        result.wallSide = cmd.wallSide as WallSide;
      }
      if (
        typeof cmd.surfaceType === 'string' &&
        VALID_WALL_SURFACES.has(cmd.surfaceType as WallSurfaceType)
      ) {
        result.surfaceType = cmd.surfaceType as WallSurfaceType;
      }
      if (typeof cmd.roughness === 'number' && Number.isFinite(cmd.roughness)) {
        result.roughness = clamp(cmd.roughness, 0.1, 1);
      }
      if (
        typeof cmd.accentWallSide === 'string' &&
        VALID_WALL_SIDES.has(cmd.accentWallSide as WallSide) &&
        isValidHexColor(cmd.accentWallColor)
      ) {
        result.accentWallSide = cmd.accentWallSide as WallSide;
        result.accentWallColor = cmd.accentWallColor.trim();
      }
      return result;
    }
    case 'set_floor_material': {
      if (
        typeof cmd.material !== 'string' ||
        !VALID_FLOOR_IDS.has(cmd.material as FlooringMaterialId)
      ) {
        return null;
      }
      const result: Extract<DesignCommand, { type: 'set_floor_material' }> = {
        type: 'set_floor_material',
        material: cmd.material as FlooringMaterialId,
      };
      if (isValidHexColor(cmd.colorTint)) {
        result.colorTint = cmd.colorTint.trim();
      }
      if (typeof cmd.roughness === 'number' && Number.isFinite(cmd.roughness)) {
        result.roughness = clamp(cmd.roughness, 0.08, 1);
      }
      return result;
    }
    case 'set_ceiling_finish': {
      if (
        typeof cmd.finish !== 'string' ||
        !VALID_CEILING_IDS.has(cmd.finish as CeilingFinishId)
      ) {
        return null;
      }
      return {
        type: 'set_ceiling_finish',
        finish: cmd.finish as CeilingFinishId,
        ...(isValidHexColor(cmd.color) ? { color: cmd.color.trim() } : {}),
        ...(typeof cmd.showCeiling === 'boolean' ? { showCeiling: cmd.showCeiling } : {}),
      };
    }
    case 'set_lighting': {
      const result: Extract<DesignCommand, { type: 'set_lighting' }> = { type: 'set_lighting' };
      if (typeof cmd.preset === 'string' && VALID_LIGHTING_IDS.has(cmd.preset as LightingPreset)) {
        result.preset = cmd.preset as LightingPreset;
      }
      if (typeof cmd.brightness === 'number' && Number.isFinite(cmd.brightness)) {
        result.brightness = clamp(cmd.brightness, 0.5, 1.6);
      }
      if (typeof cmd.exposure === 'number' && Number.isFinite(cmd.exposure)) {
        result.exposure = clamp(cmd.exposure, 0.75, 1.45);
      }
      if (typeof cmd.warmth === 'number' && Number.isFinite(cmd.warmth)) {
        result.warmth = clamp(cmd.warmth, 0, 1);
      }
      if (typeof cmd.sunAzimuth === 'number' && Number.isFinite(cmd.sunAzimuth)) {
        result.sunAzimuth = ((cmd.sunAzimuth % 360) + 360) % 360;
      }
      if (typeof cmd.sunElevation === 'number' && Number.isFinite(cmd.sunElevation)) {
        result.sunElevation = clamp(cmd.sunElevation, 5, 85);
      }
      if (typeof cmd.sunIntensity === 'number' && Number.isFinite(cmd.sunIntensity)) {
        result.sunIntensity = clamp(cmd.sunIntensity, 0, 2.2);
      }
      if (typeof cmd.ambientIntensity === 'number' && Number.isFinite(cmd.ambientIntensity)) {
        result.ambientIntensity = clamp(cmd.ambientIntensity, 0.1, 1.5);
      }
      if (typeof cmd.ceilingLightIntensity === 'number' && Number.isFinite(cmd.ceilingLightIntensity)) {
        result.ceilingLightIntensity = clamp(cmd.ceilingLightIntensity, 0, 2);
      }
      if (typeof cmd.pendantLightIntensity === 'number' && Number.isFinite(cmd.pendantLightIntensity)) {
        result.pendantLightIntensity = clamp(cmd.pendantLightIntensity, 0, 2);
      }
      if (typeof cmd.spotLightIntensity === 'number' && Number.isFinite(cmd.spotLightIntensity)) {
        result.spotLightIntensity = clamp(cmd.spotLightIntensity, 0, 2.5);
      }
      if (typeof cmd.artificialColorTemp === 'number' && Number.isFinite(cmd.artificialColorTemp)) {
        result.artificialColorTemp = clamp(cmd.artificialColorTemp, 2000, 6500);
      }
      if (isValidHexColor(cmd.artificialColor)) {
        result.artificialColor = cmd.artificialColor.trim();
      }
      if (typeof cmd.whiteBalance === 'number' && Number.isFinite(cmd.whiteBalance)) {
        result.whiteBalance = clamp(cmd.whiteBalance, -1, 1);
      }
      if (typeof cmd.shadowSoftness === 'number' && Number.isFinite(cmd.shadowSoftness)) {
        result.shadowSoftness = clamp(cmd.shadowSoftness, 1, 4);
      }
      if (cmd.qualityMode === 'preview' || cmd.qualityMode === 'high') {
        result.qualityMode = cmd.qualityMode;
      }
      return result;
    }
    case 'add_item': {
      if (typeof cmd.assetId !== 'string') return null;
      const asset = getAssetById(cmd.assetId);
      if (!asset || !asset.modelId) return null;
      return {
        type: 'add_item',
        assetId: asset.id,
        ...(typeof cmd.x === 'number' && Number.isFinite(cmd.x) ? { x: cmd.x } : {}),
        ...(typeof cmd.z === 'number' && Number.isFinite(cmd.z) ? { z: cmd.z } : {}),
        ...(typeof cmd.rotationY === 'number' && Number.isFinite(cmd.rotationY)
          ? { rotationY: cmd.rotationY }
          : {}),
        ...(typeof cmd.variantId === 'string' ? { variantId: cmd.variantId } : {}),
      };
    }
    case 'replace_item': {
      if (typeof cmd.newAssetId !== 'string') return null;
      const asset = getAssetById(cmd.newAssetId);
      if (!asset || !asset.modelId) return null;
      return {
        type: 'replace_item',
        newAssetId: asset.id,
        ...(typeof cmd.targetItemId === 'string' ? { targetItemId: cmd.targetItemId } : {}),
        ...(typeof cmd.targetCategory === 'string' &&
        VALID_CATEGORIES.has(cmd.targetCategory as AssetCategory)
          ? { targetCategory: cmd.targetCategory as AssetCategory }
          : {}),
        ...(typeof cmd.variantId === 'string' ? { variantId: cmd.variantId } : {}),
      };
    }
    case 'move_item': {
      if (
        typeof cmd.itemId !== 'string' ||
        typeof cmd.x !== 'number' ||
        typeof cmd.z !== 'number' ||
        !Number.isFinite(cmd.x) ||
        !Number.isFinite(cmd.z)
      ) {
        return null;
      }
      return {
        type: 'move_item',
        itemId: cmd.itemId,
        x: cmd.x,
        z: cmd.z,
        ...(typeof cmd.y === 'number' && Number.isFinite(cmd.y) ? { y: cmd.y } : {}),
        ...(typeof cmd.rotationY === 'number' && Number.isFinite(cmd.rotationY)
          ? { rotationY: cmd.rotationY }
          : {}),
      };
    }
    case 'scale_item': {
      if (
        typeof cmd.itemId !== 'string' ||
        typeof cmd.scale !== 'number' ||
        !Number.isFinite(cmd.scale)
      ) {
        return null;
      }
      return {
        type: 'scale_item',
        itemId: cmd.itemId,
        scale: clamp(cmd.scale, 0.6, 1.6),
      };
    }
    case 'recolor_item': {
      if (!isValidHexColor(cmd.color)) return null;
      return {
        type: 'recolor_item',
        color: cmd.color.trim(),
        ...(isValidHexColor(cmd.secondaryColor)
          ? { secondaryColor: cmd.secondaryColor.trim() }
          : {}),
        ...(typeof cmd.materialType === 'string' &&
        VALID_MATERIAL_TYPES.has(cmd.materialType as MaterialType)
          ? { materialType: cmd.materialType as MaterialType }
          : {}),
        ...(typeof cmd.itemId === 'string' ? { itemId: cmd.itemId } : {}),
        ...(typeof cmd.targetCategory === 'string' &&
        VALID_CATEGORIES.has(cmd.targetCategory as AssetCategory)
          ? { targetCategory: cmd.targetCategory as AssetCategory }
          : {}),
      };
    }
    case 'remove_item': {
      if (typeof cmd.itemId !== 'string') return null;
      return { type: 'remove_item', itemId: cmd.itemId };
    }
    case 'resize_room': {
      return {
        type: 'resize_room',
        ...(typeof cmd.width === 'number' && Number.isFinite(cmd.width)
          ? { width: clamp(cmd.width, 3, 14) }
          : {}),
        ...(typeof cmd.length === 'number' && Number.isFinite(cmd.length)
          ? { length: clamp(cmd.length, 3, 14) }
          : {}),
        ...(typeof cmd.height === 'number' && Number.isFinite(cmd.height)
          ? { height: clamp(cmd.height, 2.4, 4.8) }
          : {}),
      };
    }
    case 'auto_arrange':
      return { type: 'auto_arrange' };
    default:
      return null;
  }
}

export function summarizeCommand(cmd: DesignCommand): string {
  switch (cmd.type) {
    case 'set_wall_color':
      return `Updated wall finish to ${cmd.color}`;
    case 'set_floor_material':
      return `Changed flooring to ${cmd.material.replace(/_/g, ' ')}`;
    case 'set_ceiling_finish':
      return `Set ceiling to ${cmd.finish.replace(/_/g, ' ')}`;
    case 'set_lighting':
      return cmd.preset
        ? `Switched lighting to ${cmd.preset.replace(/_/g, ' ')}`
        : 'Adjusted scene lighting and exposure';
    case 'add_item': {
      const asset = getAssetById(cmd.assetId);
      return `Added ${asset?.name ?? cmd.assetId}`;
    }
    case 'replace_item': {
      const asset = getAssetById(cmd.newAssetId);
      return `Replaced ${cmd.targetCategory ?? 'piece'} with ${asset?.name ?? cmd.newAssetId}`;
    }
    case 'move_item':
      return 'Repositioned furniture piece';
    case 'scale_item':
      return `Scaled furniture piece to ${Math.round(cmd.scale * 100)}%`;
    case 'recolor_item':
      return `Updated finish colour to ${cmd.color}`;
    case 'remove_item':
      return 'Removed furniture piece';
    case 'resize_room':
      return 'Updated room dimensions';
    case 'auto_arrange':
      return 'Balanced furniture alignment and spacing';
  }
}

export function applyCommand(scene: SceneDocument, command: DesignCommand): SceneDocument {
  const now = new Date().toISOString();

  switch (command.type) {
    case 'set_wall_color': {
      if (command.wallSide) {
        const prevWall = scene.surfaces.walls?.[command.wallSide];
        return {
          ...scene,
          updatedAt: now,
          surfaces: {
            ...scene.surfaces,
            walls: {
              ...(scene.surfaces.walls ?? {}),
              [command.wallSide]: {
                color: command.color,
                surfaceType:
                  command.surfaceType ?? prevWall?.surfaceType ?? scene.surfaces.wallSurfaceType ?? 'plaster',
                roughness:
                  command.roughness ?? prevWall?.roughness ?? scene.surfaces.wallRoughness ?? 0.9,
              },
            },
          },
        };
      }
      return {
        ...scene,
        updatedAt: now,
        surfaces: {
          ...scene.surfaces,
          wallColor: command.color,
          ...(command.finish ? { wallFinish: command.finish } : {}),
          ...(command.surfaceType ? { wallSurfaceType: command.surfaceType } : {}),
          ...(command.roughness !== undefined ? { wallRoughness: command.roughness } : {}),
          ...(command.accentWallSide
            ? {
                accentWallSide: command.accentWallSide,
                accentWallColor: command.accentWallColor,
              }
            : {}),
        },
      };
    }

    case 'set_floor_material': {
      const floorInfo = FLOOR_MATERIALS.find((f) => f.id === command.material);
      return {
        ...scene,
        updatedAt: now,
        surfaces: {
          ...scene.surfaces,
          floorMaterial: command.material,
          floorColorTint: command.colorTint ?? floorInfo?.defaultTint ?? scene.surfaces.floorColorTint,
          ...(command.roughness !== undefined ? { floorRoughness: command.roughness } : {}),
        },
      };
    }

    case 'set_ceiling_finish': {
      const ceilInfo = CEILING_FINISHES.find((c) => c.id === command.finish);
      return {
        ...scene,
        updatedAt: now,
        surfaces: {
          ...scene.surfaces,
          ceilingFinish: command.finish,
          ceilingColor: command.color ?? ceilInfo?.color ?? scene.surfaces.ceilingColor,
          ...(typeof command.showCeiling === 'boolean'
            ? { showCeiling: command.showCeiling }
            : {}),
        },
      };
    }

    case 'set_lighting': {
      const presetInfo = command.preset
        ? LIGHTING_PRESETS.find((p) => p.id === command.preset)
        : undefined;
      return {
        ...scene,
        updatedAt: now,
        lighting: {
          ...scene.lighting,
          preset: command.preset ?? scene.lighting.preset,
          brightness: command.brightness ?? presetInfo?.brightness ?? scene.lighting.brightness,
          exposure: command.exposure ?? presetInfo?.exposure ?? scene.lighting.exposure,
          warmth: command.warmth ?? presetInfo?.warmth ?? scene.lighting.warmth,
          sunAzimuth: command.sunAzimuth ?? presetInfo?.sunAzimuth ?? scene.lighting.sunAzimuth,
          sunElevation: command.sunElevation ?? presetInfo?.sunElevation ?? scene.lighting.sunElevation,
          sunIntensity: command.sunIntensity ?? presetInfo?.sunIntensity ?? scene.lighting.sunIntensity,
          ambientIntensity:
            command.ambientIntensity ?? presetInfo?.ambientIntensity ?? scene.lighting.ambientIntensity,
          ceilingLightIntensity:
            command.ceilingLightIntensity ??
            presetInfo?.ceilingLightIntensity ??
            scene.lighting.ceilingLightIntensity,
          pendantLightIntensity:
            command.pendantLightIntensity ??
            presetInfo?.pendantLightIntensity ??
            scene.lighting.pendantLightIntensity,
          spotLightIntensity:
            command.spotLightIntensity ??
            presetInfo?.spotLightIntensity ??
            scene.lighting.spotLightIntensity,
          artificialColorTemp:
            command.artificialColorTemp ??
            presetInfo?.artificialColorTemp ??
            scene.lighting.artificialColorTemp,
          ...(command.artificialColor !== undefined
            ? { artificialColor: command.artificialColor }
            : command.preset
              ? { artificialColor: undefined }
              : {}),
          whiteBalance: command.whiteBalance ?? scene.lighting.whiteBalance,
          shadowSoftness: command.shadowSoftness ?? scene.lighting.shadowSoftness,
          qualityMode: command.qualityMode ?? scene.lighting.qualityMode,
        },
      };
    }

    case 'add_item': {
      const newItem = createSceneItemFromAsset(command.assetId, scene.dimensions, {
        x: command.x,
        z: command.z,
        rotationY: command.rotationY,
        variantId: command.variantId,
      });
      if (!newItem) return scene;
      return {
        ...scene,
        updatedAt: now,
        items: [...scene.items, newItem],
      };
    }

    case 'replace_item': {
      const idx = scene.items.findIndex((i) =>
        command.targetItemId
          ? i.id === command.targetItemId
          : command.targetCategory
            ? i.category === command.targetCategory
            : false
      );
      if (idx === -1) {
        const added = createSceneItemFromAsset(command.newAssetId, scene.dimensions, {
          variantId: command.variantId,
        });
        return added
          ? { ...scene, updatedAt: now, items: [...scene.items, added] }
          : scene;
      }
      const existing = scene.items[idx];
      const replacement = createSceneItemFromAsset(command.newAssetId, scene.dimensions, {
        id: existing.id,
        x: existing.position.x,
        y: existing.position.y,
        z: existing.position.z,
        rotationY: existing.rotationY,
        variantId: command.variantId,
      });
      if (!replacement) return scene;
      const nextItems = [...scene.items];
      nextItems[idx] = replacement;
      return { ...scene, updatedAt: now, items: nextItems };
    }

    case 'move_item': {
      const nextItems = scene.items.map((item) => {
        if (item.id !== command.itemId || item.locked) return item;
        return clampItemToRoom(
          {
            ...item,
            position: {
              x: command.x,
              y: command.y ?? item.position.y,
              z: command.z,
            },
            rotationY: command.rotationY ?? item.rotationY,
          },
          scene.dimensions
        );
      });
      return { ...scene, updatedAt: now, items: nextItems };
    }

    case 'scale_item': {
      const nextItems = scene.items.map((item) =>
        item.id === command.itemId && !item.locked
          ? clampItemToRoom({ ...item, scale: command.scale }, scene.dimensions)
          : item
      );
      return { ...scene, updatedAt: now, items: nextItems };
    }

    case 'recolor_item': {
      const nextItems = scene.items.map((item) => {
        const matches = command.itemId
          ? item.id === command.itemId
          : command.targetCategory
            ? item.category === command.targetCategory
            : false;
        if (!matches || item.locked) return item;
        return {
          ...item,
          color: command.color,
          ...(command.secondaryColor ? { secondaryColor: command.secondaryColor } : {}),
          ...(command.materialType
            ? {
                materialOverride: {
                  ...(item.materialOverride ?? {}),
                  materialType: command.materialType,
                },
              }
            : {}),
        };
      });
      return { ...scene, updatedAt: now, items: nextItems };
    }

    case 'remove_item':
      return {
        ...scene,
        updatedAt: now,
        items: scene.items.filter((i) => i.id !== command.itemId),
      };

    case 'resize_room': {
      const nextDims: RoomDimensions = {
        width: clamp(command.width ?? scene.dimensions.width, 3, 14),
        length: clamp(command.length ?? scene.dimensions.length, 3, 14),
        height: clamp(command.height ?? scene.dimensions.height, 2.4, 4.8),
      };
      return {
        ...scene,
        updatedAt: now,
        dimensions: nextDims,
        items: scene.items.map((item) => clampItemToRoom(item, nextDims)),
      };
    }

    case 'auto_arrange': {
      // Gently align primary seating/focal items along symmetrical architectural grid
      const nextItems = scene.items.map((item) => {
        if (item.modelId === 'rug_woven') {
          return clampItemToRoom({ ...item, position: { ...item.position, x: 0, z: 0 } }, scene.dimensions);
        }
        if (item.modelId === 'coffee_table_travertine') {
          return clampItemToRoom(
            { ...item, position: { ...item.position, x: 0, z: 0.1 }, rotationY: 0 },
            scene.dimensions
          );
        }
        if (item.category === 'sofas') {
          return clampItemToRoom(
            {
              ...item,
              position: { ...item.position, x: 0, z: -scene.dimensions.length * 0.22 },
              rotationY: 0,
            },
            scene.dimensions
          );
        }
        return clampItemToRoom(item, scene.dimensions);
      });
      return { ...scene, updatedAt: now, items: nextItems };
    }
  }
}

export function applyCommands(
  scene: SceneDocument,
  commands: DesignCommand[]
): { scene: SceneDocument; summaries: string[] } {
  let current = scene;
  const summaries: string[] = [];
  for (const cmd of commands) {
    current = applyCommand(current, cmd);
    summaries.push(summarizeCommand(cmd));
  }
  return { scene: current, summaries };
}

export function snapValue(value: number, step: number): number {
  if (!Number.isFinite(step) || step <= 0) return value;
  return Number((Math.round(value / step) * step).toFixed(3));
}

function getEffectiveHalfExtents(item: SceneItem): { hw: number; hd: number } {
  const cos = Math.abs(Math.cos(item.rotationY));
  const sin = Math.abs(Math.sin(item.rotationY));
  const hw = ((item.dimensions.width * cos + item.dimensions.depth * sin) * item.scale) / 2;
  const hd = ((item.dimensions.width * sin + item.dimensions.depth * cos) * item.scale) / 2;
  return { hw, hd };
}

/**
 * Checks whether floor-standing furniture pieces overlap using rotated bounding footprints.
 * Excludes flat rugs, wall-mounted art, and ceiling-mounted fixtures so valid layering never warns.
 */
export function detectItemCollisions(
  scene: SceneDocument,
  targetItemId?: string
): { collidingIds: string[]; pairs: Array<[string, string]> } {
  const candidates = scene.items.filter(
    (item) => !item.hidden && !item.wallMounted && !item.ceilingMounted && item.modelId !== 'rug_woven'
  );
  const collidingSet = new Set<string>();
  const pairs: Array<[string, string]> = [];
  const margin = 0.04;

  for (let i = 0; i < candidates.length; i++) {
    const a = candidates[i];
    const ea = getEffectiveHalfExtents(a);
    for (let j = i + 1; j < candidates.length; j++) {
      const b = candidates[j];
      if (targetItemId && a.id !== targetItemId && b.id !== targetItemId) continue;
      const lampOnTable =
        (a.modelId === 'table_lamp_ceramic' && b.modelId === 'side_table_plinth') ||
        (b.modelId === 'table_lamp_ceramic' && a.modelId === 'side_table_plinth');
      if (lampOnTable) continue;

      const eb = getEffectiveHalfExtents(b);
      const overlapX = Math.abs(a.position.x - b.position.x) < ea.hw + eb.hw - margin;
      const overlapZ = Math.abs(a.position.z - b.position.z) < ea.hd + eb.hd - margin;
      if (overlapX && overlapZ) {
        collidingSet.add(a.id);
        collidingSet.add(b.id);
        pairs.push([a.id, b.id]);
      }
    }
  }

  return { collidingIds: Array.from(collidingSet), pairs };
}

const FLOOR_COST_PER_SQM: Record<FlooringMaterialId, number> = {
  european_oak: 95,
  herringbone_oak: 125,
  smoked_walnut: 118,
  honed_travertine: 145,
  terrazzo_stone: 132,
  microcement: 88,
};

function computeBudgetCore(
  scene: SceneDocument,
  options: {
    targetBudgetUsd?: number;
    targetBudgetInr?: number;
    includeInstallation?: boolean;
  }
): BudgetBreakdown {
  const includeInstallation = Boolean(options.includeInstallation);
  let furnitureUsd = 0;
  let lightingUsd = 0;
  let furnitureInr = 0;
  let lightingInr = 0;

  const catMap = new Map<string, { amountUsd: number; amountInr: number; count: number }>();
  const lineMap = new Map<string, BudgetLineItem>();

  for (const item of scene.items) {
    const unitUsd =
      typeof item.customPriceUsd === 'number' && Number.isFinite(item.customPriceUsd) && item.customPriceUsd >= 0
        ? item.customPriceUsd
        : item.priceUsd;
    const unitInr = getItemUnitPriceInr(item);
    const priceType: 'estimated' | 'custom' = hasCustomItemPrice(item) ? 'custom' : 'estimated';

    if (item.category === 'lighting') {
      lightingUsd += unitUsd;
      lightingInr += unitInr;
    } else {
      furnitureUsd += unitUsd;
      furnitureInr += unitInr;
    }

    const existing = catMap.get(item.category) ?? { amountUsd: 0, amountInr: 0, count: 0 };
    catMap.set(item.category, {
      amountUsd: existing.amountUsd + unitUsd,
      amountInr: existing.amountInr + unitInr,
      count: existing.count + 1,
    });

    const baseName = item.name.replace(/(\s+Copy)+$/i, '').trim() || item.name.trim();
    const lineKey = `${baseName.toLowerCase()}|${unitInr}|${priceType}`;
    const existingLine = lineMap.get(lineKey);
    if (existingLine) {
      existingLine.quantity += 1;
      existingLine.totalPriceInr = existingLine.quantity * existingLine.unitPriceInr;
      existingLine.itemIds.push(item.id);
    } else {
      lineMap.set(lineKey, {
        key: lineKey,
        item: baseName,
        category: item.category,
        quantity: 1,
        unitPriceInr: unitInr,
        totalPriceInr: unitInr,
        priceType,
        itemIds: [item.id],
      });
    }
  }

  const floorArea = scene.dimensions.width * scene.dimensions.length;
  const wallArea =
    2 * (scene.dimensions.width + scene.dimensions.length) * scene.dimensions.height;
  const floorUnitCost = FLOOR_COST_PER_SQM[scene.surfaces.floorMaterial] ?? 95;
  const flooringUsd = Math.round(floorArea * floorUnitCost);
  const wallFinishUsd = Math.round(wallArea * 18);
  const flooringInr = usdToInr(flooringUsd);
  const wallFinishInr = usdToInr(wallFinishUsd);

  const subtotalUsd = furnitureUsd + lightingUsd + flooringUsd + wallFinishUsd;
  const installationUsd = includeInstallation ? Math.round(subtotalUsd * 0.12) : 0;
  const totalUsd = subtotalUsd + installationUsd;

  const subtotalInr = furnitureInr + lightingInr + flooringInr + wallFinishInr;
  const installationInr = includeInstallation ? Math.round(subtotalInr * 0.12) : 0;
  const totalInr = subtotalInr + installationInr;

  const validTargetInr =
    typeof options.targetBudgetInr === 'number' && Number.isFinite(options.targetBudgetInr) && options.targetBudgetInr > 0
      ? Math.round(options.targetBudgetInr)
      : typeof options.targetBudgetUsd === 'number' && Number.isFinite(options.targetBudgetUsd) && options.targetBudgetUsd > 0
        ? usdToInr(options.targetBudgetUsd)
        : undefined;

  const validTargetUsd =
    typeof options.targetBudgetUsd === 'number' && Number.isFinite(options.targetBudgetUsd) && options.targetBudgetUsd > 0
      ? Math.round(options.targetBudgetUsd)
      : validTargetInr !== undefined
        ? inrToUsd(validTargetInr)
        : undefined;

  const remainingUsd = validTargetUsd !== undefined ? validTargetUsd - totalUsd : undefined;
  const remainingInr = validTargetInr !== undefined ? validTargetInr - totalInr : undefined;
  const budgetStatus: BudgetBreakdown['budgetStatus'] =
    validTargetInr === undefined
      ? 'no_budget_set'
      : totalInr <= validTargetInr
        ? 'within_budget'
        : 'budget_exceeded';

  const alternatives: BudgetAlternative[] = [];
  for (const item of scene.items) {
    const effUsd =
      typeof item.customPriceUsd === 'number' && Number.isFinite(item.customPriceUsd) && item.customPriceUsd >= 0
        ? item.customPriceUsd
        : item.priceUsd;
    const effInr = getItemUnitPriceInr(item);
    const cheaper = ASSET_CATALOG.filter(
      (a) =>
        Boolean(a.modelId) &&
        a.category === item.category &&
        a.id !== item.assetId &&
        usdToInr(a.priceUsd) < effInr
    ).sort((a, b) => a.priceUsd - b.priceUsd)[0];

    if (cheaper) {
      const sugInr = usdToInr(cheaper.priceUsd);
      alternatives.push({
        existingItemId: item.id,
        existingName: item.name,
        existingPriceUsd: effUsd,
        existingPriceInr: effInr,
        suggestedAssetId: cheaper.id,
        suggestedName: cheaper.name,
        suggestedPriceUsd: cheaper.priceUsd,
        suggestedPriceInr: sugInr,
        savingsUsd: Math.max(0, effUsd - cheaper.priceUsd),
        savingsInr: Math.max(0, effInr - sugInr),
      });
    }
  }
  alternatives.sort((a, b) => b.savingsInr - a.savingsInr);

  const byCategory = Array.from(catMap.entries())
    .map(([category, info]) => ({ category, ...info }))
    .sort((a, b) => b.amountInr - a.amountInr);

  const lineItems = Array.from(lineMap.values()).sort((a, b) => b.totalPriceInr - a.totalPriceInr);

  return {
    currency: DEFAULT_CURRENCY,
    currencySymbol: DEFAULT_CURRENCY_SYMBOL,
    furnitureUsd,
    flooringUsd,
    wallFinishUsd,
    lightingUsd,
    installationUsd,
    totalUsd,
    targetBudgetUsd: validTargetUsd,
    remainingUsd,
    furnitureInr,
    flooringInr,
    wallFinishInr,
    lightingInr,
    installationInr,
    totalInr,
    targetBudgetInr: validTargetInr,
    remainingInr,
    budgetStatus,
    overBudget: budgetStatus === 'budget_exceeded',
    lineItems,
    byCategory,
    alternatives: alternatives.slice(0, 6),
  };
}

export function computeBudgetBreakdown(
  scene: SceneDocument,
  targetBudgetUsd?: number,
  includeInstallation = false
): BudgetBreakdown {
  return computeBudgetCore(scene, { targetBudgetUsd, includeInstallation });
}

export function computeBudgetBreakdownInr(
  scene: SceneDocument,
  targetBudgetInr?: number,
  includeInstallation = false
): BudgetBreakdown {
  return computeBudgetCore(scene, { targetBudgetInr, includeInstallation });
}

export function buildSceneBudgetJson(budget: BudgetBreakdown): BudgetSummaryJson {
  const entries = [
    ...budget.lineItems.map((line) => ({
      item: line.item,
      quantity: line.quantity,
      price_inr: line.unitPriceInr,
    })),
    ...(budget.flooringInr > 0
      ? [{ item: 'Flooring (estimated)', quantity: 1, price_inr: budget.flooringInr }]
      : []),
    ...(budget.wallFinishInr > 0
      ? [{ item: 'Wall finishes (estimated)', quantity: 1, price_inr: budget.wallFinishInr }]
      : []),
    ...(budget.installationInr > 0
      ? [{ item: 'Installation & labour (12% est.)', quantity: 1, price_inr: budget.installationInr }]
      : []),
  ];
  return buildBudgetSummaryJson(entries, budget.targetBudgetInr ?? null);
}

/** Finds a collision-free floor position when adding new furniture to an occupied room. */
export function findOpenPlacementSpot(
  scene: SceneDocument,
  assetId: string
): { x: number; z: number } {
  const asset = getAssetById(assetId);
  if (!asset || !asset.modelId || asset.modelId === 'rug_woven' || asset.ceilingMounted) {
    return { x: 0, z: 0 };
  }
  if (asset.wallMounted) {
    return { x: 0, z: -scene.dimensions.length / 2 + 0.06 };
  }

  const obstacles = scene.items.filter(
    (i) => !i.hidden && !i.wallMounted && !i.ceilingMounted && i.modelId !== 'rug_woven'
  );
  if (obstacles.length === 0) return { x: 0, z: 0 };

  const halfW = asset.dimensions.width / 2;
  const halfD = asset.dimensions.depth / 2;
  const maxX = Math.max(0.2, scene.dimensions.width / 2 - halfW - 0.16);
  const maxZ = Math.max(0.2, scene.dimensions.length / 2 - halfD - 0.16);

  const candidates: Array<{ x: number; z: number }> = [{ x: 0, z: 0 }];
  const step = 0.55;
  for (let z = -maxZ; z <= maxZ; z += step) {
    for (let x = -maxX; x <= maxX; x += step) {
      candidates.push({ x: Number(x.toFixed(2)), z: Number(z.toFixed(2)) });
    }
  }
  // Prefer open spots nearest to room center
  candidates.sort((a, b) => a.x * a.x + a.z * a.z - (b.x * b.x + b.z * b.z));

  for (const spot of candidates) {
    const blocked = obstacles.some((obs) => {
      const e = getEffectiveHalfExtents(obs);
      return (
        Math.abs(spot.x - obs.position.x) < halfW + e.hw + 0.12 &&
        Math.abs(spot.z - obs.position.z) < halfD + e.hd + 0.12
      );
    });
    if (!blocked) return spot;
  }

  // Fallback near front-right corner if room is densely furnished
  return { x: Number((maxX * 0.65).toFixed(2)), z: Number((maxZ * 0.65).toFixed(2)) };
}

export type AlignmentTarget = 'north' | 'south' | 'east' | 'west' | 'center';

/** Snaps an item flush against a chosen room wall or centers it cleanly. */
export function alignItemToWall(
  item: SceneItem,
  dims: RoomDimensions,
  target: AlignmentTarget
): SceneItem {
  const { hw, hd } = getEffectiveHalfExtents(item);
  const pad = 0.08;
  let nextX = item.position.x;
  let nextZ = item.position.z;

  if (target === 'north') nextZ = -dims.length / 2 + hd + pad;
  else if (target === 'south') nextZ = dims.length / 2 - hd - pad;
  else if (target === 'west') nextX = -dims.width / 2 + hw + pad;
  else if (target === 'east') nextX = dims.width / 2 - hw - pad;
  else {
    nextX = 0;
    nextZ = 0;
  }

  return clampItemToRoom(
    { ...item, position: { x: nextX, y: item.position.y, z: nextZ } },
    dims
  );
}

/** Real-world edge-to-wall clearances in meters for live dimension indicators. */
export function getWallClearances(
  item: SceneItem,
  dims: RoomDimensions
): { north: number; south: number; west: number; east: number } {
  const { hw, hd } = getEffectiveHalfExtents(item);
  return {
    north: Number(Math.max(0, item.position.z - hd - -dims.length / 2).toFixed(2)),
    south: Number(Math.max(0, dims.length / 2 - (item.position.z + hd)).toFixed(2)),
    west: Number(Math.max(0, item.position.x - hw - -dims.width / 2).toFixed(2)),
    east: Number(Math.max(0, dims.width / 2 - (item.position.x + hw)).toFixed(2)),
  };
}

export function estimateSceneBudget(scene: SceneDocument): number {
  return computeBudgetBreakdown(scene).totalUsd;
}

export function duplicateSceneItem(scene: SceneDocument, itemId: string): { scene: SceneDocument; newId: string | null } {
  const target = scene.items.find((i) => i.id === itemId);
  if (!target) return { scene, newId: null };
  const newId = `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const copy = clampItemToRoom(
    {
      ...target,
      id: newId,
      name: `${target.name} Copy`,
      position: {
        x: target.position.x + 0.55,
        y: target.position.y,
        z: target.position.z + 0.45,
      },
    },
    scene.dimensions
  );
  return {
    scene: {
      ...scene,
      updatedAt: new Date().toISOString(),
      items: [...scene.items, copy],
    },
    newId,
  };
}

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

export function createHistory<T>(initial: T): HistoryState<T> {
  return { past: [], present: initial, future: [] };
}

export function pushHistory<T>(history: HistoryState<T>, next: T, maxPast = 30): HistoryState<T> {
  const past = [...history.past, history.present].slice(-maxPast);
  return { past, present: next, future: [] };
}

export function undoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  const past = history.past.slice(0, -1);
  return {
    past,
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  const future = history.future.slice(1);
  return {
    past: [...history.past, history.present],
    present: next,
    future,
  };
}

export function calculatePlotPlan(input: PlotPlanInput): PlotPlanResult {
  const plotAreaSqm = Math.max(1, input.plotWidth * input.plotLength);
  const buildableWidth = Number(Math.max(0, input.plotWidth - input.sideSetback * 2).toFixed(2));
  const buildableLength = Number(
    Math.max(0, input.plotLength - input.frontSetback - input.rearSetback).toFixed(2)
  );
  const groundFootprintSqm = Number((buildableWidth * buildableLength).toFixed(1));
  const floors = clamp(Math.round(input.floors), 1, 5);
  const totalBuiltUpSqm = Number((groundFootprintSqm * floors).toFixed(1));
  const coveragePercent = Number(((groundFootprintSqm / plotAreaSqm) * 100).toFixed(1));
  const estimatedFar = Number((totalBuiltUpSqm / plotAreaSqm).toFixed(2));

  if (buildableWidth < 4 || buildableLength < 4) {
    return {
      plotAreaSqm,
      buildableWidth,
      buildableLength,
      groundFootprintSqm,
      totalBuiltUpSqm,
      coveragePercent,
      estimatedFar,
      allocations: [],
      valid: false,
      warning: 'Setbacks leave less than 4 m of buildable width or depth. Reduce setbacks or increase plot dimensions.',
    };
  }

  const rawSpaces: { name: string; floor: number; weight: number }[] = [
    { name: 'Living Pavilion', floor: 1, weight: 2.2 },
    { name: 'Kitchen & Utility', floor: 1, weight: 1.4 },
  ];
  if (input.includeDining) {
    rawSpaces.push({ name: 'Dining Hall', floor: 1, weight: 1.25 });
  }
  if (input.includeStudy) {
    rawSpaces.push({ name: 'Home Office / Study', floor: floors > 1 ? 2 : 1, weight: 1.0 });
  }
  for (let i = 1; i <= clamp(input.bedrooms, 1, 6); i++) {
    const floor = floors > 1 && i > 1 ? Math.min(floors, 2) : 1;
    rawSpaces.push({
      name: i === 1 ? 'Primary Bedroom Suite' : `Bedroom ${i}`,
      floor,
      weight: i === 1 ? 1.85 : 1.35,
    });
  }
  for (let i = 1; i <= clamp(input.bathrooms, 1, 5); i++) {
    rawSpaces.push({
      name: i === 1 ? 'Primary Bath' : `Bath ${i}`,
      floor: floors > 1 && i > 1 ? 2 : 1,
      weight: 0.6,
    });
  }
  rawSpaces.push({ name: 'Circulation & Stairs', floor: 1, weight: 1.15 * floors * 0.7 });

  const totalWeight = rawSpaces.reduce((acc, s) => acc + s.weight, 0);
  const allocations = rawSpaces.map((s) => {
    const share = s.weight / totalWeight;
    return {
      name: s.name,
      floor: s.floor,
      areaSqm: Number((totalBuiltUpSqm * share).toFixed(1)),
      sharePercent: Number((share * 100).toFixed(1)),
    };
  });

  return {
    plotAreaSqm: Number(plotAreaSqm.toFixed(1)),
    buildableWidth,
    buildableLength,
    groundFootprintSqm,
    totalBuiltUpSqm,
    coveragePercent,
    estimatedFar,
    allocations,
    valid: true,
  };
}
