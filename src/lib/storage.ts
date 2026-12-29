import { ROOM_TEMPLATES, cloneScene } from './templates';
import type {
  ProjectRecord,
  ProjectStatus,
  SceneDocument,
  UserPreferences,
  UserProfile,
} from '../types/scene';

const PROJECTS_KEY = 'gruhabuddy_projects_v1';
const PROFILE_KEY = 'gruhabuddy_profile_v1';
const PREFS_KEY = 'gruhabuddy_prefs_v1';

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'light',
  unit: 'metric',
  defaultRenderQuality: 'high',
  showDimensionsGrid: false,
  snapToGrid: false,
  autoSave: true,
  recentColors: [],
  favoriteColors: ['#ECE8E0', '#DED6C8', '#565A42', '#8A7152', '#3B3935'],
  studioUiMode: 'design',
};

/**
 * Abstract repository contracts designed so Firebase/Supabase or another persistent backend
 * can later replace local implementations without altering UI components.
 */
export interface ProfileRepository {
  readonly storageLabel: string;
  loadProfile(): UserProfile;
  saveProfile(patch: Partial<Omit<UserProfile, 'id' | 'createdAt'>>): UserProfile;
  resetProfile(): UserProfile;
}

export interface ProjectRepository {
  readonly storageLabel: string;
  listProjects(ownerId?: string): ProjectRecord[];
  saveProject(
    scene: SceneDocument,
    existingId?: string,
    versionLabel?: string,
    thumbnailUrl?: string,
    options?: { status?: ProjectStatus; ownerId?: string }
  ): ProjectRecord;
  duplicateProject(projectId: string): ProjectRecord | null;
  renameProject(projectId: string, newName: string): ProjectRecord | null;
  toggleFavorite(projectId: string): ProjectRecord | null;
  updateProjectStatus(projectId: string, status: ProjectStatus): ProjectRecord | null;
  markProjectOpened(projectId: string): ProjectRecord | null;
  restoreVersion(projectId: string, versionId: string): ProjectRecord | null;
  deleteProject(projectId: string): ProjectRecord[];
  exportProjectJson(projectId: string): string | null;
  exportAllJson(): string;
  importFromJson(jsonText: string): { importedCount: number; projects: ProjectRecord[] };
}

function createDefaultProfile(): UserProfile {
  const now = new Date().toISOString();
  return {
    id: 'local_user',
    name: 'Studio Architect',
    email: '',
    role: 'Interior Designer',
    location: '',
    bio: '',
    createdAt: now,
    updatedAt: now,
  };
}

function normalizeProjectRecord(raw: ProjectRecord): ProjectRecord {
  const status: ProjectStatus =
    raw.status === 'draft' || raw.status === 'completed' || raw.status === 'in_progress'
      ? raw.status
      : 'in_progress';
  return {
    ...raw,
    status,
    isFavorite: Boolean(raw.isFavorite),
    versions: Array.isArray(raw.versions) ? raw.versions : [],
    ownerId: raw.ownerId ?? 'local_user',
  };
}

export class LocalProfileRepository implements ProfileRepository {
  readonly storageLabel = 'Local browser storage';

  loadProfile(): UserProfile {
    try {
      const raw = window.localStorage.getItem(PROFILE_KEY);
      if (!raw) {
        const created = createDefaultProfile();
        window.localStorage.setItem(PROFILE_KEY, JSON.stringify(created));
        return created;
      }
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      const fallback = createDefaultProfile();
      return {
        id: typeof parsed.id === 'string' && parsed.id.trim() ? parsed.id : fallback.id,
        name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : fallback.name,
        email: typeof parsed.email === 'string' ? parsed.email.trim() : '',
        role: typeof parsed.role === 'string' ? parsed.role.trim() : fallback.role,
        location: typeof parsed.location === 'string' ? parsed.location.trim() : '',
        bio: typeof parsed.bio === 'string' ? parsed.bio.trim() : '',
        avatarDataUrl:
          typeof parsed.avatarDataUrl === 'string' && parsed.avatarDataUrl.startsWith('data:image/')
            ? parsed.avatarDataUrl
            : undefined,
        createdAt: typeof parsed.createdAt === 'string' && parsed.createdAt ? parsed.createdAt : fallback.createdAt,
        updatedAt: typeof parsed.updatedAt === 'string' && parsed.updatedAt ? parsed.updatedAt : fallback.updatedAt,
      };
    } catch {
      return createDefaultProfile();
    }
  }

