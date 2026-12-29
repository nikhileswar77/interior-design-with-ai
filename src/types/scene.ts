export type RoomCategory =
  | 'living'
  | 'bedroom'
  | 'kitchen'
  | 'dining'
  | 'bathroom'
  | 'office'
  | 'study'
  | 'studio';

export type AssetCategory =
  | 'sofas'
  | 'chairs'
  | 'tables'
  | 'beds'
  | 'wardrobes'
  | 'cabinets'
  | 'appliances'
  | 'lighting'
  | 'decor'
  | 'openings'
  | 'flooring'
  | 'walls';

export type LibraryCategoryId =
  | 'living_room'
  | 'bedroom'
  | 'kitchen'
  | 'bathroom'
  | 'dining_room'
  | 'office'
  | 'outdoor'
  | 'lighting'
  | 'furniture'
  | 'decor'
  | 'plants'
  | 'openings'
  | 'architecture'
  | 'materials';

export type MaterialSampleType =
  | 'marble'
  | 'granite'
  | 'wood'
  | 'concrete'
  | 'ceramic'
  | 'tiles'
  | 'wallpaper'
  | 'glass'
  | 'fabric';

export type LightingPreset =
  | 'morning_daylight'
  | 'afternoon_sunlight'
  | 'golden_hour'
  | 'evening_warm'
  | 'night_time'
  | 'studio_neutral';

export type FlooringMaterialId =
  | 'european_oak'
  | 'smoked_walnut'
  | 'honed_travertine'
  | 'terrazzo_stone'
  | 'microcement'
  | 'herringbone_oak';

export type WallFinishId =
  | 'limewash_ivory'
  | 'warm_stone'
  | 'muted_sand'
  | 'soft_greige'
  | 'sage_olive'
  | 'charcoal_plaster'
  | 'clay_taupe';

export type CeilingFinishId =
  | 'matte_white'
  | 'warm_plaster'
  | 'oak_slats'
  | 'dark_charcoal';

export type FurnitureModelId =
  | 'sofa_l_sectional'
  | 'sofa_three_seat'
  | 'armchair_boucle'
  | 'recliner_lounge'
  | 'dining_chair'
  | 'office_chair'
  | 'bar_stool_leather'
  | 'coffee_table_travertine'
  | 'side_table_plinth'
  | 'dining_table_oak'
  | 'writing_desk'
  | 'bed_platform_king'
  | 'dressing_table_mirror'
  | 'floor_mirror_arch'
  | 'wardrobe_tall'
  | 'media_console_tv'
  | 'bookshelf_arch'
  | 'kitchen_island'
  | 'kitchen_cabinet_run'
  | 'fridge_tall'
  | 'oven_built_in'
  | 'bathroom_vanity'
  | 'bathtub_freestanding'
  | 'toilet_minimal'
  | 'shower_enclosure'
  | 'outdoor_lounger'
  | 'outdoor_planter_tall'
  | 'floor_lamp_arc'
  | 'pendant_alabaster'
  | 'chandelier_linear'
  | 'wall_sconce_brass'
  | 'table_lamp_ceramic'
  | 'plant_olive_tree'
  | 'fiddle_leaf_fig'
  | 'rug_woven'
  | 'wall_art_linen'
  | 'curtain_linen_pair'
  | 'sculpture_ceramic_vase'
  | 'fluted_wall_panel'
  | 'arch_column_plinth';

export type CameraViewMode = 'perspective' | 'top' | 'front' | 'walkthrough' | 'turntable';
export type CameraPresetId = 'wide' | 'eye_level' | 'corner' | 'closeup' | 'top' | 'front';
export type TransformMode = 'translate' | 'rotate' | 'scale';
export type RenderQuality = 'draft' | 'high' | 'ultra';
export type MeasurementUnit = 'metric' | 'imperial';
export type StudioUiMode = 'simple' | 'design' | 'professional';

export type RenderOutputResolution = 'viewport' | '1080p' | '4k';

