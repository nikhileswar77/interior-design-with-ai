import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Compass, Copy, FolderOpen, History, Layers, Pencil, Plus, RotateCcw, Ruler, ScanLine, Trash2, X } from 'lucide-react';
import { ROOM_TEMPLATES } from '../lib/templates';
import { formatArea } from '../lib/sceneLogic';
import type { MeasurementUnit, ProjectRecord, RoomTemplate } from '../types/scene';
import { ResilientRoomImage } from './RoomPlanSvg';

interface DashboardViewProps {
  mode: 'dashboard' | 'templates' | 'projects';
  projects: ProjectRecord[];
  storageLabel: string;
  unit: MeasurementUnit;
  onOpenTemplate: (template: RoomTemplate) => void;
  onOpenProject: (project: ProjectRecord) => void;
  onRenameProject?: (projectId: string, newName: string) => void;
  onDuplicateProject?: (projectId: string) => void;
  onRestoreVersion?: (projectId: string, versionId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenCustomRoom: () => void;
  onOpenScan: () => void;
  onOpenPhoto?: () => void;
  onOpenCopilot?: () => void;
  onOpenPlan: () => void;
  onOpenLibrary: () => void;
  onOpenPreferences: () => void;
  onBackHome?: () => void;
}

export function DashboardView({
  mode,
  projects,
  storageLabel,
  unit,
  onOpenTemplate,
  onOpenProject,
  onRenameProject,
  onDuplicateProject,
  onRestoreVersion,
  onDeleteProject,
  onOpenCustomRoom,
  onOpenScan,
  onOpenPhoto,
  onOpenCopilot,
  onOpenPlan,
  onOpenLibrary,
  onOpenPreferences,
  onBackHome,
}: DashboardViewProps) {
  const heroTemplate = ROOM_TEMPLATES[0];
  const [expandedVersionsId, setExpandedVersionsId] = useState<string | null>(null);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const commitRename = (projectId: string) => {
    const trimmed = editingName.trim();
    if (trimmed && onRenameProject) {
      onRenameProject(projectId, trimmed);
    }
    setEditingProjectId(null);
    setEditingName('');
  };

  if (mode === 'templates') {
    return (
      <main className="mx-auto max-w-[1440px] px-5 py-12 sm:px-8 lg:py-16">
        <div className="mb-10 flex flex-col gap-4 border-b border-[#E0DAD0] pb-8 dark:border-[#322F29] sm:flex-row sm:items-end sm:justify-between">
          <div>
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#5F5B53] transition-colors hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:text-[#F2EFE9] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Home
              </button>
            )}
            <p className="text-xs font-medium text-[#8A7152] dark:text-[#B59C7A]">Room Templates</p>
            <h1 className="mt-2 font-display text-4xl font-medium tracking-tight text-[#1C1B19] dark:text-[#F2EFE9] sm:text-5xl">
              Ready-made architectural rooms
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
              Every template opens directly in the interactive 3D studio with editable furniture, limewash plaster finishes, flooring, openings, and lighting.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCustomRoom}
            className="inline-flex items-center gap-2 rounded-sm border border-[#1C1B19] px-4 py-2.5 text-xs font-medium text-[#1C1B19] transition-colors hover:bg-[#1C1B19] hover:text-[#F6F4F0] dark:border-[#F2EFE9] dark:text-[#F2EFE9] dark:hover:bg-[#F2EFE9] dark:hover:text-[#131311] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Ruler className="h-3.5 w-3.5" />
            Custom dimensions
          </button>
        </div>

