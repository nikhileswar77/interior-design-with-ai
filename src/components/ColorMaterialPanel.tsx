/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { RotateCcw, Star } from 'lucide-react';

export interface PaletteGroup {
  name: string;
  colors: { hex: string; label: string }[];
}

export const ARCHITECTURAL_PALETTES: PaletteGroup[] = [
  {
    name: 'Neutrals',
    colors: [
      { hex: '#F6F4F0', label: 'Warm Ivory' },
      { hex: '#ECE8E0', label: 'Lime Plaster' },
      { hex: '#DED6C8', label: 'Travertine' },
      { hex: '#C6BEB1', label: 'Putty' },
      { hex: '#8E887F', label: 'Taupe Stone' },
      { hex: '#3B3935', label: 'Deep Umber' },
    ],
  },
  {
    name: 'Earth & Olive',
    colors: [
      { hex: '#D9CFC1', label: 'Sand' },
      { hex: '#B89F84', label: 'Raw Ochre' },
      { hex: '#9A6D53', label: 'Terracotta' },
      { hex: '#8A7152', label: 'Aged Bronze' },
      { hex: '#565A42', label: 'Muted Olive' },
      { hex: '#3E4332', label: 'Forest Moss' },
    ],
  },
  {
    name: 'Architectural Accents',
    colors: [
      { hex: '#D4DCE0', label: 'Mist Grey' },
      { hex: '#6A7B85', label: 'Slate Blue' },
      { hex: '#3C4A56', label: 'Deep Petrol' },
      { hex: '#6E5A4F', label: 'Walnut' },
      { hex: '#2B2926', label: 'Graphite' },
      { hex: '#1C1B19', label: 'Obsidian' },
    ],
  },
];

