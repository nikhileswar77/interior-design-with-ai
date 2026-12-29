import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Clock,
  Copy,
  Download,
  Eye,
  FolderKanban,
  Grid2x2,
  Heart,
  LayoutDashboard,
  List,
  MoreHorizontal,
  Moon,
  Pencil,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatArea } from '../lib/sceneLogic';
import type {
  MeasurementUnit,
  ProjectRecord,
  ProjectStatus,
  RoomCategory,
  UserPreferences,
  UserProfile,
} from '../types/scene';
import { ProjectPreviewModal } from './ProjectPreviewModal';
import { ResilientRoomImage } from './RoomPlanSvg';

export type ProfileDashboardTab =
  | 'overview'
  | 'projects'
  | 'favourites'
  | 'recent'
  | 'settings';

type SortOption = 'recent' | 'oldest' | 'alpha';
type ViewMode = 'grid' | 'list';

interface ProfileDashboardViewProps {
  initialTab?: ProfileDashboardTab;
  profile: UserProfile;
  projects: ProjectRecord[];
  preferences: UserPreferences;
  storageLabel: string;
  onSaveProfile: (patch: Partial<Omit<UserProfile, 'id' | 'createdAt'>>) => void;
  onUpdatePreferences: (next: UserPreferences) => void;
  onOpenProjectInStudio: (project: ProjectRecord) => void;
  onRenameProject: (projectId: string, newName: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onToggleFavorite: (projectId: string) => void;
  onUpdateProjectStatus: (projectId: string, status: ProjectStatus) => void;
  onRestoreVersion: (projectId: string, versionId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onExportProject: (projectId: string) => void;
  onExportAllJson: () => void;
  onImportJson: (text: string) => { importedCount: number };
  onClearAllProjects: () => void;
  onCreateFirstDesign: () => void;
  onExploreTemplates: () => void;
  onBackToWorkspace: () => void;
}

const ROOM_LABELS: Record<string, string> = {
  living: 'Living Room',
  bedroom: 'Bedroom',
  kitchen: 'Kitchen',
  dining: 'Dining Room',
  bathroom: 'Bathroom',
  office: 'Office',
  study: 'Study',
  studio: 'Studio',
};

const CATEGORY_OPTIONS: { id: RoomCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All Categories' },
  { id: 'living', label: 'Living Room' },
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'dining', label: 'Dining' },
  { id: 'bathroom', label: 'Bathroom' },
  { id: 'office', label: 'Office' },
  { id: 'study', label: 'Study' },
  { id: 'studio', label: 'Studio' },
];

const STATUS_META: Record<ProjectStatus, { label: string; className: string }> = {
  draft: { label: 'Draft', className: 'text-[#6E695F] dark:text-[#969086]' },
  in_progress: { label: 'In Progress', className: 'text-[#8A7152] dark:text-[#B59C7A]' },
  completed: { label: 'Completed', className: 'text-[#565A42] dark:text-[#989F79]' },
};

const NAV_TABS: { id: ProfileDashboardTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'projects', label: 'My Projects', icon: FolderKanban },
  { id: 'favourites', label: 'Favourites', icon: Heart },
  { id: 'recent', label: 'Recently Viewed', icon: Clock },
  { id: 'settings', label: 'Account Settings', icon: Settings },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatRelativeDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return formatShortDate(iso);
}

/** Minimalist architectural interior elevation illustration for empty states (adapts cleanly to light/dark theme). */
function EmptyStudioIllustration() {
  return (
    <svg
      viewBox="0 0 360 220"
      fill="none"
      aria-hidden="true"
      className="h-44 w-auto text-[#8A7152] dark:text-[#B59C7A]"
    >
      {/* Room perspective frame */}
      <rect
        x="24"
        y="20"
        width="312"
        height="176"
        stroke="currentColor"
        strokeOpacity="0.28"
        strokeWidth="1"
      />
      <path
        d="M24 20 L84 56 H276 L336 20 M24 196 L84 152 H276 L336 196"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="1"
      />
      <rect
        x="84"
        y="56"
        width="192"
        height="96"
        stroke="currentColor"
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />
      {/* Tall architectural window */}
      <rect
        x="104"
        y="70"
        width="56"
        height="66"
        stroke="currentColor"
        strokeOpacity="0.65"
        strokeWidth="1.1"
      />
      <path
        d="M132 70 V136 M104 103 H160"
        stroke="currentColor"
        strokeOpacity="0.35"
        strokeWidth="0.9"
      />
      {/* Arched niche */}
      <path
        d="M210 136 V92 A22 22 0 0 1 254 92 V136"
        stroke="currentColor"
        strokeOpacity="0.55"
        strokeWidth="1.1"
      />
      <path
        d="M216 112 H248 M216 124 H248"
        stroke="currentColor"
        strokeOpacity="0.3"
        strokeWidth="0.8"
      />
      {/* Minimalist pendant lamp */}
      <path d="M180 20 V68" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1" />
      <path
        d="M166 72 H194 L188 66 H172 Z"
        stroke="currentColor"
        strokeOpacity="0.7"
        strokeWidth="1.1"
      />
      {/* Low sculptural sofa */}
      <rect
        x="114"
        y="128"
        width="92"
        height="22"
        rx="2"
        stroke="currentColor"
        strokeOpacity="0.8"
        strokeWidth="1.2"
        className="fill-[#F6F4F0] dark:fill-[#131311]"
      />
      <path
        d="M114 139 H206 M124 128 V139 M196 128 V139"
        stroke="currentColor"
        strokeOpacity="0.5"
        strokeWidth="1"
      />
      {/* Coffee table */}
      <rect
        x="136"
        y="162"
        width="72"
        height="14"
        rx="1"
        stroke="currentColor"
        strokeOpacity="0.75"
        strokeWidth="1.1"
        className="fill-[#F6F4F0] dark:fill-[#131311]"
      />
      <path
        d="M144 176 V184 M200 176 V184"
        stroke="currentColor"
        strokeOpacity="0.6"
        strokeWidth="1.1"
      />
      {/* Floor perspective grid ticks */}
      <path
        d="M52 174 H308"
        stroke="currentColor"
        strokeOpacity="0.14"
        strokeWidth="0.8"
        strokeDasharray="3 4"
      />
    </svg>
  );
}

