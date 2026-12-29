import { createSceneItemFromAsset } from './sceneLogic';
import { DEFAULT_SLAB_THICKNESS, STAIRCASE_MATERIAL_PRESETS } from './building';
import type {
  BuildingFloor,
  RoomDimensions,
  RoomTemplate,
  SceneDocument,
  SceneItem,
  StaircaseConfig,
} from '../types/scene';

function makeItems(
  dims: RoomDimensions,
  specs: Array<{
    assetId: string;
    x?: number;
    y?: number;
    z?: number;
    rotationY?: number;
    scale?: number;
    variantId?: string;
    id?: string;
  }>
): SceneItem[] {
  const list: SceneItem[] = [];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const item = createSceneItemFromAsset(s.assetId, dims, {
      id: s.id ?? `tpl_item_${i + 1}`,
      x: s.x,
      y: s.y,
      z: s.z,
      rotationY: s.rotationY,
      scale: s.scale,
      variantId: s.variantId,
    });
    if (item) list.push(item);
  }
  return list;
}

const nowIso = '2026-12-28T00:00:00.000Z';

const livingDims: RoomDimensions = { width: 6.4, length: 5.4, height: 3.1 };
const livingScene: SceneDocument = {
  id: 'tpl_living_scene',
  name: 'Architectural Living Room',
  roomType: 'living',
  dimensions: livingDims,
  openings: [
    { id: 'w1', type: 'window', wall: 'west', offset: -0.2, width: 3.0, height: 2.35, sillHeight: 0.25 },
    { id: 'd1', type: 'door', wall: 'east', offset: 1.85, width: 0.96, height: 2.2, sillHeight: 0 },
  ],
  surfaces: {
    wallColor: '#DDD5C7',
    wallFinish: 'warm_stone',
    accentWallColor: '#CFC4B2',
    accentWallSide: 'north',
    floorMaterial: 'european_oak',
    floorColorTint: '#B49570',
    ceilingFinish: 'matte_white',
    ceilingColor: '#F0ECE4',
    showCeiling: true,
  },
  lighting: {
    preset: 'golden_hour',
    brightness: 0.96,
    exposure: 0.92,
    warmth: 0.65,
  },
  items: makeItems(livingDims, [
    { id: 'liv_rug', assetId: 'asset_rug', x: -0.25, z: -0.15, scale: 1.12, variantId: 'stone_border' },
    { id: 'liv_sofa', assetId: 'asset_sofa_l', x: -0.55, z: -0.95, rotationY: 0, variantId: 'linen_sand' },
    { id: 'liv_coffee', assetId: 'asset_coffee_travertine', x: -0.15, z: 0.25, rotationY: 0, variantId: 'honed_travertine' },
    { id: 'liv_chair', assetId: 'asset_armchair_boucle', x: 1.45, z: 0.45, rotationY: -Math.PI * 0.68, variantId: 'olive_linen' },
    { id: 'liv_side', assetId: 'asset_side_plinth', x: -2.35, z: -1.15, variantId: 'walnut' },
    { id: 'liv_table_lamp', assetId: 'asset_table_lamp', x: -2.35, y: 0.54, z: -1.15, variantId: 'raw_clay' },
    { id: 'liv_media', assetId: 'asset_media_console', x: 2.86, z: -0.15, rotationY: -Math.PI / 2, scale: 0.88, variantId: 'walnut_matte' },
    { id: 'liv_floor_lamp', assetId: 'asset_floor_lamp', x: 1.95, z: -1.78, rotationY: -0.65, variantId: 'bronze_linen' },
    { id: 'liv_pendant', assetId: 'asset_pendant', x: -0.15, z: 0.2, variantId: 'alabaster_bronze' },
    { id: 'liv_plant', assetId: 'asset_olive_tree', x: -2.38, z: 1.65, variantId: 'limestone_pot' },
    { id: 'liv_art', assetId: 'asset_wall_art', x: -0.2, y: 1.68, z: -2.62, scale: 1.25, variantId: 'earth_oak' },
    { id: 'liv_shelf', assetId: 'asset_bookshelf', x: 2.15, z: -2.42, rotationY: 0, scale: 0.92, variantId: 'dark_walnut' },
  ]),
  updatedAt: nowIso,
};