  saveProfile(patch: Partial<Omit<UserProfile, 'id' | 'createdAt'>>): UserProfile {
    const current = this.loadProfile();
    const nextName =
      typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim().slice(0, 80) : current.name;
    const next: UserProfile = {
      ...current,
      name: nextName,
      email: patch.email !== undefined ? patch.email.trim().slice(0, 120) : current.email,
      role: patch.role !== undefined ? patch.role.trim().slice(0, 80) : current.role,
      location: patch.location !== undefined ? patch.location.trim().slice(0, 80) : current.location,
      bio: patch.bio !== undefined ? patch.bio.trim().slice(0, 320) : current.bio,
      avatarDataUrl:
        'avatarDataUrl' in patch
          ? patch.avatarDataUrl && patch.avatarDataUrl.startsWith('data:image/')
            ? patch.avatarDataUrl
            : undefined
          : current.avatarDataUrl,
      updatedAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors gracefully
    }
    return next;
  }

  resetProfile(): UserProfile {
    const next = createDefaultProfile();
    try {
      window.localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    return next;
  }
}

export const profileRepository = new LocalProfileRepository();

function createStarterProject(): ProjectRecord {
  const living = ROOM_TEMPLATES[0];
  const timestamp = '2026-12-27T18:30:00.000Z';
  const scene = cloneScene(living.scene);
  scene.id = 'proj_starter_living';
  scene.name = 'Courtyard Residence — Living';
  scene.updatedAt = timestamp;

  return {
    id: 'proj_starter_living',
    name: 'Courtyard Residence — Living',
    roomType: 'living',
    thumbnailUrl: living.thumbnailUrl,
    createdAt: timestamp,
    updatedAt: timestamp,
    status: 'in_progress',
    isFavorite: false,
    ownerId: 'local_user',
    scene,
    versions: [
      {
        id: 'ver_initial',
        label: 'Initial architectural layout',
        savedAt: timestamp,
        scene: cloneScene(scene),
      },
    ],
  };
}

export class LocalProjectRepository implements ProjectRepository {
  readonly storageLabel = 'Local browser storage';

  listProjects(ownerId?: string): ProjectRecord[] {
    try {
      const raw = window.localStorage.getItem(PROJECTS_KEY);
      if (!raw) {
        const starter = [createStarterProject()];
        window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(starter));
        return starter;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const normalized = parsed
        .filter((item): item is ProjectRecord => Boolean(item && typeof item === 'object' && item.id && item.scene))
        .map(normalizeProjectRecord);
      return ownerId ? normalized.filter((p) => (p.ownerId ?? 'local_user') === ownerId) : normalized;
    } catch {
      return [createStarterProject()];
    }
  }

  private persist(projects: ProjectRecord[]): void {
    try {
      window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
    } catch {
      // Ignore quota errors gracefully; caller still sees in-memory list
    }
  }