export type MaterialType =
  | 'default'
  | 'fabric'
  | 'linen'
  | 'velvet'
  | 'suede'
  | 'leather'
  | 'wood'
  | 'brushed_metal'
  | 'metal'
  | 'glass'
  | 'marble'
  | 'granite'
  | 'stone'
  | 'concrete'
  | 'ceramic'
  | 'tiles'
  | 'painted';

export type WallSurfaceType =
  | 'plaster'
  | 'wallpaper'
  | 'marble'
  | 'stone'
  | 'wood'
  | 'tiles'
  | 'concrete';

export type CustomModelFormat = 'glb' | 'gltf' | 'obj' | 'fbx' | 'stl';

export interface CustomModelRef {
  id: string;
  fileName: string;
  format: CustomModelFormat;
  fileSizeBytes: number;
  hasEmbeddedMaterials: boolean;
}

export interface ItemMaterialOverride {
  materialType?: MaterialType;
  roughness?: number;     // 0 - 1
  metalness?: number;     // 0 - 1
  opacity?: number;       // 0.1 - 1
  textureScale?: number;  // 0.25 - 4
  normalScale?: number;   // 0 - 2
  aoStrength?: number;    // 0 - 1.5
  clearcoat?: number;     // 0 - 1
  ior?: number;           // 1.0 - 2.33
  transmission?: number;  // 0 - 1
  anisotropy?: number;    // 0 - 1
  sheen?: number;         // 0 - 1
}

export interface WallConfig {
  color: string;
  surfaceType?: WallSurfaceType;
  roughness?: number; // 0.1 - 1
}