const bedroomDims: RoomDimensions = { width: 5.0, length: 4.8, height: 2.95 };
const bedroomScene: SceneDocument = {
  id: 'tpl_bedroom_scene',
  name: 'Serene Primary Bedroom',
  roomType: 'bedroom',
  dimensions: bedroomDims,
  openings: [
    { id: 'bw1', type: 'window', wall: 'west', offset: 0, width: 2.6, height: 2.2, sillHeight: 0.25 },
    { id: 'bd1', type: 'door', wall: 'east', offset: 1.35, width: 0.92, height: 2.15, sillHeight: 0 },
  ],
  surfaces: {
    wallColor: '#E3DCD0',
    wallFinish: 'warm_stone',
    floorMaterial: 'herringbone_oak',
    floorColorTint: '#BE9F78',
    ceilingFinish: 'matte_white',
    ceilingColor: '#F3F1EC',
    showCeiling: true,
  },
  lighting: { preset: 'morning_daylight', brightness: 1.08, exposure: 1.05, warmth: 0.52 },
  items: makeItems(bedroomDims, [
    { assetId: 'asset_rug', x: 0, z: -0.25, scale: 1.0, variantId: 'stone_border' },
    { assetId: 'asset_bed_platform', x: 0, z: -1.15, variantId: 'ivory_oak' },
    { assetId: 'asset_side_plinth', x: -1.45, z: -1.8, variantId: 'travertine' },
    { assetId: 'asset_side_plinth', x: 1.45, z: -1.8, variantId: 'travertine' },
    { assetId: 'asset_wardrobe', x: 1.35, z: 2.02, rotationY: Math.PI, variantId: 'linen_lacquer' },
    { assetId: 'asset_armchair_boucle', x: -1.6, z: 1.15, rotationY: 0.75, variantId: 'olive_linen' },
    { assetId: 'asset_olive_tree', x: -1.9, z: -1.65, scale: 0.85, variantId: 'limestone_pot' },
    { assetId: 'asset_pendant', x: 0, z: -0.1, variantId: 'alabaster_bronze' },
    { assetId: 'asset_wall_art', x: 0, y: 1.75, z: -2.32, variantId: 'earth_oak' },
  ]),
  updatedAt: nowIso,
};

const kitchenDims: RoomDimensions = { width: 5.6, length: 4.8, height: 3.05 };
const kitchenScene: SceneDocument = {
  id: 'tpl_kitchen_scene',
  name: 'Monolith Limestone Kitchen',
  roomType: 'kitchen',
  dimensions: kitchenDims,
  openings: [
    { id: 'kw1', type: 'window', wall: 'west', offset: 0.2, width: 2.5, height: 2.1, sillHeight: 0.4 },
    { id: 'kd1', type: 'door', wall: 'east', offset: 1.4, width: 0.96, height: 2.2, sillHeight: 0 },
  ],
  surfaces: {
    wallColor: '#E8E2D7',
    wallFinish: 'limewash_ivory',
    floorMaterial: 'honed_travertine',
    floorColorTint: '#D8CFC2',
    ceilingFinish: 'warm_plaster',
    ceilingColor: '#E8E2D7',
    showCeiling: true,
  },
  lighting: { preset: 'studio_neutral', brightness: 1.15, exposure: 1.08, warmth: 0.42 },
  items: makeItems(kitchenDims, [
    { assetId: 'asset_kitchen_run', x: -0.35, z: -2.0, variantId: 'walnut_stone' },
    { assetId: 'asset_fridge', x: 2.0, z: -1.95, variantId: 'panel_walnut' },
    { assetId: 'asset_kitchen_island', x: 0, z: 0.2, variantId: 'limestone_bronze' },
    { assetId: 'asset_dining_chair', x: -0.75, z: 1.05, rotationY: Math.PI, variantId: 'stone_boucle' },
    { assetId: 'asset_dining_chair', x: 0.0, z: 1.05, rotationY: Math.PI, variantId: 'stone_boucle' },
    { assetId: 'asset_dining_chair', x: 0.75, z: 1.05, rotationY: Math.PI, variantId: 'stone_boucle' },
    { assetId: 'asset_pendant', x: -0.55, z: 0.2, scale: 0.78, variantId: 'alabaster_bronze' },
    { assetId: 'asset_pendant', x: 0.55, z: 0.2, scale: 0.78, variantId: 'alabaster_bronze' },
    { assetId: 'asset_olive_tree', x: -2.15, z: 1.65, scale: 0.9, variantId: 'limestone_pot' },
  ]),
  updatedAt: nowIso,
};

