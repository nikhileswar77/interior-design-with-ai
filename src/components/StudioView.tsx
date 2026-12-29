import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Box,
  Building2,
  Camera,
  Check,
  Copy,
  Eye,
  EyeOff,
  Grid3X3,
  Layers,
  Lock,
  Magnet,
  Move,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  Scaling,
  Search,
  Send,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  ASSET_CATALOG,
  CEILING_FINISHES,
  FLOOR_MATERIALS,
  LIBRARY_CATEGORIES,
  LIGHTING_PRESETS,
  WALL_PALETTE,
  assetMatchesLibraryCategory,
  getAssetById,
} from '../lib/catalog';
import {
  formatInr,
  getBudgetStatusLabel,
  getItemUnitPriceInr,
  hasCustomItemPrice,
  usdToInr,
} from '../lib/currency';
import {
  buildSceneBudgetJson,
  computeBudgetBreakdownInr,
  detectItemCollisions,
  formatArea,
  formatDimension,
  getWallClearances,
  type AlignmentTarget,
} from '../lib/sceneLogic';
import type {
  AiDesignMessage,
  AssetCatalogItem,
  BuildingViewMode,
  CameraPresetId,
  CameraViewMode,
  CameraViewpoint,
  CeilingFinishId,
  DesignCommand,
  FlooringMaterialId,
  ItemMaterialOverride,
  LibraryCategoryId,
  LightingPreset,
  MaterialType,
  MeasurementUnit,
  MoodboardDocument,
  RenderQuality,
  RenderSettings,
  SceneDocument,
  SceneItem,
  StaircaseConfig,
  StudioUiMode,
  TransformMode,
  WallConfig,
  WallFinishId,
  WallSide,
  WallSurfaceType,
} from '../types/scene';
import { ensureMultiFloorBuilding, getFloorElevations, isMultiFloor, selectBuildingFloor } from '../lib/building';
import { RoomViewport, type RoomViewportHandle } from '../three/RoomViewport';
import { MATERIAL_TYPE_LIST, PBR_MATERIAL_PRESETS } from '../three/pbrMaterials';
import { RenderModal } from './RenderModal';
import { ComparisonModal } from './ComparisonModal';
import { ArPreviewModal } from './ArPreviewModal';
import { AssetThumb } from './AssetThumb';
import { AssetPreviewModal } from './AssetPreviewModal';
import { ColorMaterialPanel } from './ColorMaterialPanel';
import { ImportModelModal } from './ImportModelModal';
import { BuildingPanel } from './BuildingPanel';

export type InspectorTab = 'scene' | 'room' | 'build' | 'assets' | 'budget' | 'ai';

interface StudioViewProps {
  scene: SceneDocument;
  canUndo: boolean;
  canRedo: boolean;
  historyCount: number;
  historyItems: { index: number; label: string }[];
  unit: MeasurementUnit;
  darkTheme: boolean;
  showGrid: boolean;
  snapToGrid: boolean;
  defaultRenderQuality: RenderQuality;
  selectedItemId: string | null;
  aiMessages: AiDesignMessage[];
  aiBusy: boolean;
  pendingAiProposal: {
    scene: SceneDocument;
    message: string;
    summaries: string[];
    budgetNote?: string;
    count: number;
  } | null;
  hasOriginalSnapshot: boolean;
  initialTab?: InspectorTab;
  onSelectItem: (id: string | null) => void;
  onToggleGrid: () => void;
  onToggleSnap: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onRestoreHistoryIndex: (pastIndex: number) => void;
  onSave: (thumbnailDataUrl?: string) => void;
  onRenameScene: (name: string) => void;
  onApplyCommand: (cmd: DesignCommand) => void;
  onUpdateItemTransform: (
    itemId: string,
    patch: { x: number; y: number; z: number; rotationY: number; scale: number }
  ) => void;
  onUpdateItemVariant: (itemId: string, variantId: string, color: string, secondaryColor?: string) => void;
  onUpdateItemProps: (
    itemId: string,
    patch: Partial<
      Pick<SceneItem, 'locked' | 'hidden' | 'groupId' | 'customPriceUsd' | 'customPriceInr'>
    >
  ) => void;
  onAlignItem: (itemId: string, target: AlignmentTarget) => void;
  onBatchUpdateItems: (
    itemIds: string[],
    action: 'group' | 'ungroup' | 'lock' | 'unlock' | 'hide' | 'show' | 'delete'
  ) => void;
  onSaveViewpoint: (vp: CameraViewpoint) => void;
  onDeleteViewpoint: (vpId: string) => void;
  onDuplicateItem: (itemId: string) => void;
  onDeleteItem: (itemId: string) => void;
  onAddAsset: (assetId: string, variantId?: string) => void;
  onSendAiPrompt: (prompt: string) => void;
  onApplyAiProposal: () => void;
  onCancelAiProposal: () => void;
  onRestoreOriginal: () => void;
  uiMode: StudioUiMode;
  recentColors: string[];
  favoriteColors: string[];
  onChangeUiMode: (mode: StudioUiMode) => void;
  onRecordRecentColor: (hex: string) => void;
  onToggleFavoriteColor: (hex: string) => void;
  onUpdateItemMaterial: (itemId: string, override: ItemMaterialOverride | undefined) => void;
  onUpdateWallSurface: (side: WallSide | 'all', patch: Partial<WallConfig>) => void;
  onUpdateFloorSurface: (patch: { colorTint?: string; roughness?: number }) => void;
  onImportCustomModel: (item: SceneItem) => void;
  onReplaceScene: (next: SceneDocument) => void;
  onOpenTwoStoreyDemo?: () => void;
  onOpenCopilot?: () => void;
  sourcePhotoUrl?: string | null;
  activeMoodboard?: MoodboardDocument | null;
}

const AI_DESIGN_STYLES = [
  'Modern Luxury',
  'Minimalist',
  'Contemporary',
  'Scandinavian',
  'Industrial',
  'Japandi',
  'Modern Classic',
  'Traditional Indian',
];

const AI_QUICK_PROMPTS = [
  'Change the wall colour to beige',
  'Add a wardrobe beside the bed',
  'Replace the sofa with an L-shaped sofa',
  'Add warm ceiling lights',
  'Make the interior more luxurious',
  'Design this room under ₹5,00,000',
];

const WALL_SURFACE_OPTIONS: { id: WallSurfaceType; label: string }[] = [
  { id: 'plaster', label: 'Plaster' },
  { id: 'wallpaper', label: 'Wallpaper' },
  { id: 'marble', label: 'Marble' },
  { id: 'stone', label: 'Stone' },
  { id: 'wood', label: 'Wood' },
  { id: 'tiles', label: 'Tiles' },
  { id: 'concrete', label: 'Concrete' },
];

const MATERIAL_TYPE_OPTIONS: { id: MaterialType; label: string }[] = MATERIAL_TYPE_LIST.map((m) => ({
  id: m.id,
  label: m.label,
}));

const CAMERA_PRESET_OPTIONS: { id: CameraPresetId; label: string }[] = [
  { id: 'wide', label: 'Wide' },
  { id: 'eye_level', label: 'Eye' },
  { id: 'corner', label: 'Corner' },
  { id: 'closeup', label: 'Close' },
  { id: 'top', label: 'Top' },
  { id: 'front', label: 'Front' },
];

const STUDIO_ASSET_FILTERS: { id: 'all' | LibraryCategoryId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'living_room', label: 'Living' },
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'bathroom', label: 'Bath' },
  { id: 'dining_room', label: 'Dining' },
  { id: 'lighting', label: 'Lighting' },
  { id: 'decor', label: 'Decor' },
  { id: 'plants', label: 'Plants' },
];