/** Resize an uploaded image file safely in-browser to a compact JPEG data URL. */
function resizeAvatarImage(file: File, maxSize = 280): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file could not be decoded as an image.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        const size = Math.min(maxSize, minSide);
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas compression unavailable in this browser.'));
          return;
        }
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ProfileDashboardView({
  initialTab = 'overview',
  profile,
  projects,
  preferences,
  storageLabel,
  onSaveProfile,
  onUpdatePreferences,
  onOpenProjectInStudio,
  onRenameProject,
  onDuplicateProject,
  onToggleFavorite,
  onUpdateProjectStatus,
  onRestoreVersion,
  onDeleteProject,
  onExportProject,
  onExportAllJson,
  onImportJson,
  onClearAllProjects,
  onCreateFirstDesign,
  onExploreTemplates,
  onBackToWorkspace,
}: ProfileDashboardViewProps) {
  const [activeTab, setActiveTab] = useState<ProfileDashboardTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<RoomCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | 'all'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');

  const [previewProjectId, setPreviewProjectId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [pendingDeleteProject, setPendingDeleteProject] = useState<ProjectRecord | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Profile form state
  const [nameInput, setNameInput] = useState(profile.name);
  const [emailInput, setEmailInput] = useState(profile.email);
  const [roleInput, setRoleInput] = useState(profile.role);
  const [locationInput, setLocationInput] = useState(profile.location);
  const [bioInput, setBioInput] = useState(profile.bio);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [formFeedback, setFormFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setNameInput(profile.name);
    setEmailInput(profile.email);
    setRoleInput(profile.role);
    setLocationInput(profile.location);
    setBioInput(profile.bio);
  }, [profile]);

  // Dismiss context menus and delete modal cleanly on Escape / outside click
  useEffect(() => {
    if (!openMenuId && !pendingDeleteProject && !confirmClearAll) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuId(null);
        setPendingDeleteProject(null);
        setConfirmClearAll(false);
      }
    };
    const onClick = () => {
      if (openMenuId) setOpenMenuId(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
    };
  }, [openMenuId, pendingDeleteProject, confirmClearAll]);

  // Auto-clear inline feedback messages
  useEffect(() => {
    if (!formFeedback) return;
    const t = window.setTimeout(() => setFormFeedback(null), 3500);
    return () => window.clearTimeout(t);
  }, [formFeedback]);

  useEffect(() => {
    if (!backupFeedback) return;
    const t = window.setTimeout(() => setBackupFeedback(null), 4000);
    return () => window.clearTimeout(t);
  }, [backupFeedback]);

  // Live computed statistics strictly from real saved projects
  const stats = useMemo(() => {
    const total = projects.length;
    const completed = projects.filter((p) => (p.status ?? 'in_progress') === 'completed').length;
    const inProgress = projects.filter((p) => (p.status ?? 'in_progress') === 'in_progress').length;
    const favourites = projects.filter((p) => Boolean(p.isFavorite)).length;
    return { total, completed, inProgress, favourites };
  }, [projects]);

  const favouriteProjects = useMemo(
    () =>
      projects
        .filter((p) => Boolean(p.isFavorite))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [projects]
  );

  const recentlyViewedProjects = useMemo(
    () =>
      projects
        .filter((p) => Boolean(p.lastOpenedAt))
        .sort((a, b) => (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '')),
    [projects]
  );

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = projects.filter((p) => {
      if (categoryFilter !== 'all' && p.roomType !== categoryFilter) return false;
      if (statusFilter !== 'all' && (p.status ?? 'in_progress') !== statusFilter) return false;
      if (!q) return true;
      const roomLabel = (ROOM_LABELS[p.roomType] ?? p.roomType).toLowerCase();
      const style = (p.scene.designStyle ?? '').toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        roomLabel.includes(q) ||
        style.includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'alpha') return a.name.localeCompare(b.name);
      if (sortBy === 'oldest') return a.updatedAt.localeCompare(b.updatedAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [projects, searchQuery, categoryFilter, statusFilter, sortBy]);

  const previewProject = useMemo(
    () => (previewProjectId ? projects.find((p) => p.id === previewProjectId) ?? null : null),
    [previewProjectId, projects]
  );

  const unit: MeasurementUnit = preferences.unit;

  const commitRename = (projectId: string) => {
    const trimmed = editingName.trim();
    if (trimmed) onRenameProject(projectId, trimmed);
    setEditingId(null);
    setEditingName('');
  };

  const handleAvatarSelected = async (file: File | undefined) => {
    if (!file) return;
    const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (!allowed.has(file.type)) {
      setFormFeedback({ kind: 'error', text: 'Please select a JPEG, PNG, or WebP image.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormFeedback({ kind: 'error', text: 'Avatar image must be smaller than 5 MB.' });
      return;
    }
    setAvatarBusy(true);
    try {
      const dataUrl = await resizeAvatarImage(file, 280);
      onSaveProfile({ avatarDataUrl: dataUrl });
      setFormFeedback({ kind: 'success', text: 'Profile photo updated.' });
    } catch (err) {
      setFormFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to process image.',
      });
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleSubmitProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setFormFeedback({ kind: 'error', text: 'Display name is required.' });
      return;
    }
    const trimmedEmail = emailInput.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormFeedback({ kind: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    onSaveProfile({
      name: trimmedName,
      email: trimmedEmail,
      role: roleInput.trim(),
      location: locationInput.trim(),
      bio: bioInput.trim(),
    });
    setFormFeedback({ kind: 'success', text: 'Profile saved successfully.' });
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const res = onImportJson(text);
      if (res.importedCount === 0) {
        setBackupFeedback({ kind: 'error', text: 'No valid GRUHABUDDY projects found in file.' });
      } else {
        setBackupFeedback({
          kind: 'success',
          text: `Imported ${res.importedCount} project${res.importedCount === 1 ? '' : 's'}.`,
        });
      }
    } catch {
      setBackupFeedback({ kind: 'error', text: 'Could not read JSON backup file.' });
    }
  };

  const renderProjectContextMenu = (proj: ProjectRecord) => {
    const isOpen = openMenuId === proj.id;
    const status = proj.status ?? 'in_progress';
    return (
      <div className="relative shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpenMenuId((curr) => (curr === proj.id ? null : proj.id));
          }}
          aria-label={`More actions for ${proj.name}`}
          aria-expanded={isOpen}
          className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-[#5F5B53] transition-colors hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#2A2823] dark:hover:text-[#F2EFE9] cursor-pointer"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>

        {isOpen && (
          <div
            role="menu"
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 top-9 z-30 w-48 rounded-sm border border-[#D8D1C6] bg-white py-1.5 shadow-xl dark:border-[#3A362E] dark:bg-[#1B1A17]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                setPreviewProjectId(proj.id);
              }}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-[#1C1B19] hover:bg-[#F6F4F0] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5 text-[#5F5B53] dark:text-[#A6A096]" />
              Open Project
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onOpenProjectInStudio(proj);
              }}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-[#1C1B19] hover:bg-[#F6F4F0] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
            >
              <ArrowRight className="h-3.5 w-3.5 text-[#5F5B53] dark:text-[#A6A096]" />
              Continue Editing
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                setEditingId(proj.id);
                setEditingName(proj.name);
              }}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-[#1C1B19] hover:bg-[#F6F4F0] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5 text-[#5F5B53] dark:text-[#A6A096]" />
              Rename
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onDuplicateProject(proj.id);
              }}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-[#1C1B19] hover:bg-[#F6F4F0] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5 text-[#5F5B53] dark:text-[#A6A096]" />
              Duplicate
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onToggleFavorite(proj.id);
              }}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-[#1C1B19] hover:bg-[#F6F4F0] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
            >
              <Heart
                className={`h-3.5 w-3.5 ${
                  proj.isFavorite
                    ? 'fill-[#8A7152] text-[#8A7152] dark:fill-[#B59C7A] dark:text-[#B59C7A]'
                    : 'text-[#5F5B53] dark:text-[#A6A096]'
                }`}
              />
              {proj.isFavorite ? 'Remove Favourite' : 'Add to Favourites'}
            </button>

            <div className="my-1 border-t border-[#EFECE6] dark:border-[#2A2823]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onUpdateProjectStatus(
                  proj.id,
                  status === 'completed' ? 'in_progress' : 'completed'
                );
              }}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-[#1C1B19] hover:bg-[#F6F4F0] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
            >
              <Check className="h-3.5 w-3.5 text-[#565A42] dark:text-[#989F79]" />
              {status === 'completed' ? 'Mark In Progress' : 'Mark Completed'}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                onExportProject(proj.id);
              }}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-[#1C1B19] hover:bg-[#F6F4F0] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#5F5B53] dark:text-[#A6A096]" />
              Export JSON
            </button>

            <div className="my-1 border-t border-[#EFECE6] dark:border-[#2A2823]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                setPendingDeleteProject(proj);
              }}
              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs text-[#9A3A31] hover:bg-[#9A3A31]/10 dark:text-[#E58A82] dark:hover:bg-[#E58A82]/10 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderProjectCard = (proj: ProjectRecord) => {
    const status = proj.status ?? 'in_progress';
    const statusMeta = STATUS_META[status];
    const area = proj.scene.dimensions.width * proj.scene.dimensions.length;
    const roomLabel = ROOM_LABELS[proj.roomType] ?? proj.roomType;

    return (
      <article
        key={proj.id}
        className="group relative flex flex-col border border-[#E0DAD0] bg-white transition-colors hover:border-[#B5A996] dark:border-[#322F29] dark:bg-[#1B1A17] dark:hover:border-[#5D5447]"
      >
        {/* Thumbnail */}
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#EFECE6] dark:bg-[#24221E]">
          <button
            type="button"
            onClick={() => setPreviewProjectId(proj.id)}
            aria-label={`Preview ${proj.name}`}
            className="block h-full w-full cursor-pointer"
          >
            <ResilientRoomImage
              src={proj.thumbnailUrl}
              alt={proj.name}
              roomType={proj.roomType}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(proj.id);
            }}
            aria-label={proj.isFavorite ? `Remove ${proj.name} from favourites` : `Add ${proj.name} to favourites`}
            className={`absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-sm transition-colors cursor-pointer ${
              proj.isFavorite
                ? 'border-[#8A7152]/60 bg-[#F6F4F0]/95 text-[#8A7152] dark:border-[#B59C7A]/60 dark:bg-[#131311]/90 dark:text-[#B59C7A]'
                : 'border-white/40 bg-[#1C1B19]/35 text-white opacity-90 hover:bg-[#1C1B19]/60 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${proj.isFavorite ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                <span>{roomLabel}</span>
                <span aria-hidden="true">·</span>
                <span className={`font-medium ${statusMeta.className}`}>{statusMeta.label}</span>
              </div>

              {editingId === proj.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitRename(proj.id);
                  }}
                  className="mt-1.5 flex items-center gap-1.5"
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
                    aria-label="Save name"
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setEditingName('');
                    }}
                    aria-label="Cancel rename"
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-[#D8D1C6] text-[#5F5B53] dark:border-[#3A362E] dark:text-[#A6A096] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setPreviewProjectId(proj.id)}
                  className="mt-1 block max-w-full truncate text-left font-display text-2xl font-medium text-[#1C1B19] transition-colors hover:text-[#565A42] dark:text-[#F2EFE9] dark:hover:text-[#B59C7A] cursor-pointer"
                >
                  {proj.name}
                </button>
              )}
            </div>
            {renderProjectContextMenu(proj)}
          </div>

          <div className="mt-3 flex items-center gap-x-2 text-xs text-[#5F5B53] tabular-nums dark:text-[#A6A096]">
            <span>{formatArea(area, unit)}</span>
            <span aria-hidden="true">·</span>
            <span>{proj.scene.items.length} pieces</span>
            <span aria-hidden="true">·</span>
            <span title={formatShortDate(proj.updatedAt)}>
              {formatRelativeDate(proj.updatedAt)}
            </span>
          </div>

          <div className="mt-auto flex items-center justify-between border-t border-[#EFECE6] pt-4 dark:border-[#2A2823]">
            <button
              type="button"
              onClick={() => onOpenProjectInStudio(proj)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] cursor-pointer"
            >
              Continue editing
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setPreviewProjectId(proj.id)}
              className="text-xs text-[#5F5B53] transition-colors hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:text-[#F2EFE9] cursor-pointer"
            >
              Details
            </button>
          </div>
        </div>
      </article>
    );
  };

  const renderProjectListRow = (proj: ProjectRecord) => {
    const status = proj.status ?? 'in_progress';
    const statusMeta = STATUS_META[status];
    const area = proj.scene.dimensions.width * proj.scene.dimensions.length;
    const roomLabel = ROOM_LABELS[proj.roomType] ?? proj.roomType;

    return (
      <div
        key={proj.id}
        className="flex flex-col gap-3 border-b border-[#E0DAD0] bg-white px-4 py-3.5 transition-colors hover:bg-[#FAF9F6] dark:border-[#2F2C26] dark:bg-[#1B1A17] dark:hover:bg-[#22201C] sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <button
            type="button"
            onClick={() => setPreviewProjectId(proj.id)}
            className="h-14 w-22 shrink-0 overflow-hidden rounded-sm border border-[#E0DAD0] bg-[#EFECE6] dark:border-[#322F29] dark:bg-[#24221E] cursor-pointer"
          >
            <ResilientRoomImage
              src={proj.thumbnailUrl}
              alt={proj.name}
              roomType={proj.roomType}
              className="h-full w-full object-cover"
            />
          </button>

          <div className="min-w-0 flex-1">
            {editingId === proj.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitRename(proj.id);
                }}
                className="flex max-w-sm items-center gap-1.5"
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
                  aria-label="Save name"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setEditingName('');
                  }}
                  aria-label="Cancel rename"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-[#D8D1C6] text-[#5F5B53] dark:border-[#3A362E] dark:text-[#A6A096] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setPreviewProjectId(proj.id)}
                className="block max-w-full truncate text-left font-display text-xl font-medium text-[#1C1B19] hover:text-[#565A42] dark:text-[#F2EFE9] dark:hover:text-[#B59C7A] cursor-pointer"
              >
                {proj.name}
              </button>
            )}
            <p className="mt-0.5 text-xs text-[#5F5B53] tabular-nums dark:text-[#A6A096]">
              <span>{roomLabel}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className={`font-medium ${statusMeta.className}`}>{statusMeta.label}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{formatArea(area, unit)}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 sm:justify-end">
          <span className="font-mono text-xs text-[#5F5B53] tabular-nums dark:text-[#A6A096]">
            {formatShortDate(proj.updatedAt)}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleFavorite(proj.id)}
              aria-label={proj.isFavorite ? 'Remove favourite' : 'Add to favourites'}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-sm transition-colors cursor-pointer ${
                proj.isFavorite
                  ? 'text-[#8A7152] dark:text-[#B59C7A]'
                  : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#2A2823]'
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${proj.isFavorite ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => onOpenProjectInStudio(proj)}
              className="rounded-sm border border-[#E0DAD0] px-3 py-1.5 text-xs font-medium text-[#1C1B19] transition-colors hover:bg-[#1C1B19] hover:text-[#F6F4F0] dark:border-[#322F29] dark:text-[#F2EFE9] dark:hover:bg-[#F2EFE9] dark:hover:text-[#131311] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open
            </button>
            {renderProjectContextMenu(proj)}
          </div>
        </div>
      </div>
    );
  };

  const renderEmptyState = (
    title: string,
    description: string,
    primaryLabel = 'Create Your First Design',
    primaryAction = onCreateFirstDesign,
    showIllustration = true
  ) => (
    <div className="flex flex-col items-center justify-center border border-dashed border-[#D3CBC0] bg-white/50 px-6 py-16 text-center dark:border-[#3A362E] dark:bg-[#1B1A17]/60">
      {showIllustration && <EmptyStudioIllustration />}
      <h3 className="mt-4 font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
        {title}
      </h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
        {description}
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={primaryAction}
          className="inline-flex items-center gap-2 rounded-sm bg-[#1C1B19] px-5 py-2.5 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          {primaryLabel}
        </button>
        <button
          type="button"
          onClick={onExploreTemplates}
          className="inline-flex items-center gap-1.5 rounded-sm border border-[#E0DAD0] bg-white px-4 py-2.5 text-xs font-medium text-[#1C1B19] transition-colors hover:border-[#8A7152] dark:border-[#322F29] dark:bg-[#1B1A17] dark:text-[#F2EFE9] dark:hover:border-[#B59C7A] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Explore Templates
        </button>
      </div>
    </div>
  );

  const renderAvatar = (sizeClass: string, textClass: string) => (
    <div
      className={`${sizeClass} relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#D8D1C6] bg-[#EFECE6] text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#24221E] dark:text-[#F2EFE9]`}
    >
      {profile.avatarDataUrl ? (
        <img
          src={profile.avatarDataUrl}
          alt={profile.name}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      ) : (
        <span className={`font-display font-medium tracking-wide ${textClass}`}>
          {getInitials(profile.name)}
        </span>
      )}
    </div>
  );

  return (
    <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 lg:py-12">
      {/* Top breadcrumb / workspace return */}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-[#E0DAD0] pb-6 dark:border-[#322F29]">
        <div>
          <button
            type="button"
            onClick={onBackToWorkspace}
            className="mb-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#5F5B53] transition-colors hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:text-[#F2EFE9] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Design Workspace
          </button>
          <h1 className="font-display text-4xl font-medium tracking-tight text-[#1C1B19] dark:text-[#F2EFE9] sm:text-5xl">
            {activeTab === 'overview' && 'My Profile'}
            {activeTab === 'projects' && 'My Projects'}
            {activeTab === 'favourites' && 'Favourites'}
            {activeTab === 'recent' && 'Recently Viewed'}
            {activeTab === 'settings' && 'Account Settings'}
          </h1>
          <p className="mt-1.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
            {storageLabel}
            <span className="mx-2" aria-hidden="true">·</span>
            <span className="tabular-nums">
              {projects.length} saved project{projects.length === 1 ? '' : 's'}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateFirstDesign}
          className="inline-flex items-center gap-2 rounded-sm bg-[#1C1B19] px-5 py-2.5 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Design
        </button>
      </div>

      {/* Main Layout: Sidebar (Desktop) + Scrollable Tab Strip (Mobile) + Content */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
        {/* Sidebar Navigation */}
        <aside className="lg:col-span-3">
          <nav
            aria-label="Profile dashboard sections"
            className="flex gap-1 overflow-x-auto pb-2 lg:sticky lg:top-24 lg:flex-col lg:overflow-visible lg:pb-0"
          >
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const count =
                tab.id === 'projects'
                  ? stats.total
                  : tab.id === 'favourites'
                    ? stats.favourites
                    : tab.id === 'recent'
                      ? recentlyViewedProjects.length
                      : undefined;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center justify-between gap-3 rounded-sm px-3.5 py-2.5 text-left text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]'
                      : 'text-[#5F5B53] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#24221E] dark:hover:text-[#F2EFE9]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    {tab.label}
                  </span>
                  {count !== undefined && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isActive
                          ? 'text-[#F6F4F0]/80 dark:text-[#131311]/75'
                          : 'text-[#8A7152] dark:text-[#B59C7A]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Viewport */}
        <section className="min-w-0 lg:col-span-9">
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-10">
              {/* Profile Hero Card */}
              <div className="flex flex-col gap-6 border border-[#E0DAD0] bg-white p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8 dark:border-[#322F29] dark:bg-[#1B1A17]">
                <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                  {renderAvatar('h-24 w-24 sm:h-28 sm:w-28', 'text-3xl')}
                  <div className="min-w-0">
                    <h2 className="font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      {profile.name}
                    </h2>
                    <p className="mt-1 text-sm text-[#5F5B53] dark:text-[#A6A096]">
                      {profile.role || 'Interior Designer'}
                      {profile.location ? ` · ${profile.location}` : ''}
                    </p>
                    <p className="mt-1 text-xs text-[#5F5B53] dark:text-[#A6A096]">
                      {profile.email || 'Add your email in Account Settings'}
                    </p>
                    {profile.bio && (
                      <p className="mt-3 max-w-lg text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                        {profile.bio}
                      </p>
                    )}
                    <p className="mt-3 font-mono text-[11px] text-[#8A7152] tabular-nums dark:text-[#B59C7A]">
                      Workspace created {formatShortDate(profile.createdAt)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('settings')}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-[#1C1B19] px-4 py-2 text-xs font-medium text-[#1C1B19] transition-colors hover:bg-[#1C1B19] hover:text-[#F6F4F0] dark:border-[#F2EFE9] dark:text-[#F2EFE9] dark:hover:bg-[#F2EFE9] dark:hover:text-[#131311] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Profile
                  </button>
                </div>
              </div>

              {/* Statistics Grid (computed live from real project records) */}
              <div className="grid grid-cols-2 divide-y divide-[#E0DAD0] border border-[#E0DAD0] bg-white dark:divide-[#2F2C26] dark:border-[#322F29] dark:bg-[#1B1A17] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                {[
                  {
                    label: 'Total Projects',
                    value: stats.total,
                    onClick: () => {
                      setStatusFilter('all');
                      setActiveTab('projects');
                    },
                  },
                  {
                    label: 'Completed Designs',
                    value: stats.completed,
                    onClick: () => {
                      setStatusFilter('completed');
                      setActiveTab('projects');
                    },
                  },
                  {
                    label: 'In Progress',
                    value: stats.inProgress,
                    onClick: () => {
                      setStatusFilter('in_progress');
                      setActiveTab('projects');
                    },
                  },
                  {
                    label: 'Favourite Projects',
                    value: stats.favourites,
                    onClick: () => setActiveTab('favourites'),
                  },
                ].map((stat) => (
                  <button
                    key={stat.label}
                    type="button"
                    onClick={stat.onClick}
                    className="flex flex-col items-start p-5 text-left transition-colors hover:bg-[#FAF9F6] dark:hover:bg-[#22201C] sm:p-6 cursor-pointer"
                  >
                    <span className="text-xs text-[#5F5B53] dark:text-[#A6A096]">
                      {stat.label}
                    </span>
                    <span className="mt-2 font-display text-4xl font-medium text-[#1C1B19] tabular-nums dark:text-[#F2EFE9]">
                      {stat.value}
                    </span>
                  </button>
                ))}
              </div>

              {/* Empty state OR Recent + Favourites previews */}
              {projects.length === 0 ? (
                renderEmptyState(
                  'Your design portfolio starts here',
                  'Create a custom architectural room or start from one of our furnished templates. Every saved space, revision, and material choice will appear here.'
                )
              ) : (
                <>
                  {/* Recently Opened / Active Projects */}
                  <div>
                    <div className="mb-4 flex items-end justify-between gap-4">
                      <div>
                        <h3 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                          {recentlyViewedProjects.length > 0 ? 'Recently opened' : 'Recent projects'}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
                          Jump right back into your latest architectural spaces.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('projects')}
                        className="text-xs font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        View all projects
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                      {(recentlyViewedProjects.length > 0 ? recentlyViewedProjects : projects)
                        .slice(0, 2)
                        .map(renderProjectCard)}
                    </div>
                  </div>

                  {/* Favourites Preview */}
                  {favouriteProjects.length > 0 && (
                    <div>
                      <div className="mb-4 flex items-end justify-between gap-4">
                        <div>
                          <h3 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                            Favourite projects
                          </h3>
                          <p className="mt-0.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
                            Quick access to your pinned interior concepts.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('favourites')}
                          className="text-xs font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          See all ({favouriteProjects.length})
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                        {favouriteProjects.slice(0, 2).map(renderProjectCard)}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* MY PROJECTS GALLERY */}
          {activeTab === 'projects' && (
            <div className="space-y-6">
              {projects.length === 0 ? (
                renderEmptyState(
                  'No projects saved yet',
                  'Start from a custom room layout or explore our curated interior templates to build your portfolio.'
                )
              ) : (
                <>
                  {/* Filter, Search, Sort & View Controls */}
                  <div className="flex flex-col gap-3 border-b border-[#E0DAD0] pb-5 dark:border-[#322F29]">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <label className="relative flex-1">
                        <span className="sr-only">Search projects</span>
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5F5B53] dark:text-[#A6A096]" />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search by project name, room type, or style…"
                          className="h-10 w-full rounded-sm border border-[#E0DAD0] bg-white pl-9 pr-3 text-xs text-[#1C1B19] placeholder:text-[#8E887E] focus:border-[#565A42] focus:outline-none dark:border-[#322F29] dark:bg-[#1B1A17] dark:text-[#F2EFE9] dark:focus:border-[#B59C7A]"
                        />
                      </label>

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="sr-only" htmlFor="category-filter">Filter by category</label>
                        <select
                          id="category-filter"
                          value={categoryFilter}
                          onChange={(e) => setCategoryFilter(e.target.value as RoomCategory | 'all')}
                          className="h-10 rounded-sm border border-[#E0DAD0] bg-white px-3 text-xs text-[#1C1B19] focus:border-[#565A42] focus:outline-none dark:border-[#322F29] dark:bg-[#1B1A17] dark:text-[#F2EFE9] cursor-pointer"
                        >
                          {CATEGORY_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>

                        <label className="sr-only" htmlFor="status-filter">Filter by status</label>
                        <select
                          id="status-filter"
                          value={statusFilter}
                          onChange={(e) => setStatusFilter(e.target.value as ProjectStatus | 'all')}
                          className="h-10 rounded-sm border border-[#E0DAD0] bg-white px-3 text-xs text-[#1C1B19] focus:border-[#565A42] focus:outline-none dark:border-[#322F29] dark:bg-[#1B1A17] dark:text-[#F2EFE9] cursor-pointer"
                        >
                          <option value="all">All Statuses</option>
                          <option value="draft">Draft</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                        </select>

                        <label className="sr-only" htmlFor="sort-select">Sort projects</label>
                        <select
                          id="sort-select"
                          value={sortBy}
                          onChange={(e) => setSortBy(e.target.value as SortOption)}
                          className="h-10 rounded-sm border border-[#E0DAD0] bg-white px-3 text-xs text-[#1C1B19] focus:border-[#565A42] focus:outline-none dark:border-[#322F29] dark:bg-[#1B1A17] dark:text-[#F2EFE9] cursor-pointer"
                        >
                          <option value="recent">Recently modified</option>
                          <option value="oldest">Oldest first</option>
                          <option value="alpha">Alphabetical (A–Z)</option>
                        </select>

                        <div
                          role="group"
                          aria-label="Layout view"
                          className="inline-flex h-10 overflow-hidden rounded-sm border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#1B1A17]"
                        >
                          <button
                            type="button"
                            onClick={() => setViewMode('grid')}
                            aria-label="Grid view"
                            aria-pressed={viewMode === 'grid'}
                            className={`inline-flex h-full w-9 items-center justify-center transition-colors cursor-pointer ${
                              viewMode === 'grid'
                                ? 'bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]'
                                : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#24221E]'
                            }`}
                          >
                            <Grid2x2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewMode('list')}
                            aria-label="List view"
                            aria-pressed={viewMode === 'list'}
                            className={`inline-flex h-full w-9 items-center justify-center transition-colors cursor-pointer ${
                              viewMode === 'list'
                                ? 'bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]'
                                : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#24221E]'
                            }`}
                          >
                            <List className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-[#5F5B53] dark:text-[#A6A096]">
                      <span className="tabular-nums">
                        Showing {filteredProjects.length} of {projects.length} project{projects.length === 1 ? '' : 's'}
                      </span>
                      {(searchQuery || categoryFilter !== 'all' || statusFilter !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setCategoryFilter('all');
                            setStatusFilter('all');
                          }}
                          className="font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] cursor-pointer"
                        >
                          Clear filters
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredProjects.length === 0 ? (
                    renderEmptyState(
                      'No matching projects',
                      'No saved spaces match your current search or filters. Adjust your criteria to see all projects.',
                      'Reset Filters',
                      () => {
                        setSearchQuery('');
                        setCategoryFilter('all');
                        setStatusFilter('all');
                      },
                      false
                    )
                  ) : viewMode === 'grid' ? (
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                      {filteredProjects.map(renderProjectCard)}
                    </div>
                  ) : (
                    <div className="overflow-hidden border border-[#E0DAD0] border-b-0 dark:border-[#322F29]">
                      {filteredProjects.map(renderProjectListRow)}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* FAVOURITES */}
          {activeTab === 'favourites' && (
            <div>
              {favouriteProjects.length === 0 ? (
                renderEmptyState(
                  'No favourite projects yet',
                  'Tap the heart icon on any saved design to pin it here for quick access.',
                  'Browse My Projects',
                  () => setActiveTab('projects'),
                  false
                )
              ) : (
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  {favouriteProjects.map(renderProjectCard)}
                </div>
              )}
            </div>
          )}

          {/* RECENTLY VIEWED */}
          {activeTab === 'recent' && (
            <div>
              {recentlyViewedProjects.length === 0 ? (
                renderEmptyState(
                  'No recently viewed projects',
                  'Open any saved space in the 3D Studio to build your recently viewed history.',
                  'Browse My Projects',
                  () => setActiveTab('projects'),
                  false
                )
              ) : (
                <div className="overflow-hidden border border-[#E0DAD0] border-b-0 dark:border-[#322F29]">
                  {recentlyViewedProjects.map(renderProjectListRow)}
                </div>
              )}
            </div>
          )}

          {/* ACCOUNT SETTINGS */}
          {activeTab === 'settings' && (
            <div className="space-y-8">
              {/* Editable Profile Form */}
              <form
                onSubmit={handleSubmitProfile}
                className="border border-[#E0DAD0] bg-white p-6 sm:p-8 dark:border-[#322F29] dark:bg-[#1B1A17]"
              >
                <div className="flex flex-col gap-5 border-b border-[#EFECE6] pb-6 sm:flex-row sm:items-center sm:justify-between dark:border-[#2A2823]">
                  <div className="flex items-center gap-5">
                    {renderAvatar('h-20 w-20', 'text-2xl')}
                    <div>
                      <h2 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                        Profile Information
                      </h2>
                      <p className="mt-0.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
                        JPEG, PNG, or WebP up to 5 MB · Stored locally
                      </p>
                      <div className="mt-2.5 flex items-center gap-3">
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => {
                            void handleAvatarSelected(e.target.files?.[0]);
                            e.currentTarget.value = '';
                          }}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={avatarBusy}
                          onClick={() => avatarInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-sm border border-[#E0DAD0] px-3 py-1.5 text-xs font-medium text-[#1C1B19] hover:bg-[#EFECE6] disabled:opacity-50 dark:border-[#322F29] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          {avatarBusy ? 'Updating…' : 'Upload photo'}
                        </button>
                        {profile.avatarDataUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              onSaveProfile({ avatarDataUrl: undefined });
                              setFormFeedback({ kind: 'success', text: 'Profile photo removed.' });
                            }}
                            className="text-xs text-[#9A3A31] hover:underline dark:text-[#E58A82] cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
                      Full Name
                    </span>
                    <input
                      type="text"
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      required
                      maxLength={80}
                      placeholder="Your name"
                      className="mt-1.5 h-10 w-full rounded-sm border border-[#E0DAD0] bg-[#F6F4F0]/60 px-3 text-sm text-[#1C1B19] focus:border-[#565A42] focus:bg-white focus:outline-none dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9] dark:focus:border-[#B59C7A]"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
                      Email Address
                    </span>
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      maxLength={120}
                      placeholder="you@studio.com"
                      className="mt-1.5 h-10 w-full rounded-sm border border-[#E0DAD0] bg-[#F6F4F0]/60 px-3 text-sm text-[#1C1B19] focus:border-[#565A42] focus:bg-white focus:outline-none dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9] dark:focus:border-[#B59C7A]"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
                      Role / Title
                    </span>
                    <input
                      type="text"
                      value={roleInput}
                      onChange={(e) => setRoleInput(e.target.value)}
                      maxLength={80}
                      placeholder="e.g. Interior Architect"
                      className="mt-1.5 h-10 w-full rounded-sm border border-[#E0DAD0] bg-[#F6F4F0]/60 px-3 text-sm text-[#1C1B19] focus:border-[#565A42] focus:bg-white focus:outline-none dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9] dark:focus:border-[#B59C7A]"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
                      Location
                    </span>
                    <input
                      type="text"
                      value={locationInput}
                      onChange={(e) => setLocationInput(e.target.value)}
                      maxLength={80}
                      placeholder="City, Country"
                      className="mt-1.5 h-10 w-full rounded-sm border border-[#E0DAD0] bg-[#F6F4F0]/60 px-3 text-sm text-[#1C1B19] focus:border-[#565A42] focus:bg-white focus:outline-none dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9] dark:focus:border-[#B59C7A]"
                    />
                  </label>

                  <label className="block sm:col-span-2">
                    <span className="text-xs font-medium text-[#5F5B53] dark:text-[#A6A096]">
                      Bio
                    </span>
                    <textarea
                      value={bioInput}
                      onChange={(e) => setBioInput(e.target.value)}
                      rows={3}
                      maxLength={320}
                      placeholder="Share your design aesthetic or studio focus…"
                      className="mt-1.5 w-full rounded-sm border border-[#E0DAD0] bg-[#F6F4F0]/60 px-3 py-2 text-sm text-[#1C1B19] focus:border-[#565A42] focus:bg-white focus:outline-none dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9] dark:focus:border-[#B59C7A]"
                    />
                  </label>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                  <div className="min-h-[20px]">
                    {formFeedback && (
                      <p
                        role="status"
                        className={`text-xs font-medium ${
                          formFeedback.kind === 'error'
                            ? 'text-[#9A3A31] dark:text-[#E58A82]'
                            : 'text-[#565A42] dark:text-[#989F79]'
                        }`}
                      >
                        {formFeedback.text}
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="rounded-sm bg-[#1C1B19] px-5 py-2.5 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
                  >
                    Save Profile
                  </button>
                </div>
              </form>

              {/* Appearance & Workspace Preferences */}
              <div className="border border-[#E0DAD0] bg-white p-6 sm:p-8 dark:border-[#322F29] dark:bg-[#1B1A17]">
                <h2 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  Appearance & Preferences
                </h2>
                <div className="mt-5 divide-y divide-[#EFECE6] dark:divide-[#2A2823]">
                  {/* Theme */}
                  <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-medium">Theme</p>
                      <p className="text-xs text-[#5F5B53] dark:text-[#A6A096]">
                        Choose light stone or dark architectural studio mode.
                      </p>
                    </div>
                    <div className="inline-flex overflow-hidden rounded-sm border border-[#E0DAD0] dark:border-[#322F29]">
                      <button
                        type="button"
                        onClick={() => onUpdatePreferences({ ...preferences, theme: 'light' })}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          preferences.theme === 'light'
                            ? 'bg-[#1C1B19] text-[#F6F4F0]'
                            : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#24221E]'
                        }`}
                      >
                        <Sun className="h-3.5 w-3.5" />
                        Light
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdatePreferences({ ...preferences, theme: 'dark' })}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          preferences.theme === 'dark'
                            ? 'bg-[#F2EFE9] text-[#131311]'
                            : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#24221E]'
                        }`}
                      >
                        <Moon className="h-3.5 w-3.5" />
                        Dark
                      </button>
                    </div>
                  </div>

                  {/* Units */}
                  <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-medium">Measurement Units</p>
                      <p className="text-xs text-[#5F5B53] dark:text-[#A6A096]">
                        Used across room dimensions, areas, and floor plans.
                      </p>
                    </div>
                    <div className="inline-flex overflow-hidden rounded-sm border border-[#E0DAD0] dark:border-[#322F29]">
                      <button
                        type="button"
                        onClick={() => onUpdatePreferences({ ...preferences, unit: 'metric' })}
                        className={`px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          preferences.unit === 'metric'
                            ? 'bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]'
                            : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#24221E]'
                        }`}
                      >
                        Metric (m)
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdatePreferences({ ...preferences, unit: 'imperial' })}
                        className={`px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          preferences.unit === 'imperial'
                            ? 'bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]'
                            : 'text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#24221E]'
                        }`}
                      >
                        Imperial (ft)
                      </button>
                    </div>
                  </div>

                  {/* Auto-save */}
                  <div className="flex items-center justify-between gap-4 py-4">
                    <div>
                      <p className="text-sm font-medium">Automatic Saving</p>
                      <p className="text-xs text-[#5F5B53] dark:text-[#A6A096]">
                        Save studio revisions automatically while editing saved projects.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={preferences.autoSave}
                      onClick={() =>
                        onUpdatePreferences({ ...preferences, autoSave: !preferences.autoSave })
                      }
                      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                        preferences.autoSave
                          ? 'bg-[#565A42] dark:bg-[#B59C7A]'
                          : 'bg-[#D3CBC0] dark:bg-[#3A362E]'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                          preferences.autoSave ? 'left-[22px]' : 'left-0.5'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* Account Data & Backups */}
              <div className="border border-[#E0DAD0] bg-white p-6 sm:p-8 dark:border-[#322F29] dark:bg-[#1B1A17]">
                <h2 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  Account & Data
                </h2>
                <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                  Profile and project records currently persist in browser-local storage through a dedicated repository layer ready for future cloud account sync. Export a JSON backup anytime to move projects across devices.
                </p>

                <dl className="mt-5 grid grid-cols-1 gap-4 border-t border-b border-[#EFECE6] py-4 text-xs sm:grid-cols-3 dark:border-[#2A2823]">
                  <div>
                    <dt className="text-[#5F5B53] dark:text-[#A6A096]">Workspace Created</dt>
                    <dd className="mt-0.5 font-mono tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                      {formatShortDate(profile.createdAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#5F5B53] dark:text-[#A6A096]">Last Updated</dt>
                    <dd className="mt-0.5 font-mono tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                      {formatShortDate(profile.updatedAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#5F5B53] dark:text-[#A6A096]">Storage Mode</dt>
                    <dd className="mt-0.5 font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      {storageLabel}
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onExportAllJson}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-[#E0DAD0] px-4 py-2 text-xs font-medium text-[#1C1B19] transition-colors hover:bg-[#EFECE6] dark:border-[#322F29] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export All Projects
                  </button>

                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={(e) => {
                      void handleImportFile(e.target.files?.[0]);
                      e.currentTarget.value = '';
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-[#E0DAD0] px-4 py-2 text-xs font-medium text-[#1C1B19] transition-colors hover:bg-[#EFECE6] dark:border-[#322F29] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import Backup
                  </button>

                  {projects.length > 0 && !confirmClearAll && (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(true)}
                      className="inline-flex items-center gap-1.5 rounded-sm px-3 py-2 text-xs font-medium text-[#9A3A31] hover:bg-[#9A3A31]/10 dark:text-[#E58A82] dark:hover:bg-[#E58A82]/10 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear All Projects
                    </button>
                  )}
                </div>

                {confirmClearAll && (
                  <div className="mt-4 rounded-sm border border-[#9A3A31]/40 bg-[#9A3A31]/5 p-4 dark:border-[#E07A71]/40 dark:bg-[#E07A71]/10">
                    <p className="text-xs font-medium text-[#9A3A31] dark:text-[#F09A92]">
                      Remove all {projects.length} saved project{projects.length === 1 ? '' : 's'} from local browser storage? Export a backup first if needed.
                    </p>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClearAllProjects();
                          setConfirmClearAll(false);
                          setBackupFeedback({ kind: 'success', text: 'All saved projects cleared.' });
                        }}
                        className="rounded-sm bg-[#9A3A31] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#7E2D26] cursor-pointer"
                      >
                        Confirm clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="rounded-sm border border-[#E0DAD0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#5F5B53] hover:bg-[#EFECE6] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#A6A096] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {backupFeedback && (
                  <p
                    role="status"
                    className={`mt-4 text-xs font-medium ${
                      backupFeedback.kind === 'error'
                        ? 'text-[#9A3A31] dark:text-[#E58A82]'
                        : 'text-[#565A42] dark:text-[#989F79]'
                    }`}
                  >
                    {backupFeedback.text}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Detailed Project Preview Modal */}
      <ProjectPreviewModal
        project={previewProject}
        unit={unit}
        onClose={() => setPreviewProjectId(null)}
        onOpenInEditor={onOpenProjectInStudio}
        onDuplicate={onDuplicateProject}
        onToggleFavorite={onToggleFavorite}
        onUpdateStatus={onUpdateProjectStatus}
        onExportProject={onExportProject}
        onRestoreVersion={onRestoreVersion}
        onDelete={onDeleteProject}
      />

      {/* Delete Confirmation Modal (never uses window.confirm) */}
      {pendingDeleteProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-confirm-title"
          onClick={() => setPendingDeleteProject(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1B19]/65 p-5 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] p-6 text-[#1C1B19] shadow-2xl dark:border-[#3A362E] dark:bg-[#1B1A17] dark:text-[#F2EFE9]"
          >
            <h2 id="delete-confirm-title" className="font-display text-2xl font-medium">
              Delete project?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
              &ldquo;{pendingDeleteProject.name}&rdquo; and its saved revision history will be permanently removed from {storageLabel.toLowerCase()}.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDeleteProject(null)}
                className="rounded-sm border border-[#E0DAD0] bg-white px-4 py-2 text-xs font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = pendingDeleteProject.id;
                  setPendingDeleteProject(null);
                  if (previewProjectId === id) setPreviewProjectId(null);
                  onDeleteProject(id);
                }}
                className="rounded-sm bg-[#9A3A31] px-4 py-2 text-xs font-medium text-white hover:bg-[#7E2D26] cursor-pointer"
              >
                Delete project
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