const diningDims: RoomDimensions = { width: 5.4, length: 4.8, height: 3.05 };
const diningScene: SceneDocument = {
  id: 'tpl_dining_scene',
  name: 'Gallery Dining Room',
  roomType: 'dining',
  dimensions: diningDims,
  openings: [
    { id: 'dw1', type: 'window', wall: 'west', offset: -0.1, width: 2.8, height: 2.25, sillHeight: 0.3 },
    { id: 'dd1', type: 'door', wall: 'east', offset: 1.4, width: 0.95, height: 2.18, sillHeight: 0 },
  ],
  surfaces: {
    wallColor: '#DDD5C8',
    wallFinish: 'warm_stone',
    floorMaterial: 'european_oak',
    floorColorTint: '#C4A886',
    ceilingFinish: 'matte_white',
    ceilingColor: '#F3F1EC',
    showCeiling: true,
  },
  lighting: { preset: 'golden_hour', brightness: 1.08, exposure: 1.06, warmth: 0.68 },
  items: makeItems(diningDims, [
    { assetId: 'asset_rug', x: 0, z: 0, scale: 1.1, variantId: 'oatmeal_weave' },
    { assetId: 'asset_dining_table', x: 0, z: 0, variantId: 'smoked_oak' },
    { assetId: 'asset_dining_chair', x: -0.7, z: -0.78, rotationY: 0, variantId: 'stone_boucle' },
    { assetId: 'asset_dining_chair', x: 0, z: -0.78, rotationY: 0, variantId: 'stone_boucle' },
    { assetId: 'asset_dining_chair', x: 0.7, z: -0.78, rotationY: 0, variantId: 'stone_boucle' },
    { assetId: 'asset_dining_chair', x: -0.7, z: 0.78, rotationY: Math.PI, variantId: 'stone_boucle' },
    { assetId: 'asset_dining_chair', x: 0, z: 0.78, rotationY: Math.PI, variantId: 'stone_boucle' },
    { assetId: 'asset_dining_chair', x: 0.7, z: 0.78, rotationY: Math.PI, variantId: 'stone_boucle' },
    { assetId: 'asset_pendant', x: 0, z: 0, scale: 1.15, variantId: 'alabaster_bronze' },
    { assetId: 'asset_bookshelf', x: 1.75, z: -2.12, variantId: 'dark_walnut' },
    { assetId: 'asset_wall_art', x: -0.35, y: 1.65, z: -2.32, scale: 1.15, variantId: 'minimal_slate' },
    { assetId: 'asset_olive_tree', x: -2.05, z: -1.7, variantId: 'limestone_pot' },
  ]),
  updatedAt: nowIso,
};

