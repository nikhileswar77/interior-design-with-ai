import {
  ASSET_CATALOG,
  FLOOR_MATERIALS,
  LIGHTING_PRESETS,
  WALL_PALETTE,
  getAssetById,
} from './catalog';
import { formatInr, usdToInr } from './currency';
import { applyCommand, clampItemToRoom, findOpenPlacementSpot, isValidHexColor } from './sceneLogic';
import type {
  AssetCatalogItem,
  FlooringMaterialId,
  LightingPreset,
  MaterialType,
  MoodboardDocument,
  MoodboardElement,
  MoodboardElementKind,
  RoomCategory,
  SceneDocument,
  WallFinishId,
} from '../types/scene';

export const MOODBOARD_STYLES = [
  'Modern Luxury',
  'Minimalist',
  'Contemporary',
  'Scandinavian',
  'Industrial',
  'Japandi',
  'Modern Classic',
  'Traditional Indian',
];

export const MOODBOARD_COLOR_SWATCHES = [
  { label: 'Limewash Ivory', hex: '#ECE8E0' },
  { label: 'Warm Sand', hex: '#D3C5B0' },
  { label: 'Muted Olive', hex: '#6E7358' },
  { label: 'Clay Taupe', hex: '#B4A292' },
  { label: 'Terracotta', hex: '#A96E52' },
  { label: 'Slate Blue', hex: '#5D6E7D' },
  { label: 'Walnut Brown', hex: '#5F4635' },
  { label: 'Charcoal', hex: '#3B3935' },
];

export const MOODBOARD_ROOM_OPTIONS: { id: RoomCategory; label: string }[] = [
  { id: 'living', label: 'Living Room' },
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'dining', label: 'Dining Room' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'bathroom', label: 'Bathroom' },
  { id: 'office', label: 'Home Office' },
  { id: 'study', label: 'Study' },
  { id: 'studio', label: 'Open Studio' },
];

export interface MoodboardRequestParams {
  style: string;
  roomType: RoomCategory;
  preferredColors: string[];
  budgetUsd?: number;
  notes?: string;
}

const VALID_KINDS = new Set<MoodboardElementKind>([
  'wall',
  'flooring',
  'furniture',
  'lighting',
  'fabric',
  'material',
  'decor',
]);
const VALID_FLOORS = new Set<FlooringMaterialId>(FLOOR_MATERIALS.map((f) => f.id));
const VALID_WALLS = new Set<WallFinishId>(WALL_PALETTE.map((w) => w.id));
const VALID_LIGHTS = new Set<LightingPreset>(LIGHTING_PRESETS.map((l) => l.id));
const VALID_MATS = new Set<MaterialType>([
  'default',
  'fabric',
  'linen',
  'velvet',
  'suede',
  'leather',
  'wood',
  'brushed_metal',
  'metal',
  'glass',
  'marble',
  'granite',
  'stone',
  'concrete',
  'ceramic',
  'tiles',
  'painted',
]);

export const KIND_LABELS: Record<MoodboardElementKind, string> = {
  wall: 'Wall Colour',
  flooring: 'Flooring',
  furniture: 'Furniture',
  lighting: 'Lighting',
  fabric: 'Fabric & Textile',
  material: 'Material',
  decor: 'Decorative',
};

export interface ReplacementOption {
  id: string;
  title: string;
  subtitle: string;
  colorHex: string;
  secondaryHex?: string;
  assetId?: string;
  floorMaterialId?: FlooringMaterialId;
  wallFinishId?: WallFinishId;
  variantId?: string;
  estimatedPriceUsd?: number;
  materialType?: MaterialType;
}