        <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {ROOM_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onOpenTemplate(tpl)}
              className="group flex flex-col text-left cursor-pointer"
            >
              <div className="aspect-[4/3] w-full overflow-hidden rounded-sm border border-[#E0DAD0] bg-[#EFECE6] dark:border-[#322F29] dark:bg-[#1B1A17]">
                <ResilientRoomImage
                  src={tpl.thumbnailUrl}
                  alt={tpl.name}
                  roomType={tpl.roomType}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
              </div>
              <div className="mt-3.5 flex items-baseline justify-between gap-2">
                <h2 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  {tpl.name}
                </h2>
                <span className="font-mono text-xs text-[#5F5B53] tabular-nums dark:text-[#A6A096]">
                  {formatArea(tpl.areaSqm, unit)}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                {tpl.subtitle}
              </p>
              <span className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#565A42] dark:text-[#B59C7A]">
                Open in 3D Studio
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </button>
          ))}
        </div>
      </main>
    );
  }

  if (mode === 'projects') {
    return (
      <main className="mx-auto max-w-[1440px] px-5 py-12 sm:px-8 lg:py-16">
        <div className="mb-10 flex flex-col gap-4 border-b border-[#E0DAD0] pb-8 dark:border-[#322F29] sm:flex-row sm:items-end sm:justify-between">
          <div>
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#5F5B53] transition-colors hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:text-[#F2EFE9] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Home
              </button>
            )}
            <p className="text-xs font-medium text-[#8A7152] dark:text-[#B59C7A]">
              My Projects · {storageLabel}
            </p>
            <h1 className="mt-2 font-display text-4xl font-medium tracking-tight text-[#1C1B19] dark:text-[#F2EFE9] sm:text-5xl">
              Saved studio spaces
            </h1>
            <p className="mt-2 text-sm text-[#5F5B53] dark:text-[#A6A096]">
              Designs are currently stored locally in this browser. Export JSON backups anytime from Preferences.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCustomRoom}
            className="inline-flex items-center gap-2 rounded-sm bg-[#1C1B19] px-4 py-2.5 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Create room
          </button>
        </div>

        {projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center border border-dashed border-[#D3CBC0] py-24 text-center dark:border-[#3A362E]">
            <FolderOpen className="h-8 w-8 text-[#8A7152]" />
            <h2 className="mt-4 font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
              No saved projects yet
            </h2>
            <p className="mt-2 max-w-md text-sm text-[#5F5B53] dark:text-[#A6A096]">
              Start from a furnished room template or enter your own room dimensions to begin designing in 3D.
            </p>
            <button
              type="button"
              onClick={() => onOpenTemplate(heroTemplate)}
              className="mt-6 rounded-sm bg-[#1C1B19] px-5 py-2.5 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
            >
              Open Living Room template
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((proj) => {
              const area = proj.scene.dimensions.width * proj.scene.dimensions.length;
              return (
                <article
                  key={proj.id}
                  className="group flex flex-col border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#1B1A17]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProject(proj)}
                    className="aspect-[16/10] w-full overflow-hidden bg-[#EFECE6] dark:bg-[#24221E] cursor-pointer"
                  >
                    <ResilientRoomImage
                      src={proj.thumbnailUrl}
                      alt={proj.name}
                      roomType={proj.roomType}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </button>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="text-xs text-[#5F5B53] dark:text-[#A6A096]">
                      <span className="capitalize">{proj.roomType}</span>
                      <span className="mx-2" aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatArea(area, unit)}</span>
                      <span className="mx-2" aria-hidden="true">·</span>
                      <span className="tabular-nums">{proj.scene.items.length} pieces</span>
                    </div>
                    {editingProjectId === proj.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          commitRename(proj.id);
                        }}
                        className="mt-2 flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          aria-label="New project name"
                          className="min-w-0 flex-1 rounded-sm border border-[#565A42] bg-[#F6F4F0] px-2 py-1 text-sm text-[#1C1B19] focus:outline-none dark:border-[#B59C7A] dark:bg-[#131311] dark:text-[#F2EFE9]"
                        />
                        <button
                          type="submit"
                          aria-label="Save project name"
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-[#1C1B19] text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProjectId(null);
                            setEditingName('');
                          }}
                          aria-label="Cancel rename"
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-[#D8D1C6] text-[#5F5B53] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#A6A096] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <h2 className="mt-2 font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                        {proj.name}
                      </h2>
                    )}
                    <div className="mt-auto flex items-center justify-between border-t border-[#EFECE6] pt-4 dark:border-[#2A2823]">
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] cursor-pointer"
                      >
                        Resume in studio
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <div className="flex items-center gap-0.5">
                        {proj.versions.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedVersionsId((curr) => (curr === proj.id ? null : proj.id))
                            }
                            aria-label={`Version history for ${proj.name}`}
                            title={`Versions (${proj.versions.length})`}
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-sm transition-colors cursor-pointer ${
                              expandedVersionsId === proj.id
                                ? 'bg-[#EFECE6] text-[#1C1B19] dark:bg-[#2A2823] dark:text-[#F2EFE9]'
                                : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#2A2823]'
                            }`}
                          >
                            <History className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {onRenameProject && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProjectId(proj.id);
                              setEditingName(proj.name);
                            }}
                            aria-label={`Rename project ${proj.name}`}
                            title="Rename project"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-[#5F5B53] transition-colors hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {onDuplicateProject && (
                          <button
                            type="button"
                            onClick={() => onDuplicateProject(proj.id)}
                            aria-label={`Duplicate project ${proj.name}`}
                            title="Duplicate project"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-[#5F5B53] transition-colors hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteProject(proj.id)}
                          aria-label={`Delete project ${proj.name}`}
                          title="Delete project"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-[#5F5B53] transition-colors hover:bg-[#EFECE6] hover:text-[#9A3A31] dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {expandedVersionsId === proj.id && (
                      <div className="mt-3 space-y-1.5 border-t border-[#EFECE6] pt-3 dark:border-[#2A2823]">
                        <p className="text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                          Saved revisions ({proj.versions.length})
                        </p>
                        {proj.versions.slice(0, 5).map((ver, idx) => (
                          <div
                            key={ver.id}
                            className="flex items-center justify-between gap-2 text-[11px] text-[#5F5B53] dark:text-[#A6A096]"
                          >
                            <span className="truncate">{ver.label}</span>
                            {onRestoreVersion && idx > 0 ? (
                              <button
                                type="button"
                                onClick={() => onRestoreVersion(proj.id, ver.id)}
                                className="inline-flex shrink-0 items-center gap-1 font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Restore
                              </button>
                            ) : (
                              <span className="shrink-0 text-[10px] text-[#8A7152] dark:text-[#B59C7A]">
                                Latest
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1440px] px-5 sm:px-8">
      {/* Editorial Hero Split */}
      <section className="grid grid-cols-1 items-stretch gap-8 py-10 lg:grid-cols-12 lg:gap-12 lg:py-16">
        <div className="flex flex-col justify-center lg:col-span-5">
          <p className="text-xs font-medium tracking-wide text-[#8A7152] dark:text-[#B59C7A]">
            Architectural Interior Studio
          </p>
          <h1 className="mt-3 font-display text-[clamp(2.6rem,4.4vw,4.1rem)] font-medium leading-[1.06] tracking-tight text-[#1C1B19] dark:text-[#F2EFE9]">
            Compose spaces you can walk through and refine
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
            Select a furnished architectural room or draft custom dimensions, tailor materials and lighting in real time, and direct edits with the integrated Gemini design assistant.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onOpenTemplate(heroTemplate)}
              className="inline-flex items-center gap-2 rounded-sm bg-[#1C1B19] px-6 py-3 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] whitespace-nowrap cursor-pointer"
            >
              Open 3D Living Room
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onOpenCustomRoom}
              className="inline-flex items-center gap-2 border-b border-[#1C1B19] py-2 text-xs font-medium text-[#1C1B19] transition-colors hover:border-[#8A7152] hover:text-[#8A7152] dark:border-[#F2EFE9] dark:text-[#F2EFE9] dark:hover:text-[#B59C7A] whitespace-nowrap cursor-pointer"
            >
              Build custom room
            </button>
            {onOpenPhoto && (
              <button
                type="button"
                onClick={onOpenPhoto}
                className="inline-flex items-center gap-2 border-b border-[#8A7152] py-2 text-xs font-medium text-[#8A7152] transition-colors hover:border-[#1C1B19] hover:text-[#1C1B19] dark:border-[#B59C7A] dark:text-[#B59C7A] whitespace-nowrap cursor-pointer"
              >
                Design from Photo
              </button>
            )}
            {onOpenCopilot && (
              <button
                type="button"
                onClick={onOpenCopilot}
                className="inline-flex items-center gap-2 border-b border-[#565A42] py-2 text-xs font-medium text-[#565A42] transition-colors hover:border-[#1C1B19] hover:text-[#1C1B19] dark:border-[#B59C7A] dark:text-[#B59C7A] whitespace-nowrap cursor-pointer"
              >
                AI Design Copilot
              </button>
            )}
          </div>
          <div className="mt-10 flex items-center gap-3 text-xs text-[#5F5B53] dark:text-[#A6A096]">
            <span>8 room templates</span>
            <span aria-hidden="true">·</span>
            <span>Real-time WebGL PBR</span>
            <span aria-hidden="true">·</span>
            <span>AI scene editing</span>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="aspect-[16/10] w-full overflow-hidden rounded-sm border border-[#E0DAD0] bg-[#EFECE6] lg:aspect-auto lg:h-full lg:min-h-[430px] dark:border-[#322F29] dark:bg-[#1B1A17]">
            <ResilientRoomImage
              src={heroTemplate.thumbnailUrl}
              alt="Sunlit architectural living room with travertine table and limewash plaster walls"
              roomType="living"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Four Entry Workflows */}
      <section className="border-t border-[#E0DAD0] py-12 dark:border-[#322F29]">
        <div className="grid grid-cols-1 divide-y divide-[#E0DAD0] border border-[#E0DAD0] bg-white dark:divide-[#322F29] dark:border-[#322F29] dark:bg-[#1B1A17] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          {[
            {
              num: '01',
              title: 'Ready-made rooms',
              desc: 'Eight furnished architectural templates ready to edit.',
              icon: Layers,
              action: () => onOpenTemplate(heroTemplate),
            },
            {
              num: '02',
              title: 'Custom dimensions',
              desc: 'Specify exact width, length, height, doors, and windows.',
              icon: Ruler,
              action: onOpenCustomRoom,
            },
            {
              num: '03',
              title: 'Scan existing room',
              desc: 'Check device capture capability or enter manual measurements.',
              icon: ScanLine,
              action: onOpenScan,
            },
            {
              num: '04',
              title: 'Plot-based planning',
              desc: 'Explore conceptual setbacks, built-up area, and room schedules.',
              icon: Compass,
              action: onOpenPlan,
            },
          ].map((entry) => {
            const Icon = entry.icon;
            return (
              <button
                key={entry.num}
                type="button"
                onClick={entry.action}
                className="group flex flex-col justify-between p-6 text-left transition-colors hover:bg-[#F9F7F3] dark:hover:bg-[#23211C] cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-[#8A7152] tabular-nums dark:text-[#B59C7A]">
                    {entry.num}.
                  </span>
                  <Icon className="h-4 w-4 text-[#5F5B53] dark:text-[#A6A096]" />
                </div>
                <div className="mt-6">
                  <h2 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                    {entry.title}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                    {entry.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Curated Templates Gallery */}
      <section className="py-12">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9] sm:text-4xl">
              Room templates
            </h2>
            <p className="mt-1.5 text-sm text-[#5F5B53] dark:text-[#A6A096]">
              Start from a proportioned, material-coordinated space.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenLibrary}
            className="text-xs font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Browse 3D asset library
          </button>
        </div>

        <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {ROOM_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onOpenTemplate(tpl)}
              className="group flex flex-col text-left cursor-pointer"
            >
              <div className="aspect-[4/3] w-full overflow-hidden rounded-sm border border-[#E0DAD0] bg-[#EFECE6] dark:border-[#322F29] dark:bg-[#1B1A17]">
                <ResilientRoomImage
                  src={tpl.thumbnailUrl}
                  alt={tpl.name}
                  roomType={tpl.roomType}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2">
                <h3 className="font-display text-xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  {tpl.name}
                </h3>
                <span className="font-mono text-xs text-[#5F5B53] tabular-nums dark:text-[#A6A096]">
                  {formatArea(tpl.areaSqm, unit)}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                {tpl.subtitle}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Designs / My Projects */}
      <section className="border-t border-[#E0DAD0] py-12 dark:border-[#322F29]">
        <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
              My projects
            </h2>
            <p className="mt-1 text-xs text-[#5F5B53] dark:text-[#A6A096]">
              Saved in {storageLabel.toLowerCase()} · Export JSON anytime in Preferences
            </p>
          </div>
        </div>

        {projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center border border-dashed border-[#D3CBC0] py-14 text-center dark:border-[#3A362E]">
            <p className="font-display text-2xl text-[#1C1B19] dark:text-[#F2EFE9]">Your studio desk is clear</p>
            <p className="mt-1 text-xs text-[#5F5B53] dark:text-[#A6A096]">
              Save any edited room to revisit versions here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {projects.slice(0, 3).map((proj) => (
              <button
                key={proj.id}
                type="button"
                onClick={() => onOpenProject(proj)}
                className="group flex flex-col overflow-hidden rounded-sm border border-[#E0DAD0] bg-white text-left transition-colors hover:border-[#8A7152] dark:border-[#322F29] dark:bg-[#1B1A17] dark:hover:border-[#B59C7A] cursor-pointer"
              >
                <div className="aspect-[16/9] w-full overflow-hidden bg-[#EFECE6] dark:bg-[#24221E]">
                  <ResilientRoomImage
                    src={proj.thumbnailUrl}
                    alt={proj.name}
                    roomType={proj.roomType}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="p-5">
                  <div className="text-xs text-[#5F5B53] dark:text-[#A6A096]">
                    <span className="capitalize">{proj.roomType}</span>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {formatArea(proj.scene.dimensions.width * proj.scene.dimensions.length, unit)}
                    </span>
                    <span className="mx-2" aria-hidden="true">·</span>
                    <span className="tabular-nums">{proj.versions.length} version{proj.versions.length === 1 ? '' : 's'}</span>
                  </div>
                  <h3 className="mt-1.5 font-display text-xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                    {proj.name}
                  </h3>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Quiet Studio Footer */}
      <footer className="flex flex-col items-start justify-between gap-4 border-t border-[#E0DAD0] py-8 text-xs text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096] sm:flex-row sm:items-center">
        <span>GRUHABUDDY Architectural Interior Studio</span>
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={onOpenScan}
            className="hover:text-[#1C1B19] dark:hover:text-[#F2EFE9] cursor-pointer"
          >
            Room Scan
          </button>
          <button
            type="button"
            onClick={onOpenPlan}
            className="hover:text-[#1C1B19] dark:hover:text-[#F2EFE9] cursor-pointer"
          >
            Plot Planner
          </button>
          <button
            type="button"
            onClick={onOpenPreferences}
            className="hover:text-[#1C1B19] dark:hover:text-[#F2EFE9] cursor-pointer"
          >
            Preferences
          </button>
        </div>
      </footer>
    </main>
  );
}