const bathroomDims: RoomDimensions = { width: 4.0, length: 3.8, height: 2.85 };
const bathroomScene: SceneDocument = {
  id: 'tpl_bathroom_scene',
  name: 'Limestone Spa Bathroom',
  roomType: 'bathroom',
  dimensions: bathroomDims,
  openings: [
    { id: 'btw1', type: 'window', wall: 'west', offset: -0.4, width: 1.6, height: 1.4, sillHeight: 1.0 },
    { id: 'btd1', type: 'door', wall: 'east', offset: 1.0, width: 0.85, height: 2.1, sillHeight: 0 },
  ],
  surfaces: {
    wallColor: '#DDD5C9',
    wallFinish: 'warm_stone',
    floorMaterial: 'terrazzo_stone',
    floorColorTint: '#D2CCC2',
    ceilingFinish: 'matte_white',
    ceilingColor: '#F3F1EC',
    showCeiling: true,
  },
  lighting: { preset: 'morning_daylight', brightness: 1.14, exposure: 1.08, warmth: 0.35 },
  items: makeItems(bathroomDims, [
    { assetId: 'asset_bathtub', x: -0.8, z: -0.85, rotationY: 0, variantId: 'matte_ivory' },
    { assetId: 'asset_bath_vanity', x: 0.9, z: -1.55, variantId: 'travertine_oak' },
    { assetId: 'asset_side_plinth', x: -1.45, z: 0.4, scale: 0.8, variantId: 'travertine' },
    { assetId: 'asset_olive_tree', x: 1.35, z: 1.25, scale: 0.72, variantId: 'limestone_pot' },
    { assetId: 'asset_pendant', x: -0.5, z: -0.6, scale: 0.72, variantId: 'alabaster_bronze' },
  ]),
  updatedAt: nowIso,
};

const officeDims: RoomDimensions = { width: 4.6, length: 4.2, height: 2.95 };
const officeScene: SceneDocument = {
  id: 'tpl_office_scene',
  name: 'Architectural Home Office',
  roomType: 'office',
  dimensions: officeDims,
  openings: [
    { id: 'ow1', type: 'window', wall: 'west', offset: 0, width: 2.2, height: 2.0, sillHeight: 0.45 },
    { id: 'od1', type: 'door', wall: 'east', offset: 1.15, width: 0.9, height: 2.15, sillHeight: 0 },
  ],
  surfaces: {
    wallColor: '#DCD4C8',
    wallFinish: 'muted_sand',
    floorMaterial: 'smoked_walnut',
    floorColorTint: '#7A5F49',
    ceilingFinish: 'matte_white',
    ceilingColor: '#F3F1EC',
    showCeiling: true,
  },
  lighting: { preset: 'morning_daylight', brightness: 1.1, exposure: 1.07, warmth: 0.45 },
  items: makeItems(officeDims, [
    { assetId: 'asset_rug', x: 0, z: 0, scale: 0.86, variantId: 'stone_border' },
    { assetId: 'asset_writing_desk', x: 0, z: -0.1, variantId: 'walnut' },
    { assetId: 'asset_office_chair', x: 0, z: -0.82, rotationY: 0, variantId: 'olive_wool' },
    { assetId: 'asset_bookshelf', x: -0.9, z: -1.82, variantId: 'dark_walnut' },
    { assetId: 'asset_bookshelf', x: 0.9, z: -1.82, variantId: 'dark_walnut' },
    { assetId: 'asset_armchair_boucle', x: -1.15, z: 1.15, rotationY: 0.7, variantId: 'cognac_tone' },
    { assetId: 'asset_floor_lamp', x: -1.75, z: 1.45, variantId: 'bronze_linen' },
    { assetId: 'asset_olive_tree', x: 1.7, z: 1.35, scale: 0.85, variantId: 'charcoal_pot' },
  ]),
  updatedAt: nowIso,
};