export interface RenderSettings {
  quality: RenderQuality;
  shadowResolution: 1024 | 2048 | 4096;
  reflectionIntensity: number; // 0.1 - 1.5
  lightingQuality: 'standard' | 'enhanced';
  aoStrength: number; // 0 - 1
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RoomDimensions {
  width: number;  // X axis (meters)
  length: number; // Z axis (meters)
  height: number; // Y axis (meters)
}

export type WallSide = 'north' | 'south' | 'east' | 'west';

export interface WallOpening {
  id: string;
  type: 'window' | 'door';
  wall: WallSide;
  /** Offset from center of the wall in meters */
  offset: number;
  width: number;
  height: number;
  sillHeight: number;
}

export interface RoomSurfaces {
  wallColor: string;
  wallFinish: WallFinishId;
  wallSurfaceType?: WallSurfaceType;
  wallRoughness?: number;
  accentWallColor?: string;
  accentWallSide?: WallSide;
  /** Independent per-wall color, surface texture, and roughness overrides */
  walls?: Partial<Record<WallSide, WallConfig>>;
  floorMaterial: FlooringMaterialId;
  floorColorTint: string;
  floorRoughness?: number;
  ceilingFinish: CeilingFinishId;
  ceilingColor: string;
  showCeiling: boolean;
}

export interface LightingConfig {
  preset: LightingPreset;
  brightness: number; // 0.5 - 1.6
  exposure: number;   // 0.75 - 1.45
  warmth: number;     // 0 (cool) - 1 (warm)
  /** White balance shift: -1 (cool crisp daylight) to +1 (warm tungsten editorial) */
  whiteBalance?: number;
  /** Horizontal sun angle in degrees (0 - 360) */
  sunAzimuth?: number;
  /** Vertical sun elevation in degrees (5 - 85) */
  sunElevation?: number;
  /** Directional sunlight intensity multiplier (0 - 2.2) */
  sunIntensity?: number;
  /** Hemisphere/ambient fill intensity (0.1 - 1.5) */
  ambientIntensity?: number;
  /** Flush ceiling light intensity (0 - 2.0) */
  ceilingLightIntensity?: number;
  /** Pendant/chandelier accent light intensity (0 - 2.0) */
  pendantLightIntensity?: number;
  /** Focused architectural spotlight intensity (0 - 2.5) */
  spotLightIntensity?: number;
  /** Artificial light colour temperature in Kelvin (2000 - 6500) */
  artificialColorTemp?: number;
  /** Optional custom tint colour for artificial fixtures */
  artificialColor?: string;
  /** Shadow blur radius for soft shadows (1 - 4) */
  shadowSoftness?: number;
  /** Viewport lighting simulation mode */
  qualityMode?: 'preview' | 'high';
}

export interface SceneItem {
  id: string;
  assetId: string;
  modelId: FurnitureModelId;
  name: string;
  category: AssetCategory;
  position: Vec3;
  rotationY: number; // radians
  scale: number;     // uniform scale (0.6 - 1.6)
  variantId: string;
  color: string;
  secondaryColor?: string;
  /** Base dimensions at scale = 1 (meters) */
  dimensions: {
    width: number;
    depth: number;
    height: number;
  };
  /** Estimated USD cost for budgeting */
  priceUsd: number;
  /** Custom material & PBR surface overrides for this item instance only */
  materialOverride?: ItemMaterialOverride;
  /** Reference to a user-imported 3D model stored in IndexedDB */
  customModel?: CustomModelRef;
  /** Original factory defaults so users can reset customizations */
  originalColor?: string;
  originalSecondaryColor?: string;
  /** Whether item mounts on the north/back wall (like art) */
  wallMounted?: boolean;
  /** Whether item is hung from ceiling */
  ceilingMounted?: boolean;
  locked?: boolean;
  hidden?: boolean;
  groupId?: string;
  /** User-entered override price in USD (legacy compatibility) */
  customPriceUsd?: number;
  /** User-entered override price in INR (₹) — preferred default currency */
  customPriceInr?: number;
}

export interface CameraViewpoint {
  id: string;
  name: string;
  position: Vec3;
  target: Vec3;
}

export interface SceneDocument {
  id: string;
  name: string;
  roomType: RoomCategory;
  dimensions: RoomDimensions;
  openings: WallOpening[];
  surfaces: RoomSurfaces;
  lighting: LightingConfig;
  items: SceneItem[];
  viewpoints?: CameraViewpoint[];
  designStyle?: string;
  recommendations?: string[];
  /** Multi-storey building levels ordered bottom to top (optional; undefined = legacy single-floor scene) */
  floors?: BuildingFloor[];
  /** Currently active/edited floor ID inside floors[] */
  activeFloorId?: string;
  /** Structural slab thickness between floors in meters (default 0.22m) */
  slabThickness?: number;
  /** Inter-floor staircases connecting levels */
  staircases?: StaircaseConfig[];
  updatedAt: string;
}

export interface MaterialVariant {
  id: string;
  label: string;
  color: string;
  secondaryColor?: string;
}

export interface AssetCatalogItem {
  id: string;
  name: string;
  category: AssetCategory;
  libraryGroups?: LibraryCategoryId[];
  tags?: string[];
  modelId?: FurnitureModelId;
  floorMaterialId?: FlooringMaterialId;
  wallFinishId?: WallFinishId;
  materialSampleType?: MaterialSampleType;
  description: string;
  dimensions: {
    width: number;
    depth: number;
    height: number;
  };
  priceUsd: number;
  wallMounted?: boolean;
  ceilingMounted?: boolean;
  variants: MaterialVariant[];
}

export interface RoomTemplate {
  id: string;
  name: string;
  roomType: RoomCategory;
  subtitle: string;
  areaSqm: number;
  thumbnailUrl?: string;
  scene: SceneDocument;
}

export type ProjectStatus = 'draft' | 'in_progress' | 'completed';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  location: string;
  bio: string;
  avatarDataUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectVersion {
  id: string;
  label: string;
  savedAt: string;
  scene: SceneDocument;
}

export interface ProjectRecord {
  id: string;
  name: string;
  roomType: RoomCategory;
  thumbnailUrl?: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt?: string;
  status?: ProjectStatus;
  isFavorite?: boolean;
  ownerId?: string;
  scene: SceneDocument;
  versions: ProjectVersion[];
}

export interface UserPreferences {
  theme: 'light' | 'dark';
  unit: MeasurementUnit;
  currency?: 'INR';
  defaultRenderQuality: RenderQuality;
  showDimensionsGrid: boolean;
  snapToGrid: boolean;
  autoSave: boolean;
  recentColors?: string[];
  favoriteColors?: string[];
  studioUiMode?: StudioUiMode;
}

export interface BudgetAlternative {
  existingItemId: string;
  existingName: string;
  existingPriceUsd: number;
  existingPriceInr: number;
  suggestedAssetId: string;
  suggestedName: string;
  suggestedPriceUsd: number;
  suggestedPriceInr: number;
  savingsUsd: number;
  savingsInr: number;
}

export interface BudgetLineItem {
  key: string;
  item: string;
  category: string;
  quantity: number;
  unitPriceInr: number;
  totalPriceInr: number;
  priceType: 'estimated' | 'custom';
  itemIds: string[];
}

export interface BudgetBreakdown {
  currency: 'INR';
  currencySymbol: '₹';
  furnitureUsd: number;
  flooringUsd: number;
  wallFinishUsd: number;
  lightingUsd: number;
  installationUsd: number;
  totalUsd: number;
  targetBudgetUsd?: number;
  remainingUsd?: number;
  furnitureInr: number;
  flooringInr: number;
  wallFinishInr: number;
  lightingInr: number;
  installationInr: number;
  totalInr: number;
  targetBudgetInr?: number;
  remainingInr?: number;
  budgetStatus: 'within_budget' | 'budget_exceeded' | 'no_budget_set';
  overBudget: boolean;
  lineItems: BudgetLineItem[];
  byCategory: { category: string; amountUsd: number; amountInr: number; count: number }[];
  alternatives: BudgetAlternative[];
}

export type DesignCommand =
  | {
      type: 'set_wall_color';
      color: string;
      finish?: WallFinishId;
      wallSide?: WallSide;
      surfaceType?: WallSurfaceType;
      roughness?: number;
      accentWallSide?: WallSide;
      accentWallColor?: string;
    }
  | { type: 'set_floor_material'; material: FlooringMaterialId; colorTint?: string; roughness?: number }
  | { type: 'set_ceiling_finish'; finish: CeilingFinishId; color?: string; showCeiling?: boolean }
  | {
      type: 'set_lighting';
      preset?: LightingPreset;
      brightness?: number;
      exposure?: number;
      warmth?: number;
      sunAzimuth?: number;
      sunElevation?: number;
      sunIntensity?: number;
      ambientIntensity?: number;
      ceilingLightIntensity?: number;
      pendantLightIntensity?: number;
      spotLightIntensity?: number;
      artificialColorTemp?: number;
      artificialColor?: string;
      whiteBalance?: number;
      shadowSoftness?: number;
      qualityMode?: 'preview' | 'high';
    }
  | { type: 'add_item'; assetId: string; x?: number; z?: number; rotationY?: number; variantId?: string }
  | { type: 'replace_item'; targetItemId?: string; targetCategory?: AssetCategory; newAssetId: string; variantId?: string }
  | { type: 'move_item'; itemId: string; x: number; z: number; y?: number; rotationY?: number }
  | { type: 'scale_item'; itemId: string; scale: number }
  | {
      type: 'recolor_item';
      itemId?: string;
      targetCategory?: AssetCategory;
      color: string;
      secondaryColor?: string;
      materialType?: MaterialType;
    }
  | { type: 'remove_item'; itemId: string }
  | { type: 'resize_room'; width?: number; length?: number; height?: number }
  | { type: 'auto_arrange' };

export interface AiDesignMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  commandsApplied?: number;
  commandSummaries?: string[];
  budgetNote?: string;
  timestamp: string;
}

