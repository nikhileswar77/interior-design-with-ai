import { useRef, useState } from 'react';
import { Download, Moon, Sun, Trash2, Upload } from 'lucide-react';
import type { MeasurementUnit, RenderQuality, UserPreferences } from '../types/scene';

interface PreferencesViewProps {
  preferences: UserPreferences;
  storageLabel: string;
  projectCount: number;
  onChange: (next: UserPreferences) => void;
  onExportJson: () => void;
  onImportJson: (text: string) => { importedCount: number };
  onClearProjects: () => void;
}

export function PreferencesView({
  preferences,
  storageLabel,
  projectCount,
  onChange,
  onExportJson,
  onImportJson,
  onClearProjects,
}: PreferencesViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = onImportJson(text);
      setNotice(`Imported ${res.importedCount} project${res.importedCount === 1 ? '' : 's'}.`);
    } catch {
      setNotice('Could not read that JSON file. Please export a valid GRUHABUDDY backup.');
    }
    e.target.value = '';
  };

  return (
    <main className="mx-auto max-w-[920px] px-5 py-12 sm:px-8 lg:py-16">
      <div className="border-b border-[#E0DAD0] pb-8 dark:border-[#322F29]">
        <p className="text-xs font-medium text-[#8A7152] dark:text-[#B59C7A]">Preferences</p>
        <h1 className="mt-2 font-display text-4xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
          Studio environment & storage
        </h1>
      </div>

      <div className="mt-8 divide-y divide-[#E0DAD0] border border-[#E0DAD0] bg-white dark:divide-[#322F29] dark:border-[#322F29] dark:bg-[#1B1A17]">
        {/* Theme */}
        <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">Appearance theme</h2>
            <p className="mt-0.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
              Switch between Warm Ivory Light and Obsidian Travertine Dark.
            </p>
          </div>
          <div className="inline-flex rounded-sm border border-[#E0DAD0] p-0.5 dark:border-[#322F29]">
            <button
              type="button"
              onClick={() => onChange({ ...preferences, theme: 'light' })}
              className={`inline-flex items-center gap-1.5 rounded-sm px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                preferences.theme === 'light'
                  ? 'bg-[#1C1B19] text-[#F6F4F0]'
                  : 'text-[#5F5B53] dark:text-[#A6A096]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...preferences, theme: 'dark' })}
              className={`inline-flex items-center gap-1.5 rounded-sm px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                preferences.theme === 'dark'
                  ? 'bg-[#F2EFE9] text-[#131311]'
                  : 'text-[#5F5B53] dark:text-[#A6A096]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Dark
            </button>
          </div>
        </div>

        {/* Units */}
        <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">Measurement units</h2>
            <p className="mt-0.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
              Applies to dimensions, room areas, and plot planning readouts.
            </p>
          </div>
          <div className="inline-flex rounded-sm border border-[#E0DAD0] p-0.5 dark:border-[#322F29]">
            {(['metric', 'imperial'] as MeasurementUnit[]).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => onChange({ ...preferences, unit: u })}
                className={`rounded-sm px-3.5 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                  preferences.unit === u
                    ? 'bg-[#1C1B19] text-[#F6F4F0] dark:bg-[#F2EFE9] dark:text-[#131311]'
                    : 'text-[#5F5B53] dark:text-[#A6A096]'
                }`}
              >
                {u === 'metric' ? 'Meters (m)' : 'Feet (ft)'}
              </button>
            ))}
          </div>
        </div>

        {/* Default Render Quality */}
        <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">Default render preset</h2>
            <p className="mt-0.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
              Controls PNG capture resolution when exporting snapshots.
            </p>
          </div>
          <select
            value={preferences.defaultRenderQuality}
            onChange={(e) =>
              onChange({ ...preferences, defaultRenderQuality: e.target.value as RenderQuality })
            }
            className="rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-3 py-2 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
          >
            <option value="draft">Draft (fast preview)</option>
            <option value="high">High Quality (balanced)</option>
            <option value="ultra">Ultra Render (high pixel ratio)</option>
          </select>
        </div>

        {/* Snap to Grid */}
        <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">Snap to grid & angles</h2>
            <p className="mt-0.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
              Aligns dragged furniture to 0.25 m increments and 15° rotation steps.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={preferences.snapToGrid}
            onClick={() => onChange({ ...preferences, snapToGrid: !preferences.snapToGrid })}
            className={`rounded-sm border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              preferences.snapToGrid
                ? 'border-[#1C1B19] bg-[#1C1B19] text-[#F6F4F0] dark:border-[#F2EFE9] dark:bg-[#F2EFE9] dark:text-[#131311]'
                : 'border-[#D8D1C6] text-[#5F5B53] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#A6A096]'
            }`}
          >
            {preferences.snapToGrid ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        {/* Auto-save */}
        <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">Automatic saving</h2>
            <p className="mt-0.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
              Automatically persists edits to your active project in local browser storage.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={preferences.autoSave}
            onClick={() => onChange({ ...preferences, autoSave: !preferences.autoSave })}
            className={`rounded-sm border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              preferences.autoSave
                ? 'border-[#1C1B19] bg-[#1C1B19] text-[#F6F4F0] dark:border-[#F2EFE9] dark:bg-[#F2EFE9] dark:text-[#131311]'
                : 'border-[#D8D1C6] text-[#5F5B53] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#A6A096]'
            }`}
          >
            {preferences.autoSave ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        {/* Storage Backup */}
        <div className="p-6">
          <h2 className="text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">Project storage</h2>
          <p className="mt-1 text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
            Currently persisted in <strong>{storageLabel}</strong> ({projectCount} saved project{projectCount === 1 ? '' : 's'}). Data is not synced to a remote cloud database yet; use JSON export to back up or transfer projects.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onExportJson}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#1C1B19] px-3.5 py-2 text-xs font-medium text-[#1C1B19] hover:bg-[#1C1B19] hover:text-[#F6F4F0] dark:border-[#F2EFE9] dark:text-[#F2EFE9] dark:hover:bg-[#F2EFE9] dark:hover:text-[#131311] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON backup
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#D8D1C6] px-3.5 py-2 text-xs font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Import JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              onChange={handleFile}
              className="hidden"
            />
            {projectCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClearProjects();
                  setNotice('Cleared all locally saved projects.');
                }}
                className="inline-flex items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-medium text-[#9A3A31] hover:bg-[#EFECE6] dark:text-[#E07B72] dark:hover:bg-[#24221E] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear local projects
              </button>
            )}
          </div>
          {notice && (
            <p className="mt-3 text-xs font-medium text-[#565A42] dark:text-[#B59C7A]">{notice}</p>
          )}
        </div>
      </div>
    </main>
  );
}