const studyDims: RoomDimensions = { width: 4.2, length: 3.8, height: 2.85 };
const studyScene: SceneDocument = {
  id: 'tpl_study_scene',
  name: 'Quiet Reading Study',
  roomType: 'study',
  dimensions: studyDims,
  openings: [
    { id: 'sw1', type: 'window', wall: 'west', offset: 0, width: 1.85, height: 1.85, sillHeight: 0.55 },
    { id: 'sd1', type: 'door', wall: 'east', offset: 1.0, width: 0.88, height: 2.1, sillHeight: 0 },
  ],
  surfaces: {
    wallColor: '#C8C2B8',
    wallFinish: 'soft_greige',
    floorMaterial: 'european_oak',
    floorColorTint: '#C2A684',
    ceilingFinish: 'warm_plaster',
    ceilingColor: '#E4DDD2',
    showCeiling: true,
  },
  lighting: { preset: 'evening_warm', brightness: 0.9, exposure: 1.02, warmth: 0.78 },
  items: makeItems(studyDims, [
    { assetId: 'asset_rug', x: 0, z: 0.1, scale: 0.8, variantId: 'olive_border' },
    { assetId: 'asset_writing_desk', x: 0.2, z: -1.15, scale: 0.9, variantId: 'natural_oak' },
    { assetId: 'asset_office_chair', x: 0.2, z: -0.42, rotationY: Math.PI, variantId: 'pewter_leather' },
    { assetId: 'asset_bookshelf', x: -1.25, z: -1.62, variantId: 'pale_oak' },
    { assetId: 'asset_armchair_boucle', x: -0.85, z: 0.9, rotationY: 0.85, variantId: 'cream_boucle' },
    { assetId: 'asset_side_plinth', x: 0.1, z: 1.15, scale: 0.85, variantId: 'walnut' },
    { assetId: 'asset_floor_lamp', x: -1.5, z: 1.25, variantId: 'black_linen' },
    { assetId: 'asset_wall_art', x: 0.85, y: 1.6, z: -1.82, scale: 0.75, variantId: 'minimal_slate' },
  ]),
  updatedAt: nowIso,
};

const studioDims: RoomDimensions = { width: 7.4, length: 5.8, height: 3.1 };
const studioScene: SceneDocument = {
  id: 'tpl_studio_scene',
  name: 'Open Studio Apartment',
  roomType: 'studio',
  dimensions: studioDims,
  openings: [
    { id: 'stw1', type: 'window', wall: 'west', offset: -0.4, width: 3.2, height: 2.35, sillHeight: 0.25 },
    { id: 'std1', type: 'door', wall: 'east', offset: 1.75, width: 0.96, height: 2.2, sillHeight: 0 },
  ],
  surfaces: {
    wallColor: '#ECE8E0',
    wallFinish: 'limewash_ivory',
    floorMaterial: 'microcement',
    floorColorTint: '#B2ADA4',
    ceilingFinish: 'matte_white',
    ceilingColor: '#F3F1EC',
    showCeiling: true,
  },
  lighting: { preset: 'morning_daylight', brightness: 1.12, exposure: 1.08, warmth: 0.48 },
  items: makeItems(studioDims, [
    { assetId: 'asset_rug', x: -1.3, z: -0.5, scale: 0.9, variantId: 'oatmeal_weave' },
    { assetId: 'asset_sofa_3', x: -1.3, z: -1.5, variantId: 'ivory_linen' },
    { assetId: 'asset_coffee_travertine', x: -1.3, z: -0.35, scale: 0.88, variantId: 'honed_travertine' },
    { assetId: 'asset_bed_platform', x: 2.15, z: -1.45, scale: 0.88, variantId: 'oat_walnut' },
    { assetId: 'asset_kitchen_island', x: 1.65, z: 1.6, scale: 0.82, variantId: 'limestone_bronze' },
    { assetId: 'asset_dining_table', x: -1.55, z: 1.65, scale: 0.72, variantId: 'natural_oak' },
    { assetId: 'asset_dining_chair', x: -1.55, z: 0.95, rotationY: 0, variantId: 'stone_boucle' },
    { assetId: 'asset_dining_chair', x: -1.55, z: 2.3, rotationY: Math.PI, variantId: 'stone_boucle' },
    { assetId: 'asset_wardrobe', x: 3.1, z: 0.45, rotationY: -Math.PI / 2, scale: 0.85, variantId: 'walnut_flute' },
    { assetId: 'asset_olive_tree', x: -3.05, z: -2.15, variantId: 'limestone_pot' },
    { assetId: 'asset_floor_lamp', x: -2.9, z: -0.3, variantId: 'bronze_linen' },
    { assetId: 'asset_wall_art', x: -1.3, y: 1.65, z: -2.82, variantId: 'earth_oak' },
  ]),
  updatedAt: nowIso,
};

