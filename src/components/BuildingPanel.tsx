import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  RAILING_STYLES,
  STAIRCASE_MATERIAL_PRESETS,
  STAIRCASE_TYPES,
  addBuildingFloor,
  createDefaultStaircase,
  duplicateBuildingFloor,
  ensureMultiFloorBuilding,
  getBuildingSlabThickness,
  getFloorElevations,
  isMultiFloor,
  removeBuildingFloor,
  removeStaircaseFromBuilding,
  renameBuildingFloor,
  reorderBuildingFloor,
  selectBuildingFloor,
  updateFloorMeta,
  updateStaircaseInBuilding,
  validateStaircase,
} from '../lib/building';
import { formatDimension } from '../lib/sceneLogic';
import type {
  BuildingViewMode,
  MeasurementUnit,
  SceneDocument,
  StaircaseConfig,
  StaircaseMaterial,
  StaircaseType,
} from '../types/scene';

interface BuildingPanelProps {
  scene: SceneDocument;
  unit: MeasurementUnit;
  buildingViewMode: BuildingViewMode;
  explodeGap: number;
  selectedStairId: string | null;
  previewStaircase?: StaircaseConfig | null;
  onSelectStair: (id: string | null) => void;
  onChangePreviewStaircase?: (stair: StaircaseConfig | null) => void;
  onConfirmPreviewStaircase?: () => void;
  onCancelPreviewStaircase?: () => void;
  onOpenTwoStoreyDemo?: () => void;
  onChangeViewMode: (mode: BuildingViewMode) => void;
  onChangeExplodeGap: (gap: number) => void;
  onReplaceScene: (next: SceneDocument) => void;
}

