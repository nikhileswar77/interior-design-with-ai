import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Copy,
  Download,
  Heart,
  History,
  Layers,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { formatArea, formatDimension } from '../lib/sceneLogic';
import type { MeasurementUnit, ProjectRecord, ProjectStatus } from '../types/scene';
import { ResilientRoomImage } from './RoomPlanSvg';

interface ProjectPreviewModalProps {
  project: ProjectRecord | null;
  unit: MeasurementUnit;
  onClose: () => void;
  onOpenInEditor: (project: ProjectRecord) => void;
  onDuplicate: (projectId: string) => void;
  onToggleFavorite: (projectId: string) => void;
  onUpdateStatus: (projectId: string, status: ProjectStatus) => void;
  onExportProject: (projectId: string) => void;
  onRestoreVersion?: (projectId: string, versionId: string) => void;
  onDelete: (projectId: string) => void;
}

const ROOM_CATEGORY_LABELS: Record<string, string> = {
  living: 'Living Room',
  bedroom: 'Bedroom',
  kitchen: 'Kitchen',
  dining: 'Dining Room',
  bathroom: 'Bathroom',
  office: 'Office',
  study: 'Study',
  studio: 'Studio',
};

const STATUS_OPTIONS: { id: ProjectStatus; label: string }[] = [
  { id: 'draft', label: 'Draft' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'completed', label: 'Completed' },
];