export interface PlotPlanInput {
  plotWidth: number;
  plotLength: number;
  frontSetback: number;
  sideSetback: number;
  rearSetback: number;
  floors: number;
  bedrooms: number;
  bathrooms: number;
  includeStudy: boolean;
  includeDining: boolean;
}

export interface PlotPlanRoomAllocation {
  name: string;
  floor: number;
  areaSqm: number;
  sharePercent: number;
}

export interface PlotPlanResult {
  plotAreaSqm: number;
  buildableWidth: number;
  buildableLength: number;
  groundFootprintSqm: number;
  totalBuiltUpSqm: number;
  coveragePercent: number;
  estimatedFar: number;
  allocations: PlotPlanRoomAllocation[];
  valid: boolean;
  warning?: string;
}

export type PhotoMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface PhotoUploadItem {
  id: string;
  name: string;
  mimeType: PhotoMimeType;
  dataUrl: string;
  base64: string;
  sizeBytes: number;
  originalSizeBytes?: number;
  compressionMs?: number;
  skippedCompression?: boolean;
  width?: number;
  height?: number;
}

export interface PhotoDetectedOpening {
  id: string;
  type: 'window' | 'door';
  wall: WallSide;
  offset: number;
  width: number;
  height: number;
  sillHeight: number;
  confidence: 'detected' | 'estimated';
  notes?: string;
}