  saveProject(
    scene: SceneDocument,
    existingId?: string,
    versionLabel = 'Saved revision',
    thumbnailUrl?: string,
    options?: { status?: ProjectStatus; ownerId?: string }
  ): ProjectRecord {
    const projects = this.listProjects();
    const now = new Date().toISOString();
    const targetId = existingId || scene.id || `proj_${Date.now()}`;
    const existing = projects.find((p) => p.id === targetId);
    const matchedTemplate = ROOM_TEMPLATES.find((t) => t.roomType === scene.roomType);

    const savedScene = cloneScene(scene);
    savedScene.id = targetId;
    savedScene.updatedAt = now;

    const record: ProjectRecord = existing
      ? {
          ...existing,
          name: savedScene.name,
          roomType: savedScene.roomType,
          thumbnailUrl: thumbnailUrl ?? existing.thumbnailUrl ?? matchedTemplate?.thumbnailUrl,
          updatedAt: now,
          status: options?.status ?? existing.status ?? 'in_progress',
          isFavorite: Boolean(existing.isFavorite),
          ownerId: options?.ownerId ?? existing.ownerId ?? 'local_user',
          scene: savedScene,
          versions: [
            {
              id: `ver_${Date.now()}`,
              label: versionLabel,
              savedAt: now,
              scene: cloneScene(savedScene),
            },
            ...existing.versions,
          ].slice(0, 12),
        }
      : {
          id: targetId,
          name: savedScene.name,
          roomType: savedScene.roomType,
          thumbnailUrl: thumbnailUrl ?? matchedTemplate?.thumbnailUrl,
          createdAt: now,
          updatedAt: now,
          status: options?.status ?? 'draft',
          isFavorite: false,
          ownerId: options?.ownerId ?? 'local_user',
          scene: savedScene,
          versions: [
            {
              id: `ver_${Date.now()}`,
              label: versionLabel,
              savedAt: now,
              scene: cloneScene(savedScene),
            },
          ],
        };

    const nextList = [record, ...projects.filter((p) => p.id !== targetId)];
    this.persist(nextList);
    return record;
  }

  duplicateProject(projectId: string): ProjectRecord | null {
    const projects = this.listProjects();
    const target = projects.find((p) => p.id === projectId);
    if (!target) return null;
    const now = new Date().toISOString();
    const newId = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const clonedScene = cloneScene(target.scene);
    clonedScene.id = newId;
    clonedScene.name = `${target.name} (Copy)`;
    clonedScene.updatedAt = now;
    const copy: ProjectRecord = {
      id: newId,
      name: clonedScene.name,
      roomType: target.roomType,
      thumbnailUrl: target.thumbnailUrl,
      createdAt: now,
      updatedAt: now,
      status: target.status ?? 'draft',
      isFavorite: false,
      ownerId: target.ownerId ?? 'local_user',
      scene: clonedScene,
      versions: [
        {
          id: `ver_${Date.now()}`,
          label: `Duplicated from ${target.name}`,
          savedAt: now,
          scene: cloneScene(clonedScene),
        },
      ],
    };
    this.persist([copy, ...projects]);
    return copy;
  }

  renameProject(projectId: string, newName: string): ProjectRecord | null {
    const trimmed = newName.trim();
    if (!trimmed) return null;
    const projects = this.listProjects();
    const target = projects.find((p) => p.id === projectId);
    if (!target) return null;
    const now = new Date().toISOString();
    const updated: ProjectRecord = {
      ...target,
      name: trimmed.slice(0, 100),
      updatedAt: now,
      scene: { ...target.scene, name: trimmed.slice(0, 100), updatedAt: now },
    };
    this.persist([updated, ...projects.filter((p) => p.id !== projectId)]);
    return updated;
  }

  toggleFavorite(projectId: string): ProjectRecord | null {
    const projects = this.listProjects();
    const target = projects.find((p) => p.id === projectId);
    if (!target) return null;
    const updated: ProjectRecord = {
      ...target,
      isFavorite: !target.isFavorite,
    };
    this.persist(projects.map((p) => (p.id === projectId ? updated : p)));
    return updated;
  }

  updateProjectStatus(projectId: string, status: ProjectStatus): ProjectRecord | null {
    const projects = this.listProjects();
    const target = projects.find((p) => p.id === projectId);
    if (!target) return null;
    const now = new Date().toISOString();
    const updated: ProjectRecord = {
      ...target,
      status,
      updatedAt: now,
    };
    this.persist([updated, ...projects.filter((p) => p.id !== projectId)]);
    return updated;
  }