export function getReplacementOptions(kind: MoodboardElementKind): ReplacementOption[] {
  if (kind === 'wall') {
    return WALL_PALETTE.map((w) => ({
      id: w.id,
      title: w.name,
      subtitle: 'Architectural limewash wall finish',
      colorHex: w.color,
      wallFinishId: w.id,
      estimatedPriceUsd: 45,
      materialType: 'default',
    }));
  }
  if (kind === 'flooring') {
    return FLOOR_MATERIALS.map((f) => ({
      id: f.id,
      title: f.name,
      subtitle: f.description,
      colorHex: f.swatchHex,
      floorMaterialId: f.id,
      estimatedPriceUsd: 120,
      materialType: f.id.includes('oak') || f.id.includes('walnut') ? 'wood' : 'default',
    }));
  }
  if (kind === 'lighting') {
    return ASSET_CATALOG.filter((a) => a.category === 'lighting' && a.modelId).map((a) => ({
      id: a.id,
      title: a.name,
      subtitle: a.description,
      colorHex: a.variants[0]?.color ?? '#F4EFE6',
      secondaryHex: a.variants[0]?.secondaryColor,
      assetId: a.id,
      variantId: a.variants[0]?.id,
      estimatedPriceUsd: a.priceUsd,
      materialType: 'metal',
    }));
  }
  if (kind === 'decor') {
    return ASSET_CATALOG.filter((a) => a.category === 'decor' && a.modelId).map((a) => ({
      id: a.id,
      title: a.name,
      subtitle: a.description,
      colorHex: a.variants[0]?.color ?? '#DDD5C7',
      secondaryHex: a.variants[0]?.secondaryColor,
      assetId: a.id,
      variantId: a.variants[0]?.id,
      estimatedPriceUsd: a.priceUsd,
      materialType: 'default',
    }));
  }
  if (kind === 'material') {
    const samples = ASSET_CATALOG.filter((a) => a.materialSampleType);
    return samples.map((a) => ({
      id: a.id,
      title: a.name,
      subtitle: a.description,
      colorHex: a.variants[0]?.color ?? '#D6CFC2',
      secondaryHex: a.variants[0]?.secondaryColor,
      assetId: a.id,
      floorMaterialId: a.floorMaterialId,
      wallFinishId: a.wallFinishId,
      variantId: a.variants[0]?.id,
      estimatedPriceUsd: a.priceUsd,
      materialType:
        a.materialSampleType === 'wood'
          ? 'wood'
          : a.materialSampleType === 'glass'
            ? 'glass'
            : a.materialSampleType === 'fabric'
              ? 'fabric'
              : a.materialSampleType === 'marble'
                ? 'marble'
                : a.materialSampleType === 'granite'
                  ? 'granite'
                  : a.materialSampleType === 'concrete'
                    ? 'concrete'
                    : a.materialSampleType === 'ceramic'
                      ? 'ceramic'
                      : a.materialSampleType === 'tiles'
                        ? 'tiles'
                        : 'default',
    }));
  }
  if (kind === 'fabric') {
    return [
      { id: 'fab_boucle', title: 'Ivory Bouclé', subtitle: 'Heavy tactile upholstery weave', colorHex: '#EBE5DB', materialType: 'fabric' },
      { id: 'fab_oat_linen', title: 'Oatmeal Belgian Linen', subtitle: 'Breathable soft matte drapery', colorHex: '#D8CEBF', materialType: 'fabric' },
      { id: 'fab_olive_velvet', title: 'Muted Olive Velvet', subtitle: 'Deep architectural accent velvet', colorHex: '#636850', materialType: 'velvet' },
      { id: 'fab_cognac_leather', title: 'Cognac Saddle Leather', subtitle: 'Full-grain warm patina leather', colorHex: '#8E5B3C', materialType: 'leather' },
      { id: 'fab_charcoal_wool', title: 'Charcoal Wool Weave', subtitle: 'Tailored dense woven textile', colorHex: '#42403C', materialType: 'fabric' },
      { id: 'fab_terracotta_linen', title: 'Terracotta Linen', subtitle: 'Sun-washed mineral earth textile', colorHex: '#A96E52', materialType: 'fabric' },
    ];
  }
  // furniture
  return ASSET_CATALOG.filter(
    (a) =>
      a.modelId &&
      ['sofas', 'chairs', 'tables', 'beds', 'wardrobes', 'cabinets'].includes(a.category)
  ).map((a) => ({
    id: a.id,
    title: a.name,
    subtitle: a.description,
    colorHex: a.variants[0]?.color ?? '#DDD5C7',
    secondaryHex: a.variants[0]?.secondaryColor,
    assetId: a.id,
    variantId: a.variants[0]?.id,
    estimatedPriceUsd: a.priceUsd,
    materialType: 'default',
  }));
}