const twoStoreyGroundDims: RoomDimensions = { width: 7.0, length: 6.0, height: 3.0 };
const twoStoreyFirstDims: RoomDimensions = { width: 7.0, length: 6.0, height: 2.9 };
const twoStoreyGroundOpenings = [
  { id: 'tsg_w1', type: 'window' as const, wall: 'west' as const, offset: 0.25, width: 3.0, height: 2.25, sillHeight: 0.3 },
  { id: 'tsg_d1', type: 'door' as const, wall: 'east' as const, offset: 2.0, width: 0.96, height: 2.2, sillHeight: 0 },
];
const twoStoreyGroundSurfaces = {
  wallColor: '#DDD5C7',
  wallFinish: 'warm_stone' as const,
  accentWallColor: '#CFC4B2',
  accentWallSide: 'north' as const,
  floorMaterial: 'european_oak' as const,
  floorColorTint: '#B69773',
  ceilingFinish: 'matte_white' as const,
  ceilingColor: '#F0ECE4',
  showCeiling: true,
};
const twoStoreyGroundItems = makeItems(twoStoreyGroundDims, [
  { id: 'tsg_rug', assetId: 'asset_rug', x: -1.45, z: 0.45, scale: 1.05, variantId: 'stone_border' },
  { id: 'tsg_sofa', assetId: 'asset_sofa_l', x: -1.55, z: -0.75, rotationY: 0, variantId: 'linen_sand' },
  { id: 'tsg_coffee', assetId: 'asset_coffee_travertine', x: -1.25, z: 0.65, rotationY: 0, variantId: 'honed_travertine' },
  { id: 'tsg_chair', assetId: 'asset_armchair_boucle', x: -0.35, z: 1.55, rotationY: -Math.PI * 0.72, variantId: 'olive_linen' },
  { id: 'tsg_side', assetId: 'asset_side_plinth', x: -3.02, z: -1.0, variantId: 'walnut' },
  { id: 'tsg_tlamp', assetId: 'asset_table_lamp', x: -3.02, y: 0.54, z: -1.0, variantId: 'raw_clay' },
  { id: 'tsg_shelf', assetId: 'asset_bookshelf', x: -2.25, z: -2.68, rotationY: 0, scale: 0.9, variantId: 'dark_walnut' },
  { id: 'tsg_flamp', assetId: 'asset_floor_lamp', x: -0.42, z: -2.35, rotationY: -0.6, variantId: 'bronze_linen' },
  { id: 'tsg_pendant', assetId: 'asset_pendant', x: -1.25, z: 0.65, variantId: 'alabaster_bronze' },
  { id: 'tsg_plant', assetId: 'asset_olive_tree', x: -2.85, z: 2.15, variantId: 'limestone_pot' },
  { id: 'tsg_art', assetId: 'asset_wall_art', x: -1.4, y: 1.68, z: -2.92, scale: 1.15, variantId: 'earth_oak' },
]);