export function BuildingPanel({
  scene,
  unit,
  buildingViewMode,
  explodeGap,
  selectedStairId,
  previewStaircase = null,
  onSelectStair,
  onChangePreviewStaircase,
  onConfirmPreviewStaircase,
  onCancelPreviewStaircase,
  onOpenTwoStoreyDemo,
  onChangeViewMode,
  onChangeExplodeGap,
  onReplaceScene,
}: BuildingPanelProps) {
  const [newStairType, setNewStairType] = useState<StaircaseType>('l_shaped');
  const [editingFloorId, setEditingFloorId] = useState<string | null>(null);
  const [floorNameDraft, setFloorNameDraft] = useState('');

  const multi = isMultiFloor(scene);
  const ensured = ensureMultiFloorBuilding(scene);
  const elevations = getFloorElevations(ensured);
  const slabThickness = getBuildingSlabThickness(ensured);
  const staircases = ensured.staircases ?? [];
  const activeFloorId = ensured.activeFloorId ?? ensured.floors![0].id;
  const activeStair = previewStaircase
    ? previewStaircase
    : staircases.find((s) => s.id === selectedStairId) ?? staircases[0] ?? null;
  const isPreviewing = Boolean(previewStaircase);

  const totalBuildingHeight =
    elevations.length > 0 ? elevations[elevations.length - 1].topY : scene.dimensions.height;

  const commitFloorRename = (floorId: string) => {
    const trimmed = floorNameDraft.trim();
    if (trimmed) {
      onReplaceScene(renameBuildingFloor(ensured, floorId, trimmed));
    }
    setEditingFloorId(null);
  };

  return (
    <div className="space-y-5">
      {/* Two-Storey Demo Shortcut */}
      {onOpenTwoStoreyDemo && (!multi || elevations.length < 2) && (
        <button
          type="button"
          onClick={onOpenTwoStoreyDemo}
          className="flex w-full items-center justify-between gap-2 rounded-sm border border-[#8A7152] bg-[#FAF6F0] px-3 py-2 text-left transition-colors hover:bg-[#F1EAE0] dark:border-[#B59C7A] dark:bg-[#231F18] dark:hover:bg-[#2C271E] cursor-pointer"
        >
          <div>
            <p className="text-[11px] font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
              Open 2-Storey Demo Residence
            </p>
            <p className="text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
              Living room + bedroom with corner L-shaped stair
            </p>
          </div>
          <Layers className="h-4 w-4 shrink-0 text-[#8A7152] dark:text-[#B59C7A]" />
        </button>
      )}

      {/* Exploration View Switcher */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
            Building view
          </h3>
          {multi && (
            <span className="font-mono text-[10px] text-[#8A7152] tabular-nums dark:text-[#B59C7A]">
              {elevations.length} level{elevations.length === 1 ? '' : 's'} · {formatDimension(totalBuildingHeight, unit)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-sm border border-[#E0DAD0] bg-[#EFECE6] p-0.5 dark:border-[#322F29] dark:bg-[#24221E]">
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
              disabled={!multi && m.id !== 'floor'}
              onClick={() => onChangeViewMode(m.id)}
              className={`rounded-sm py-1.5 text-[11px] font-medium transition-colors disabled:opacity-40 cursor-pointer ${
                buildingViewMode === m.id
                  ? 'bg-white text-[#1C1B19] shadow-sm dark:bg-[#131311] dark:text-[#F2EFE9]'
                  : 'text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {buildingViewMode === 'exploded' && multi && (
          <label className="block text-[11px]">
            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
              <span>Exploded level spacing</span>
              <span className="font-mono tabular-nums">{explodeGap.toFixed(1)} m</span>
            </span>
            <input
              type="range"
              min="1.2"
              max="4.5"
              step="0.1"
              value={explodeGap}
              onChange={(e) => onChangeExplodeGap(Number(e.target.value))}
              className="mt-1 w-full"
            />
          </label>
        )}
      </section>

      {/* Floor Stack Management */}
      <section className="space-y-3 border-t border-[#E0DAD0] pt-4 dark:border-[#322F29]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
            Storeys &amp; levels
          </h3>
          <span className="text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
            Slab {Math.round(slabThickness * 100)} cm
          </span>
        </div>

        <div className="space-y-1.5">
          {[...elevations].reverse().map(({ floor, baseY, floorToFloorHeight }, revIdx) => {
            const isActive = floor.id === activeFloorId;
            const isTop = revIdx === 0;
            const isBottom = revIdx === elevations.length - 1;
            const isEditing = editingFloorId === floor.id;

            return (
              <div
                key={floor.id}
                className={`rounded-sm border p-2 transition-colors ${
                  isActive
                    ? 'border-[#565A42] bg-white dark:border-[#B59C7A] dark:bg-[#131311]'
                    : 'border-[#E0DAD0] bg-[#FAF8F4] dark:border-[#322F29] dark:bg-[#1E1D1A]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => onReplaceScene(selectBuildingFloor(ensured, floor.id))}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                  >
                    <span className="inline-flex h-5 w-6 shrink-0 items-center justify-center rounded-sm bg-[#EFECE6] font-mono text-[10px] font-medium text-[#1C1B19] dark:bg-[#2A2823] dark:text-[#F2EFE9]">
                      L{floor.levelIndex}
                    </span>
                    {isEditing ? (
                      <input
                        type="text"
                        autoFocus
                        value={floorNameDraft}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setFloorNameDraft(e.target.value)}
                        onBlur={() => commitFloorRename(floor.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitFloorRename(floor.id);
                          if (e.key === 'Escape') setEditingFloorId(null);
                        }}
                        className="w-full rounded-sm border border-[#565A42] bg-white px-1.5 py-0.5 text-xs text-[#1C1B19] dark:bg-[#131311] dark:text-[#F2EFE9]"
                      />
                    ) : (
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                          {floor.name}
                        </p>
                        <p className="font-mono text-[10px] text-[#5F5B53] tabular-nums dark:text-[#A6A096]">
                          EL +{baseY.toFixed(2)}m · {floor.dimensions.width.toFixed(1)}×{floor.dimensions.length.toFixed(1)}m
                        </p>
                      </div>
                    )}
                  </button>

                  <div className="flex shrink-0 items-center gap-0.5">
                    {multi && (
                      <>
                        <button
                          type="button"
                          title={floor.visible === false ? 'Show floor' : 'Hide floor'}
                          onClick={() =>
                            onReplaceScene(
                              updateFloorMeta(ensured, floor.id, { visible: floor.visible === false })
                            )
                          }
                          className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
                        >
                          {floor.visible === false ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                        </button>
                        <button
                          type="button"
                          disabled={isTop}
                          title="Move floor up"
                          onClick={() => onReplaceScene(reorderBuildingFloor(ensured, floor.id, 'up'))}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] disabled:opacity-30 dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={isBottom}
                          title="Move floor down"
                          onClick={() => onReplaceScene(reorderBuildingFloor(ensured, floor.id, 'down'))}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] disabled:opacity-30 dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          title="Duplicate floor"
                          onClick={() => onReplaceScene(duplicateBuildingFloor(ensured, floor.id))}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </>
                    )}
                    {multi && elevations.length > 1 && (
                      <button
                        type="button"
                        title="Remove floor"
                        onClick={() => onReplaceScene(removeBuildingFloor(ensured, floor.id))}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-[#8F3A32] hover:bg-[#FBECEB] dark:hover:bg-[#2C1E1C] cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                {isActive && (
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#EFECE6] pt-2 dark:border-[#26241F]">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingFloorId(floor.id);
                        setFloorNameDraft(floor.name);
                      }}
                      className="text-[10px] font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] cursor-pointer"
                    >
                      Rename level
                    </button>
                    <label className="flex items-center gap-1.5 text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                      <span>Floor-to-floor</span>
                      <input
                        type="number"
                        min={Number((floor.dimensions.height + slabThickness).toFixed(2))}
                        max={6}
                        step={0.05}
                        value={floorToFloorHeight}
                        onChange={(e) =>
                          onReplaceScene(
                            updateFloorMeta(ensured, floor.id, {
                              floorToFloorHeight: Number(e.target.value),
                            })
                          )
                        }
                        className="w-16 rounded-sm border border-[#D8D1C6] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#1C1B19] tabular-nums dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                      />
                      <span>m</span>
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              const next = addBuildingFloor(ensured, {
                duplicateActive: false,
                autoConnectStair: true,
                stairType: newStairType,
              });
              onReplaceScene(next);
              const added = next.staircases?.[next.staircases.length - 1];
              if (added) onSelectStair(added.id);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-sm bg-[#1C1B19] px-2.5 py-2 text-[11px] font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add floor
          </button>
          <button
            type="button"
            onClick={() => {
              const next = addBuildingFloor(ensured, {
                duplicateActive: true,
                autoConnectStair: true,
                stairType: newStairType,
              });
              onReplaceScene(next);
              const added = next.staircases?.[next.staircases.length - 1];
              if (added) onSelectStair(added.id);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-[#D8D1C6] bg-white px-2.5 py-2 text-[11px] font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
          >
            <Layers className="h-3.5 w-3.5" />
            Duplicate up
          </button>
        </div>

        {multi && (
          <label className="block text-[11px]">
            <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
              <span>Structural slab thickness</span>
              <span className="font-mono tabular-nums">{slabThickness.toFixed(2)} m</span>
            </span>
            <input
              type="range"
              min="0.12"
              max="0.45"
              step="0.02"
              value={slabThickness}
              onChange={(e) =>
                onReplaceScene({
                  ...ensured,
                  slabThickness: Number(e.target.value),
                  updatedAt: new Date().toISOString(),
                })
              }
              className="mt-1 w-full"
            />
          </label>
        )}
      </section>

      {/* Staircase Designer */}
      <section className="space-y-3 border-t border-[#E0DAD0] pt-4 dark:border-[#322F29]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
            Staircase designer
          </h3>
          <span className="font-mono text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
            {staircases.length} placed
          </span>
        </div>

        {elevations.length < 2 ? (
          <p className="rounded-sm border border-dashed border-[#D8D1C6] p-3 text-[11px] leading-relaxed text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]">
            Add a second floor above to connect staircases and automatically cut real floor slab openings.
          </p>
        ) : (
          <>
            {/* Preview & Add Staircase Row */}
            {!isPreviewing ? (
              <div className="flex gap-1.5">
                <select
                  value={newStairType}
                  onChange={(e) => setNewStairType(e.target.value as StaircaseType)}
                  className="min-w-0 flex-1 rounded-sm border border-[#D8D1C6] bg-white px-2 py-1.5 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                >
                  {STAIRCASE_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const sorted = [...ensured.floors!].sort((a, b) => a.levelIndex - b.levelIndex);
                    const activeIdx = sorted.findIndex((f) => f.id === activeFloorId);
                    const fromFloor = activeIdx >= 0 && activeIdx < sorted.length - 1 ? sorted[activeIdx] : sorted[0];
                    const toFloor = sorted[fromFloor.levelIndex + 1] ?? sorted[1];
                    const draft = createDefaultStaircase(fromFloor, toFloor, slabThickness, newStairType);
                    if (onChangePreviewStaircase) {
                      onChangePreviewStaircase(draft);
                      onChangeViewMode('building');
                    } else {
                      onReplaceScene({
                        ...ensured,
                        staircases: [...staircases, draft],
                        updatedAt: new Date().toISOString(),
                      });
                      onSelectStair(draft.id);
                    }
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-[#1C1B19] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#1C1B19] hover:bg-[#1C1B19] hover:text-[#F6F4F0] dark:border-[#F2EFE9] dark:bg-[#131311] dark:text-[#F2EFE9] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Preview stair
                </button>
              </div>
            ) : (
              <div className="space-y-2 rounded-sm border border-[#565A42] bg-[#F2F6EE] p-2.5 dark:border-[#B59C7A] dark:bg-[#1F241B]">
                <p className="text-[11px] font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  Previewing new staircase placement
                </p>
                <p className="text-[10px] leading-snug text-[#5F5B53] dark:text-[#B9CFA9]">
                  Adjust geometry, position, and orientation below. The translucent model shows both floor connections and the upper slab opening before you commit.
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onConfirmPreviewStaircase?.()}
                    className="inline-flex items-center justify-center gap-1 rounded-sm bg-[#1C1B19] px-2 py-1.5 text-[11px] font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Confirm placement
                  </button>
                  <button
                    type="button"
                    onClick={() => onCancelPreviewStaircase?.()}
                    className="inline-flex items-center justify-center rounded-sm border border-[#D8D1C6] bg-white px-2 py-1.5 text-[11px] font-medium text-[#5F5B53] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#A6A096] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Placed Staircases Selector */}
            {staircases.length > 0 && (
              <div className="space-y-1">
                {staircases.map((st) => {
                  const selected = activeStair?.id === st.id;
                  return (
                    <div
                      key={st.id}
                      className={`flex items-center justify-between gap-2 rounded-sm border px-2 py-1.5 ${
                        selected
                          ? 'border-[#565A42] bg-white dark:border-[#B59C7A] dark:bg-[#131311]'
                          : 'border-[#E0DAD0] bg-[#FAF8F4] dark:border-[#322F29] dark:bg-[#1E1D1A]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectStair(st.id)}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <p className="truncate text-[11px] font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                          {st.name}
                        </p>
                        <p className="text-[10px] capitalize text-[#5F5B53] dark:text-[#A6A096]">
                          {st.type.replace('_', '-')} · {st.stepCount} steps · {st.width.toFixed(2)}m wide
                        </p>
                      </button>
                      <button
                        type="button"
                        title="Delete staircase"
                        onClick={() => {
                          onReplaceScene(removeStaircaseFromBuilding(ensured, st.id));
                          if (selectedStairId === st.id) onSelectStair(null);
                        }}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-[#8F3A32] hover:bg-[#FBECEB] dark:hover:bg-[#2C1E1C] cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Active Staircase Editor */}
            {activeStair && (() => {
              const fromFloor = ensured.floors!.find((f) => f.id === activeStair.fromFloorId);
              const toFloor = ensured.floors!.find((f) => f.id === activeStair.toFloorId);
              const validation = validateStaircase(activeStair, fromFloor, toFloor, slabThickness);
              const update = (patch: Parameters<typeof updateStaircaseInBuilding>[2]) => {
                if (isPreviewing && previewStaircase && onChangePreviewStaircase) {
                  const merged: StaircaseConfig = { ...previewStaircase, ...patch };
                  if (patch.material && !patch.color && !patch.accentColor) {
                    const preset = STAIRCASE_MATERIAL_PRESETS[patch.material];
                    merged.color = preset.color;
                    merged.accentColor = preset.accentColor;
                  }
                  onChangePreviewStaircase(merged);
                } else {
                  onReplaceScene(updateStaircaseInBuilding(ensured, activeStair.id, patch));
                }
              };

              return (
                <div className="space-y-3 rounded-sm border border-[#E0DAD0] bg-white p-3 dark:border-[#322F29] dark:bg-[#131311]">
                  {/* Type Picker */}
                  <div>
                    <p className="mb-1.5 text-[10px] font-medium text-[#8A7152] dark:text-[#B59C7A]">
                      Staircase geometry
                    </p>
                    <div className="grid grid-cols-3 gap-1">
                      {STAIRCASE_TYPES.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => update({ type: t.id })}
                          className={`rounded-sm border py-1 text-[10px] font-medium cursor-pointer ${
                            activeStair.type === t.id
                              ? 'border-[#1C1B19] bg-[#1C1B19] text-[#F6F4F0] dark:border-[#F2EFE9] dark:bg-[#F2EFE9] dark:text-[#131311]'
                              : 'border-[#E0DAD0] text-[#5F5B53] hover:bg-[#EFECE6] dark:border-[#322F29] dark:text-[#A6A096]'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Floor Connections */}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                      From floor
                      <select
                        value={activeStair.fromFloorId}
                        onChange={(e) => update({ fromFloorId: e.target.value })}
                        className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF8F4] px-1.5 py-1 text-[11px] text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#1B1A17] dark:text-[#F2EFE9]"
                      >
                        {elevations.map(({ floor }) => (
                          <option key={floor.id} value={floor.id}>
                            {floor.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                      To floor
                      <select
                        value={activeStair.toFloorId}
                        onChange={(e) => update({ toFloorId: e.target.value })}
                        className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF8F4] px-1.5 py-1 text-[11px] text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#1B1A17] dark:text-[#F2EFE9]"
                      >
                        {elevations.map(({ floor }) => (
                          <option key={floor.id} value={floor.id}>
                            {floor.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Dimensions Sliders */}
                  <div className="space-y-2">
                    <label className="block text-[10px]">
                      <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                        <span>Total height</span>
                        <span className="flex items-center gap-1.5 font-mono tabular-nums">
                          {activeStair.totalHeight.toFixed(2)} m
                          {fromFloor && (
                            <button
                              type="button"
                              onClick={() =>
                                update({
                                  totalHeight:
                                    fromFloor.floorToFloorHeight ??
                                    fromFloor.dimensions.height + slabThickness,
                                })
                              }
                              className="text-[#565A42] underline dark:text-[#B59C7A] cursor-pointer"
                            >
                              Match
                            </button>
                          )}
                        </span>
                      </span>
                      <input
                        type="range"
                        min="2.2"
                        max="5.5"
                        step="0.05"
                        value={activeStair.totalHeight}
                        onChange={(e) => update({ totalHeight: Number(e.target.value) })}
                        className="mt-0.5 w-full"
                      />
                    </label>

                    <label className="block text-[10px]">
                      <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                        <span>Step count</span>
                        <span className="font-mono tabular-nums">{activeStair.stepCount}</span>
                      </span>
                      <input
                        type="range"
                        min="10"
                        max="28"
                        step="1"
                        value={activeStair.stepCount}
                        onChange={(e) => update({ stepCount: Number(e.target.value) })}
                        className="mt-0.5 w-full"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-[10px]">
                        <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                          <span>Tread</span>
                          <span className="font-mono tabular-nums">
                            {Math.round(activeStair.stepDepth * 100)} cm
                          </span>
                        </span>
                        <input
                          type="range"
                          min="0.20"
                          max="0.36"
                          step="0.01"
                          value={activeStair.stepDepth}
                          onChange={(e) => update({ stepDepth: Number(e.target.value) })}
                          className="mt-0.5 w-full"
                        />
                      </label>
                      <label className="block text-[10px]">
                        <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                          <span>Width</span>
                          <span className="font-mono tabular-nums">{activeStair.width.toFixed(2)} m</span>
                        </span>
                        <input
                          type="range"
                          min="0.7"
                          max="1.8"
                          step="0.05"
                          value={activeStair.width}
                          onChange={(e) => update({ width: Number(e.target.value) })}
                          className="mt-0.5 w-full"
                        />
                      </label>
                    </div>

                    {(activeStair.type === 'l_shaped' || activeStair.type === 'u_shaped') && (
                      <label className="block text-[10px]">
                        <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                          <span>Landing length</span>
                          <span className="font-mono tabular-nums">
                            {activeStair.landingLength.toFixed(2)} m
                          </span>
                        </span>
                        <input
                          type="range"
                          min="0.85"
                          max="1.8"
                          step="0.05"
                          value={activeStair.landingLength}
                          onChange={(e) => update({ landingLength: Number(e.target.value) })}
                          className="mt-0.5 w-full"
                        />
                      </label>
                    )}

                    {(activeStair.type === 'spiral' || activeStair.type === 'curved') && (
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block text-[10px]">
                          <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                            <span>Inner radius</span>
                            <span className="font-mono tabular-nums">
                              {(activeStair.radius ?? 0.5).toFixed(2)} m
                            </span>
                          </span>
                          <input
                            type="range"
                            min={activeStair.type === 'spiral' ? 0.1 : 0.6}
                            max={activeStair.type === 'spiral' ? 0.6 : 2.0}
                            step="0.05"
                            value={activeStair.radius ?? 0.5}
                            onChange={(e) => update({ radius: Number(e.target.value) })}
                            className="mt-0.5 w-full"
                          />
                        </label>
                        <label className="block text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                          Turn direction
                          <select
                            value={activeStair.direction ?? 'clockwise'}
                            onChange={(e) =>
                              update({ direction: e.target.value as 'clockwise' | 'counterclockwise' })
                            }
                            className="mt-0.5 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF8F4] px-1.5 py-0.5 text-[10px] text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#1B1A17] dark:text-[#F2EFE9]"
                          >
                            <option value="clockwise">Clockwise</option>
                            <option value="counterclockwise">Counter-CW</option>
                          </select>
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Material & Railing */}
                  <div className="space-y-2 border-t border-[#EFECE6] pt-2.5 dark:border-[#26241F]">
                    <div className="grid grid-cols-3 gap-1">
                      {(Object.keys(STAIRCASE_MATERIAL_PRESETS) as StaircaseMaterial[]).map((m) => {
                        const preset = STAIRCASE_MATERIAL_PRESETS[m];
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => update({ material: m })}
                            className={`flex items-center gap-1 rounded-sm border px-1.5 py-1 text-[10px] cursor-pointer ${
                              activeStair.material === m
                                ? 'border-[#1C1B19] bg-[#EFECE6] text-[#1C1B19] dark:border-[#F2EFE9] dark:bg-[#2A2823] dark:text-[#F2EFE9]'
                                : 'border-[#E0DAD0] text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]'
                            }`}
                          >
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-sm border border-black/20"
                              style={{ backgroundColor: preset.color }}
                            />
                            <span className="truncate capitalize">{m}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3 text-[10px]">
                      <label className="flex items-center gap-1.5 text-[#5F5B53] dark:text-[#A6A096]">
                        <span>Tread</span>
                        <input
                          type="color"
                          value={activeStair.color}
                          onChange={(e) => update({ color: e.target.value })}
                          className="h-5 w-7 cursor-pointer rounded-sm border border-[#D8D1C6]"
                        />
                      </label>
                      <label className="flex items-center gap-1.5 text-[#5F5B53] dark:text-[#A6A096]">
                        <span>Structure</span>
                        <input
                          type="color"
                          value={activeStair.accentColor}
                          onChange={(e) => update({ accentColor: e.target.value })}
                          className="h-5 w-7 cursor-pointer rounded-sm border border-[#D8D1C6]"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-1">
                      {RAILING_STYLES.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => update({ railingStyle: r.id })}
                          className={`rounded-sm border py-1 text-[10px] font-medium cursor-pointer ${
                            activeStair.railingStyle === r.id
                              ? 'border-[#565A42] bg-[#565A42] text-[#F6F4F0] dark:border-[#B59C7A] dark:bg-[#B59C7A] dark:text-[#131311]'
                              : 'border-[#E0DAD0] text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Position & Rotation */}
                  <div className="space-y-2 border-t border-[#EFECE6] pt-2.5 dark:border-[#26241F]">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-[10px]">
                        <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                          <span>Pos X</span>
                          <span className="font-mono tabular-nums">{activeStair.position.x.toFixed(2)}</span>
                        </span>
                        <input
                          type="range"
                          min={-(fromFloor?.dimensions.width ?? 6) / 2 + 0.4}
                          max={(fromFloor?.dimensions.width ?? 6) / 2 - 0.4}
                          step="0.05"
                          value={activeStair.position.x}
                          onChange={(e) =>
                            update({
                              position: { ...activeStair.position, x: Number(e.target.value) },
                            })
                          }
                          className="mt-0.5 w-full"
                        />
                      </label>
                      <label className="block text-[10px]">
                        <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                          <span>Pos Z</span>
                          <span className="font-mono tabular-nums">{activeStair.position.z.toFixed(2)}</span>
                        </span>
                        <input
                          type="range"
                          min={-(fromFloor?.dimensions.length ?? 6) / 2 + 0.4}
                          max={(fromFloor?.dimensions.length ?? 6) / 2 - 0.4}
                          step="0.05"
                          value={activeStair.position.z}
                          onChange={(e) =>
                            update({
                              position: { ...activeStair.position, z: Number(e.target.value) },
                            })
                          }
                          className="mt-0.5 w-full"
                        />
                      </label>
                    </div>
                    <label className="block text-[10px]">
                      <span className="flex justify-between text-[#5F5B53] dark:text-[#A6A096]">
                        <span>Orientation</span>
                        <span className="font-mono tabular-nums">
                          {Math.round((activeStair.rotationY * 180) / Math.PI)}°
                        </span>
                      </span>
                      <input
                        type="range"
                        min={-Math.PI}
                        max={Math.PI}
                        step={Math.PI / 12}
                        value={activeStair.rotationY}
                        onChange={(e) => update({ rotationY: Number(e.target.value) })}
                        className="mt-0.5 w-full"
                      />
                    </label>
                  </div>

                  {/* Live Engineering Validation */}
                  <div
                    className={`rounded-sm border p-2.5 text-[10px] ${
                      validation.valid
                        ? 'border-[#C8D4BF] bg-[#F2F6EE] text-[#3E4F33] dark:border-[#3A4732] dark:bg-[#1E251A] dark:text-[#B9CFA9]'
                        : 'border-[#E8CBB0] bg-[#FDF5EC] text-[#7D4B1D] dark:border-[#4F3B26] dark:bg-[#291F14] dark:text-[#E6BA8A]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-medium">
                      {validation.valid ? (
                        <Check className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>
                        {validation.valid
                          ? 'Stair proportions & clearance OK'
                          : `${validation.warnings.length} configuration warning${validation.warnings.length === 1 ? '' : 's'}`}
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono tabular-nums">
                      <span>Riser: {(validation.riserHeight * 100).toFixed(1)} cm</span>
                      <span>2R+G: {(validation.comfortValue * 100).toFixed(0)} cm</span>
                      <span>Headroom: {validation.estimatedHeadroom.toFixed(2)} m</span>
                      <span>
                        Cutout: {validation.openingRect.width.toFixed(1)}×{validation.openingRect.depth.toFixed(1)}m
                      </span>
                    </div>
                    {validation.warnings.length > 0 && (
                      <ul className="mt-1.5 space-y-0.5 border-t border-current/15 pt-1.5 leading-snug">
                        {validation.warnings.map((w, idx) => (
                          <li key={idx}>• {w}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              );
            })()}
          </>
        )}
      </section>

      {/* Conceptual Design Disclaimer */}
      <p className="rounded-sm border border-[#E0DAD0] bg-[#FAF8F4] p-2.5 text-[10px] leading-relaxed text-[#5F5B53] dark:border-[#322F29] dark:bg-[#1E1D1A] dark:text-[#A6A096]">
        Conceptual design layout only — not certified structural, architectural, or construction drawings. Verify slab openings, headroom, loads, and local building codes with a licensed engineer before construction.
      </p>
    </div>
  );
}
