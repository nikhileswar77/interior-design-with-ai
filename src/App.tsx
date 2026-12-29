/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { TopBar, type AppSection } from './components/TopBar';
import { LandingView } from './components/LandingView';
import { DashboardView } from './components/DashboardView';
import { AssetLibraryView } from './components/AssetLibraryView';
import { CustomRoomModal } from './components/CustomRoomModal';
import { ScanRoomView } from './components/ScanRoomView';
import { PhotoTo3DView } from './components/PhotoTo3DView';
import { MoodboardView } from './components/MoodboardView';
import { PlotPlannerView } from './components/PlotPlannerView';
import { PreferencesView } from './components/PreferencesView';
import { ProfileDashboardView } from './components/ProfileDashboardView';
import { CopilotView } from './components/CopilotView';
import { StudioView, type InspectorTab } from './components/StudioView';
import { applyMoodboardToScene } from './lib/moodboard';
import { syncActiveFloorIntoBuilding } from './lib/building';
import { ROOM_TEMPLATES, cloneScene } from './lib/templates';
import {
  alignItemToWall,
  applyCommand,
  applyCommands,
  clampItemToRoom,
  createCustomRoomScene,
  createHistory,
  duplicateSceneItem,
  findOpenPlacementSpot,
  pushHistory,
  redoHistory,
  undoHistory,
  validateDesignCommand,
  type AlignmentTarget,
  type HistoryState,
} from './lib/sceneLogic';
import {
  loadPreferences,
  profileRepository,
  projectRepository,
  savePreferences,
} from './lib/storage';
import type {
  AiDesignMessage,
  AssetCatalogItem,
  CameraViewpoint,
  DesignCommand,
  ItemMaterialOverride,
  MoodboardDocument,
  ProjectRecord,
  ProjectStatus,
  RoomTemplate,
  SceneDocument,
  SceneItem,
  StudioUiMode,
  UserPreferences,
  UserProfile,
  WallConfig,
  WallSide,
} from './types/scene';

const SECTION_HASHES: Record<AppSection, string> = {
  landing: '#/',
  dashboard: '#/dashboard',
  studio: '#/studio',
  copilot: '#/copilot',
  templates: '#/templates',
  library: '#/library',
  projects: '#/projects',
  profile: '#/profile',
  plan: '#/plan',
  scan: '#/scan',
  photo: '#/photo',
  moodboard: '#/moodboard',
  preferences: '#/preferences',
};

function parseSectionFromLocation(): AppSection {
  if (typeof window === 'undefined') return 'landing';
  const hash = window.location.hash.replace(/\/+$/, '').toLowerCase();
  if (hash === '#/dashboard') return 'dashboard';
  if (hash === '#/studio') return 'studio';
  if (hash === '#/copilot') return 'copilot';
  if (hash === '#/templates') return 'templates';
  if (hash === '#/library') return 'library';
  if (hash === '#/projects') return 'projects';
  if (hash === '#/profile') return 'profile';
  if (hash === '#/plan') return 'plan';
  if (hash === '#/scan') return 'scan';
  if (hash === '#/photo') return 'photo';
  if (hash === '#/moodboard') return 'moodboard';
  if (hash === '#/preferences') return 'preferences';
  if (hash === '#' || hash === '#/') return 'landing';

  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') return 'studio';
  if (params.get('view') === 'dashboard') return 'dashboard';
  return 'landing';
}