export interface PhotoDetectedItem {
  id: string;
  label: string;
  category: string;
  approximateColor?: string;
  approximateMaterial?: string;
  action: 'preserve' | 'replace' | 'remove';
  matchedAssetId?: string;
  confidence: 'detected' | 'estimated';
}

export interface PhotoRoomAnalysis {
  roomType: RoomCategory;
  roomTypeConfidence: 'detected' | 'estimated';
  dimensions: {
    width: number;
    length: number;
    height: number;
    source: 'user' | 'estimated';
    confidence: 'low' | 'medium' | 'high';
    note: string;
  };
  walls: {
    primaryColor: string;
    surfaceType: WallSurfaceType;
    notes?: string;
    perWall?: Partial<Record<WallSide, { color: string; surfaceType?: WallSurfaceType }>>;
  };
  floor: {
    material: FlooringMaterialId;
    colorTint?: string;
    notes?: string;
  };
  ceiling: {
    finish: CeilingFinishId;
    color: string;
    notes?: string;
  };
  lighting: {
    preset: LightingPreset;
    sources: string[];
  };
  openings: PhotoDetectedOpening[];
  detectedItems: PhotoDetectedItem[];
  architecturalFeatures: string[];
  cornersVisible: number;
  summary: string;
  uncertaintyWarnings: string[];
  dimensionConfirmationNeeded: boolean;
}

export interface PhotoDesignRequirements {
  instructions: string;
  roomType: RoomCategory | 'auto';
  style: string;
  preferredColors: string;
  furniturePreferences: string;
  materialPreferences: string;
  budgetUsd?: number;
  preserveItems: string;
  removeItems: string;
}

export interface PhotoTo3DResult {
  scene: SceneDocument;
  rationale: string;
  warnings: string[];
  budgetNote?: string;
  estimatedCostUsd: number;
  placedAssetCount: number;
  preservedOpeningsCount: number;
}

export type PhotoJobKind = 'analyze' | 'generate';

export type PhotoJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'canceled';

export type PhotoAnalyzeStage = 'preparing_images' | 'analyzing_vision' | 'validating_geometry';

export type PhotoGenerateStage =
  | 'constructing_scene'
  | 'refining_geometry'
  | 'applying_materials_lighting'
  | 'finalising_model';

export type PhotoJobStage = PhotoAnalyzeStage | PhotoGenerateStage;

export interface PhotoJobTimings {
  totalMs?: number;
  shellMs?: number;
  geminiMs?: number;
  ttftMs?: number;
  assemblyMs?: number;
  uploadPrepareMs?: number;
  payloadBytes?: number;
  imageCount?: number;
  outputChars?: number;
  streamChunks?: number;
  attemptCount?: number;
  cacheHit?: boolean;
  modelUsed?: string;
  deduplicatedCount?: number;
}