export function sanitizeMoodboard(raw: unknown, params: MoodboardRequestParams): MoodboardDocument {
  const data = (raw ?? {}) as Record<string, unknown>;
  const rawElements = Array.isArray(data.elements) ? data.elements : [];

  const elements: MoodboardElement[] = [];
  for (let i = 0; i < rawElements.length; i++) {
    const entry = rawElements[i] as Record<string, unknown>;
    const kind =
      typeof entry?.kind === 'string' && VALID_KINDS.has(entry.kind as MoodboardElementKind)
        ? (entry.kind as MoodboardElementKind)
        : 'material';
    const rawAssetId = typeof entry?.assetId === 'string' ? entry.assetId : undefined;
    const matchedAsset: AssetCatalogItem | undefined = rawAssetId ? getAssetById(rawAssetId) : undefined;
    const rawFloor =
      typeof entry?.floorMaterialId === 'string' && VALID_FLOORS.has(entry.floorMaterialId as FlooringMaterialId)
        ? (entry.floorMaterialId as FlooringMaterialId)
        : matchedAsset?.floorMaterialId;
    const rawWall =
      typeof entry?.wallFinishId === 'string' && VALID_WALLS.has(entry.wallFinishId as WallFinishId)
        ? (entry.wallFinishId as WallFinishId)
        : matchedAsset?.wallFinishId;
    const variantId =
      matchedAsset && typeof entry?.variantId === 'string' && matchedAsset.variants.some((v) => v.id === entry.variantId)
        ? entry.variantId
        : matchedAsset?.variants[0]?.id;

    const colorHex = isValidHexColor(entry?.colorHex)
      ? entry.colorHex.trim()
      : matchedAsset?.variants[0]?.color ??
        (rawWall ? WALL_PALETTE.find((w) => w.id === rawWall)?.color : undefined) ??
        (rawFloor ? FLOOR_MATERIALS.find((f) => f.id === rawFloor)?.swatchHex : undefined) ??
        '#DED6C8';

    const secondaryHex = isValidHexColor(entry?.secondaryHex)
      ? entry.secondaryHex.trim()
      : matchedAsset?.variants[0]?.secondaryColor;

    const materialType =
      typeof entry?.materialType === 'string' && VALID_MATS.has(entry.materialType as MaterialType)
        ? (entry.materialType as MaterialType)
        : undefined;

    elements.push({
      id: `mb_el_${i}_${Date.now().toString(36)}`,
      kind,
      label: typeof entry?.label === 'string' && entry.label.trim() ? entry.label.trim() : KIND_LABELS[kind],
      title:
        typeof entry?.title === 'string' && entry.title.trim()
          ? entry.title.trim()
          : matchedAsset?.name ?? KIND_LABELS[kind],
      description:
        typeof entry?.description === 'string' && entry.description.trim()
          ? entry.description.trim()
          : matchedAsset?.description ?? 'Coordinated architectural selection.',
      colorHex,
      secondaryHex,
      assetId: matchedAsset?.id,
      floorMaterialId: rawFloor,
      wallFinishId: rawWall,
      variantId,
      materialType,
      estimatedPriceUsd: matchedAsset?.priceUsd ?? (typeof entry?.estimatedPriceUsd === 'number' && entry.estimatedPriceUsd > 0 ? Math.round(entry.estimatedPriceUsd) : undefined),
      inLibrary: Boolean(matchedAsset || rawFloor || rawWall),
    });
  }

  const lightingPreset =
    typeof data.suggestedLightingPreset === 'string' &&
    VALID_LIGHTS.has(data.suggestedLightingPreset as LightingPreset)
      ? (data.suggestedLightingPreset as LightingPreset)
      : 'golden_hour';

  const recommendations = Array.isArray(data.recommendations)
    ? data.recommendations.filter((r): r is string => typeof r === 'string' && r.trim().length > 0).slice(0, 6)
    : [];

  return {
    id: `mb_${Date.now().toString(36)}`,
    title:
      typeof data.title === 'string' && data.title.trim()
        ? data.title.trim()
        : `${params.style} ${params.roomType[0].toUpperCase()}${params.roomType.slice(1)} Board`,
    style: params.style,
    roomType: params.roomType,
    preferredColors: params.preferredColors,
    budgetUsd: params.budgetUsd,
    summary:
      typeof data.summary === 'string' && data.summary.trim()
        ? data.summary.trim()
        : `A cohesive ${params.style.toLowerCase()} palette pairing real GRUHABUDDY finishes, lighting, and furnishings.`,
    recommendations,
    suggestedLightingPreset: lightingPreset,
    elements: elements.length > 0 ? elements : buildCuratedMoodboard(params).elements,
    source: 'ai',
    createdAt: new Date().toISOString(),
  };
}