function formatDateLong(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function ProjectPreviewModal({
  project,
  unit,
  onClose,
  onOpenInEditor,
  onDuplicate,
  onToggleFavorite,
  onUpdateStatus,
  onExportProject,
  onRestoreVersion,
  onDelete,
}: ProjectPreviewModalProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    setConfirmingDelete(false);
  }, [project?.id]);

  useEffect(() => {
    if (!project) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmingDelete) setConfirmingDelete(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [project, confirmingDelete, onClose]);

  if (!project) return null;

  const status: ProjectStatus = project.status ?? 'in_progress';
  const dims = project.scene.dimensions;
  const area = dims.width * dims.length;
  const floorsCount = project.scene.floors?.length ?? 1;
  const roomLabel = ROOM_CATEGORY_LABELS[project.roomType] ?? project.roomType;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-preview-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1B19]/65 p-4 sm:p-6 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] text-[#1C1B19] shadow-2xl dark:border-[#322F29] dark:bg-[#1B1A17] dark:text-[#F2EFE9]"
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4 border-b border-[#E0DAD0] px-5 py-4 sm:px-7 dark:border-[#2F2C26]">
          <div className="min-w-0">
            <p className="text-[11px] font-medium tracking-wide text-[#8A7152] dark:text-[#B59C7A]">
              {roomLabel}
              <span className="mx-2 text-[#C4BCB0] dark:text-[#4B463C]" aria-hidden="true">·</span>
              <span className="tabular-nums">{formatArea(area, unit)}</span>
            </p>
            <h2
              id="project-preview-title"
              className="mt-0.5 truncate font-display text-2xl font-medium sm:text-3xl"
            >
              {project.name}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleFavorite(project.id)}
              aria-label={project.isFavorite ? 'Remove from favourites' : 'Add to favourites'}
              title={project.isFavorite ? 'Remove from favourites' : 'Add to favourites'}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-sm border transition-colors cursor-pointer ${
                project.isFavorite
                  ? 'border-[#8A7152] bg-[#8A7152]/10 text-[#8A7152] dark:border-[#B59C7A] dark:bg-[#B59C7A]/15 dark:text-[#B59C7A]'
                  : 'border-[#E0DAD0] text-[#5F5B53] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:border-[#322F29] dark:text-[#A6A096] dark:hover:bg-[#24221E] dark:hover:text-[#F2EFE9]'
              }`}
            >
              <Heart className={`h-4 w-4 ${project.isFavorite ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-[#5F5B53] transition-colors hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#24221E] dark:hover:text-[#F2EFE9] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto">
          {/* Large architectural preview */}
          <div className="aspect-[16/9] w-full overflow-hidden border-b border-[#E0DAD0] bg-[#EFECE6] dark:border-[#2F2C26] dark:bg-[#131311]">
            <ResilientRoomImage
              src={project.thumbnailUrl}
              alt={project.name}
              roomType={project.roomType}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="grid grid-cols-1 gap-8 p-5 sm:p-7 md:grid-cols-12">
            {/* Details column */}
            <div className="space-y-6 md:col-span-7">
              <div>
                <h3 className="text-xs font-medium uppercase tracking-[0.12em] text-[#5F5B53] dark:text-[#A6A096]">
                  Project Specifications
                </h3>
                <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-[#E0DAD0] pt-4 text-sm dark:border-[#2F2C26]">
                  <div>
                    <dt className="text-xs text-[#5F5B53] dark:text-[#A6A096]">Category</dt>
                    <dd className="mt-0.5 font-medium">{roomLabel}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5F5B53] dark:text-[#A6A096]">Dimensions</dt>
                    <dd className="mt-0.5 font-mono text-xs tabular-nums">
                      {formatDimension(dims.width, unit)} × {formatDimension(dims.length, unit)} × {formatDimension(dims.height, unit)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5F5B53] dark:text-[#A6A096]">Floor Area</dt>
                    <dd className="mt-0.5 font-mono text-xs tabular-nums">{formatArea(area, unit)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5F5B53] dark:text-[#A6A096]">Furnishings</dt>
                    <dd className="mt-0.5 font-mono text-xs tabular-nums">
                      {project.scene.items.length} piece{project.scene.items.length === 1 ? '' : 's'}
                      {floorsCount > 1 ? ` · ${floorsCount} floors` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5F5B53] dark:text-[#A6A096]">Floor Material</dt>
                    <dd className="mt-0.5 capitalize text-xs">
                      {project.scene.surfaces.floorMaterial.replace(/_/g, ' ')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#5F5B53] dark:text-[#A6A096]">Lighting Mood</dt>
                    <dd className="mt-0.5 capitalize text-xs">
                      {project.scene.lighting.preset.replace(/_/g, ' ')}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Status selector */}
              <div>
                <h3 className="text-xs font-medium uppercase tracking-[0.12em] text-[#5F5B53] dark:text-[#A6A096]">
                  Design Status
                </h3>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {STATUS_OPTIONS.map((opt) => {
                    const active = status === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateStatus(project.id, opt.id)}
                        className={`rounded-sm border px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? opt.id === 'completed'
                              ? 'border-[#565A42] bg-[#565A42] text-[#F6F4F0] dark:border-[#989F79] dark:bg-[#989F79] dark:text-[#131311]'
                              : opt.id === 'in_progress'
                                ? 'border-[#8A7152] bg-[#8A7152] text-[#F6F4F0] dark:border-[#B59C7A] dark:bg-[#B59C7A] dark:text-[#131311]'
                                : 'border-[#1C1B19] bg-[#1C1B19] text-[#F6F4F0] dark:border-[#F2EFE9] dark:bg-[#F2EFE9] dark:text-[#131311]'
                            : 'border-[#E0DAD0] bg-white text-[#5F5B53] hover:border-[#8A7152] hover:text-[#1C1B19] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#A6A096] dark:hover:border-[#B59C7A] dark:hover:text-[#F2EFE9]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Recent revision history */}
              {project.versions.length > 0 && (
                <div>
                  <h3 className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.12em] text-[#5F5B53] dark:text-[#A6A096]">
                    <History className="h-3.5 w-3.5" />
                    Revisions ({project.versions.length})
                  </h3>
                  <ul className="mt-2.5 divide-y divide-[#E0DAD0] border-t border-b border-[#E0DAD0] dark:divide-[#2F2C26] dark:border-[#2F2C26]">
                    {project.versions.slice(0, 4).map((ver, idx) => (
                      <li
                        key={ver.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                            {ver.label}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-[#5F5B53] tabular-nums dark:text-[#A6A096]">
                            {formatDateTime(ver.savedAt)}
                          </p>
                        </div>
                        {idx === 0 ? (
                          <span className="shrink-0 text-[11px] font-medium text-[#565A42] dark:text-[#989F79]">
                            Latest
                          </span>
                        ) : onRestoreVersion ? (
                          <button
                            type="button"
                            onClick={() => onRestoreVersion(project.id, ver.id)}
                            className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#8A7152] hover:underline dark:text-[#B59C7A] cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Restore
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Metadata & actions column */}
            <div className="flex flex-col justify-between gap-6 border-t border-[#E0DAD0] pt-6 md:col-span-5 md:border-l md:border-t-0 md:pl-7 md:pt-0 dark:border-[#2F2C26]">
              <div className="space-y-4">
                <h3 className="text-xs font-medium uppercase tracking-[0.12em] text-[#5F5B53] dark:text-[#A6A096]">
                  Activity
                </h3>
                <div className="space-y-3 text-xs">
                  <div className="flex items-start gap-2.5">
                    <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8A7152] dark:text-[#B59C7A]" />
                    <div>
                      <p className="text-[#5F5B53] dark:text-[#A6A096]">Created</p>
                      <p className="font-mono tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                        {formatDateLong(project.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8A7152] dark:text-[#B59C7A]" />
                    <div>
                      <p className="text-[#5F5B53] dark:text-[#A6A096]">Last Modified</p>
                      <p className="font-mono tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                        {formatDateTime(project.updatedAt)}
                      </p>
                    </div>
                  </div>
                  {project.lastOpenedAt && (
                    <div className="flex items-start gap-2.5">
                      <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8A7152] dark:text-[#B59C7A]" />
                      <div>
                        <p className="text-[#5F5B53] dark:text-[#A6A096]">Last Opened</p>
                        <p className="font-mono tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                          {formatDateTime(project.lastOpenedAt)}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {project.scene.designStyle && (
                  <div className="border-t border-[#E0DAD0] pt-4 text-xs dark:border-[#2F2C26]">
                    <p className="text-[#5F5B53] dark:text-[#A6A096]">Design Direction</p>
                    <p className="mt-0.5 font-medium">{project.scene.designStyle}</p>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenInEditor(project);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-sm bg-[#1C1B19] px-5 py-3 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
                >
                  Open in 3D Editor
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onExportProject(project.id)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-[#E0DAD0] bg-white px-3 py-2.5 text-xs font-medium text-[#1C1B19] transition-colors hover:bg-[#EFECE6] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicate(project.id)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-[#E0DAD0] bg-white px-3 py-2.5 text-xs font-medium text-[#1C1B19] transition-colors hover:bg-[#EFECE6] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Duplicate
                  </button>
                </div>

                {confirmingDelete ? (
                  <div className="rounded-sm border border-[#9A3A31]/40 bg-[#9A3A31]/5 p-3 dark:border-[#E07A71]/40 dark:bg-[#E07A71]/10">
                    <p className="text-xs font-medium text-[#9A3A31] dark:text-[#F09A92]">
                      Delete &ldquo;{project.name}&rdquo;? This cannot be undone.
                    </p>
                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(project.id);
                          onClose();
                        }}
                        className="rounded-sm bg-[#9A3A31] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#7E2D26] cursor-pointer"
                      >
                        Confirm delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(false)}
                        className="rounded-sm border border-[#E0DAD0] bg-white px-3 py-1.5 text-xs font-medium text-[#5F5B53] hover:bg-[#EFECE6] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#A6A096] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(true)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm border border-transparent px-3 py-2 text-xs font-medium text-[#9A3A31] transition-colors hover:bg-[#9A3A31]/10 dark:text-[#E58A82] dark:hover:bg-[#E58A82]/10 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete project
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