export interface PhotoJobErrorInfo {
  code: string;
  message: string;
  retryable: boolean;
  upstreamStatus?: number;
}

export interface PhotoJobSnapshot {
  jobId: string;
  kind: PhotoJobKind;
  status: PhotoJobStatus;
  stage: PhotoJobStage;
  stageLabel: string;
  completedStages: PhotoJobStage[];
  createdAt: string;
  updatedAt: string;
  analysis?: PhotoRoomAnalysis;
  partialResult?: PhotoTo3DResult;
  result?: PhotoTo3DResult;
  timings: PhotoJobTimings;
  error?: PhotoJobErrorInfo;
  retryCount: number;
  canRetry: boolean;
  canCancel: boolean;
}

export type MoodboardElementKind =
  | 'wall'
  | 'flooring'
  | 'furniture'
  | 'lighting'
  | 'fabric'
  | 'material'
  | 'decor';

export interface MoodboardElement {
  id: string;
  kind: MoodboardElementKind;
  label: string;
  title: string;
  description: string;
  colorHex: string;
  secondaryHex?: string;
  /** Linked catalog asset ID, floor ID, or wall finish ID when available */
  assetId?: string;
  floorMaterialId?: FlooringMaterialId;
  wallFinishId?: WallFinishId;
  variantId?: string;
  materialType?: MaterialType;
  estimatedPriceUsd?: number;
  inLibrary: boolean;
}

export interface MoodboardDocument {
  id: string;
  title: string;
  style: string;
  roomType: RoomCategory;
  preferredColors: string[];
  budgetUsd?: number;
  summary: string;
  recommendations: string[];
  suggestedLightingPreset: LightingPreset;
  elements: MoodboardElement[];
  source: 'ai' | 'curated';
  createdAt: string;
}

export type ComparisonSourceKind = 'original_photo' | 'baseline_3d' | 'ai_preview' | 'render_3d';

export interface ComparisonImageEntry {
  id: string;
  label: string;
  sourceKind: ComparisonSourceKind;
  dataUrl: string;
  note?: string;
  createdAt: string;
}

export interface SavedComparison {
  id: string;
  projectName: string;
  beforeLabel: string;
  beforeSourceKind: ComparisonSourceKind;
  afterLabel: string;
  afterSourceKind: ComparisonSourceKind;
  thumbnailDataUrl: string;
  createdAt: string;
}

export type StaircaseType =
  | 'straight'
  | 'l_shaped'
  | 'u_shaped'
  | 'spiral'
  | 'floating'
  | 'curved';

export type StaircaseMaterial =
  | 'oak'
  | 'walnut'
  | 'travertine'
  | 'concrete'
  | 'steel'
  | 'marble';

export type StaircaseRailingStyle =
  | 'balusters'
  | 'glass'
  | 'minimal_cable'
  | 'none';

export type BuildingViewMode = 'floor' | 'building' | 'exploded';

export interface BuildingFloor {
  id: string;
  name: string;
  /** 0 = Ground floor, 1 = First floor, 2 = Second floor, etc. */
  levelIndex: number;
  /** Clear room dimensions for this floor */
  dimensions: RoomDimensions;
  /** Explicit floor-to-floor height (defaults to ceiling height + slab thickness) */
  floorToFloorHeight?: number;
  openings: WallOpening[];
  surfaces: RoomSurfaces;
  items: SceneItem[];
  visible: boolean;
  /** Optional structural wall perimeter alignment note */
  sharedWalls?: boolean;
}

export interface StaircaseConfig {
  id: string;
  name: string;
  type: StaircaseType;
  fromFloorId: string;
  toFloorId: string;
  /** Total vertical rise in meters (synced with floor-to-floor height by default) */
  totalHeight: number;
  stepCount: number;
  stepDepth: number; // going depth (m)
  width: number;     // clear stair width (m)
  landingLength: number; // intermediate landing depth (m)
  material: StaircaseMaterial;
  color: string;
  accentColor: string;
  railingStyle: StaircaseRailingStyle;
  position: { x: number; z: number };
  rotationY: number; // radians
  /** Optional spiral/curved inner radius in meters */
  radius?: number;
  /** Turn direction for L / U / spiral / curved stairs */
  direction?: 'clockwise' | 'counterclockwise';
}