/**
 * Deterministic studio-curated moodboard built directly from the real GRUHABUDDY catalog.
 * Always labeled source: 'curated' (never misrepresented as an AI response).
 */
export function buildCuratedMoodboard(params: MoodboardRequestParams): MoodboardDocument {
  const s = params.style.toLowerCase();
  const accentPref = params.preferredColors[0];

  let wallId: WallFinishId = 'limewash_ivory';
  let floorId: FlooringMaterialId = 'european_oak';
  let lightPreset: LightingPreset = 'golden_hour';
  let fabricTitle = 'Ivory Bouclé & Oatmeal Linen';
  let fabricHex = '#EBE5DB';
  let fabricMat: MaterialType = 'fabric';
  let matAssetId = 'mat_calacatta_marble';
  let lightAssetId = 'asset_pendant';
  let decorAssetId = 'asset_olive_tree';
  let rugAssetId = 'asset_rug';

  if (s.includes('luxury')) {
    wallId = 'warm_stone';
    floorId = 'honed_travertine';
    lightPreset = 'golden_hour';
    fabricTitle = 'Warm Bouclé & Silk Linen';
    fabricHex = '#E5DDD0';
    matAssetId = 'mat_calacatta_marble';
    lightAssetId = 'asset_chandelier';
    decorAssetId = 'asset_ceramic_sculpture';
  } else if (s.includes('minimal')) {
    wallId = 'limewash_ivory';
    floorId = 'microcement';
    lightPreset = 'studio_neutral';
    fabricTitle = 'Raw Chalk Linen';
    fabricHex = '#EFECE5';
    matAssetId = 'mat_concrete_board';
    lightAssetId = 'asset_pendant';
    decorAssetId = 'asset_ceramic_sculpture';
  } else if (s.includes('scandinavian')) {
    wallId = 'limewash_ivory';
    floorId = 'european_oak';
    lightPreset = 'morning_daylight';
    fabricTitle = 'Oatmeal Wool Bouclé';
    fabricHex = '#E4DDD2';
    matAssetId = 'mat_stoneware_ceramic';
    lightAssetId = 'asset_floor_lamp';
    decorAssetId = 'asset_fiddle_fig';
  } else if (s.includes('industrial')) {
    wallId = 'charcoal_plaster';
    floorId = 'microcement';
    lightPreset = 'evening_warm';
    fabricTitle = 'Cognac Saddle Leather';
    fabricHex = '#8E5B3C';
    fabricMat = 'leather';
    matAssetId = 'mat_concrete_board';
    lightAssetId = 'asset_floor_lamp';
    decorAssetId = 'asset_wall_art';
  } else if (s.includes('japandi')) {
    wallId = 'muted_sand';
    floorId = 'european_oak';
    lightPreset = 'golden_hour';
    fabricTitle = 'Unbleached Belgian Linen';
    fabricHex = '#DBD2C3';
    matAssetId = 'mat_stoneware_ceramic';
    lightAssetId = 'asset_table_lamp';
    decorAssetId = 'asset_olive_tree';
  } else if (s.includes('classic')) {
    wallId = 'warm_stone';
    floorId = 'herringbone_oak';
    lightPreset = 'afternoon_sunlight';
    fabricTitle = 'Muted Olive Velvet';
    fabricHex = '#636850';
    fabricMat = 'velvet';
    matAssetId = 'mat_botanical_wallpaper';
    lightAssetId = 'asset_chandelier';
    decorAssetId = 'asset_curtain_pair';
  } else if (s.includes('indian')) {
    wallId = 'clay_taupe';
    floorId = 'smoked_walnut';
    lightPreset = 'golden_hour';
    fabricTitle = 'Terracotta Handloom Linen';
    fabricHex = '#A96E52';
    matAssetId = 'mat_glazed_zellige_tile';
    lightAssetId = 'asset_wall_sconce';
    decorAssetId = 'asset_olive_tree';
  } else {
    wallId = 'soft_greige';
    floorId = 'herringbone_oak';
    lightPreset = 'afternoon_sunlight';
    fabricTitle = 'Charcoal Tailored Wool';
    fabricHex = '#4E4B45';
    matAssetId = 'mat_calacatta_marble';
    lightAssetId = 'asset_chandelier';
    decorAssetId = 'asset_wall_art';
  }

  const wall = WALL_PALETTE.find((w) => w.id === wallId) ?? WALL_PALETTE[0];
  const floor = FLOOR_MATERIALS.find((f) => f.id === floorId) ?? FLOOR_MATERIALS[0];
  const lightAsset = getAssetById(lightAssetId);
  const matAsset = getAssetById(matAssetId);
  const decorAsset = getAssetById(decorAssetId);
  const rugAsset = getAssetById(rugAssetId);

  const heroAssetId =
    params.roomType === 'bedroom'
      ? 'asset_bed_platform'
      : params.roomType === 'dining'
        ? 'asset_dining_table'
        : params.roomType === 'kitchen'
          ? 'asset_kitchen_island'
          : params.roomType === 'bathroom'
            ? 'asset_bathtub'
            : params.roomType === 'office' || params.roomType === 'study'
              ? 'asset_writing_desk'
              : 'asset_sofa_l';
  const secondaryAssetId =
    params.roomType === 'bedroom'
      ? 'asset_wardrobe'
      : params.roomType === 'dining'
        ? 'asset_dining_chair'
        : params.roomType === 'kitchen'
          ? 'asset_bar_stool'
          : params.roomType === 'bathroom'
            ? 'asset_bath_vanity'
            : params.roomType === 'office' || params.roomType === 'study'
              ? 'asset_office_chair'
              : 'asset_armchair_boucle';

  const heroAsset = getAssetById(heroAssetId);
  const secondaryAsset = getAssetById(secondaryAssetId);

  const elements: MoodboardElement[] = [
    {
      id: 'el_wall',
      kind: 'wall',
      label: 'Primary Wall Finish',
      title: wall.name,
      description: 'Matte mineral limewash wall finish creating soft light diffusion across elevations.',
      colorHex: accentPref && isValidHexColor(accentPref) ? accentPref : wall.color,
      wallFinishId: wall.id,
      estimatedPriceUsd: 45,
      inLibrary: true,
    },
    {
      id: 'el_floor',
      kind: 'flooring',
      label: 'Flooring Material',
      title: floor.name,
      description: floor.description,
      colorHex: floor.swatchHex,
      floorMaterialId: floor.id,
      estimatedPriceUsd: 120,
      inLibrary: true,
    },
    {
      id: 'el_hero',
      kind: 'furniture',
      label: 'Hero Furniture',
      title: heroAsset?.name ?? 'Signature Piece',
      description: heroAsset?.description ?? 'Anchored centerpiece proportioned for the room.',
      colorHex: heroAsset?.variants[0]?.color ?? '#D8CEBF',
      secondaryHex: heroAsset?.variants[0]?.secondaryColor,
      assetId: heroAsset?.id,
      variantId: heroAsset?.variants[0]?.id,
      estimatedPriceUsd: heroAsset?.priceUsd,
      inLibrary: Boolean(heroAsset),
    },
    {
      id: 'el_secondary',
      kind: 'furniture',
      label: 'Accent Seating / Casework',
      title: secondaryAsset?.name ?? 'Accent Piece',
      description: secondaryAsset?.description ?? 'Secondary piece completing the functional zone.',
      colorHex: secondaryAsset?.variants[0]?.color ?? '#C6BBA8',
      secondaryHex: secondaryAsset?.variants[0]?.secondaryColor,
      assetId: secondaryAsset?.id,
      variantId: secondaryAsset?.variants[0]?.id,
      estimatedPriceUsd: secondaryAsset?.priceUsd,
      inLibrary: Boolean(secondaryAsset),
    },
    {
      id: 'el_lighting',
      kind: 'lighting',
      label: 'Signature Lighting',
      title: lightAsset?.name ?? 'Architectural Fixture',
      description: lightAsset?.description ?? 'Layered ambient and warm focal lighting.',
      colorHex: lightAsset?.variants[0]?.color ?? '#F5EFE3',
      secondaryHex: lightAsset?.variants[0]?.secondaryColor,
      assetId: lightAsset?.id,
      variantId: lightAsset?.variants[0]?.id,
      estimatedPriceUsd: lightAsset?.priceUsd,
      inLibrary: Boolean(lightAsset),
    },
    {
      id: 'el_fabric',
      kind: 'fabric',
      label: 'Upholstery & Drapery',
      title: fabricTitle,
      description: 'Tactile upholstery weave layered to soften stone, plaster, and timber surfaces.',
      colorHex: fabricHex,
      materialType: fabricMat,
      inLibrary: false,
    },
    {
      id: 'el_material',
      kind: 'material',
      label: 'Feature Surface',
      title: matAsset?.name ?? 'Mineral Stone',
      description: matAsset?.description ?? 'Tactile architectural stone or ceramic accent surface.',
      colorHex: matAsset?.variants[0]?.color ?? '#E2DBD0',
      secondaryHex: matAsset?.variants[0]?.secondaryColor,
      assetId: matAsset?.id,
      floorMaterialId: matAsset?.floorMaterialId,
      wallFinishId: matAsset?.wallFinishId,
      estimatedPriceUsd: matAsset?.priceUsd,
      inLibrary: Boolean(matAsset),
    },
    {
      id: 'el_decor',
      kind: 'decor',
      label: 'Botanical / Sculptural Decor',
      title: decorAsset?.name ?? 'Curated Accent',
      description: decorAsset?.description ?? 'Organic accent piece giving vertical rhythm and calm.',
      colorHex: decorAsset?.variants[0]?.color ?? '#646E52',
      secondaryHex: decorAsset?.variants[0]?.secondaryColor,
      assetId: decorAsset?.id,
      variantId: decorAsset?.variants[0]?.id,
      estimatedPriceUsd: decorAsset?.priceUsd,
      inLibrary: Boolean(decorAsset),
    },
    {
      id: 'el_rug',
      kind: 'decor',
      label: 'Area Textile',
      title: rugAsset?.name ?? 'Handwoven Wool Rug',
      description: rugAsset?.description ?? 'Low-pile woven wool rug grounding the primary zone.',
      colorHex: rugAsset?.variants[0]?.color ?? '#DDD5C7',
      secondaryHex: rugAsset?.variants[0]?.secondaryColor,
      assetId: rugAsset?.id,
      variantId: rugAsset?.variants[0]?.id,
      estimatedPriceUsd: rugAsset?.priceUsd,
      inLibrary: Boolean(rugAsset),
    },
  ];

  const budgetNote = params.budgetUsd
    ? `Reference target: ${formatInr(usdToInr(params.budgetUsd))} (Estimated Prices).`
    : 'Studio-curated pairings using real assets from the GRUHABUDDY catalog (Estimated Prices in ₹ INR).';

  return {
    id: `mb_cur_${Date.now().toString(36)}`,
    title: `${params.style} ${params.roomType[0].toUpperCase()}${params.roomType.slice(1)} Board`,
    style: params.style,
    roomType: params.roomType,
    preferredColors: params.preferredColors,
    budgetUsd: params.budgetUsd,
    summary: `Coordinated ${params.style.toLowerCase()} concept built directly from real GRUHABUDDY finishes, lighting, and furniture. ${budgetNote}`,
    recommendations: [
      `Pair ${wall.name} walls with ${floor.name} flooring to anchor the tonal warmth of the room.`,
      `Layer ${lightAsset?.name ?? 'pendant lighting'} with the ${LIGHTING_PRESETS.find((l) => l.id === lightPreset)?.name ?? 'Golden Hour'} lighting preset for depth after dusk.`,
      `Balance architectural hard surfaces with ${fabricTitle.toLowerCase()} upholstery and natural greenery.`,
    ],
    suggestedLightingPreset: lightPreset,
    elements,
    source: 'curated',
    createdAt: new Date().toISOString(),
  };
}