export default function App() {
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());
  const [profile, setProfile] = useState<UserProfile>(() => profileRepository.loadProfile());
  const [projects, setProjects] = useState<ProjectRecord[]>(() => projectRepository.listProjects());

  // Sync active section cleanly with URL hash & browser Back/Forward history
  const [section, setSection] = useState<AppSection>(() => parseSectionFromLocation());

  const navigate = useCallback((next: AppSection, replace = false) => {
    setSection(next);
    if (typeof window !== 'undefined') {
      const targetHash = SECTION_HASHES[next];
      if (window.location.hash !== targetHash) {
        const nextUrl = `${window.location.pathname}${window.location.search}${targetHash}`;
        if (replace) window.history.replaceState({ section: next }, '', nextUrl);
        else window.history.pushState({ section: next }, '', nextUrl);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  useEffect(() => {
    // Seed initial history entry without duplicating stack entries
    const initial = parseSectionFromLocation();
    const expectedHash = SECTION_HASHES[initial];
    if (window.location.hash !== expectedHash) {
      window.history.replaceState(
        { section: initial },
        '',
        `${window.location.pathname}${window.location.search}${expectedHash}`
      );
    }
    const onPopState = () => {
      setSection(parseSectionFromLocation());
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  const [activeProjectId, setActiveProjectId] = useState<string | undefined>(undefined);
  const [studioInitialTab, setStudioInitialTab] = useState<InspectorTab>('room');
  const [history, setHistory] = useState<HistoryState<SceneDocument>>(() =>
    createHistory(cloneScene(ROOM_TEMPLATES[0].scene))
  );
  const [originalSnapshot, setOriginalSnapshot] = useState<SceneDocument | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [sourcePhotoUrl, setSourcePhotoUrl] = useState<string | null>(null);
  const [activeMoodboard, setActiveMoodboard] = useState<MoodboardDocument | null>(null);

  const [aiMessages, setAiMessages] = useState<AiDesignMessage[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [pendingAiProposal, setPendingAiProposal] = useState<{
    scene: SceneDocument;
    message: string;
    summaries: string[];
    budgetNote?: string;
    count: number;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Sync Tailwind v4 class-based dark theme on documentElement
  useEffect(() => {
    document.documentElement.classList.toggle('dark', preferences.theme === 'dark');
    savePreferences(preferences);
  }, [preferences]);

  const currentScene = history.present;

  const commitScene = useCallback((next: SceneDocument) => {
    setHistory((prev) => pushHistory(prev, syncActiveFloorIntoBuilding(next)));
  }, []);

  const loadSceneIntoStudio = useCallback(
    (
      scene: SceneDocument,
      projectId?: string,
      openTab: InspectorTab = 'room',
      sourcePhoto?: string
    ) => {
      const cloned = cloneScene(scene);
      setActiveProjectId(projectId);
      setStudioInitialTab(openTab);
      setSourcePhotoUrl(sourcePhoto ?? null);
      setHistory(createHistory(cloned));
      setOriginalSnapshot(cloneScene(cloned));
      setSelectedItemId(null);
      setAiMessages([]);
      navigate('studio');
    },
    [navigate]
  );

  const handleOpenTemplate = useCallback(
    (tpl: RoomTemplate, openAiTab = false) => {
      loadSceneIntoStudio(tpl.scene, undefined, openAiTab ? 'ai' : 'room');
    },
    [loadSceneIntoStudio]
  );

  const handleOpenProject = useCallback(
    (proj: ProjectRecord) => {
      projectRepository.markProjectOpened(proj.id);
      setProjects(projectRepository.listProjects());
      loadSceneIntoStudio(proj.scene, proj.id, 'room');
    },
    [loadSceneIntoStudio]
  );

  const handleSaveProfile = useCallback(
    (patch: Partial<Omit<UserProfile, 'id' | 'createdAt'>>) => {
      const updated = profileRepository.saveProfile(patch);
      setProfile(updated);
    },
    []
  );

  const handleApplyCommand = useCallback(
    (cmd: DesignCommand) => {
      setHistory((prev) => pushHistory(prev, syncActiveFloorIntoBuilding(applyCommand(prev.present, cmd))));
    },
    []
  );

  const handleUpdateItemTransform = useCallback(
    (
      itemId: string,
      patch: { x: number; y: number; z: number; rotationY: number; scale: number }
    ) => {
      setHistory((prev) => {
        const nextItems = prev.present.items.map((item) => {
          if (item.id !== itemId) return item;
          return clampItemToRoom(
            {
              ...item,
              position: { x: patch.x, y: patch.y, z: patch.z },
              rotationY: patch.rotationY,
              scale: patch.scale,
            },
            prev.present.dimensions
          );
        });
        return pushHistory(prev, syncActiveFloorIntoBuilding({
          ...prev.present,
          updatedAt: new Date().toISOString(),
          items: nextItems,
        }));
      });
    },
    []
  );

  const handleUpdateItemVariant = useCallback(
    (itemId: string, variantId: string, color: string, secondaryColor?: string) => {
      setHistory((prev) => {
        const nextItems = prev.present.items.map((item) =>
          item.id === itemId && !item.locked
            ? { ...item, variantId, color, ...(secondaryColor !== undefined ? { secondaryColor } : {}) }
            : item
        );
        return pushHistory(prev, syncActiveFloorIntoBuilding({
          ...prev.present,
          updatedAt: new Date().toISOString(),
          items: nextItems,
        }));
      });
    },
    []
  );

  const handleUpdateItemMaterial = useCallback(
    (itemId: string, override: ItemMaterialOverride | undefined) => {
      setHistory((prev) => {
        const nextItems = prev.present.items.map((item) =>
          item.id === itemId && !item.locked ? { ...item, materialOverride: override } : item
        );
        return pushHistory(prev, syncActiveFloorIntoBuilding({
          ...prev.present,
          updatedAt: new Date().toISOString(),
          items: nextItems,
        }));
      });
    },
    []
  );

  const handleUpdateWallSurface = useCallback(
    (side: WallSide | 'all', patch: Partial<WallConfig>) => {
      setHistory((prev) => {
        const surfaces = prev.present.surfaces;
        const nextSurfaces =
          side === 'all'
            ? {
                ...surfaces,
                ...(patch.color ? { wallColor: patch.color } : {}),
                ...(patch.surfaceType ? { wallSurfaceType: patch.surfaceType } : {}),
                ...(patch.roughness !== undefined ? { wallRoughness: patch.roughness } : {}),
                walls: undefined,
              }
            : {
                ...surfaces,
                walls: {
                  ...(surfaces.walls ?? {}),
                  [side]: {
                    color: patch.color ?? surfaces.walls?.[side]?.color ?? surfaces.wallColor,
                    surfaceType:
                      patch.surfaceType ?? surfaces.walls?.[side]?.surfaceType ?? surfaces.wallSurfaceType,
                    roughness:
                      patch.roughness ?? surfaces.walls?.[side]?.roughness ?? surfaces.wallRoughness,
                  },
                },
              };
        return pushHistory(prev, syncActiveFloorIntoBuilding({
          ...prev.present,
          updatedAt: new Date().toISOString(),
          surfaces: nextSurfaces,
        }));
      });
    },
    []
  );

  const handleUpdateFloorSurface = useCallback(
    (patch: { colorTint?: string; roughness?: number }) => {
      setHistory((prev) =>
        pushHistory(prev, syncActiveFloorIntoBuilding({
          ...prev.present,
          updatedAt: new Date().toISOString(),
          surfaces: {
            ...prev.present.surfaces,
            ...(patch.colorTint ? { floorColorTint: patch.colorTint } : {}),
            ...(patch.roughness !== undefined ? { floorRoughness: patch.roughness } : {}),
          },
        }))
      );
    },
    []
  );

  const handleImportCustomModel = useCallback(
    (item: SceneItem) => {
      const clamped = clampItemToRoom(item, currentScene.dimensions);
      commitScene({
        ...currentScene,
        updatedAt: new Date().toISOString(),
        items: [...currentScene.items, clamped],
      });
      setSelectedItemId(clamped.id);
      showToast(`Imported "${clamped.name}" into room`);
    },
    [currentScene, commitScene, showToast]
  );

  const handleRecordRecentColor = useCallback((hex: string) => {
    const clean = hex.toUpperCase();
    setPreferences((prev) => {
      const list = prev.recentColors ?? [];
      const next = [clean, ...list.filter((c) => c.toUpperCase() !== clean)].slice(0, 12);
      return { ...prev, recentColors: next };
    });
  }, []);

  const handleToggleFavoriteColor = useCallback((hex: string) => {
    const clean = hex.toUpperCase();
    setPreferences((prev) => {
      const list = prev.favoriteColors ?? [];
      const exists = list.some((c) => c.toUpperCase() === clean);
      const next = exists
        ? list.filter((c) => c.toUpperCase() !== clean)
        : [clean, ...list].slice(0, 16);
      return { ...prev, favoriteColors: next };
    });
  }, []);

  const handleChangeUiMode = useCallback((mode: StudioUiMode) => {
    setPreferences((prev) => ({ ...prev, studioUiMode: mode }));
  }, []);

  const handleDuplicateItem = useCallback((itemId: string) => {
    setHistory((prev) => {
      const { scene: next, newId } = duplicateSceneItem(prev.present, itemId);
      if (newId) setSelectedItemId(newId);
      return pushHistory(prev, syncActiveFloorIntoBuilding(next));
    });
  }, []);

  const handleDeleteItem = useCallback((itemId: string) => {
    setSelectedItemId((curr) => (curr === itemId ? null : curr));
    setHistory((prev) => pushHistory(prev, syncActiveFloorIntoBuilding(applyCommand(prev.present, { type: 'remove_item', itemId }))));
  }, []);

  const handleUpdateItemProps = useCallback(
    (
      itemId: string,
      patch: Partial<
        Pick<SceneItem, 'locked' | 'hidden' | 'groupId' | 'customPriceUsd' | 'customPriceInr'>
      >
    ) => {
      setHistory((prev) =>
        pushHistory(prev, syncActiveFloorIntoBuilding({
          ...prev.present,
          updatedAt: new Date().toISOString(),
          items: prev.present.items.map((item) =>
            item.id === itemId ? { ...item, ...patch } : item
          ),
        }))
      );
    },
    []
  );

  const handleAlignItem = useCallback((itemId: string, target: AlignmentTarget) => {
    setHistory((prev) =>
      pushHistory(prev, syncActiveFloorIntoBuilding({
        ...prev.present,
        updatedAt: new Date().toISOString(),
        items: prev.present.items.map((item) =>
          item.id === itemId && !item.locked
            ? alignItemToWall(item, prev.present.dimensions, target)
            : item
        ),
      }))
    );
  }, []);

  const handleBatchUpdateItems = useCallback(
    (
      itemIds: string[],
      action: 'group' | 'ungroup' | 'lock' | 'unlock' | 'hide' | 'show' | 'delete'
    ) => {
      if (itemIds.length === 0) return;
      const idSet = new Set(itemIds);
      const nextGroupId = `grp_${Date.now().toString(36)}`;
      setHistory((prev) => {
        let nextItems: SceneItem[];
        if (action === 'delete') {
          nextItems = prev.present.items.filter((i) => !idSet.has(i.id) || i.locked);
        } else {
          nextItems = prev.present.items.map((item) => {
            if (!idSet.has(item.id)) return item;
            if (action === 'group') return { ...item, groupId: nextGroupId };
            if (action === 'ungroup') return { ...item, groupId: undefined };
            if (action === 'lock') return { ...item, locked: true };
            if (action === 'unlock') return { ...item, locked: false };
            if (action === 'hide') return { ...item, hidden: true };
            return { ...item, hidden: false };
          });
        }
        return pushHistory(prev, syncActiveFloorIntoBuilding({
          ...prev.present,
          updatedAt: new Date().toISOString(),
          items: nextItems,
        }));
      });
      if (action === 'group') showToast(`Grouped ${itemIds.length} objects`);
      else if (action === 'ungroup') showToast('Ungrouped selected objects');
      else if (action === 'delete') setSelectedItemId(null);
    },
    [showToast]
  );

  const handleSaveViewpoint = useCallback(
    (vp: CameraViewpoint) => {
      setHistory((prev) =>
        pushHistory(prev, {
          ...prev.present,
          updatedAt: new Date().toISOString(),
          viewpoints: [...(prev.present.viewpoints ?? []), vp].slice(-8),
        })
      );
      showToast(`Saved viewpoint "${vp.name}"`);
    },
    [showToast]
  );

  const handleDeleteViewpoint = useCallback((vpId: string) => {
    setHistory((prev) =>
      pushHistory(prev, {
        ...prev.present,
        updatedAt: new Date().toISOString(),
        viewpoints: (prev.present.viewpoints ?? []).filter((v) => v.id !== vpId),
      })
    );
  }, []);

  const handleRestoreHistoryIndex = useCallback((pastIndex: number) => {
    setHistory((prev) => {
      if (pastIndex < 0 || pastIndex >= prev.past.length) return prev;
      const target = prev.past[pastIndex];
      const nextPast = prev.past.slice(0, pastIndex);
      const nextFuture = [...prev.past.slice(pastIndex + 1), prev.present, ...prev.future];
      return { past: nextPast, present: target, future: nextFuture };
    });
    showToast('Restored earlier editing state');
  }, [showToast]);

  const handleAddAssetById = useCallback(
    (assetId: string, variantId?: string) => {
      const spot = findOpenPlacementSpot(currentScene, assetId);
      const next = applyCommand(currentScene, {
        type: 'add_item',
        assetId,
        x: spot.x,
        z: spot.z,
        variantId,
      });
      commitScene(next);
      const added = next.items[next.items.length - 1];
      if (added) {
        setSelectedItemId(added.id);
        showToast(`Placed ${added.name} in room`);
      }
    },
    [currentScene, commitScene, showToast]
  );

  const handlePlaceLibraryAsset = useCallback(
    (asset: AssetCatalogItem, variantId: string) => {
      if (asset.floorMaterialId) {
        handleApplyCommand({ type: 'set_floor_material', material: asset.floorMaterialId });
        navigate('studio');
        showToast(`Applied ${asset.name} flooring`);
        return;
      }
      if (asset.wallFinishId) {
        const v = asset.variants[0];
        handleApplyCommand({
          type: 'set_wall_color',
          color: v.color,
          finish: asset.wallFinishId,
        });
        navigate('studio');
        showToast(`Applied ${asset.name} wall finish`);
        return;
      }
      if (asset.modelId) {
        handleAddAssetById(asset.id, variantId);
        navigate('studio');
      }
    },
    [handleApplyCommand, handleAddAssetById, navigate, showToast]
  );

  const handleSaveProject = useCallback(
    (thumbnailDataUrl?: string) => {
      const saved = projectRepository.saveProject(
        currentScene,
        activeProjectId,
        `Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        thumbnailDataUrl
      );
      setActiveProjectId(saved.id);
      setProjects(projectRepository.listProjects());
      showToast(`Saved "${saved.name}" in local browser storage`);
    },
    [currentScene, activeProjectId, showToast]
  );

  const handleRenameProject = useCallback(
    (projectId: string, newName: string) => {
      const updated = projectRepository.renameProject(projectId, newName);
      if (updated) {
        setProjects(projectRepository.listProjects());
        if (activeProjectId === projectId) {
          setHistory((prev) => ({
            ...prev,
            present: { ...prev.present, name: updated.name },
          }));
        }
        showToast(`Renamed project to "${updated.name}"`);
      }
    },
    [activeProjectId, showToast]
  );

  const handleDuplicateProject = useCallback(
    (projectId: string) => {
      const copy = projectRepository.duplicateProject(projectId);
      if (copy) {
        setProjects(projectRepository.listProjects());
        showToast(`Duplicated "${copy.name}"`);
      }
    },
    [showToast]
  );

  const handleRestoreVersion = useCallback(
    (projectId: string, versionId: string) => {
      const restored = projectRepository.restoreVersion(projectId, versionId);
      if (restored) {
        setProjects(projectRepository.listProjects());
        if (activeProjectId === projectId) {
          setHistory(createHistory(cloneScene(restored.scene)));
        }
        showToast(`Restored revision for "${restored.name}"`);
      }
    },
    [activeProjectId, showToast]
  );

  const handleToggleFavoriteProject = useCallback(
    (projectId: string) => {
      const updated = projectRepository.toggleFavorite(projectId);
      if (updated) {
        setProjects(projectRepository.listProjects());
        showToast(
          updated.isFavorite
            ? `Added "${updated.name}" to favourites`
            : `Removed "${updated.name}" from favourites`
        );
      }
    },
    [showToast]
  );

  const handleUpdateProjectStatus = useCallback(
    (projectId: string, status: ProjectStatus) => {
      const updated = projectRepository.updateProjectStatus(projectId, status);
      if (updated) {
        setProjects(projectRepository.listProjects());
        const label =
          status === 'completed' ? 'Completed' : status === 'draft' ? 'Draft' : 'In Progress';
        showToast(`Marked "${updated.name}" as ${label}`);
      }
    },
    [showToast]
  );

  const handleExportProject = useCallback(
    (projectId: string) => {
      const json = projectRepository.exportProjectJson(projectId);
      if (!json) return;
      const target = projects.find((p) => p.id === projectId);
      const safeName = (target?.name ?? 'project')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'project';
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gruhabuddy-${safeName}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported "${target?.name ?? 'project'}" JSON`);
    },
    [projects, showToast]
  );

  const handleDeleteProject = useCallback(
    (projectId: string) => {
      setProjects(projectRepository.deleteProject(projectId));
      if (activeProjectId === projectId) setActiveProjectId(undefined);
      showToast('Project removed from local storage');
    },
    [activeProjectId, showToast]
  );

  // Automatic debounced save for active saved projects when enabled
  useEffect(() => {
    if (!preferences.autoSave || !activeProjectId || section !== 'studio') return;
    if (history.past.length === 0) return;
    const t = window.setTimeout(() => {
      projectRepository.saveProject(currentScene, activeProjectId, 'Auto-saved revision');
      setProjects(projectRepository.listProjects());
    }, 1800);
    return () => window.clearTimeout(t);
  }, [currentScene, activeProjectId, preferences.autoSave, section, history.past.length]);

  const handleUndo = useCallback(() => {
    setHistory((prev) => undoHistory(prev));
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => redoHistory(prev));
  }, []);

  // Global Undo/Redo keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (section !== 'studio') return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [section, handleUndo, handleRedo]);

  const handleSendAiPrompt = useCallback(
    async (prompt: string) => {
      if (aiBusy) return;
      const historyPayload = aiMessages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-8)
        .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

      const userMsg: AiDesignMessage = {
        id: `msg_${Date.now()}_u`,
        role: 'user',
        content: prompt,
        timestamp: new Date().toISOString(),
      };
      setAiMessages((prev) => [...prev, userMsg]);
      setAiBusy(true);

      try {
        const res = await fetch('/api/ai-design', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, scene: currentScene, history: historyPayload }),
        });
        const data = (await res.json()) as {
          error?: string;
          message?: string;
          budgetNote?: string;
          commands?: unknown[];
        };

        if (!res.ok) {
          setAiMessages((prev) => [
            ...prev,
            {
              id: `msg_${Date.now()}_e`,
              role: 'error',
              content: data.error ?? 'Unable to prepare AI design changes.',
              timestamp: new Date().toISOString(),
            },
          ]);
          return;
        }

        const validatedCommands: DesignCommand[] = [];
        if (Array.isArray(data.commands)) {
          for (const raw of data.commands) {
            const v = validateDesignCommand(raw);
            if (v) validatedCommands.push(v);
          }
        }

        let summaries: string[] = [];
        if (validatedCommands.length > 0) {
          const result = applyCommands(currentScene, validatedCommands);
          summaries = result.summaries;
          setPendingAiProposal({
            scene: result.scene,
            message: data.message ?? 'Proposed updates ready to review.',
            summaries,
            budgetNote: data.budgetNote,
            count: validatedCommands.length,
          });
          showToast('Previewing AI Copilot changes — click Apply to confirm');
        }

        const assistantContent =
          validatedCommands.length > 0
            ? `${data.message ?? 'Proposed updates ready to review.'} (Previewing — click Apply changes to update your room.)`
            : data.message ?? 'No valid 3D scene edits were generated for that instruction.';

        setAiMessages((prev) => [
          ...prev,
          {
            id: `msg_${Date.now()}_a`,
            role: 'assistant',
            content: assistantContent,
            commandsApplied: 0,
            commandSummaries: summaries,
            budgetNote: data.budgetNote,
            timestamp: new Date().toISOString(),
          },
        ]);
      } catch {
        setAiMessages((prev) => [
          ...prev,
          {
            id: `msg_${Date.now()}_e`,
            role: 'error',
            content: 'Network error while reaching the AI Interior Design Copilot.',
            timestamp: new Date().toISOString(),
          },
        ]);
      } finally {
        setAiBusy(false);
      }
    },
    [aiBusy, aiMessages, currentScene, showToast]
  );

  const handleRestoreOriginal = useCallback(() => {
    if (!originalSnapshot) return;
    commitScene(cloneScene(originalSnapshot));
    showToast('Restored original room state');
  }, [originalSnapshot, commitScene, showToast]);

  const handleCreateLivingFromPlan = useCallback(
    (areaSqm: number) => {
      const side = Math.max(4.5, Math.min(10, Math.sqrt(areaSqm * 1.25)));
      const length = Math.max(4.0, Math.min(9.5, areaSqm / side));
      const scene = createCustomRoomScene({
        name: 'Planned Living Pavilion',
        roomType: 'living',
        width: Number(side.toFixed(1)),
        length: Number(length.toFixed(1)),
        height: 3.1,
        windowCount: 2,
        doorCount: 1,
        wallFinish: 'limewash_ivory',
        floorMaterial: 'european_oak',
      });
      loadSceneIntoStudio(scene, undefined);
      showToast('Created living pavilion from plot plan');
    },
    [loadSceneIntoStudio, showToast]
  );

  const handleExportJson = useCallback(() => {
    const json = projectRepository.exportAllJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gruhabuddy-projects-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported project backup JSON');
  }, [showToast]);

  const handleImportJson = useCallback((text: string) => {
    const res = projectRepository.importFromJson(text);
    setProjects(res.projects);
    return { importedCount: res.importedCount };
  }, []);

  const handleClearProjects = useCallback(() => {
    setProjects(projectRepository.clearAllProjects());
    setActiveProjectId(undefined);
  }, []);

  if (section === 'landing') {
    return (
      <LandingView
        onStartDesigning={() => navigate('dashboard')}
        onExploreDesigns={() => navigate('templates')}
        onOpenLibrary={() => navigate('library')}
        onOpenTemplate={handleOpenTemplate}
        onOpenScan={() => navigate('scan')}
        onOpenPlan={() => navigate('plan')}
        onOpenPreferences={() => navigate('preferences')}
        onOpenProfile={() => navigate('profile')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F4F0] text-[#1C1B19] dark:bg-[#131311] dark:text-[#F2EFE9]">
      <TopBar
        activeSection={section}
        profileName={profile.name}
        profileAvatarUrl={profile.avatarDataUrl}
        onNavigate={navigate}
        onNewProject={() => setCustomModalOpen(true)}
      />

      {(section === 'dashboard' || section === 'templates') && (
        <DashboardView
          mode={section}
          projects={projects}
          storageLabel={projectRepository.storageLabel}
          unit={preferences.unit}
          onOpenTemplate={handleOpenTemplate}
          onOpenProject={handleOpenProject}
          onRenameProject={handleRenameProject}
          onDuplicateProject={handleDuplicateProject}
          onRestoreVersion={handleRestoreVersion}
          onDeleteProject={handleDeleteProject}
          onOpenCustomRoom={() => setCustomModalOpen(true)}
          onOpenScan={() => navigate('scan')}
          onOpenPhoto={() => navigate('photo')}
          onOpenCopilot={() => navigate('copilot')}
          onOpenPlan={() => navigate('plan')}
          onOpenLibrary={() => navigate('library')}
          onOpenPreferences={() => navigate('preferences')}
          onBackHome={() => navigate('landing')}
        />
      )}

      {(section === 'profile' || section === 'projects') && (
        <ProfileDashboardView
          initialTab={section === 'projects' ? 'projects' : 'overview'}
          profile={profile}
          projects={projects}
          preferences={preferences}
          storageLabel={projectRepository.storageLabel}
          onSaveProfile={handleSaveProfile}
          onUpdatePreferences={setPreferences}
          onOpenProjectInStudio={handleOpenProject}
          onRenameProject={handleRenameProject}
          onDuplicateProject={handleDuplicateProject}
          onToggleFavorite={handleToggleFavoriteProject}
          onUpdateProjectStatus={handleUpdateProjectStatus}
          onRestoreVersion={handleRestoreVersion}
          onDeleteProject={handleDeleteProject}
          onExportProject={handleExportProject}
          onExportAllJson={handleExportJson}
          onImportJson={handleImportJson}
          onClearAllProjects={handleClearProjects}
          onCreateFirstDesign={() => setCustomModalOpen(true)}
          onExploreTemplates={() => navigate('templates')}
          onBackToWorkspace={() => navigate('dashboard')}
        />
      )}

      {section === 'library' && (
        <AssetLibraryView unit={preferences.unit} onPlaceAsset={handlePlaceLibraryAsset} />
      )}

      {section === 'copilot' && (
        <CopilotView
          unit={preferences.unit}
          darkTheme={preferences.theme === 'dark'}
          onOpenInStudio={(scene) => {
            loadSceneIntoStudio(scene, undefined, 'ai');
            showToast('Opened AI Copilot 3D room in studio');
          }}
          onSaveProject={(scene, thumb) => {
            const saved = projectRepository.saveProject(
              scene,
              undefined,
              'AI Copilot design',
              thumb
            );
            setProjects(projectRepository.listProjects());
            showToast(`Saved "${saved.name}" in local browser storage`);
          }}
        />
      )}

      {section === 'photo' && (
        <PhotoTo3DView
          unit={preferences.unit}
          darkTheme={preferences.theme === 'dark'}
          onOpenInStudio={(scene, sourcePhoto) => {
            loadSceneIntoStudio(scene, undefined, 'room', sourcePhoto);
            showToast('Opened editable Photo-to-3D room in studio');
          }}
          onSaveProject={(scene, thumb) => {
            const saved = projectRepository.saveProject(
              scene,
              undefined,
              'Photo-to-3D design',
              thumb
            );
            setProjects(projectRepository.listProjects());
            showToast(`Saved "${saved.name}" in local browser storage`);
          }}
          onOpenScan={() => navigate('scan')}
        />
      )}

      {section === 'moodboard' && (
        <MoodboardView
          activeRoomType={currentScene.roomType}
          activeRoomName={currentScene.name}
          currentMoodboard={activeMoodboard}
          onSaveMoodboard={(mb) => {
            setActiveMoodboard(mb);
            showToast(`Moodboard "${mb.title}" ready`);
          }}
          onApplyToRoom={(mb, placeAssets) => {
            setActiveMoodboard(mb);
            const updated = applyMoodboardToScene(currentScene, mb, { placeAssets });
            commitScene(updated);
            navigate('studio');
            showToast(`Applied "${mb.title}" to editable 3D room`);
          }}
        />
      )}

      {section === 'scan' && (
        <ScanRoomView
          onGenerateFromMeasurements={(scene) => {
            loadSceneIntoStudio(scene, undefined);
            showToast('Generated editable room from your measurements');
          }}
          onOpenPhoto={() => navigate('photo')}
        />
      )}

      {section === 'plan' && (
        <PlotPlannerView
          unit={preferences.unit}
          onCreateLivingFromPlan={handleCreateLivingFromPlan}
        />
      )}

      {section === 'preferences' && (
        <PreferencesView
          preferences={preferences}
          storageLabel={projectRepository.storageLabel}
          projectCount={projects.length}
          onChange={setPreferences}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
          onClearProjects={handleClearProjects}
        />
      )}

      {section === 'studio' && (
        <StudioView
          scene={pendingAiProposal?.scene ?? currentScene}
          canUndo={history.past.length > 0}
          canRedo={history.future.length > 0}
          historyCount={history.past.length}
          historyItems={history.past.map((s, idx) => ({
            index: idx,
            label: `${s.items.length} items · ${s.surfaces.floorMaterial.replace(/_/g, ' ')}`,
          }))}
          unit={preferences.unit}
          darkTheme={preferences.theme === 'dark'}
          showGrid={preferences.showDimensionsGrid}
          snapToGrid={preferences.snapToGrid}
          defaultRenderQuality={preferences.defaultRenderQuality}
          selectedItemId={selectedItemId}
          aiMessages={aiMessages}
          aiBusy={aiBusy}
          pendingAiProposal={pendingAiProposal}
          hasOriginalSnapshot={Boolean(originalSnapshot)}
          initialTab={studioInitialTab}
          onSelectItem={setSelectedItemId}
          onToggleGrid={() =>
            setPreferences((p) => ({ ...p, showDimensionsGrid: !p.showDimensionsGrid }))
          }
          onToggleSnap={() =>
            setPreferences((p) => ({ ...p, snapToGrid: !p.snapToGrid }))
          }
          onUndo={handleUndo}
          onRedo={handleRedo}
          onRestoreHistoryIndex={handleRestoreHistoryIndex}
          onSave={handleSaveProject}
          onRenameScene={(name) =>
            setHistory((prev) => ({
              ...prev,
              present: { ...prev.present, name },
            }))
          }
          onApplyCommand={handleApplyCommand}
          onUpdateItemTransform={handleUpdateItemTransform}
          onUpdateItemVariant={handleUpdateItemVariant}
          onUpdateItemProps={handleUpdateItemProps}
          onAlignItem={handleAlignItem}
          onBatchUpdateItems={handleBatchUpdateItems}
          onSaveViewpoint={handleSaveViewpoint}
          onDeleteViewpoint={handleDeleteViewpoint}
          onDuplicateItem={handleDuplicateItem}
          onDeleteItem={handleDeleteItem}
          onAddAsset={handleAddAssetById}
          onSendAiPrompt={handleSendAiPrompt}
          onApplyAiProposal={() => {
            if (!pendingAiProposal) return;
            commitScene(pendingAiProposal.scene);
            setPendingAiProposal(null);
            showToast('Applied AI redesign to room');
          }}
          onCancelAiProposal={() => {
            setPendingAiProposal(null);
            showToast('Cancelled AI preview — kept original room');
          }}
          onRestoreOriginal={handleRestoreOriginal}
          uiMode={preferences.studioUiMode ?? 'design'}
          recentColors={preferences.recentColors ?? []}
          favoriteColors={preferences.favoriteColors ?? []}
          onChangeUiMode={handleChangeUiMode}
          onRecordRecentColor={handleRecordRecentColor}
          onToggleFavoriteColor={handleToggleFavoriteColor}
          onUpdateItemMaterial={handleUpdateItemMaterial}
          onUpdateWallSurface={handleUpdateWallSurface}
          onUpdateFloorSurface={handleUpdateFloorSurface}
          onImportCustomModel={handleImportCustomModel}
          onReplaceScene={commitScene}
          onOpenTwoStoreyDemo={() => {
            const demo = ROOM_TEMPLATES.find((t) => t.id === 'two_storey_residence');
            if (demo) {
              loadSceneIntoStudio(demo.scene, undefined, 'build');
              showToast('Opened Two-Storey Architectural Residence');
            }
          }}
          onOpenCopilot={() => navigate('copilot')}
          sourcePhotoUrl={sourcePhotoUrl}
          activeMoodboard={activeMoodboard}
        />
      )}

      <CustomRoomModal
        open={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        onCreate={(scene) => {
          loadSceneIntoStudio(scene, undefined);
          showToast(`Created "${scene.name}"`);
        }}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-sm border border-[#322F29] bg-[#1C1B19] px-4 py-2.5 text-xs font-medium text-[#F6F4F0] shadow-md dark:border-[#E0DAD0] dark:bg-[#F2EFE9] dark:text-[#131311]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