export interface StairValidationResult {
  valid: boolean;
  riserHeight: number;
  stepDepth: number;
  comfortValue: number; // 2R + G (ideal ~0.60 - 0.64 m)
  estimatedHeadroom: number;
  footprintWidth: number;
  footprintDepth: number;
  openingRect: { x: number; z: number; width: number; depth: number };
  warnings: string[];
}

export type CopilotStage = 'discovery' | 'refining' | 'plan_ready' | 'editing';

export type CopilotSuggestionCategory =
  | 'style'
  | 'wall'
  | 'flooring'
  | 'ceiling'
  | 'furniture'
  | 'lighting'
  | 'decor'
  | 'material';

export type CopilotSuggestionStatus = 'pending' | 'accepted' | 'rejected' | 'modified';

export interface CopilotSuggestion {
  id: string;
  category: CopilotSuggestionCategory;
  title: string;
  value: string;
  rationale: string;
  colorHex?: string;
  assetId?: string;
  floorMaterialId?: FlooringMaterialId;
  wallFinishId?: WallFinishId;
  wallSurfaceType?: WallSurfaceType;
  ceilingFinishId?: CeilingFinishId;
  lightingPreset?: LightingPreset;
  estimatedPriceUsd?: number;
  estimatedPriceInr?: number;
  status: CopilotSuggestionStatus;
  userNote?: string;
}

export interface CopilotPreferences {
  roomType?: RoomCategory;
  width?: number;
  length?: number;
  height?: number;
  style?: string;
  budgetUsd?: number;
  budgetInr?: number;
  preferredColors: string[];
  colorDescription?: string;
  furniturePreferences: string[];
  lightingPreference?: LightingPreset;
  lightingNotes?: string;
  materialPreferences: string[];
  notes?: string;
}

export interface CopilotPlanFurnitureItem {
  id: string;
  assetId: string;
  name: string;
  category: AssetCategory;
  placementNote: string;
  finishNote?: string;
  colorHex?: string;
  estimatedPriceUsd: number;
  estimatedPriceInr: number;
  quantity: number;
}

export interface CopilotDesignPlan {
  id: string;
  title: string;
  roomType: RoomCategory;
  dimensions: RoomDimensions;
  style: string;
  summary: string;
  colorPalette: { role: string; name: string; hex: string }[];
  materials: {
    wallColor: string;
    wallFinishId: WallFinishId;
    wallSurfaceType: WallSurfaceType;
    floorMaterialId: FlooringMaterialId;
    floorNote?: string;
    ceilingFinishId: CeilingFinishId;
    ceilingColor: string;
  };
  lighting: {
    preset: LightingPreset;
    warmthNote: string;
    fixturesNote?: string;
  };
  openings: PhotoDetectedOpening[];
  furniture: CopilotPlanFurnitureItem[];
  decorNotes: string[];
  targetBudgetUsd?: number;
  targetBudgetInr?: number;
  estimatedTotalUsd: number;
  estimatedTotalInr: number;
  remainingBudgetInr?: number;
  budgetStatus?: 'within_budget' | 'budget_exceeded' | 'no_budget_set';
  pricingAvailable: boolean;
  approved: boolean;
  approvedAt?: string;
  updatedAt: string;
}

export interface CopilotChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  stage?: CopilotStage;
  quickReplies?: string[];
  suggestions?: CopilotSuggestion[];
  commandsApplied?: number;
  commandSummaries?: string[];
  timestamp: string;
}

export interface CopilotSessionState {
  messages: CopilotChatMessage[];
  stage: CopilotStage;
  preferences: CopilotPreferences;
  suggestions: CopilotSuggestion[];
  plan: CopilotDesignPlan | null;
  generatedSceneId?: string;
  updatedAt: string;
}