const twoStoreyFirstOpenings = [
  { id: 'tsf_w1', type: 'window' as const, wall: 'west' as const, offset: 0.65, width: 2.6, height: 2.1, sillHeight: 0.35 },
  { id: 'tsf_d1', type: 'door' as const, wall: 'east' as const, offset: 2.0, width: 0.92, height: 2.15, sillHeight: 0 },
];
const twoStoreyFirstSurfaces = {
  wallColor: '#E3DCD0',
  wallFinish: 'warm_stone' as const,
  floorMaterial: 'herringbone_oak' as const,
  floorColorTint: '#BE9F78',
  ceilingFinish: 'matte_white' as const,
  ceilingColor: '#F3F1EC',
  showCeiling: true,
};
const twoStoreyFirstItems = makeItems(twoStoreyFirstDims, [
  { id: 'tsf_rug', assetId: 'asset_rug', x: -1.55, z: 0.65, scale: 0.95, variantId: 'stone_border' },
  { id: 'tsf_bed', assetId: 'asset_bed_platform', x: -2.18, z: 0.72, rotationY: Math.PI / 2, variantId: 'ivory_oak' },
  { id: 'tsf_ns1', assetId: 'asset_side_plinth', x: -2.92, z: -0.68, variantId: 'travertine' },
  { id: 'tsf_ns2', assetId: 'asset_side_plinth', x: -2.92, z: 2.12, variantId: 'travertine' },
  { id: 'tsf_wardrobe', assetId: 'asset_wardrobe', x: 1.78, z: 2.55, rotationY: Math.PI, variantId: 'linen_lacquer' },
  { id: 'tsf_chair', assetId: 'asset_armchair_boucle', x: 1.72, z: 1.25, rotationY: -Math.PI * 0.75, variantId: 'olive_linen' },
  { id: 'tsf_plant', assetId: 'asset_olive_tree', x: -2.85, z: -2.25, scale: 0.85, variantId: 'limestone_pot' },
  { id: 'tsf_pendant', assetId: 'asset_pendant', x: -1.5, z: 0.72, variantId: 'alabaster_bronze' },
  { id: 'tsf_art', assetId: 'asset_wall_art', x: -1.45, y: 1.65, z: -2.92, variantId: 'earth_oak' },
]);

const twoStoreyGroundFloor: BuildingFloor = {
  id: 'floor_ground',
  name: 'Ground Floor',
  levelIndex: 0,
  dimensions: twoStoreyGroundDims,
  floorToFloorHeight: Number((twoStoreyGroundDims.height + DEFAULT_SLAB_THICKNESS).toFixed(2)),
  openings: twoStoreyGroundOpenings,
  surfaces: twoStoreyGroundSurfaces,
  items: twoStoreyGroundItems,
  visible: true,
  sharedWalls: true,
};

const twoStoreyFirstFloor: BuildingFloor = {
  id: 'floor_first',
  name: 'First Floor',
  levelIndex: 1,
  dimensions: twoStoreyFirstDims,
  floorToFloorHeight: Number((twoStoreyFirstDims.height + DEFAULT_SLAB_THICKNESS).toFixed(2)),
  openings: twoStoreyFirstOpenings,
  surfaces: twoStoreyFirstSurfaces,
  items: twoStoreyFirstItems,
  visible: true,
  sharedWalls: true,
};

const oakPreset = STAIRCASE_MATERIAL_PRESETS.oak;
const twoStoreyStair: StaircaseConfig = {
  id: 'stair_demo_l',
  name: 'Ground Floor → First Floor',
  type: 'l_shaped',
  fromFloorId: 'floor_ground',
  toFloorId: 'floor_first',
  totalHeight: Number((twoStoreyGroundDims.height + DEFAULT_SLAB_THICKNESS).toFixed(2)),
  stepCount: 18,
  stepDepth: 0.25,
  width: 0.96,
  landingLength: 0.96,
  material: 'oak',
  color: oakPreset.color,
  accentColor: oakPreset.accentColor,
  railingStyle: 'glass',
  // Anchored flush in the North-East corner with Flight 1 along East wall & Flight 2 along North wall
  position: { x: 1.76, z: -1.26 },
  rotationY: Math.PI,
  direction: 'clockwise',
};