function isValidHex(value: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

function normalizeHex(value: string): string {
  const trimmed = value.trim();
  if (/^[0-9A-Fa-f]{6}$/.test(trimmed)) return `#${trimmed.toUpperCase()}`;
  if (/^#[0-9A-Fa-f]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return trimmed.toUpperCase();
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = isValidHex(hex) ? hex.slice(1) : 'ECE8E0';
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(Number.isFinite(n) ? n : 0)));
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

interface ColorMaterialPanelProps {
  label: string;
  color: string;
  recentColors?: string[];
  favoriteColors?: string[];
  onChange: (hex: string) => void;
  onRecordRecent?: (hex: string) => void;
  onToggleFavorite?: (hex: string) => void;
  onReset?: () => void;
  compact?: boolean;
  showRgb?: boolean;
  showPalettes?: boolean;
}

export function ColorMaterialPanel({
  label,
  color,
  recentColors = [],
  favoriteColors = [],
  onChange,
  onRecordRecent,
  onToggleFavorite,
  onReset,
  compact = false,
  showRgb = true,
  showPalettes = true,
}: ColorMaterialPanelProps) {
  const safeColor = isValidHex(color) ? color.toUpperCase() : '#ECE8E0';
  const [hexDraft, setHexDraft] = useState(safeColor);
  const [activePalette, setActivePalette] = useState(0);

  useEffect(() => {
    setHexDraft(safeColor);
  }, [safeColor]);

  const rgb = hexToRgb(safeColor);
  const isFav = favoriteColors.some((c) => c.toUpperCase() === safeColor);

  const commitColor = (nextHex: string, record = true) => {
    const normalized = normalizeHex(nextHex);
    if (!isValidHex(normalized)) return;
    onChange(normalized);
    if (record && onRecordRecent) onRecordRecent(normalized);
  };

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
          {label}
        </span>
        <div className="flex items-center gap-1">
          {onToggleFavorite && (
            <button
              type="button"
              onClick={() => onToggleFavorite(safeColor)}
              title={isFav ? 'Remove from saved colours' : 'Save colour to favourites'}
              aria-label={isFav ? `Remove ${safeColor} from saved colours` : `Save ${safeColor} to favourites`}
              className={`rounded-sm p-1 transition-colors cursor-pointer ${
                isFav
                  ? 'text-[#8A7152] hover:bg-[#EFECE6] dark:text-[#B59C7A] dark:hover:bg-[#24221E]'
                  : 'text-[#8E887E] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:hover:bg-[#24221E] dark:hover:text-[#F2EFE9]'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
            </button>
          )}
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              title="Reset to original colour"
              className="flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px] font-medium text-[#5F5B53] transition-colors hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#24221E] dark:hover:text-[#F2EFE9] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Native picker + HEX */}
      <div className="flex items-center gap-2">
        <label className="relative h-8 w-10 shrink-0 cursor-pointer overflow-hidden rounded-sm border border-[#D8D1C6] dark:border-[#3B3730]">
          <input
            type="color"
            value={safeColor}
            onChange={(e) => commitColor(e.target.value, false)}
            onBlur={(e) => onRecordRecent?.(normalizeHex(e.target.value))}
            aria-label={`${label} colour picker`}
            className="absolute -inset-2 h-12 w-14 cursor-pointer border-0 bg-transparent p-0"
          />
        </label>
        <input
          type="text"
          value={hexDraft}
          onChange={(e) => {
            const val = e.target.value;
            setHexDraft(val);
            const norm = normalizeHex(val);
            if (isValidHex(norm)) {
              onChange(norm);
            }
          }}
          onBlur={() => {
            const norm = normalizeHex(hexDraft);
            if (isValidHex(norm)) {
              commitColor(norm, true);
            } else {
              setHexDraft(safeColor);
            }
          }}
          placeholder="#ECE8E0"
          aria-label={`${label} HEX value`}
          className="h-8 flex-1 rounded-sm border border-[#D8D1C6] bg-white px-2.5 font-mono text-xs text-[#1C1B19] focus:border-[#565A42] focus:outline-none dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
        />
      </div>

      {/* RGB numeric inputs */}
      {showRgb && (
        <div className="grid grid-cols-3 gap-1.5">
          {(['r', 'g', 'b'] as const).map((channel) => (
            <label
              key={channel}
              className="flex items-center gap-1 rounded-sm border border-[#D8D1C6] bg-white px-2 py-1 dark:border-[#3B3730] dark:bg-[#131311]"
            >
              <span className="text-[10px] font-medium uppercase text-[#8E887E]">
                {channel}
              </span>
              <input
                type="number"
                min={0}
                max={255}
                value={rgb[channel]}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(255, Number(e.target.value) || 0));
                  const next = { ...rgb, [channel]: val };
                  commitColor(rgbToHex(next.r, next.g, next.b), false);
                }}
                onBlur={() => onRecordRecent?.(safeColor)}
                aria-label={`${label} ${channel.toUpperCase()} value`}
                className="w-full bg-transparent text-right font-mono text-[11px] tabular-nums text-[#1C1B19] focus:outline-none dark:text-[#F2EFE9]"
              />
            </label>
          ))}
        </div>
      )}

      {/* Predefined Architectural Palettes */}
      {showPalettes && (
        <div className="space-y-1.5">
          <div className="flex gap-2 border-b border-[#E0DAD0] dark:border-[#322F29]">
            {ARCHITECTURAL_PALETTES.map((group, idx) => (
              <button
                key={group.name}
                type="button"
                onClick={() => setActivePalette(idx)}
                className={`border-b-2 pb-1 text-[10px] font-medium transition-colors cursor-pointer ${
                  activePalette === idx
                    ? 'border-[#565A42] text-[#1C1B19] dark:border-[#B59C7A] dark:text-[#F2EFE9]'
                    : 'border-transparent text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:text-[#F2EFE9]'
                }`}
              >
                {group.name.split(' ')[0]}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {ARCHITECTURAL_PALETTES[activePalette].colors.map((swatch) => {
              const active = swatch.hex.toUpperCase() === safeColor;
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  onClick={() => commitColor(swatch.hex, true)}
                  title={`${swatch.label} (${swatch.hex})`}
                  aria-label={`Select ${swatch.label} (${swatch.hex})`}
                  className={`h-6 w-full rounded-sm border transition-transform hover:scale-105 cursor-pointer ${
                    active
                      ? 'border-[#1C1B19] ring-1 ring-[#1C1B19] ring-offset-1 dark:border-[#F2EFE9] dark:ring-[#F2EFE9] dark:ring-offset-[#1B1A17]'
                      : 'border-black/15'
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Recent & Favourite Colours */}
      {(favoriteColors.length > 0 || recentColors.length > 0) && (
        <div className="space-y-1.5 pt-0.5">
          {favoriteColors.length > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="w-11 shrink-0 text-[10px] text-[#8E887E]">Saved</span>
              <div className="flex flex-wrap gap-1">
                {favoriteColors.slice(0, 8).map((hex) => (
                  <button
                    key={`fav-${hex}`}
                    type="button"
                    onClick={() => commitColor(hex, false)}
                    title={`Saved ${hex}`}
                    aria-label={`Apply saved colour ${hex}`}
                    className={`h-4 w-4 rounded-sm border transition-transform hover:scale-110 cursor-pointer ${
                      hex.toUpperCase() === safeColor
                        ? 'border-[#1C1B19] ring-1 ring-[#1C1B19] dark:border-[#F2EFE9] dark:ring-[#F2EFE9]'
                        : 'border-black/15'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          )}
          {recentColors.length > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="w-11 shrink-0 text-[10px] text-[#8E887E]">Recent</span>
              <div className="flex flex-wrap gap-1">
                {recentColors.slice(0, 8).map((hex) => (
                  <button
                    key={`rec-${hex}`}
                    type="button"
                    onClick={() => commitColor(hex, false)}
                    title={`Recent ${hex}`}
                    aria-label={`Apply recent colour ${hex}`}
                    className={`h-4 w-4 rounded-sm border transition-transform hover:scale-110 cursor-pointer ${
                      hex.toUpperCase() === safeColor
                        ? 'border-[#1C1B19] ring-1 ring-[#1C1B19] dark:border-[#F2EFE9] dark:ring-[#F2EFE9]'
                        : 'border-black/15'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