export function StudioView({
  scene,
  canUndo,
  canRedo,
  historyCount,
  historyItems,
  unit,
  darkTheme,
  showGrid,
  snapToGrid,
  defaultRenderQuality,
  selectedItemId,
  aiMessages,
  aiBusy,
  pendingAiProposal,
  hasOriginalSnapshot,
  initialTab = 'room',
  onSelectItem,
  onToggleGrid,
  onToggleSnap,
  onUndo,
  onRedo,
  onRestoreHistoryIndex,
  onSave,
  onRenameScene,
  onApplyCommand,
  onUpdateItemTransform,
  onUpdateItemVariant,
  onUpdateItemProps,
  onAlignItem,
  onBatchUpdateItems,
  onSaveViewpoint,
  onDeleteViewpoint,
  onDuplicateItem,
  onDeleteItem,
  onAddAsset,
  onSendAiPrompt,
  onApplyAiProposal,
  onCancelAiProposal,
  onRestoreOriginal,
  uiMode,
  recentColors,
  favoriteColors,
  onChangeUiMode,
  onRecordRecentColor,
  onToggleFavoriteColor,
  onUpdateItemMaterial,
  onUpdateWallSurface,
  onUpdateFloorSurface,
  onImportCustomModel,
  onReplaceScene,
  onOpenTwoStoreyDemo,
  onOpenCopilot,
  sourcePhotoUrl,
  activeMoodboard,
}: StudioViewProps) {
  const viewportRef = useRef<RoomViewportHandle | null>(null);
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [viewMode, setViewMode] = useState<CameraViewMode>('perspective');
  const [buildingViewMode, setBuildingViewMode] = useState<BuildingViewMode>('floor');
  const [explodeGap, setExplodeGap] = useState<number>(2.6);
  const [selectedStairId, setSelectedStairId] = useState<string | null>(null);
  const [previewStaircase, setPreviewStaircase] = useState<StaircaseConfig | null>(null);
  const [walkLocationLabel, setWalkLocationLabel] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true)
  );
  const [activeTab, setActiveTab] = useState<InspectorTab>(initialTab);
  const [assetFilter, setAssetFilter] = useState<'all' | LibraryCategoryId>('all');
  const [assetQuery, setAssetQuery] = useState('');
  const [assetVariants, setAssetVariants] = useState<Record<string, string>>({});
  const [previewAsset, setPreviewAsset] = useState<AssetCatalogItem | null>(null);
  const [renderOpen, setRenderOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [arOpen, setArOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [showCameraPresets, setShowCameraPresets] = useState(false);
  const [activeWallSide, setActiveWallSide] = useState<'all' | WallSide>('all');
  const [renderSettings, setRenderSettings] = useState<RenderSettings>({
    quality: defaultRenderQuality,
    shadowResolution: defaultRenderQuality === 'ultra' ? 4096 : defaultRenderQuality === 'high' ? 2048 : 1024,
    reflectionIntensity: 0.72,
    lightingQuality: defaultRenderQuality === 'draft' ? 'standard' : 'enhanced',
    aoStrength: 0.55,
  });
  const [promptText, setPromptText] = useState('');
  const [advancedLighting, setAdvancedLighting] = useState(false);
  const [showMeasure, setShowMeasure] = useState(false);
  const [multiSelectedIds, setMultiSelectedIds] = useState<string[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [viewpointName, setViewpointName] = useState('');
  const [includeInstallation, setIncludeInstallation] = useState(false);
  const [targetBudgetInput, setTargetBudgetInput] = useState('500000');
  const [showBudgetJson, setShowBudgetJson] = useState(false);
  const [budgetJsonCopied, setBudgetJsonCopied] = useState(false);
  const [beforeSnapshot, setBeforeSnapshot] = useState<string | null>(null);

  const selectedItem = scene.items.find((i) => i.id === selectedItemId) ?? null;
  const selectedAsset = selectedItem ? getAssetById(selectedItem.assetId) : undefined;
  const selectedClearances = selectedItem ? getWallClearances(selectedItem, scene.dimensions) : null;
  const parsedTargetBudgetInr = Number(targetBudgetInput);
  const budget = computeBudgetBreakdownInr(
    scene,
    Number.isFinite(parsedTargetBudgetInr) && parsedTargetBudgetInr > 0
      ? parsedTargetBudgetInr
      : undefined,
    includeInstallation
  );
  const budgetJson = buildSceneBudgetJson(budget);
  const totalBudgetInr = budget.totalInr;
  const collisions = detectItemCollisions(scene);
  const selectedIsColliding = selectedItem ? collisions.collidingIds.includes(selectedItem.id) : false;

  // Capture initial baseline snapshot once per loaded scene for Before / After comparison
  useEffect(() => {
    setBeforeSnapshot(null);
    const timer = window.setTimeout(() => {
      const snap = viewportRef.current?.renderSnapshot('draft');
      if (snap) setBeforeSnapshot(snap);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [scene.id]);

  // Honor deep-link initialTab (e.g. clicking "Try AI Assistant" from Landing Page)
  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  // Switch to Scene inspector when user selects an object inside the 3D viewport
  useEffect(() => {
    if (selectedItemId && activeTab === 'room') {
      setActiveTab('scene');
    }
  }, [selectedItemId]);

  // Studio keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'g' || e.key === 'G') setTransformMode('translate');
      else if (e.key === 'r' || e.key === 'R') setTransformMode('rotate');
      else if (e.key === 's' || e.key === 'S') {
        if (!e.metaKey && !e.ctrlKey) setTransformMode('scale');
      } else if (e.key === 'h' || e.key === 'H') setPanelOpen((prev) => !prev);
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedItemId) {
        onDeleteItem(selectedItemId);
      } else if (e.key === 'Escape') {
        onSelectItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItemId, onDeleteItem, onSelectItem]);

  const handleSave = () => {
    const thumb = viewportRef.current?.renderSnapshot('draft') ?? undefined;
    onSave(thumb);
  };

  const handleAiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = promptText.trim();
    if (!cleaned || aiBusy) return;
    setPromptText('');
    onSendAiPrompt(cleaned);
  };

  const placeableAssets = ASSET_CATALOG.filter((a) => {
    if (!a.modelId && !a.floorMaterialId && !a.wallFinishId) return false;
    if (assetFilter === 'all' && !a.modelId) return false;
    if (!assetMatchesLibraryCategory(a, assetFilter)) return false;
    const q = assetQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      a.name.toLowerCase().includes(q) ||
      a.description.toLowerCase().includes(q) ||
      (a.tags?.some((t) => t.toLowerCase().includes(q)) ?? false)
    );
  });

  return (
    <div className="flex h-[calc(100vh-4rem)] w-full flex-col overflow-hidden bg-[#EAE6DE] dark:bg-[#131311]">
      {/* Studio Action Bar */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#E0DAD0] bg-[#F6F4F0] px-2.5 sm:gap-3 sm:px-4 dark:border-[#322F29] dark:bg-[#1B1A17]">
        <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
          <input
            type="text"
            aria-label="Project title"
            value={scene.name}
            onChange={(e) => onRenameScene(e.target.value)}
            className="min-w-0 w-full max-w-[170px] truncate rounded-sm border border-transparent bg-transparent px-1.5 py-1 text-sm font-medium text-[#1C1B19] hover:border-[#E0DAD0] focus:border-[#565A42] focus:bg-white sm:w-64 sm:max-w-none dark:text-[#F2EFE9] dark:hover:border-[#322F29] dark:focus:bg-[#131311]"
          />
          <span className="hidden shrink-0 text-xs text-[#5F5B53] tabular-nums lg:inline dark:text-[#A6A096]">
            {formatDimension(scene.dimensions.width, unit)} × {formatDimension(scene.dimensions.length, unit)} · {formatArea(scene.dimensions.width * scene.dimensions.length, unit)} · Est. {formatInr(totalBudgetInr)}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {/* Progressive Disclosure Mode Switcher */}
          <div
            role="group"
            aria-label="Studio workspace mode"
            className="hidden items-center rounded-sm border border-[#D8D1C6] bg-[#EFECE6] p-0.5 md:flex dark:border-[#3B3730] dark:bg-[#24221E]"
          >
            {([
              { id: 'simple' as StudioUiMode, label: 'Simple' },
              { id: 'design' as StudioUiMode, label: 'Design' },
              { id: 'professional' as StudioUiMode, label: 'Pro' },
            ]).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeUiMode(m.id)}
                className={`rounded-sm px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  uiMode === m.id
                    ? 'bg-white text-[#1C1B19] shadow-sm dark:bg-[#131311] dark:text-[#F2EFE9]'
                    : 'text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:text-[#F2EFE9]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <span className="mx-0.5 hidden h-4 w-px bg-[#E0DAD0] md:inline dark:bg-[#322F29]" aria-hidden="true" />
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo last change"
            title="Undo (Ctrl+Z)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-[#1C1B19] hover:bg-[#EFECE6] disabled:opacity-35 dark:text-[#F2EFE9] dark:hover:bg-[#2A2823] cursor-pointer"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo change"
            title="Redo (Ctrl+Shift+Z)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-[#1C1B19] hover:bg-[#EFECE6] disabled:opacity-35 dark:text-[#F2EFE9] dark:hover:bg-[#2A2823] cursor-pointer"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <span className="mx-0.5 h-4 w-px bg-[#E0DAD0] sm:mx-1 dark:bg-[#322F29]" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            title="Import custom 3D model (GLB, GLTF, OBJ, FBX, STL)"
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#D8D1C6] px-2.5 text-xs font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] whitespace-nowrap cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Import 3D</span>
          </button>
          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            title="Before and after comparison slider"
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#D8D1C6] px-2.5 text-xs font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] whitespace-nowrap cursor-pointer"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Compare</span>
          </button>
          <button
            type="button"
            onClick={() => setRenderOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#D8D1C6] px-2.5 text-xs font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] whitespace-nowrap cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Render</span>
          </button>
          <button
            type="button"
            onClick={() => setArOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#D8D1C6] px-2.5 text-xs font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] whitespace-nowrap cursor-pointer"
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">AR</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#1C1B19] px-3 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] whitespace-nowrap cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Save</span>
          </button>
          <button
            type="button"
            onClick={() => setPanelOpen((prev) => !prev)}
            aria-label={panelOpen ? 'Hide inspector panel' : 'Show inspector panel'}
            title="Toggle Inspector (H)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-[#1C1B19] hover:bg-[#EFECE6] dark:text-[#F2EFE9] dark:hover:bg-[#2A2823] cursor-pointer"
          >
            {panelOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Main Split: Huge Central 3D Viewport + Collapsible Inspector */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* 3D Canvas Container */}
        <div className="relative min-w-0 flex-1">
          <RoomViewport
            ref={viewportRef}
            sceneDoc={scene}
            selectedItemId={selectedItemId}
            selectedStairId={selectedStairId}
            previewStaircase={previewStaircase}
            transformMode={transformMode}
            viewMode={viewMode}
            buildingViewMode={buildingViewMode}
            explodeGap={explodeGap}
            showGrid={showGrid}
            snapToGrid={snapToGrid}
            allowYAxis={uiMode === 'professional'}
            renderSettings={renderSettings}
            collidingIds={collisions.collidingIds}
            darkTheme={darkTheme}
            onSelectItem={onSelectItem}
            onSelectStair={(stairId) => {
              setSelectedStairId(stairId);
              setActiveTab('build');
              setPanelOpen(true);
            }}
            onWalkLocationChange={setWalkLocationLabel}
            onUpdateItemTransform={onUpdateItemTransform}
          />

          {/* Multi-Storey Quick Floor Selector & Exploration Bar (solid, no backdrop-filter) */}
          {isMultiFloor(scene) && !pendingAiProposal && (
            <div className="absolute left-4 top-4 z-20 flex flex-wrap items-center gap-1.5 rounded-sm border border-[#D8D1C6] bg-[#F6F4F0]/95 p-1 shadow-sm dark:border-[#3B3730] dark:bg-[#1B1A17]/95">
              <Building2 className="ml-1.5 h-3.5 w-3.5 text-[#8A7152] dark:text-[#B59C7A]" />
              <select
                aria-label="Active building floor"
                value={scene.activeFloorId ?? scene.floors?.[0]?.id ?? ''}
                onChange={(e) => {
                  onReplaceScene(selectBuildingFloor(scene, e.target.value));
                  setBuildingViewMode('floor');
                }}
                className="rounded-sm border border-[#D8D1C6] bg-white px-2 py-1 text-[11px] font-medium text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              >
                {getFloorElevations(scene).map(({ floor }) => (
                  <option key={floor.id} value={floor.id}>
                    L{floor.levelIndex} · {floor.name}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-0.5 rounded-sm bg-[#EFECE6] p-0.5 dark:bg-[#24221E]">
                {(
                  [
                    { id: 'floor', label: 'Floor' },
                    { id: 'building', label: 'Building' },
                    { id: 'exploded', label: 'Exploded' },
                  ] as { id: BuildingViewMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setBuildingViewMode(m.id)}
                    className={`rounded-sm px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                      buildingViewMode === m.id
                        ? 'bg-white text-[#1C1B19] dark:bg-[#131311] dark:text-[#F2EFE9]'
                        : 'text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {viewMode === 'walkthrough' && (
                <div className="flex items-center gap-0.5 border-l border-[#D8D1C6] pl-1.5 dark:border-[#3B3730]">
                  {getFloorElevations(scene).map(({ floor }) => (
                    <button
                      key={floor.id}
                      type="button"
                      onClick={() => {
                        onReplaceScene(selectBuildingFloor(scene, floor.id));
                        setBuildingViewMode('floor');
                      }}
                      className={`rounded-sm px-1.5 py-0.5 text-[10px] font-mono cursor-pointer ${
                        floor.id === scene.activeFloorId
                          ? 'bg-[#565A42] text-[#F6F4F0]'
                          : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096]'
                      }`}
                    >
                      L{floor.levelIndex}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Live AI Proposal Approval Bar (Never overwrites scene without approval) */}
          {pendingAiProposal && (
            <div className="absolute left-1/2 top-4 z-30 flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 flex-col gap-2 rounded-sm border border-[#8A7152] bg-[#F6F4F0] p-3 shadow-lg dark:border-[#B59C7A] dark:bg-[#1B1A17]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#8A7152] dark:text-[#B59C7A]">
                    Previewing AI redesign · {pendingAiProposal.count} proposed changes
                  </p>
                  <p className="mt-0.5 text-xs text-[#1C1B19] dark:text-[#F2EFE9]">
                    {pendingAiProposal.message}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onApplyAiProposal}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-[#1C1B19] px-3 py-1.5 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  Apply changes
                </button>
                <button
                  type="button"
                  onClick={onCancelAiProposal}
                  className="inline-flex items-center gap-1 rounded-sm border border-[#D8D1C6] px-3 py-1.5 text-xs font-medium text-[#5F5B53] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#A6A096] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Live Distance / Measurement Overlay */}
          {showMeasure && selectedItem && selectedClearances && !pendingAiProposal && (
            <div className="pointer-events-none absolute left-4 top-4 rounded-sm border border-[#D8D1C6] bg-[#F6F4F0]/95 px-3 py-2 text-[11px] text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#1B1A17]/95 dark:text-[#F2EFE9]">
              <p className="font-medium text-[#8A7152] dark:text-[#B59C7A]">
                Clearances · {selectedItem.name}
              </p>
              <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 font-mono tabular-nums">
                <span>N: {formatDimension(selectedClearances.north, unit)}</span>
                <span>S: {formatDimension(selectedClearances.south, unit)}</span>
                <span>W: {formatDimension(selectedClearances.west, unit)}</span>
                <span>E: {formatDimension(selectedClearances.east, unit)}</span>
              </div>
            </div>
          )}

          {/* Floating Confirm/Cancel banner during interactive staircase placement preview */}
          {previewStaircase && !pendingAiProposal && (
            <div className="absolute left-1/2 top-16 z-30 flex items-center gap-2 rounded-sm border border-[#565A42] bg-[#F6F4F0] px-3 py-2 shadow-md dark:border-[#B59C7A] dark:bg-[#1B1A17]">
              <span className="text-[11px] font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                Previewing {previewStaircase.type.replace('_', '-')} staircase
              </span>
              <button
                type="button"
                onClick={() => {
                  const ensured = ensureMultiFloorBuilding(scene);
                  onReplaceScene({
                    ...ensured,
                    staircases: [...(ensured.staircases ?? []), previewStaircase],
                    updatedAt: new Date().toISOString(),
                  });
                  setSelectedStairId(previewStaircase.id);
                  setPreviewStaircase(null);
                }}
                className="inline-flex items-center gap-1 rounded-sm bg-[#1C1B19] px-2.5 py-1 text-[11px] font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
              >
                <Check className="h-3 w-3" />
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setPreviewStaircase(null)}
                className="rounded-sm border border-[#D8D1C6] px-2.5 py-1 text-[11px] font-medium text-[#5F5B53] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#A6A096] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Compact Walkthrough hint + live floor/stair location indicator */}
          {viewMode === 'walkthrough' && !pendingAiProposal && (
            <div
              className={`pointer-events-none absolute left-4 ${
                isMultiFloor(scene) ? 'top-16' : 'top-4'
              } z-20 flex flex-wrap items-center gap-2 rounded-sm border border-[#E0DAD0] bg-[#F6F4F0]/95 px-3 py-2 text-xs text-[#1C1B19] dark:border-[#322F29] dark:bg-[#1B1A17]/95 dark:text-[#F2EFE9]`}
            >
              {walkLocationLabel && (
                <span className="font-mono text-[10px] font-medium uppercase tracking-wide text-[#565A42] dark:text-[#B59C7A]">
                  {walkLocationLabel}
                </span>
              )}
              {walkLocationLabel && <span className="text-[#CBC3B5] dark:text-[#3B3730]">|</span>}
              <span>Drag to look · WASD or Arrow keys to walk &amp; climb stairs</span>
            </div>
          )}

          {/* Solid Bottom Viewport Dock (Zero backdrop-filter over WebGL!) */}
          <div className="absolute bottom-4 left-1/2 z-20 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto rounded-sm border border-[#D8D1C6] bg-[#F6F4F0]/95 p-1 shadow-sm sm:gap-1 dark:border-[#3B3730] dark:bg-[#1B1A17]/95">
            {/* Transform modes */}
            {[
              { id: 'translate' as TransformMode, label: 'Move', icon: Move, key: 'G' },
              { id: 'rotate' as TransformMode, label: 'Rotate', icon: RotateCw, key: 'R' },
              { id: 'scale' as TransformMode, label: 'Scale', icon: Scaling, key: 'S' },
            ].map((tool) => {
              const Icon = tool.icon;
              const active = transformMode === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setTransformMode(tool.id)}
                  title={`${tool.label} (${tool.key})`}
                  aria-label={`${tool.label} tool`}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]'
                      : 'text-[#5F5B53] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#2A2823] dark:hover:text-[#F2EFE9]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{tool.label}</span>
                </button>
              );
            })}

            <span className="mx-1 h-5 w-px bg-[#E0DAD0] dark:bg-[#322F29]" aria-hidden="true" />

            {/* Camera View Modes */}
            {([
              { id: 'perspective', label: '3D' },
              { id: 'top', label: 'Top' },
              { id: 'front', label: 'Front' },
              { id: 'walkthrough', label: 'Walk' },
              { id: 'turntable', label: '360°' },
            ] as { id: CameraViewMode; label: string }[]).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                className={`h-8 rounded-sm px-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === v.id
                    ? 'bg-[#565A42] text-[#F6F4F0] dark:bg-[#B59C7A] dark:text-[#131311]'
                    : 'text-[#5F5B53] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#2A2823] dark:hover:text-[#F2EFE9]'
                }`}
              >
                {v.label}
              </button>
            ))}

            <span className="mx-1 h-5 w-px bg-[#E0DAD0] dark:bg-[#322F29]" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setShowCameraPresets((p) => !p)}
              title="Camera angle presets"
              className={`h-8 rounded-sm px-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                showCameraPresets
                  ? 'bg-[#EFECE6] text-[#565A42] dark:bg-[#2A2823] dark:text-[#B59C7A]'
                  : 'text-[#5F5B53] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#2A2823]'
              }`}
            >
              Angles
            </button>

            <span className="mx-1 h-5 w-px bg-[#E0DAD0] dark:bg-[#322F29]" aria-hidden="true" />

            <button
              type="button"
              onClick={onToggleSnap}
              title={snapToGrid ? 'Snap to grid enabled (0.25m / 15°)' : 'Enable snap to grid'}
              aria-label="Toggle snap to grid"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-sm transition-colors cursor-pointer ${
                snapToGrid
                  ? 'bg-[#EFECE6] text-[#565A42] dark:bg-[#2A2823] dark:text-[#B59C7A]'
                  : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096]'
              }`}
            >
              <Magnet className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleGrid}
              title="Toggle floor grid"
              aria-label="Toggle floor grid"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-sm transition-colors cursor-pointer ${
                showGrid
                  ? 'bg-[#EFECE6] text-[#1C1B19] dark:bg-[#2A2823] dark:text-[#F2EFE9]'
                  : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096]'
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowMeasure((v) => !v)}
              title="Toggle wall clearance measurements"
              aria-label="Toggle measurement indicators"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-sm transition-colors cursor-pointer ${
                showMeasure
                  ? 'bg-[#EFECE6] text-[#565A42] dark:bg-[#2A2823] dark:text-[#B59C7A]'
                  : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096]'
              }`}
            >
              <Ruler className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('perspective');
                viewportRef.current?.resetCamera();
              }}
              title="Reset camera"
              aria-label="Reset camera view"
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Solid Camera Preset Bar (no backdrop-filter over WebGL) */}
          {showCameraPresets && (
            <div className="absolute bottom-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-sm border border-[#D8D1C6] bg-[#F6F4F0]/95 p-1 shadow-sm dark:border-[#3B3730] dark:bg-[#1B1A17]/95">
              {CAMERA_PRESET_OPTIONS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setViewMode(preset.id === 'top' ? 'top' : preset.id === 'front' ? 'front' : 'perspective');
                    viewportRef.current?.setCameraPreset(preset.id);
                    setShowCameraPresets(false);
                  }}
                  className="rounded-sm px-2.5 py-1 text-[11px] font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:text-[#F2EFE9] dark:hover:bg-[#2A2823] whitespace-nowrap cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Collapsible Inspector Panel */}
        {panelOpen && (
          <aside className="absolute inset-y-0 right-0 z-30 flex w-full max-w-[340px] flex-col border-l border-[#E0DAD0] bg-[#F6F4F0] shadow-lg lg:static lg:shadow-none dark:border-[#322F29] dark:bg-[#1B1A17]">
            {/* Inspector Tabs */}
            <div className="grid shrink-0 grid-cols-6 border-b border-[#E0DAD0] dark:border-[#322F29]">
              {([
                { id: 'room', label: 'Room', icon: Sliders },
                { id: 'build', label: 'Build', icon: Building2 },
                { id: 'scene', label: 'Item', icon: Layers },
                { id: 'assets', label: 'Add', icon: Plus },
                { id: 'budget', label: 'Cost', icon: Wallet },
                { id: 'ai', label: 'AI', icon: Sparkles },
              ] as { id: InspectorTab; label: string; icon: typeof Sliders }[]).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex flex-col items-center justify-center gap-0.5 border-b-2 py-2.5 text-[10px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'border-[#565A42] bg-white text-[#1C1B19] dark:border-[#B59C7A] dark:bg-[#131311] dark:text-[#F2EFE9]'
                        : 'border-transparent text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:text-[#F2EFE9]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Inspector Body */}
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {/* BUILDING & STAIRCASE TAB */}
              {activeTab === 'build' && (
                <BuildingPanel
                  scene={scene}
                  unit={unit}
                  buildingViewMode={buildingViewMode}
                  explodeGap={explodeGap}
                  selectedStairId={selectedStairId}
                  previewStaircase={previewStaircase}
                  onSelectStair={setSelectedStairId}
                  onChangePreviewStaircase={setPreviewStaircase}
                  onConfirmPreviewStaircase={() => {
                    if (!previewStaircase) return;
                    const ensured = ensureMultiFloorBuilding(scene);
                    onReplaceScene({
                      ...ensured,
                      staircases: [...(ensured.staircases ?? []), previewStaircase],
                      updatedAt: new Date().toISOString(),
                    });
                    setSelectedStairId(previewStaircase.id);
                    setPreviewStaircase(null);
                  }}
                  onCancelPreviewStaircase={() => setPreviewStaircase(null)}
                  onOpenTwoStoreyDemo={onOpenTwoStoreyDemo}
                  onChangeViewMode={setBuildingViewMode}
                  onChangeExplodeGap={setExplodeGap}
                  onReplaceScene={onReplaceScene}
                />
              )}

              {/* ROOM TAB */}
              {activeTab === 'room' && (
                <div className="space-y-6">
                  {/* Wall Colour, Surface & Per-Wall Customization */}
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                        Wall finish
                      </h3>
                      {uiMode !== 'simple' && (
                        <div className="flex items-center gap-0.5 rounded-sm border border-[#E0DAD0] bg-[#EFECE6] p-0.5 dark:border-[#322F29] dark:bg-[#24221E]">
                          {(['all', 'north', 'south', 'east', 'west'] as const).map((side) => (
                            <button
                              key={side}
                              type="button"
                              onClick={() => setActiveWallSide(side)}
                              className={`rounded-sm px-1.5 py-0.5 text-[10px] font-medium uppercase cursor-pointer ${
                                activeWallSide === side
                                  ? 'bg-white text-[#1C1B19] dark:bg-[#131311] dark:text-[#F2EFE9]'
                                  : 'text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096]'
                              }`}
                            >
                              {side === 'all' ? 'All' : side[0]}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {(() => {
                      const sideKey = uiMode === 'simple' ? 'all' : activeWallSide;
                      const wallCfg = sideKey !== 'all' ? scene.surfaces.walls?.[sideKey] : undefined;
                      const currentWallColor =
                        wallCfg?.color ??
                        (sideKey !== 'all' && scene.surfaces.accentWallSide === sideKey && scene.surfaces.accentWallColor
                          ? scene.surfaces.accentWallColor
                          : scene.surfaces.wallColor);
                      const currentSurfaceType: WallSurfaceType =
                        wallCfg?.surfaceType ?? scene.surfaces.wallSurfaceType ?? 'plaster';
                      const currentWallRoughness =
                        wallCfg?.roughness ?? scene.surfaces.wallRoughness ?? 0.88;

                      return (
                        <div className="space-y-3">
                          <div className="flex flex-wrap gap-1.5">
                            {WALL_PALETTE.map((w) => (
                              <button
                                key={w.id}
                                type="button"
                                title={w.name}
                                aria-label={`Set wall colour to ${w.name}`}
                                onClick={() => {
                                  if (sideKey === 'all') {
                                    onApplyCommand({
                                      type: 'set_wall_color',
                                      color: w.color,
                                      finish: w.id as WallFinishId,
                                    });
                                  } else {
                                    onUpdateWallSurface(sideKey, { color: w.color });
                                  }
                                  onRecordRecentColor(w.color);
                                }}
                                className={`h-6 w-6 rounded-sm border transition-transform cursor-pointer ${
                                  currentWallColor.toLowerCase() === w.color.toLowerCase()
                                    ? 'scale-105 border-[#1C1B19] ring-1 ring-[#1C1B19] ring-offset-1 dark:border-[#F2EFE9] dark:ring-[#F2EFE9] dark:ring-offset-[#1B1A17]'
                                    : 'border-black/15 hover:scale-105'
                                }`}
                                style={{ backgroundColor: w.color }}
                              />
                            ))}
                          </div>

                          <ColorMaterialPanel
                            label={sideKey === 'all' ? 'All walls colour' : `${sideKey[0].toUpperCase()}${sideKey.slice(1)} wall colour`}
                            color={currentWallColor}
                            recentColors={recentColors}
                            favoriteColors={favoriteColors}
                            compact
                            showRgb={uiMode !== 'simple'}
                            showPalettes={uiMode !== 'simple'}
                            onChange={(hex) => {
                              if (sideKey === 'all') {
                                onApplyCommand({ type: 'set_wall_color', color: hex });
                              } else {
                                onUpdateWallSurface(sideKey, { color: hex });
                              }
                            }}
                            onRecordRecent={onRecordRecentColor}
                            onToggleFavorite={onToggleFavoriteColor}
                          />

                          {uiMode !== 'simple' && (
                            <>
                              <div>
                                <p className="mb-1.5 text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                                  Surface texture
                                </p>
                                <div className="grid grid-cols-4 gap-1">
                                  {WALL_SURFACE_OPTIONS.map((opt) => (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => onUpdateWallSurface(sideKey, { surfaceType: opt.id })}
                                      className={`rounded-sm border py-1 text-[10px] font-medium cursor-pointer ${
                                        currentSurfaceType === opt.id
                                          ? 'border-[#1C1B19] bg-white text-[#1C1B19] dark:border-[#F2EFE9] dark:bg-[#131311] dark:text-[#F2EFE9]'
                                          : 'border-[#E0DAD0] text-[#5F5B53] hover:bg-white dark:border-[#322F29] dark:text-[#A6A096]'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <label className="block text-[11px]">
                                <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                                  <span>Surface roughness</span>
                                  <span className="font-mono tabular-nums">{Math.round(currentWallRoughness * 100)}%</span>
                                </span>
                                <input
                                  type="range"
                                  min="0.15"
                                  max="1"
                                  step="0.02"
                                  value={currentWallRoughness}
                                  onChange={(e) =>
                                    onUpdateWallSurface(sideKey, { roughness: Number(e.target.value) })
                                  }
                                  className="mt-1 w-full"
                                />
                              </label>
                            </>
                          )}
                        </div>
                      );
                    })()}
                  </section>

                  {/* Flooring */}
                  <section className="space-y-3 border-t border-[#E0DAD0] pt-5 dark:border-[#322F29]">
                    <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      Flooring material
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      {FLOOR_MATERIALS.map((f) => {
                        const active = scene.surfaces.floorMaterial === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() =>
                              onApplyCommand({
                                type: 'set_floor_material',
                                material: f.id as FlooringMaterialId,
                              })
                            }
                            className={`flex items-center gap-2 rounded-sm border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                              active
                                ? 'border-[#1C1B19] bg-white text-[#1C1B19] dark:border-[#F2EFE9] dark:bg-[#131311] dark:text-[#F2EFE9]'
                                : 'border-[#E0DAD0] text-[#5F5B53] hover:bg-white dark:border-[#322F29] dark:text-[#A6A096] dark:hover:bg-[#24221E]'
                            }`}
                          >
                            <span
                              className="h-4 w-4 shrink-0 rounded-sm border border-black/15"
                              style={{ backgroundColor: f.swatchHex }}
                            />
                            <span className="truncate">{f.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    {uiMode !== 'simple' && (
                      <div className="space-y-2.5 pt-1">
                        <ColorMaterialPanel
                          label="Floor colour tint"
                          color={scene.surfaces.floorColorTint || '#FFFFFF'}
                          recentColors={recentColors}
                          favoriteColors={favoriteColors}
                          compact
                          showRgb={uiMode === 'professional'}
                          showPalettes={false}
                          onChange={(hex) => onUpdateFloorSurface({ colorTint: hex })}
                          onRecordRecent={onRecordRecentColor}
                          onToggleFavorite={onToggleFavoriteColor}
                          onReset={() => onUpdateFloorSurface({ colorTint: '#FFFFFF' })}
                        />
                        <label className="block text-[11px]">
                          <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                            <span>Floor sheen / roughness</span>
                            <span className="font-mono tabular-nums">
                              {Math.round((scene.surfaces.floorRoughness ?? 0.52) * 100)}%
                            </span>
                          </span>
                          <input
                            type="range"
                            min="0.1"
                            max="0.95"
                            step="0.02"
                            value={scene.surfaces.floorRoughness ?? 0.52}
                            onChange={(e) =>
                              onUpdateFloorSurface({ roughness: Number(e.target.value) })
                            }
                            className="mt-1 w-full"
                          />
                        </label>
                      </div>
                    )}
                  </section>

                  {/* Advanced Lighting Simulator */}
                  <section className="border-t border-[#E0DAD0] pt-5 dark:border-[#322F29]">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                        Lighting simulator
                      </h3>
                      <div className="flex items-center gap-2">
                        <div className="flex rounded-sm border border-[#D8D1C6] bg-[#EFECE6] p-0.5 dark:border-[#3B3730] dark:bg-[#24221E]">
                          {(['preview', 'high'] as const).map((qm) => {
                            const active = (scene.lighting.qualityMode ?? (renderSettings.quality === 'draft' ? 'preview' : 'high')) === qm;
                            return (
                              <button
                                key={qm}
                                type="button"
                                onClick={() => {
                                  onApplyCommand({ type: 'set_lighting', qualityMode: qm });
                                  setRenderSettings((prev) => ({
                                    ...prev,
                                    quality: qm === 'preview' ? 'draft' : 'high',
                                    shadowResolution: qm === 'preview' ? 1024 : 2048,
                                    lightingQuality: qm === 'preview' ? 'standard' : 'enhanced',
                                  }));
                                }}
                                className={`rounded-sm px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                                  active
                                    ? 'bg-white text-[#1C1B19] dark:bg-[#131311] dark:text-[#F2EFE9]'
                                    : 'text-[#5F5B53] dark:text-[#A6A096]'
                                }`}
                              >
                                {qm === 'preview' ? 'Preview' : 'High'}
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          onClick={() => setAdvancedLighting((p) => !p)}
                          className="text-[11px] font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] cursor-pointer"
                        >
                          {advancedLighting ? 'Hide' : 'Controls'}
                        </button>
                      </div>
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                      {LIGHTING_PRESETS.map((lp) => {
                        const active = scene.lighting.preset === lp.id;
                        return (
                          <button
                            key={lp.id}
                            type="button"
                            title={lp.description}
                            onClick={() =>
                              onApplyCommand({
                                type: 'set_lighting',
                                preset: lp.id as LightingPreset,
                              })
                            }
                            className={`rounded-sm border px-2.5 py-2 text-left text-[11px] transition-colors cursor-pointer ${
                              active
                                ? 'border-[#1C1B19] bg-white font-medium text-[#1C1B19] dark:border-[#F2EFE9] dark:bg-[#131311] dark:text-[#F2EFE9]'
                                : 'border-[#E0DAD0] text-[#5F5B53] hover:bg-white dark:border-[#322F29] dark:text-[#A6A096] dark:hover:bg-[#24221E]'
                            }`}
                          >
                            {lp.name}
                          </button>
                        );
                      })}
                    </div>

                    {advancedLighting && (() => {
                      const presetInfo =
                        LIGHTING_PRESETS.find((l) => l.id === scene.lighting.preset) ?? LIGHTING_PRESETS[0];
                      const sunAz = scene.lighting.sunAzimuth ?? presetInfo.sunAzimuth;
                      const sunEl = scene.lighting.sunElevation ?? presetInfo.sunElevation;
                      const sunInt = scene.lighting.sunIntensity ?? presetInfo.sunIntensity;
                      const ambInt = scene.lighting.ambientIntensity ?? presetInfo.ambientIntensity;
                      const ceilInt = scene.lighting.ceilingLightIntensity ?? presetInfo.ceilingLightIntensity;
                      const pendInt = scene.lighting.pendantLightIntensity ?? presetInfo.pendantLightIntensity;
                      const spotInt = scene.lighting.spotLightIntensity ?? presetInfo.spotLightIntensity;
                      const tempK = scene.lighting.artificialColorTemp ?? presetInfo.artificialColorTemp;
                      return (
                        <div className="mt-4 space-y-3 border-t border-[#EFECE6] pt-3 text-xs dark:border-[#2B2823]">
                          <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-[#8A7152]">
                            Sunlight &amp; Atmosphere
                          </p>
                          <label className="block">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>Sun direction</span>
                              <span className="font-mono tabular-nums">{Math.round(sunAz)}°</span>
                            </span>
                            <input
                              type="range"
                              min="0"
                              max="360"
                              step="2"
                              value={sunAz}
                              onChange={(e) =>
                                onApplyCommand({ type: 'set_lighting', sunAzimuth: Number(e.target.value) })
                              }
                              className="mt-1 w-full"
                            />
                          </label>
                          <label className="block">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>Sun elevation</span>
                              <span className="font-mono tabular-nums">{Math.round(sunEl)}°</span>
                            </span>
                            <input
                              type="range"
                              min="6"
                              max="82"
                              step="1"
                              value={sunEl}
                              onChange={(e) =>
                                onApplyCommand({ type: 'set_lighting', sunElevation: Number(e.target.value) })
                              }
                              className="mt-1 w-full"
                            />
                          </label>
                          <label className="block">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>Sun intensity</span>
                              <span className="font-mono tabular-nums">{sunInt.toFixed(2)}×</span>
                            </span>
                            <input
                              type="range"
                              min="0.05"
                              max="2.2"
                              step="0.05"
                              value={sunInt}
                              onChange={(e) =>
                                onApplyCommand({ type: 'set_lighting', sunIntensity: Number(e.target.value) })
                              }
                              className="mt-1 w-full"
                            />
                          </label>
                          <label className="block">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>Ambient fill</span>
                              <span className="font-mono tabular-nums">{ambInt.toFixed(2)}×</span>
                            </span>
                            <input
                              type="range"
                              min="0.1"
                              max="1.5"
                              step="0.04"
                              value={ambInt}
                              onChange={(e) =>
                                onApplyCommand({ type: 'set_lighting', ambientIntensity: Number(e.target.value) })
                              }
                              className="mt-1 w-full"
                            />
                          </label>

                          <p className="pt-2 text-[10px] font-medium uppercase tracking-[0.08em] text-[#8A7152]">
                            Artificial Fixtures
                          </p>
                          <label className="block">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>Ceiling lights</span>
                              <span className="font-mono tabular-nums">{ceilInt.toFixed(2)}×</span>
                            </span>
                            <input
                              type="range"
                              min="0"
                              max="2"
                              step="0.05"
                              value={ceilInt}
                              onChange={(e) =>
                                onApplyCommand({ type: 'set_lighting', ceilingLightIntensity: Number(e.target.value) })
                              }
                              className="mt-1 w-full"
                            />
                          </label>
                          <label className="block">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>Pendant lights</span>
                              <span className="font-mono tabular-nums">{pendInt.toFixed(2)}×</span>
                            </span>
                            <input
                              type="range"
                              min="0"
                              max="2"
                              step="0.05"
                              value={pendInt}
                              onChange={(e) =>
                                onApplyCommand({ type: 'set_lighting', pendantLightIntensity: Number(e.target.value) })
                              }
                              className="mt-1 w-full"
                            />
                          </label>
                          <label className="block">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>Spotlights</span>
                              <span className="font-mono tabular-nums">{spotInt.toFixed(2)}×</span>
                            </span>
                            <input
                              type="range"
                              min="0"
                              max="2.5"
                              step="0.05"
                              value={spotInt}
                              onChange={(e) =>
                                onApplyCommand({ type: 'set_lighting', spotLightIntensity: Number(e.target.value) })
                              }
                              className="mt-1 w-full"
                            />
                          </label>
                          <label className="block">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>Colour temperature</span>
                              <span className="font-mono tabular-nums">{Math.round(tempK)} K</span>
                            </span>
                            <input
                              type="range"
                              min="2000"
                              max="6500"
                              step="50"
                              value={tempK}
                              onChange={(e) =>
                                onApplyCommand({ type: 'set_lighting', artificialColorTemp: Number(e.target.value) })
                              }
                              className="mt-1 w-full"
                            />
                          </label>
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[#5F5B53] dark:text-[#A6A096]">Fixture light tint</span>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                aria-label="Custom artificial light colour"
                                value={scene.lighting.artificialColor ?? '#FFE6BF'}
                                onChange={(e) =>
                                  onApplyCommand({ type: 'set_lighting', artificialColor: e.target.value })
                                }
                                className="h-6 w-8 cursor-pointer rounded-sm border border-[#D8D1C6] bg-transparent p-0"
                              />
                              {scene.lighting.artificialColor && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onApplyCommand({ type: 'set_lighting', preset: scene.lighting.preset })
                                  }
                                  className="text-[10px] text-[#8A7152] hover:underline cursor-pointer"
                                >
                                  Reset
                                </button>
                              )}
                            </div>
                          </div>
                          <label className="block border-t border-[#EFECE6] pt-2 dark:border-[#2B2823]">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>Exposure</span>
                              <span className="font-mono tabular-nums">{scene.lighting.exposure.toFixed(2)}</span>
                            </span>
                            <input
                              type="range"
                              min="0.75"
                              max="1.45"
                              step="0.02"
                              value={scene.lighting.exposure}
                              onChange={(e) =>
                                onApplyCommand({ type: 'set_lighting', exposure: Number(e.target.value) })
                              }
                              className="mt-1 w-full"
                            />
                          </label>
                          <label className="block">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>White balance</span>
                              <span className="font-mono tabular-nums">
                                {(scene.lighting.whiteBalance ?? 0) === 0
                                  ? 'Neutral'
                                  : (scene.lighting.whiteBalance ?? 0) > 0
                                    ? `Warm +${Math.round((scene.lighting.whiteBalance ?? 0) * 100)}%`
                                    : `Cool ${Math.round((scene.lighting.whiteBalance ?? 0) * 100)}%`}
                              </span>
                            </span>
                            <input
                              type="range"
                              min="-1"
                              max="1"
                              step="0.05"
                              value={scene.lighting.whiteBalance ?? 0}
                              onChange={(e) =>
                                onApplyCommand({ type: 'set_lighting', whiteBalance: Number(e.target.value) })
                              }
                              className="mt-1 w-full"
                            />
                          </label>
                          <label className="block">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>Shadow softness</span>
                              <span className="font-mono tabular-nums">{(scene.lighting.shadowSoftness ?? 2.4).toFixed(1)}</span>
                            </span>
                            <input
                              type="range"
                              min="1"
                              max="4"
                              step="0.2"
                              value={scene.lighting.shadowSoftness ?? 2.4}
                              onChange={(e) =>
                                onApplyCommand({ type: 'set_lighting', shadowSoftness: Number(e.target.value) })
                              }
                              className="mt-1 w-full"
                            />
                          </label>
                        </div>
                      );
                    })()}
                  </section>

                  {/* Ceiling Finish */}
                  <section className="border-t border-[#E0DAD0] pt-5 dark:border-[#322F29]">
                    <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      Ceiling finish
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                      Visible in Walkthrough mode.
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {CEILING_FINISHES.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            onApplyCommand({
                              type: 'set_ceiling_finish',
                              finish: c.id as CeilingFinishId,
                            })
                          }
                          className={`rounded-sm border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                            scene.surfaces.ceilingFinish === c.id
                              ? 'border-[#1C1B19] bg-white text-[#1C1B19] dark:border-[#F2EFE9] dark:bg-[#131311] dark:text-[#F2EFE9]'
                              : 'border-[#E0DAD0] text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]'
                          }`}
                        >
                          {c.name}
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* Render Quality & Real-Time Engine Settings */}
                  {uiMode !== 'simple' && (
                    <section className="space-y-3 border-t border-[#E0DAD0] pt-5 dark:border-[#322F29]">
                      <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                        Viewport rendering
                      </h3>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(['draft', 'high', 'ultra'] as RenderQuality[]).map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() =>
                              setRenderSettings((prev) => ({
                                ...prev,
                                quality: q,
                                shadowResolution: q === 'ultra' ? 4096 : q === 'high' ? 2048 : 1024,
                                lightingQuality: q === 'draft' ? 'standard' : 'enhanced',
                              }))
                            }
                            className={`rounded-sm border py-1.5 text-[11px] font-medium capitalize cursor-pointer ${
                              renderSettings.quality === q
                                ? 'border-[#1C1B19] bg-white text-[#1C1B19] dark:border-[#F2EFE9] dark:bg-[#131311] dark:text-[#F2EFE9]'
                                : 'border-[#E0DAD0] text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]'
                            }`}
                          >
                            {q === 'draft' ? 'Draft' : q === 'high' ? 'High' : 'Ultra'}
                          </button>
                        ))}
                      </div>
                      <p className="text-[10px] leading-snug text-[#5F5B53] dark:text-[#A6A096]">
                        {renderSettings.quality === 'draft'
                          ? 'Fast editing · standard shadows & 512px textures.'
                          : renderSettings.quality === 'high'
                            ? 'Balanced PBR · normal/AO maps, soft shadows & reflections.'
                            : 'Ultra Presentation · max shadows, 1024px floors & glass transmission.'}
                      </p>
                      {uiMode === 'professional' && (
                        <div className="space-y-2.5 text-[11px]">
                          <div className="flex items-center justify-between">
                            <span className="text-[#5F5B53] dark:text-[#A6A096]">Shadow map</span>
                            <select
                              aria-label="Shadow resolution"
                              value={renderSettings.shadowResolution}
                              onChange={(e) =>
                                setRenderSettings((prev) => ({
                                  ...prev,
                                  shadowResolution: Number(e.target.value) as 1024 | 2048 | 4096,
                                }))
                              }
                              className="rounded-sm border border-[#D8D1C6] bg-white px-2 py-1 font-mono text-[11px] text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                            >
                              <option value={1024}>1024px</option>
                              <option value={2048}>2048px</option>
                              <option value={4096}>4096px</option>
                            </select>
                          </div>
                          <label className="block">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>Reflection intensity</span>
                              <span className="font-mono tabular-nums">{Math.round(renderSettings.reflectionIntensity * 100)}%</span>
                            </span>
                            <input
                              type="range"
                              min="0.1"
                              max="1.4"
                              step="0.05"
                              value={renderSettings.reflectionIntensity}
                              onChange={(e) =>
                                setRenderSettings((prev) => ({ ...prev, reflectionIntensity: Number(e.target.value) }))
                              }
                              className="mt-1 w-full"
                            />
                          </label>
                          <label className="block">
                            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                              <span>Contact AO strength</span>
                              <span className="font-mono tabular-nums">{Math.round(renderSettings.aoStrength * 100)}%</span>
                            </span>
                            <input
                              type="range"
                              min="0"
                              max="1"
                              step="0.05"
                              value={renderSettings.aoStrength}
                              onChange={(e) =>
                                setRenderSettings((prev) => ({ ...prev, aoStrength: Number(e.target.value) }))
                              }
                              className="mt-1 w-full"
                            />
                          </label>
                        </div>
                      )}
                    </section>
                  )}

                  {/* Room Dimensions */}
                  <section className="border-t border-[#E0DAD0] pt-5 dark:border-[#322F29]">
                    <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      Room dimensions (m)
                    </h3>
                    <div className="mt-2.5 grid grid-cols-3 gap-2">
                      <label className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                        Width
                        <input
                          type="number"
                          step="0.2"
                          min="3"
                          max="14"
                          value={scene.dimensions.width}
                          onChange={(e) =>
                            onApplyCommand({ type: 'resize_room', width: Number(e.target.value) })
                          }
                          className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                        />
                      </label>
                      <label className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                        Length
                        <input
                          type="number"
                          step="0.2"
                          min="3"
                          max="14"
                          value={scene.dimensions.length}
                          onChange={(e) =>
                            onApplyCommand({ type: 'resize_room', length: Number(e.target.value) })
                          }
                          className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                        />
                      </label>
                      <label className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                        Height
                        <input
                          type="number"
                          step="0.1"
                          min="2.4"
                          max="4.8"
                          value={scene.dimensions.height}
                          onChange={(e) =>
                            onApplyCommand({ type: 'resize_room', height: Number(e.target.value) })
                          }
                          className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                        />
                      </label>
                    </div>
                  </section>

                  {/* Saved Camera Viewpoints */}
                  <section className="border-t border-[#E0DAD0] pt-5 dark:border-[#322F29]">
                    <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      Saved viewpoints ({scene.viewpoints?.length ?? 0})
                    </h3>
                    <div className="mt-2 flex gap-1.5">
                      <input
                        type="text"
                        value={viewpointName}
                        onChange={(e) => setViewpointName(e.target.value)}
                        placeholder="e.g. Sofa corner…"
                        aria-label="Viewpoint name"
                        className="min-w-0 flex-1 rounded-sm border border-[#D8D1C6] bg-white px-2 py-1.5 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const state = viewportRef.current?.getCameraState();
                          if (!state) return;
                          const label =
                            viewpointName.trim() || `View ${(scene.viewpoints?.length ?? 0) + 1}`;
                          onSaveViewpoint({
                            id: `vp_${Date.now()}`,
                            name: label,
                            position: state.position,
                            target: state.target,
                          });
                          setViewpointName('');
                        }}
                        className="shrink-0 rounded-sm bg-[#1C1B19] px-2.5 py-1.5 text-[11px] font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                      >
                        Save view
                      </button>
                    </div>
                    {scene.viewpoints && scene.viewpoints.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {scene.viewpoints.map((vp) => (
                          <div
                            key={vp.id}
                            className="flex items-center justify-between gap-2 rounded-sm border border-[#E0DAD0] bg-white px-2.5 py-1.5 text-xs dark:border-[#322F29] dark:bg-[#131311]"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setViewMode('perspective');
                                viewportRef.current?.setCameraState(vp.position, vp.target);
                              }}
                              className="truncate text-left font-medium text-[#1C1B19] hover:text-[#565A42] dark:text-[#F2EFE9] cursor-pointer"
                            >
                              {vp.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteViewpoint(vp.id)}
                              aria-label={`Delete viewpoint ${vp.name}`}
                              className="text-[#8E887E] hover:text-[#9A3A31] cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* SCENE / SELECTED ITEM TAB */}
              {activeTab === 'scene' && (
                <div className="space-y-5">
                  {selectedItem ? (
                    <section className="space-y-4 border-b border-[#E0DAD0] pb-5 dark:border-[#322F29]">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[11px] capitalize text-[#8A7152] dark:text-[#B59C7A]">
                            {selectedItem.category} · Est. {formatInr(getItemUnitPriceInr(selectedItem))}
                          </p>
                          <h3 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                            {selectedItem.name}
                          </h3>
                          {selectedItem.customModel && (
                            <p className="mt-0.5 font-mono text-[10px] text-[#565A42] dark:text-[#B59C7A]">
                              Imported .{selectedItem.customModel.format.toUpperCase()} · {selectedItem.customModel.fileName}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectItem(null)}
                          className="text-[11px] text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] cursor-pointer"
                        >
                          Deselect
                        </button>
                      </div>

                      {selectedIsColliding && (
                        <div className="flex items-start gap-2 rounded-sm border border-[#E2C2A3] bg-[#FDF5EC] p-2.5 text-[11px] leading-relaxed text-[#7F4418] dark:border-[#5C3D24] dark:bg-[#2A1D13] dark:text-[#E5B386]">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>Footprint overlaps another piece of floor furniture. Adjust position or scale to clear the walkway.</span>
                        </div>
                      )}

                      {/* Material variants */}
                      {selectedAsset && selectedAsset.variants.length > 0 && (
                        <div>
                          <p className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">Material finish</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {selectedAsset.variants.map((v) => (
                              <button
                                key={v.id}
                                type="button"
                                onClick={() =>
                                  onUpdateItemVariant(selectedItem.id, v.id, v.color, v.secondaryColor)
                                }
                                className={`flex items-center gap-1.5 rounded-sm border px-2 py-1 text-[11px] cursor-pointer ${
                                  selectedItem.variantId === v.id
                                    ? 'border-[#1C1B19] bg-white text-[#1C1B19] dark:border-[#F2EFE9] dark:bg-[#131311] dark:text-[#F2EFE9]'
                                    : 'border-[#E0DAD0] text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]'
                                }`}
                              >
                                <span
                                  className="h-3 w-3 rounded-full border border-black/15"
                                  style={{ backgroundColor: v.color }}
                                />
                                {v.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Custom Colour & Material Overrides */}
                      <div className="space-y-3 border-t border-[#EFECE6] pt-3 dark:border-[#2A2823]">
                        <ColorMaterialPanel
                          label="Primary colour"
                          color={selectedItem.color}
                          recentColors={recentColors}
                          favoriteColors={favoriteColors}
                          compact
                          showRgb={uiMode !== 'simple'}
                          showPalettes={uiMode !== 'simple'}
                          onChange={(hex) =>
                            onUpdateItemVariant(selectedItem.id, 'custom', hex, selectedItem.secondaryColor)
                          }
                          onRecordRecent={onRecordRecentColor}
                          onToggleFavorite={onToggleFavoriteColor}
                          onReset={() => {
                            onUpdateItemVariant(
                              selectedItem.id,
                              selectedItem.customModel ? 'imported_original' : (selectedAsset?.variants[0]?.id ?? 'custom'),
                              selectedItem.originalColor ?? selectedAsset?.variants[0]?.color ?? '#D7CFC2',
                              selectedItem.originalSecondaryColor ?? selectedAsset?.variants[0]?.secondaryColor
                            );
                            onUpdateItemMaterial(selectedItem.id, undefined);
                          }}
                        />

                        {selectedItem.secondaryColor && uiMode !== 'simple' && (
                          <ColorMaterialPanel
                            label="Secondary / trim colour"
                            color={selectedItem.secondaryColor}
                            recentColors={recentColors}
                            favoriteColors={favoriteColors}
                            compact
                            showRgb={uiMode === 'professional'}
                            showPalettes={false}
                            onChange={(hex) =>
                              onUpdateItemVariant(selectedItem.id, 'custom', selectedItem.color, hex)
                            }
                            onRecordRecent={onRecordRecentColor}
                            onToggleFavorite={onToggleFavoriteColor}
                          />
                        )}

                        {uiMode !== 'simple' && (
                          <div className="space-y-2.5">
                            <div>
                              <p className="mb-1.5 text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                                Material preset
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {MATERIAL_TYPE_OPTIONS.map((mt) => {
                                  const active = (selectedItem.materialOverride?.materialType ?? 'default') === mt.id;
                                  return (
                                    <button
                                      key={mt.id}
                                      type="button"
                                      disabled={selectedItem.locked}
                                      onClick={() =>
                                        onUpdateItemMaterial(selectedItem.id, {
                                          ...selectedItem.materialOverride,
                                          materialType: mt.id,
                                        })
                                      }
                                      className={`rounded-sm border px-2 py-1 text-[10px] font-medium disabled:opacity-40 cursor-pointer ${
                                        active
                                          ? 'border-[#1C1B19] bg-white text-[#1C1B19] dark:border-[#F2EFE9] dark:bg-[#131311] dark:text-[#F2EFE9]'
                                          : 'border-[#E0DAD0] text-[#5F5B53] hover:bg-white dark:border-[#322F29] dark:text-[#A6A096]'
                                      }`}
                                    >
                                      {mt.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {uiMode === 'professional' && (() => {
                              const ov = selectedItem.materialOverride;
                              const activeMatType = ov?.materialType ?? 'default';
                              const activePreset = PBR_MATERIAL_PRESETS[activeMatType] ?? PBR_MATERIAL_PRESETS.default;
                              const isGlass = activeMatType === 'glass';
                              return (
                                <div className="space-y-2 text-[11px]">
                                  <label className="block">
                                    <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                                      <span>Roughness</span>
                                      <span className="font-mono tabular-nums">
                                        {Math.round((ov?.roughness ?? activePreset.roughness) * 100)}%
                                      </span>
                                    </span>
                                    <input
                                      type="range"
                                      min="0"
                                      max="1"
                                      step="0.02"
                                      disabled={selectedItem.locked}
                                      value={ov?.roughness ?? activePreset.roughness}
                                      onChange={(e) =>
                                        onUpdateItemMaterial(selectedItem.id, {
                                          ...ov,
                                          roughness: Number(e.target.value),
                                        })
                                      }
                                      className="mt-0.5 w-full"
                                    />
                                  </label>
                                  <label className="block">
                                    <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                                      <span>Metalness</span>
                                      <span className="font-mono tabular-nums">
                                        {Math.round((ov?.metalness ?? activePreset.metalness) * 100)}%
                                      </span>
                                    </span>
                                    <input
                                      type="range"
                                      min="0"
                                      max="1"
                                      step="0.02"
                                      disabled={selectedItem.locked}
                                      value={ov?.metalness ?? activePreset.metalness}
                                      onChange={(e) =>
                                        onUpdateItemMaterial(selectedItem.id, {
                                          ...ov,
                                          metalness: Number(e.target.value),
                                        })
                                      }
                                      className="mt-0.5 w-full"
                                    />
                                  </label>
                                  {!isGlass && activeMatType !== 'default' && (
                                    <>
                                      <label className="block">
                                        <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                                          <span>Texture scale</span>
                                          <span className="font-mono tabular-nums">
                                            {(ov?.textureScale ?? 1).toFixed(2)}×
                                          </span>
                                        </span>
                                        <input
                                          type="range"
                                          min="0.25"
                                          max="4"
                                          step="0.05"
                                          disabled={selectedItem.locked}
                                          value={ov?.textureScale ?? 1}
                                          onChange={(e) =>
                                            onUpdateItemMaterial(selectedItem.id, {
                                              ...ov,
                                              textureScale: Number(e.target.value),
                                            })
                                          }
                                          className="mt-0.5 w-full"
                                        />
                                      </label>
                                      <label className="block">
                                        <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                                          <span>Normal relief</span>
                                          <span className="font-mono tabular-nums">
                                            {(ov?.normalScale ?? activePreset.normalScale).toFixed(2)}
                                          </span>
                                        </span>
                                        <input
                                          type="range"
                                          min="0"
                                          max="2"
                                          step="0.05"
                                          disabled={selectedItem.locked}
                                          value={ov?.normalScale ?? activePreset.normalScale}
                                          onChange={(e) =>
                                            onUpdateItemMaterial(selectedItem.id, {
                                              ...ov,
                                              normalScale: Number(e.target.value),
                                            })
                                          }
                                          className="mt-0.5 w-full"
                                        />
                                      </label>
                                      <label className="block">
                                        <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                                          <span>Clearcoat sheen</span>
                                          <span className="font-mono tabular-nums">
                                            {Math.round((ov?.clearcoat ?? activePreset.clearcoat ?? 0) * 100)}%
                                          </span>
                                        </span>
                                        <input
                                          type="range"
                                          min="0"
                                          max="1"
                                          step="0.02"
                                          disabled={selectedItem.locked}
                                          value={ov?.clearcoat ?? activePreset.clearcoat ?? 0}
                                          onChange={(e) =>
                                            onUpdateItemMaterial(selectedItem.id, {
                                              ...ov,
                                              clearcoat: Number(e.target.value),
                                            })
                                          }
                                          className="mt-0.5 w-full"
                                        />
                                      </label>
                                      <label className="block">
                                        <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                                          <span>Micro AO depth</span>
                                          <span className="font-mono tabular-nums">
                                            {Math.round((ov?.aoStrength ?? activePreset.aoIntensity) * 100)}%
                                          </span>
                                        </span>
                                        <input
                                          type="range"
                                          min="0"
                                          max="1.5"
                                          step="0.05"
                                          disabled={selectedItem.locked}
                                          value={ov?.aoStrength ?? activePreset.aoIntensity}
                                          onChange={(e) =>
                                            onUpdateItemMaterial(selectedItem.id, {
                                              ...ov,
                                              aoStrength: Number(e.target.value),
                                            })
                                          }
                                          className="mt-0.5 w-full"
                                        />
                                      </label>
                                    </>
                                  )}
                                  {isGlass && (
                                    <>
                                      <label className="block">
                                        <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                                          <span>Transmission</span>
                                          <span className="font-mono tabular-nums">
                                            {Math.round((ov?.transmission ?? activePreset.transmission ?? 0.92) * 100)}%
                                          </span>
                                        </span>
                                        <input
                                          type="range"
                                          min="0"
                                          max="1"
                                          step="0.02"
                                          disabled={selectedItem.locked}
                                          value={ov?.transmission ?? activePreset.transmission ?? 0.92}
                                          onChange={(e) =>
                                            onUpdateItemMaterial(selectedItem.id, {
                                              ...ov,
                                              transmission: Number(e.target.value),
                                            })
                                          }
                                          className="mt-0.5 w-full"
                                        />
                                      </label>
                                      <label className="block">
                                        <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                                          <span>IOR refraction</span>
                                          <span className="font-mono tabular-nums">
                                            {(ov?.ior ?? activePreset.ior ?? 1.52).toFixed(2)}
                                          </span>
                                        </span>
                                        <input
                                          type="range"
                                          min="1.0"
                                          max="2.2"
                                          step="0.02"
                                          disabled={selectedItem.locked}
                                          value={ov?.ior ?? activePreset.ior ?? 1.52}
                                          onChange={(e) =>
                                            onUpdateItemMaterial(selectedItem.id, {
                                              ...ov,
                                              ior: Number(e.target.value),
                                            })
                                          }
                                          className="mt-0.5 w-full"
                                        />
                                      </label>
                                    </>
                                  )}
                                  <label className="block">
                                    <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                                      <span>Opacity</span>
                                      <span className="font-mono tabular-nums">
                                        {Math.round((ov?.opacity ?? 1) * 100)}%
                                      </span>
                                    </span>
                                    <input
                                      type="range"
                                      min="0.1"
                                      max="1"
                                      step="0.02"
                                      disabled={selectedItem.locked}
                                      value={ov?.opacity ?? 1}
                                      onChange={(e) =>
                                        onUpdateItemMaterial(selectedItem.id, {
                                          ...ov,
                                          opacity: Number(e.target.value),
                                        })
                                      }
                                      className="mt-0.5 w-full"
                                    />
                                  </label>
                                </div>
                              );
                            })()}
                          </div>
                        )}
                      </div>

                      {/* Exact position, rotation, scale sliders */}
                      <div className="space-y-3 text-xs">
                        <div className={`grid gap-2 ${uiMode !== 'simple' || selectedItem.wallMounted ? 'grid-cols-3' : 'grid-cols-2'}`}>
                          <label>
                            <span className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">X (m)</span>
                            <input
                              type="number"
                              step="0.1"
                              value={selectedItem.position.x}
                              onChange={(e) =>
                                onUpdateItemTransform(selectedItem.id, {
                                  x: Number(e.target.value),
                                  y: selectedItem.position.y,
                                  z: selectedItem.position.z,
                                  rotationY: selectedItem.rotationY,
                                  scale: selectedItem.scale,
                                })
                              }
                              className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                            />
                          </label>
                          {(uiMode !== 'simple' || selectedItem.wallMounted) && (
                            <label>
                              <span className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">Y (m)</span>
                              <input
                                type="number"
                                step="0.05"
                                value={selectedItem.position.y}
                                onChange={(e) =>
                                  onUpdateItemTransform(selectedItem.id, {
                                    x: selectedItem.position.x,
                                    y: Number(e.target.value),
                                    z: selectedItem.position.z,
                                    rotationY: selectedItem.rotationY,
                                    scale: selectedItem.scale,
                                  })
                                }
                                className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                              />
                            </label>
                          )}
                          <label>
                            <span className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">Z (m)</span>
                            <input
                              type="number"
                              step="0.1"
                              value={selectedItem.position.z}
                              onChange={(e) =>
                                onUpdateItemTransform(selectedItem.id, {
                                  x: selectedItem.position.x,
                                  y: selectedItem.position.y,
                                  z: Number(e.target.value),
                                  rotationY: selectedItem.rotationY,
                                  scale: selectedItem.scale,
                                })
                              }
                              className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                            />
                          </label>
                        </div>

                        <label className="block">
                          <span className="flex justify-between text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                            <span>Rotation</span>
                            <span className="font-mono tabular-nums">
                              {Math.round((selectedItem.rotationY * 180) / Math.PI)}°
                            </span>
                          </span>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            step={5}
                            value={Math.round((selectedItem.rotationY * 180) / Math.PI)}
                            onChange={(e) =>
                              onUpdateItemTransform(selectedItem.id, {
                                x: selectedItem.position.x,
                                y: selectedItem.position.y,
                                z: selectedItem.position.z,
                                rotationY: (Number(e.target.value) * Math.PI) / 180,
                                scale: selectedItem.scale,
                              })
                            }
                            className="mt-1 w-full"
                          />
                        </label>

                        <label className="block">
                          <span className="flex justify-between text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                            <span>Scale</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(selectedItem.scale * 100)}%
                            </span>
                          </span>
                          <input
                            type="range"
                            min="0.6"
                            max="1.5"
                            step="0.02"
                            value={selectedItem.scale}
                            onChange={(e) =>
                              onUpdateItemTransform(selectedItem.id, {
                                x: selectedItem.position.x,
                                y: selectedItem.position.y,
                                z: selectedItem.position.z,
                                rotationY: selectedItem.rotationY,
                                scale: Number(e.target.value),
                              })
                            }
                            className="mt-1 w-full"
                          />
                        </label>
                      </div>

                      {/* Lock, Hide, Align to Wall & Replace controls */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateItemProps(selectedItem.id, { locked: !selectedItem.locked })
                          }
                          aria-label={selectedItem.locked ? 'Unlock object' : 'Lock object'}
                          className={`inline-flex flex-1 items-center justify-center gap-1 rounded-sm border py-1.5 text-[11px] font-medium cursor-pointer ${
                            selectedItem.locked
                              ? 'border-[#8A7152] bg-[#EFECE6] text-[#8A7152] dark:bg-[#2A2823] dark:text-[#B59C7A]'
                              : 'border-[#D8D1C6] text-[#5F5B53] hover:bg-white dark:border-[#3B3730] dark:text-[#A6A096]'
                          }`}
                        >
                          {selectedItem.locked ? (
                            <Lock className="h-3 w-3" />
                          ) : (
                            <Unlock className="h-3 w-3" />
                          )}
                          {selectedItem.locked ? 'Locked' : 'Lock'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateItemProps(selectedItem.id, { hidden: !selectedItem.hidden })
                          }
                          aria-label={selectedItem.hidden ? 'Show object' : 'Hide object'}
                          className={`inline-flex flex-1 items-center justify-center gap-1 rounded-sm border py-1.5 text-[11px] font-medium cursor-pointer ${
                            selectedItem.hidden
                              ? 'border-[#8A7152] bg-[#EFECE6] text-[#8A7152] dark:bg-[#2A2823] dark:text-[#B59C7A]'
                              : 'border-[#D8D1C6] text-[#5F5B53] hover:bg-white dark:border-[#3B3730] dark:text-[#A6A096]'
                          }`}
                        >
                          {selectedItem.hidden ? (
                            <EyeOff className="h-3 w-3" />
                          ) : (
                            <Eye className="h-3 w-3" />
                          )}
                          {selectedItem.hidden ? 'Hidden' : 'Hide'}
                        </button>
                      </div>

                      {/* Align to Wall */}
                      <div>
                        <p className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">Align to wall</p>
                        <div className="mt-1.5 grid grid-cols-5 gap-1">
                          {(['north', 'south', 'west', 'east', 'center'] as AlignmentTarget[]).map(
                            (dir) => (
                              <button
                                key={dir}
                                type="button"
                                disabled={selectedItem.locked}
                                onClick={() => onAlignItem(selectedItem.id, dir)}
                                className="rounded-sm border border-[#D8D1C6] bg-white py-1 text-[10px] font-medium capitalize text-[#1C1B19] hover:border-[#565A42] disabled:opacity-40 dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9] cursor-pointer"
                              >
                                {dir === 'center' ? 'Mid' : dir[0].toUpperCase()}
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {/* Wall Clearance Measurements */}
                      {selectedClearances && (
                        <div className="grid grid-cols-4 gap-1 rounded-sm border border-[#EFECE6] bg-white p-2 text-center font-mono text-[10px] tabular-nums text-[#5F5B53] dark:border-[#2A2823] dark:bg-[#131311] dark:text-[#A6A096]">
                          <span>N {formatDimension(selectedClearances.north, unit)}</span>
                          <span>S {formatDimension(selectedClearances.south, unit)}</span>
                          <span>W {formatDimension(selectedClearances.west, unit)}</span>
                          <span>E {formatDimension(selectedClearances.east, unit)}</span>
                        </div>
                      )}

                      {/* Replace object with another catalog piece */}
                      <label className="block text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                        Replace object
                        <select
                          aria-label="Replace selected object"
                          value=""
                          onChange={(e) => {
                            if (!e.target.value) return;
                            onApplyCommand({
                              type: 'replace_item',
                              targetItemId: selectedItem.id,
                              newAssetId: e.target.value,
                            });
                          }}
                          className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-white px-2 py-1.5 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                        >
                          <option value="">Choose replacement…</option>
                          {ASSET_CATALOG.filter(
                            (a) => Boolean(a.modelId) && a.id !== selectedItem.assetId
                          ).map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} (Est. {formatInr(usdToInr(a.priceUsd))})
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onDuplicateItem(selectedItem.id)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm border border-[#D8D1C6] py-2 text-xs font-medium text-[#1C1B19] hover:bg-white dark:border-[#3B3730] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Duplicate
                        </button>
                        <button
                          type="button"
                          disabled={selectedItem.locked}
                          onClick={() => onDeleteItem(selectedItem.id)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm border border-[#E0C8C5] py-2 text-xs font-medium text-[#9A3A31] hover:bg-[#FBECEB] disabled:opacity-40 dark:border-[#513230] dark:text-[#E07B72] dark:hover:bg-[#2C1E1C] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </section>
                  ) : (
                    <p className="border-b border-[#E0DAD0] pb-4 text-xs leading-relaxed text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]">
                      Click any piece in the 3D room or choose objects below to move, align, lock, hide, group, or change finishes.
                    </p>
                  )}

                  {/* Multi-Select & Group Toolbar */}
                  {multiSelectedIds.length > 0 && (
                    <div className="space-y-1.5 rounded-sm border border-[#8A7152]/50 bg-[#EFECE6] p-2.5 text-[11px] dark:border-[#B59C7A]/40 dark:bg-[#24221E]">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                          {multiSelectedIds.length} selected
                        </span>
                        <button
                          type="button"
                          onClick={() => setMultiSelectedIds([])}
                          className="text-[#5F5B53] hover:underline dark:text-[#A6A096] cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onBatchUpdateItems(multiSelectedIds, 'group');
                            setMultiSelectedIds([]);
                          }}
                          className="rounded-sm bg-[#1C1B19] px-2 py-1 text-[10px] font-medium text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                        >
                          Group
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onBatchUpdateItems(multiSelectedIds, 'ungroup');
                            setMultiSelectedIds([]);
                          }}
                          className="rounded-sm border border-[#D8D1C6] bg-white px-2 py-1 text-[10px] dark:border-[#3B3730] dark:bg-[#131311] cursor-pointer"
                        >
                          Ungroup
                        </button>
                        <button
                          type="button"
                          onClick={() => onBatchUpdateItems(multiSelectedIds, 'hide')}
                          className="rounded-sm border border-[#D8D1C6] bg-white px-2 py-1 text-[10px] dark:border-[#3B3730] dark:bg-[#131311] cursor-pointer"
                        >
                          Hide
                        </button>
                        <button
                          type="button"
                          onClick={() => onBatchUpdateItems(multiSelectedIds, 'show')}
                          className="rounded-sm border border-[#D8D1C6] bg-white px-2 py-1 text-[10px] dark:border-[#3B3730] dark:bg-[#131311] cursor-pointer"
                        >
                          Show
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onBatchUpdateItems(multiSelectedIds, 'delete');
                            setMultiSelectedIds([]);
                          }}
                          className="rounded-sm border border-[#E0C8C5] bg-white px-2 py-1 text-[10px] text-[#9A3A31] dark:border-[#513230] dark:bg-[#2C1E1C] dark:text-[#E07B72] cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Scene Objects Hierarchy List */}
                  <section>
                    <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      Furniture in room ({scene.items.length})
                    </h3>
                    {scene.items.length === 0 ? (
                      <p className="mt-2 text-xs text-[#5F5B53] dark:text-[#A6A096]">
                        Room is empty. Switch to the Add tab to place furniture.
                      </p>
                    ) : (
                      <div className="mt-2 divide-y divide-[#EFECE6] border border-[#E0DAD0] bg-white dark:divide-[#26241F] dark:border-[#322F29] dark:bg-[#131311]">
                        {scene.items.map((item) => {
                          const active = item.id === selectedItemId;
                          const checked = multiSelectedIds.includes(item.id);
                          return (
                            <div
                              key={item.id}
                              className={`flex items-center gap-2 px-2.5 py-2 text-xs transition-colors ${
                                active
                                  ? 'bg-[#EFECE6] font-medium text-[#1C1B19] dark:bg-[#24221E] dark:text-[#F2EFE9]'
                                  : 'text-[#5F5B53] hover:bg-[#F9F7F3] dark:text-[#A6A096] dark:hover:bg-[#1E1C18]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                aria-label={`Select ${item.name} for batch actions`}
                                onChange={(e) => {
                                  setMultiSelectedIds((prev) =>
                                    e.target.checked
                                      ? [...prev, item.id]
                                      : prev.filter((id) => id !== item.id)
                                  );
                                }}
                                className="h-3.5 w-3.5 shrink-0 accent-[#565A42]"
                              />
                              <button
                                type="button"
                                onClick={() => onSelectItem(item.id)}
                                className={`min-w-0 flex-1 truncate text-left cursor-pointer ${
                                  item.hidden ? 'line-through opacity-55' : ''
                                }`}
                              >
                                {item.name}
                                {item.groupId && (
                                  <span className="ml-1.5 text-[10px] text-[#8A7152] dark:text-[#B59C7A]">
                                    [G]
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateItemProps(item.id, { locked: !item.locked })}
                                aria-label={item.locked ? `Unlock ${item.name}` : `Lock ${item.name}`}
                                className={`shrink-0 cursor-pointer ${
                                  item.locked ? 'text-[#8A7152]' : 'text-[#C2BBB0] hover:text-[#5F5B53]'
                                }`}
                              >
                                {item.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateItemProps(item.id, { hidden: !item.hidden })}
                                aria-label={item.hidden ? `Show ${item.name}` : `Hide ${item.name}`}
                                className={`shrink-0 cursor-pointer ${
                                  item.hidden ? 'text-[#8A7152]' : 'text-[#C2BBB0] hover:text-[#5F5B53]'
                                }`}
                              >
                                {item.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                              </button>
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                                style={{ backgroundColor: item.color }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* Editing History Drawer */}
                  <section className="border-t border-[#E0DAD0] pt-4 dark:border-[#322F29]">
                    <button
                      type="button"
                      onClick={() => setShowHistory((v) => !v)}
                      className="flex w-full items-center justify-between text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9] cursor-pointer"
                    >
                      <span>Editing history ({historyCount})</span>
                      <span className="text-[11px] text-[#8A7152]">
                        {showHistory ? 'Hide' : 'Show'}
                      </span>
                    </button>
                    {showHistory && (
                      <div className="mt-2 max-h-36 space-y-1 overflow-y-auto text-[11px]">
                        {historyItems.length === 0 ? (
                          <p className="text-[#5F5B53] dark:text-[#A6A096]">No prior steps yet.</p>
                        ) : (
                          [...historyItems].reverse().map((step) => (
                            <button
                              key={step.index}
                              type="button"
                              onClick={() => onRestoreHistoryIndex(step.index)}
                              className="flex w-full items-center justify-between rounded-sm border border-[#EFECE6] bg-white px-2 py-1 text-left text-[#5F5B53] hover:border-[#8A7152] hover:text-[#1C1B19] dark:border-[#2A2823] dark:bg-[#131311] dark:text-[#A6A096] cursor-pointer"
                            >
                              <span>Step {step.index + 1} · {step.label}</span>
                              <span className="text-[#8A7152]">Restore</span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* ADD ASSETS TAB */}
              {activeTab === 'assets' && (
                <div className="space-y-3">
                  <label className="relative block">
                    <span className="sr-only">Search 3D assets</span>
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8E887E]" />
                    <input
                      type="search"
                      value={assetQuery}
                      onChange={(e) => setAssetQuery(e.target.value)}
                      placeholder="Search furniture, lighting, stone…"
                      className="w-full rounded-sm border border-[#D8D1C6] bg-white py-2 pl-8 pr-2.5 text-xs text-[#1C1B19] placeholder:text-[#8E887E] focus:border-[#565A42] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    />
                  </label>

                  <select
                    aria-label="Asset category"
                    value={assetFilter}
                    onChange={(e) => setAssetFilter(e.target.value as 'all' | LibraryCategoryId)}
                    className="w-full rounded-sm border border-[#D8D1C6] bg-white px-2.5 py-2 text-xs text-[#1C1B19] focus:border-[#565A42] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                  >
                    <option value="all">All 3D models ({ASSET_CATALOG.filter((a) => a.modelId).length})</option>
                    {LIBRARY_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>

                  <div className="flex flex-wrap gap-1">
                    {STUDIO_ASSET_FILTERS.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setAssetFilter(cat.id)}
                        className={`rounded-sm px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          assetFilter === cat.id
                            ? 'bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]'
                            : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#24221E]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {placeableAssets.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[#5F5B53] dark:text-[#A6A096]">
                      No assets match this search.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {placeableAssets.map((asset) => {
                        const activeVarId = assetVariants[asset.id] ?? asset.variants[0].id;
                        const activeVar =
                          asset.variants.find((v) => v.id === activeVarId) ?? asset.variants[0];

                        const handleQuickApply = () => {
                          if (asset.floorMaterialId) {
                            onApplyCommand({ type: 'set_floor_material', material: asset.floorMaterialId });
                          } else if (asset.wallFinishId) {
                            onApplyCommand({
                              type: 'set_wall_color',
                              color: activeVar.color,
                              finish: asset.wallFinishId,
                            });
                          } else {
                            onAddAsset(asset.id, activeVar.id);
                          }
                        };

                        return (
                          <div
                            key={asset.id}
                            className="flex items-center gap-2.5 border border-[#E0DAD0] bg-white p-2 dark:border-[#322F29] dark:bg-[#131311]"
                          >
                            <button
                              type="button"
                              onClick={() => setPreviewAsset(asset)}
                              aria-label={`Preview ${asset.name} in 3D`}
                              className="h-14 w-14 shrink-0 overflow-hidden rounded-sm border border-[#E0DAD0] dark:border-[#322F29] cursor-pointer"
                            >
                              <AssetThumb asset={asset} variant={activeVar} className="h-full w-full p-0.5" />
                            </button>

                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                                {asset.name}
                              </p>
                              <p className="mt-0.5 font-mono text-[10px] text-[#5F5B53] tabular-nums dark:text-[#A6A096]">
                                {formatDimension(asset.dimensions.width, unit)}×
                                {formatDimension(asset.dimensions.depth, unit)} · Est. {formatInr(usdToInr(asset.priceUsd))}
                              </p>
                              {asset.variants.length > 1 && (
                                <div className="mt-1.5 flex items-center gap-1.5">
                                  {asset.variants.map((v) => (
                                    <button
                                      key={v.id}
                                      type="button"
                                      title={v.label}
                                      aria-label={`${v.label} finish for ${asset.name}`}
                                      onClick={() =>
                                        setAssetVariants((prev) => ({ ...prev, [asset.id]: v.id }))
                                      }
                                      className={`h-3.5 w-3.5 rounded-full border cursor-pointer ${
                                        v.id === activeVar.id
                                          ? 'scale-110 border-[#1C1B19] ring-1 ring-[#1C1B19] dark:border-[#F2EFE9] dark:ring-[#F2EFE9]'
                                          : 'border-black/20'
                                      }`}
                                      style={{ backgroundColor: v.color }}
                                    />
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="flex shrink-0 flex-col gap-1">
                              <button
                                type="button"
                                onClick={handleQuickApply}
                                aria-label={`Add ${asset.name} to room`}
                                className="inline-flex h-7 items-center justify-center gap-1 rounded-sm bg-[#1C1B19] px-2 text-[11px] font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                                {asset.floorMaterialId || asset.wallFinishId ? 'Apply' : 'Add'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setPreviewAsset(asset)}
                                aria-label={`Inspect ${asset.name} in 3D`}
                                title="3D preview"
                                className="inline-flex h-6 items-center justify-center gap-1 rounded-sm border border-[#D8D1C6] px-2 text-[10px] text-[#5F5B53] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:border-[#3B3730] dark:text-[#A6A096] dark:hover:bg-[#24221E] dark:hover:text-[#F2EFE9] cursor-pointer"
                              >
                                <Box className="h-2.5 w-2.5" />
                                3D
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* BUDGET & COST ESTIMATION TAB (INR ₹) */}
              {activeTab === 'budget' && (
                <div className="space-y-5 text-xs">
                  <section>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#1C1B19] dark:text-[#F2EFE9]">
                        Budget Planner (₹ / INR)
                      </span>
                      <span
                        className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${
                          budget.budgetStatus === 'budget_exceeded'
                            ? 'border-[#D9A7A2] bg-[#FBECEB] text-[#9A3A31] dark:border-[#633A35] dark:bg-[#2C1E1C] dark:text-[#E59890]'
                            : budget.budgetStatus === 'within_budget'
                              ? 'border-[#B9C2A3] bg-[#F3F5EC] text-[#495136] dark:border-[#4C543A] dark:bg-[#1E2118] dark:text-[#C1CA9F]'
                              : 'border-[#D8D1C6] bg-[#EFECE6] text-[#5F5B53] dark:border-[#3A362E] dark:bg-[#24221E] dark:text-[#A6A096]'
                        }`}
                      >
                        {getBudgetStatusLabel(budget.budgetStatus)}
                      </span>
                    </div>

                    <label className="block">
                      <span className="text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                        Maximum available budget (₹ INR)
                      </span>
                      <input
                        type="number"
                        min="1000"
                        step="5000"
                        value={targetBudgetInput}
                        onChange={(e) => setTargetBudgetInput(e.target.value)}
                        placeholder="e.g. 500000"
                        className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-white px-2.5 py-2 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                      />
                    </label>

                    {/* Budget Exceeded Warning */}
                    {budget.overBudget && budget.remainingInr !== undefined && (
                      <div className="mt-3 flex items-start gap-2 rounded-sm border border-[#D9A7A2] bg-[#FBECEB] p-2.5 text-[11px] text-[#7D2B24] dark:border-[#633A35] dark:bg-[#2C1E1C] dark:text-[#E59890]">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <p>
                          Budget exceeded by{' '}
                          <span className="font-mono font-semibold tabular-nums">
                            {formatInr(Math.abs(budget.remainingInr))}
                          </span>
                          . Review affordable alternatives below or adjust your maximum budget.
                        </p>
                      </div>
                    )}

                    {/* Core INR Summary Card */}
                    <div className="mt-3 space-y-2 border border-[#E0DAD0] bg-white p-3.5 dark:border-[#322F29] dark:bg-[#131311]">
                      <div className="flex justify-between">
                        <span className="text-[#5F5B53] dark:text-[#A6A096]">Furniture & decor</span>
                        <span className="font-mono tabular-nums">{formatInr(budget.furnitureInr)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5F5B53] dark:text-[#A6A096]">Lighting</span>
                        <span className="font-mono tabular-nums">{formatInr(budget.lightingInr)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5F5B53] dark:text-[#A6A096]">Flooring estimate</span>
                        <span className="font-mono tabular-nums">{formatInr(budget.flooringInr)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5F5B53] dark:text-[#A6A096]">Wall finish estimate</span>
                        <span className="font-mono tabular-nums">{formatInr(budget.wallFinishInr)}</span>
                      </div>
                      <label className="flex items-center justify-between border-t border-[#EFECE6] pt-2 text-[11px] text-[#5F5B53] dark:border-[#26241F] dark:text-[#A6A096] cursor-pointer">
                        <span className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={includeInstallation}
                            onChange={(e) => setIncludeInstallation(e.target.checked)}
                            className="accent-[#565A42]"
                          />
                          Est. installation (12%)
                        </span>
                        <span className="font-mono tabular-nums">{formatInr(budget.installationInr)}</span>
                      </label>
                      <div className="flex justify-between border-t border-[#EFECE6] pt-2 font-medium text-[#1C1B19] dark:border-[#26241F] dark:text-[#F2EFE9]">
                        <span>Total estimated cost</span>
                        <span className="font-mono tabular-nums">{formatInr(budget.totalInr)}</span>
                      </div>
                      {budget.targetBudgetInr !== undefined && (
                        <div className="flex justify-between text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                          <span>Maximum budget</span>
                          <span className="font-mono tabular-nums">{formatInr(budget.targetBudgetInr)}</span>
                        </div>
                      )}
                      {budget.remainingInr !== undefined && (
                        <div
                          className={`flex justify-between text-[11px] font-medium ${
                            budget.overBudget
                              ? 'text-[#9A3A31] dark:text-[#E59890]'
                              : 'text-[#565A42] dark:text-[#B59C7A]'
                          }`}
                        >
                          <span>{budget.overBudget ? 'Exceeded by' : 'Remaining budget'}</span>
                          <span className="font-mono tabular-nums">
                            {formatInr(Math.abs(budget.remainingInr))}
                          </span>
                        </div>
                      )}
                    </div>
                    <p className="mt-2 text-[10px] leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                      All prices shown are <strong>Estimated Prices</strong> in INR (₹) calculated client-side—not verified vendor quotes.
                    </p>
                  </section>

                  {/* Itemised Breakdown Table */}
                  {budget.lineItems.length > 0 && (
                    <section className="border-t border-[#E0DAD0] pt-4 dark:border-[#322F29]">
                      <div className="mb-2 flex items-center justify-between">
                        <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                          Itemised breakdown
                        </h3>
                        <span className="text-[10px] text-[#8A7152] dark:text-[#B59C7A]">
                          Estimated Prices
                        </span>
                      </div>
                      <div className="overflow-x-auto border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#131311]">
                        <table className="w-full text-left text-[10px]">
                          <thead>
                            <tr className="border-b border-[#EFECE6] text-[#5F5B53] dark:border-[#26241F] dark:text-[#A6A096]">
                              <th className="px-2 py-1.5 font-medium">Item</th>
                              <th className="px-1.5 py-1.5 text-center font-medium">Qty</th>
                              <th className="px-1.5 py-1.5 text-right font-medium">Unit ₹</th>
                              <th className="px-2 py-1.5 text-right font-medium">Total ₹</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EFECE6] dark:divide-[#26241F]">
                            {budget.lineItems.map((line) => (
                              <tr key={line.key}>
                                <td className="max-w-[110px] truncate px-2 py-1.5 text-[#1C1B19] dark:text-[#F2EFE9]">
                                  {line.item}
                                </td>
                                <td className="px-1.5 py-1.5 text-center font-mono tabular-nums text-[#5F5B53] dark:text-[#A6A096]">
                                  {line.quantity}
                                </td>
                                <td className="px-1.5 py-1.5 text-right font-mono tabular-nums text-[#5F5B53] dark:text-[#A6A096]">
                                  {formatInr(line.unitPriceInr)}
                                </td>
                                <td className="px-2 py-1.5 text-right font-mono font-medium tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                                  {formatInr(line.totalPriceInr)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}

                  {/* User-Editable Item Price Overrides (INR) */}
                  {scene.items.length > 0 && (
                    <section className="border-t border-[#E0DAD0] pt-4 dark:border-[#322F29]">
                      <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                        Item pricing (override ₹ INR)
                      </h3>
                      <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                        {scene.items.map((item) => {
                          const effInr = getItemUnitPriceInr(item);
                          const isCustom = hasCustomItemPrice(item);
                          return (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="min-w-0 flex-1 truncate text-[#5F5B53] dark:text-[#A6A096]">
                                {item.name}
                                {isCustom && (
                                  <span className="ml-1 text-[9px] text-[#8A7152]">(custom)</span>
                                )}
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="500"
                                aria-label={`Custom INR price for ${item.name}`}
                                value={effInr}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  onUpdateItemProps(item.id, {
                                    customPriceInr:
                                      Number.isFinite(val) && val >= 0 ? Math.round(val) : undefined,
                                  });
                                }}
                                className="w-24 rounded-sm border border-[#D8D1C6] bg-white px-1.5 py-1 text-right font-mono text-[11px] tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {budget.byCategory.length > 0 && (
                    <section className="border-t border-[#E0DAD0] pt-4 dark:border-[#322F29]">
                      <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                        Items by category
                      </h3>
                      <div className="mt-2 space-y-1.5">
                        {budget.byCategory.map((c) => (
                          <div key={c.category} className="flex justify-between text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                            <span className="capitalize">
                              {c.category} ({c.count})
                            </span>
                            <span className="font-mono tabular-nums">{formatInr(c.amountInr)}</span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {budget.alternatives.length > 0 && (
                    <section className="border-t border-[#E0DAD0] pt-4 dark:border-[#322F29]">
                      <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                        {budget.overBudget ? 'Affordable alternatives (save now)' : 'Lower-cost swaps'}
                      </h3>
                      <div className="mt-2 space-y-2">
                        {budget.alternatives.map((alt) => (
                          <div
                            key={alt.existingItemId}
                            className={`border p-2.5 ${
                              budget.overBudget
                                ? 'border-[#D9A7A2] bg-[#FBECEB]/60 dark:border-[#633A35] dark:bg-[#2C1E1C]/60'
                                : 'border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#131311]'
                            }`}
                          >
                            <p className="truncate font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                              {alt.suggestedName}{' '}
                              <span className="font-mono text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                                ({formatInr(alt.suggestedPriceInr)})
                              </span>
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                              Replaces {alt.existingName} · Save{' '}
                              <span className="font-mono tabular-nums text-[#565A42] dark:text-[#B59C7A]">
                                {formatInr(alt.savingsInr)}
                              </span>
                            </p>
                            <button
                              type="button"
                              onClick={() =>
                                onApplyCommand({
                                  type: 'replace_item',
                                  targetItemId: alt.existingItemId,
                                  newAssetId: alt.suggestedAssetId,
                                })
                              }
                              className="mt-2 text-[11px] font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] cursor-pointer"
                            >
                              Apply swap
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Copyable Structured Budget JSON */}
                  <section className="border-t border-[#E0DAD0] pt-4 dark:border-[#322F29]">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowBudgetJson((prev) => !prev)}
                        className="text-[11px] font-medium text-[#8A7152] hover:underline dark:text-[#B59C7A] cursor-pointer"
                      >
                        {showBudgetJson ? 'Hide Budget JSON' : 'View Budget JSON (INR)'}
                      </button>
                      {showBudgetJson && (
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(JSON.stringify(budgetJson, null, 2));
                            setBudgetJsonCopied(true);
                            window.setTimeout(() => setBudgetJsonCopied(false), 1800);
                          }}
                          className="text-[10px] font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] cursor-pointer"
                        >
                          {budgetJsonCopied ? 'Copied' : 'Copy JSON'}
                        </button>
                      )}
                    </div>
                    {showBudgetJson && (
                      <pre className="mt-2 max-h-48 overflow-auto border border-[#E0DAD0] bg-[#F6F4F0] p-2.5 font-mono text-[10px] leading-relaxed text-[#1C1B19] dark:border-[#322F29] dark:bg-[#0F0F0E] dark:text-[#EAE6DE]">
                        {JSON.stringify(budgetJson, null, 2)}
                      </pre>
                    )}
                  </section>
                </div>
              )}

              {/* AI INTERIOR DESIGN COPILOT TAB */}
              {activeTab === 'ai' && (
                <div className="flex h-full flex-col">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                        AI Interior Design Copilot
                      </p>
                      <p className="text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                        Multi-turn edits preview before applying to the 3D scene.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {onOpenCopilot && (
                        <button
                          type="button"
                          onClick={onOpenCopilot}
                          className="inline-flex items-center gap-1 rounded-sm border border-[#D8D1C6] bg-white px-2 py-1 text-[10px] font-medium text-[#565A42] hover:border-[#8A7152] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#B59C7A] whitespace-nowrap cursor-pointer"
                        >
                          <Sparkles className="h-2.5 w-2.5" />
                          Full Copilot
                        </button>
                      )}
                      {hasOriginalSnapshot && (
                        <button
                          type="button"
                          onClick={onRestoreOriginal}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] whitespace-nowrap cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restore
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 8 Design Style Presets */}
                  <div className="mb-2.5">
                    <p className="mb-1.5 text-[10px] font-medium text-[#8A7152] dark:text-[#B59C7A]">
                      Redesign style
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {AI_DESIGN_STYLES.map((style) => (
                        <button
                          key={style}
                          type="button"
                          disabled={aiBusy}
                          onClick={() => onSendAiPrompt(`Redesign this room in ${style} style`)}
                          className="rounded-sm border border-[#E0DAD0] bg-white px-2 py-1 text-[10px] font-medium text-[#1C1B19] transition-colors hover:border-[#8A7152] disabled:opacity-50 dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9] cursor-pointer"
                        >
                          {style}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quick Suggestions */}
                  <div className="mb-3 flex flex-wrap gap-1">
                    {AI_QUICK_PROMPTS.slice(0, 5).map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={aiBusy}
                        onClick={() => onSendAiPrompt(q)}
                        className="rounded-sm border border-[#E0DAD0] bg-white px-2 py-1 text-left text-[10px] text-[#5F5B53] transition-colors hover:border-[#8A7152] hover:text-[#1C1B19] disabled:opacity-50 dark:border-[#322F29] dark:bg-[#131311] dark:text-[#A6A096] dark:hover:text-[#F2EFE9] cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>

                  {/* Message Thread */}
                  <div className="flex-1 space-y-3 overflow-y-auto py-2">
                    {aiMessages.length === 0 ? (
                      <div className="border border-dashed border-[#D8D1C6] p-4 text-xs leading-relaxed text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]">
                        Ask Copilot to recolor walls, replace furniture, add warm lighting, or refine this space. Existing pieces are preserved unless replaced, and you approve each proposal before applying.
                      </div>
                    ) : (
                      aiMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`rounded-sm border p-3 text-xs leading-relaxed ${
                            msg.role === 'user'
                              ? 'ml-4 border-[#E0DAD0] bg-[#EFECE6] text-[#1C1B19] dark:border-[#322F29] dark:bg-[#24221E] dark:text-[#F2EFE9]'
                              : msg.role === 'error'
                                ? 'border-[#E0C8C5] bg-[#FBECEB] text-[#7D2B24] dark:border-[#513230] dark:bg-[#2C1E1C] dark:text-[#E59890]'
                                : 'border-[#E0DAD0] bg-white text-[#1C1B19] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9]'
                          }`}
                        >
                          <p>{msg.content}</p>
                          {msg.commandSummaries && msg.commandSummaries.length > 0 && (
                            <ul className="mt-2 space-y-0.5 border-t border-[#EFECE6] pt-2 text-[11px] text-[#565A42] dark:border-[#26241F] dark:text-[#B59C7A]">
                              {msg.commandSummaries.map((s, idx) => (
                                <li key={`${msg.id}_${idx}`}>• {s}</li>
                              ))}
                            </ul>
                          )}
                          {msg.budgetNote && (
                            <p className="mt-2 text-[11px] font-medium text-[#8A7152] dark:text-[#B59C7A]">
                              {msg.budgetNote}
                            </p>
                          )}
                        </div>
                      ))
                    )}
                    {aiBusy && (
                      <div className="text-xs text-[#5F5B53] dark:text-[#A6A096]">
                        Preparing validated 3D scene edits…
                      </div>
                    )}
                  </div>

                  {/* Prompt Input */}
                  <form onSubmit={handleAiSubmit} className="mt-3 flex gap-2 border-t border-[#E0DAD0] pt-3 dark:border-[#322F29]">
                    <input
                      type="text"
                      value={promptText}
                      onChange={(e) => setPromptText(e.target.value)}
                      disabled={aiBusy}
                      placeholder="Describe a room change…"
                      aria-label="Design Copilot prompt"
                      className="min-w-0 flex-1 rounded-sm border border-[#D8D1C6] bg-white px-2.5 py-2 text-xs text-[#1C1B19] placeholder:text-[#8E887E] disabled:opacity-60 dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    />
                    <button
                      type="submit"
                      disabled={aiBusy || !promptText.trim()}
                      aria-label="Send instruction to AI Copilot"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-[#1C1B19] text-[#F6F4F0] hover:bg-[#565A42] disabled:opacity-40 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      <RenderModal
        open={renderOpen}
        defaultQuality={renderSettings.quality}
        renderSettings={renderSettings}
        scene={scene}
        budget={budget}
        unit={unit}
        moodboard={activeMoodboard}
        originalPhotoUrl={sourcePhotoUrl}
        beforeDataUrl={sourcePhotoUrl ?? beforeSnapshot}
        onClose={() => setRenderOpen(false)}
        onCapture={(q, res) => viewportRef.current?.renderSnapshot(q, res) ?? null}
        getCapabilities={() =>
          viewportRef.current?.getRenderCapabilities() ?? {
            isSoftwareGl: true,
            maxTextureSize: 2048,
            supports4k: false,
            supportsTransmission: false,
          }
        }
        onCaptureAdditionalViews={(q) => {
          const vp = viewportRef.current;
          if (!vp) return [];
          const views: { label: string; dataUrl: string }[] = [];
          if (isMultiFloor(scene)) {
            const bldg = vp.captureBuildingSnapshot('building', q);
            if (bldg) views.push({ label: 'Full Multi-Storey Building', dataUrl: bldg });
            const exp = vp.captureBuildingSnapshot('exploded', q);
            if (exp) views.push({ label: 'Exploded Level View', dataUrl: exp });
          } else {
            const eye = vp.capturePresetSnapshot('eye_level', q);
            if (eye) views.push({ label: 'Eye-Level Perspective', dataUrl: eye });
            const corner = vp.capturePresetSnapshot('corner', q);
            if (corner) views.push({ label: 'Corner Architectural View', dataUrl: corner });
          }
          return views;
        }}
        onOpenFullCompare={() => setCompareOpen(true)}
      />
      <ComparisonModal
        open={compareOpen}
        projectName={scene.name}
        originalPhotoUrl={sourcePhotoUrl}
        baselineSnapshotUrl={beforeSnapshot}
        onCaptureLiveRender={() => viewportRef.current?.renderSnapshot(renderSettings.quality) ?? null}
        onClose={() => setCompareOpen(false)}
      />
      <ArPreviewModal
        open={arOpen}
        selectedItem={selectedItem}
        onClose={() => setArOpen(false)}
        onStartViewMode={setViewMode}
      />
      <ImportModelModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onConfirmImport={(item) => {
          onImportCustomModel(item);
          setActiveTab('scene');
        }}
      />
      {previewAsset && (
        <AssetPreviewModal
          asset={previewAsset}
          initialVariantId={assetVariants[previewAsset.id]}
          unit={unit}
          onClose={() => setPreviewAsset(null)}
          onPlaceAsset={(asset, variantId) => {
            const v = asset.variants.find((item) => item.id === variantId) ?? asset.variants[0];
            if (asset.floorMaterialId) {
              onApplyCommand({ type: 'set_floor_material', material: asset.floorMaterialId });
            } else if (asset.wallFinishId) {
              onApplyCommand({
                type: 'set_wall_color',
                color: v.color,
                finish: asset.wallFinishId,
              });
            } else if (asset.modelId) {
              onAddAsset(asset.id, variantId);
            }
          }}
        />
      )}
    </div>
  );
}