export const twoStoreyScene: SceneDocument = {
  id: 'tpl_two_storey_residence',
  name: 'Two-Storey Architectural Residence',
  roomType: 'living',
  dimensions: twoStoreyGroundDims,
  openings: twoStoreyGroundOpenings,
  surfaces: twoStoreyGroundSurfaces,
  lighting: {
    preset: 'golden_hour',
    brightness: 1.0,
    exposure: 0.96,
    warmth: 0.62,
  },
  items: twoStoreyGroundItems,
  floors: [twoStoreyGroundFloor, twoStoreyFirstFloor],
  activeFloorId: 'floor_ground',
  slabThickness: DEFAULT_SLAB_THICKNESS,
  staircases: [twoStoreyStair],
  updatedAt: nowIso,
};

export const ROOM_TEMPLATES: RoomTemplate[] = [
  {
    id: 'two_storey_residence',
    name: 'Two-Storey Residence',
    roomType: 'living',
    subtitle: 'Living room & upstairs bedroom linked by a corner L-shaped oak stair',
    areaSqm: Number((twoStoreyGroundDims.width * twoStoreyGroundDims.length * 2).toFixed(1)),
    thumbnailUrl: '/src/assets/images/showcase_evening_penthouse_1798447467546.jpg',
    scene: twoStoreyScene,
  },
  {
    id: 'living',
    name: 'Living Room',
    roomType: 'living',
    subtitle: 'Sunlit limewash lounge with modular sofa & travertine table',
    areaSqm: Number((livingDims.width * livingDims.length).toFixed(1)),
    thumbnailUrl: '/src/assets/images/hero_living_room_1798446097701.jpg',
    scene: livingScene,
  },
  {
    id: 'bedroom',
    name: 'Bedroom',
    roomType: 'bedroom',
    subtitle: 'Calm primary suite with oak platform bed & fluted wardrobe',
    areaSqm: Number((bedroomDims.width * bedroomDims.length).toFixed(1)),
    thumbnailUrl: '/src/assets/images/template_bedroom_1798446096102.jpg',
    scene: bedroomScene,
  },
  {
    id: 'kitchen',
    name: 'Kitchen',
    roomType: 'kitchen',
    subtitle: 'Honed limestone island paired with fluted walnut joinery',
    areaSqm: Number((kitchenDims.width * kitchenDims.length).toFixed(1)),
    thumbnailUrl: '/src/assets/images/template_kitchen_1798446096081.jpg',
    scene: kitchenScene,
  },
  {
    id: 'dining',
    name: 'Dining Room',
    roomType: 'dining',
    subtitle: 'Sculptural smoked-oak table for six beneath alabaster light',
    areaSqm: Number((diningDims.width * diningDims.length).toFixed(1)),
    thumbnailUrl: '/src/assets/images/template_dining_1798446097894.jpg',
    scene: diningScene,
  },
  {
    id: 'office',
    name: 'Home Office',
    roomType: 'office',
    subtitle: 'Quiet walnut writing desk framed by built-in archival shelving',
    areaSqm: Number((officeDims.width * officeDims.length).toFixed(1)),
    thumbnailUrl: '/src/assets/images/template_office_1798446097711.jpg',
    scene: officeScene,
  },
  {
    id: 'bathroom',
    name: 'Bathroom',
    roomType: 'bathroom',
    subtitle: 'Spa sanctuary with soaking tub, vessel vanity & terrazzo',
    areaSqm: Number((bathroomDims.width * bathroomDims.length).toFixed(1)),
    scene: bathroomScene,
  },
  {
    id: 'study',
    name: 'Study Room',
    roomType: 'study',
    subtitle: 'Intimate reading retreat in soft greige & natural oak',
    areaSqm: Number((studyDims.width * studyDims.length).toFixed(1)),
    scene: studyScene,
  },
  {
    id: 'studio',
    name: 'Studio Apartment',
    roomType: 'studio',
    subtitle: 'Open-plan living, sleeping & kitchen microcement loft',
    areaSqm: Number((studioDims.width * studioDims.length).toFixed(1)),
    scene: studioScene,
  },
];

export function cloneScene(scene: SceneDocument): SceneDocument {
  return JSON.parse(JSON.stringify(scene)) as SceneDocument;
}