  markProjectOpened(projectId: string): ProjectRecord | null {
    const projects = this.listProjects();
    const target = projects.find((p) => p.id === projectId);
    if (!target) return null;
    const now = new Date().toISOString();
    const updated: ProjectRecord = {
      ...target,
      lastOpenedAt: now,
    };
    this.persist(projects.map((p) => (p.id === projectId ? updated : p)));
    return updated;
  }

  restoreVersion(projectId: string, versionId: string): ProjectRecord | null {
    const projects = this.listProjects();
    const target = projects.find((p) => p.id === projectId);
    if (!target) return null;
    const version = target.versions.find((v) => v.id === versionId);
    if (!version) return null;
    const now = new Date().toISOString();
    const restored = cloneScene(version.scene);
    restored.id = target.id;
    restored.updatedAt = now;
    const updated: ProjectRecord = {
      ...target,
      name: restored.name,
      roomType: restored.roomType,
      updatedAt: now,
      scene: restored,
      versions: [
        {
          id: `ver_${Date.now()}`,
          label: `Restored: ${version.label}`,
          savedAt: now,
          scene: cloneScene(restored),
        },
        ...target.versions,
      ].slice(0, 12),
    };
    this.persist([updated, ...projects.filter((p) => p.id !== projectId)]);
    return updated;
  }

  deleteProject(projectId: string): ProjectRecord[] {
    const nextList = this.listProjects().filter((p) => p.id !== projectId);
    this.persist(nextList);
    return nextList;
  }

  clearAllProjects(): ProjectRecord[] {
    this.persist([]);
    return [];
  }

  exportProjectJson(projectId: string): string | null {
    const target = this.listProjects().find((p) => p.id === projectId);
    if (!target) return null;
    return JSON.stringify(
      {
        app: 'GRUHABUDDY',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        projects: [target],
      },
      null,
      2
    );
  }

  exportAllJson(): string {
    return JSON.stringify(
      {
        app: 'GRUHABUDDY',
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        projects: this.listProjects(),
      },
      null,
      2
    );
  }

  importFromJson(jsonText: string): { importedCount: number; projects: ProjectRecord[] } {
    const parsed = JSON.parse(jsonText);
    const incoming: unknown[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.projects)
        ? parsed.projects
        : [];
    const validIncoming = incoming
      .filter(
        (item): item is ProjectRecord =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as ProjectRecord).id === 'string' &&
          typeof (item as ProjectRecord).name === 'string' &&
          Boolean((item as ProjectRecord).scene)
      )
      .map(normalizeProjectRecord);
    const current = this.listProjects();
    const map = new Map<string, ProjectRecord>();
    for (const p of current) map.set(p.id, p);
    for (const p of validIncoming) map.set(p.id, p);
    const merged = Array.from(map.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
    this.persist(merged);
    return { importedCount: validIncoming.length, projects: merged };
  }
}

export const projectRepository = new LocalProjectRepository();

export function loadPreferences(): UserPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      unit: parsed.unit === 'imperial' ? 'imperial' : 'metric',
      defaultRenderQuality:
        parsed.defaultRenderQuality === 'draft' || parsed.defaultRenderQuality === 'ultra'
          ? parsed.defaultRenderQuality
          : 'high',
      showDimensionsGrid:
        typeof parsed.showDimensionsGrid === 'boolean' ? parsed.showDimensionsGrid : false,
      snapToGrid: typeof parsed.snapToGrid === 'boolean' ? parsed.snapToGrid : false,
      autoSave: typeof parsed.autoSave === 'boolean' ? parsed.autoSave : true,
      recentColors: Array.isArray(parsed.recentColors)
        ? parsed.recentColors.filter((c): c is string => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)).slice(0, 12)
        : [],
      favoriteColors: Array.isArray(parsed.favoriteColors)
        ? parsed.favoriteColors.filter((c): c is string => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)).slice(0, 16)
        : [...(DEFAULT_PREFERENCES.favoriteColors ?? [])],
      studioUiMode:
        parsed.studioUiMode === 'simple' || parsed.studioUiMode === 'professional'
          ? parsed.studioUiMode
          : 'design',
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}