/**
 * Applies a moodboard directly to an actual editable SceneDocument:
 * updates wall color/finish, flooring material, lighting preset, attaches designStyle & recommendations,
 * and replaces/places real catalog 3D furniture, lighting, and decor assets without touching locked items.
 */
export function applyMoodboardToScene(
  scene: SceneDocument,
  moodboard: MoodboardDocument,
  options?: { placeAssets?: boolean }
): SceneDocument {
  let next: SceneDocument = {
    ...scene,
    designStyle: moodboard.style,
    recommendations: moodboard.recommendations,
    updatedAt: new Date().toISOString(),
  };

  for (const el of moodboard.elements) {
    if (el.kind === 'wall') {
      next = applyCommand(next, {
        type: 'set_wall_color',
        color: el.colorHex,
        finish: el.wallFinishId,
      });
    } else if (el.kind === 'flooring' && el.floorMaterialId) {
      next = applyCommand(next, {
        type: 'set_floor_material',
        material: el.floorMaterialId,
      });
    }
  }

  next = applyCommand(next, {
    type: 'set_lighting',
    preset: moodboard.suggestedLightingPreset,
  });

  if (options?.placeAssets !== false) {
    for (const el of moodboard.elements) {
      if (!el.assetId) continue;
      if (el.kind === 'wall' || el.kind === 'flooring' || el.kind === 'material') continue;
      const asset = getAssetById(el.assetId);
      if (!asset || !asset.modelId) continue;

      const existingSameAsset = next.items.find((i) => i.assetId === asset.id);
      if (existingSameAsset) {
        if (!existingSameAsset.locked) {
          next = applyCommand(next, {
            type: 'recolor_item',
            itemId: existingSameAsset.id,
            color: el.colorHex,
            secondaryColor: el.secondaryHex,
            materialType: el.materialType,
          });
        }
        continue;
      }

      const existingSameCategory = next.items.find(
        (i) => i.category === asset.category && !i.locked
      );
      if (existingSameCategory && ['sofas', 'beds', 'lighting'].includes(asset.category)) {
        next = applyCommand(next, {
          type: 'replace_item',
          targetItemId: existingSameCategory.id,
          newAssetId: asset.id,
          variantId: el.variantId,
        });
      } else {
        const spot = findOpenPlacementSpot(next, asset.id);
        next = applyCommand(next, {
          type: 'add_item',
          assetId: asset.id,
          x: spot.x,
          z: spot.z,
          variantId: el.variantId,
        });
        const added = next.items[next.items.length - 1];
        if (added) {
          const clamped = clampItemToRoom(added, next.dimensions);
          next = {
            ...next,
            items: next.items.map((it) => (it.id === added.id ? clamped : it)),
          };
        }
      }
    }
  }

  return next;
}
