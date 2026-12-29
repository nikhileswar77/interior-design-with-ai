import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Palette,
  RefreshCw,
  Sparkles,
  SwatchBook,
  X,
} from 'lucide-react';
import { LIGHTING_PRESETS, getAssetById } from '../lib/catalog';
import { formatInr, inrToUsd, usdToInr } from '../lib/currency';
import {
  KIND_LABELS,
  MOODBOARD_COLOR_SWATCHES,
  MOODBOARD_ROOM_OPTIONS,
  MOODBOARD_STYLES,
  buildCuratedMoodboard,
  getReplacementOptions,
  type ReplacementOption,
} from '../lib/moodboard';
import type {
  MoodboardDocument,
  MoodboardElement,
  RoomCategory,
} from '../types/scene';
import { AssetThumb } from './AssetThumb';

interface MoodboardViewProps {
  activeRoomType: RoomCategory;
  activeRoomName: string;
  currentMoodboard: MoodboardDocument | null;
  onSaveMoodboard: (mb: MoodboardDocument) => void;
  onApplyToRoom: (mb: MoodboardDocument, placeAssets: boolean) => void;
}

export function MoodboardView({
  activeRoomType,
  activeRoomName,
  currentMoodboard,
  onSaveMoodboard,
  onApplyToRoom,
}: MoodboardViewProps) {
  const [style, setStyle] = useState(currentMoodboard?.style ?? 'Modern Luxury');
  const [roomType, setRoomType] = useState<RoomCategory>(currentMoodboard?.roomType ?? activeRoomType);
  const [preferredColors, setPreferredColors] = useState<string[]>(
    currentMoodboard?.preferredColors ?? ['#ECE8E0', '#8A7152']
  );
  const [customHex, setCustomHex] = useState('#6E7358');
  const [budgetInput, setBudgetInput] = useState(
    currentMoodboard?.budgetUsd ? String(usdToInr(currentMoodboard.budgetUsd)) : '300000'
  );
  const [notes, setNotes] = useState('');
  const [placeAssets, setPlaceAssets] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [board, setBoard] = useState<MoodboardDocument | null>(currentMoodboard);
  const [replacingElement, setReplacingElement] = useState<MoodboardElement | null>(null);

  const toggleColor = (hex: string) => {
    const clean = hex.toUpperCase();
    setPreferredColors((prev) =>
      prev.includes(clean)
        ? prev.filter((c) => c !== clean)
        : prev.length >= 6
          ? [...prev.slice(1), clean]
          : [...prev, clean]
    );
  };

  const handleAddCustomHex = () => {
    const clean = customHex.trim().toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(clean)) return;
    if (!preferredColors.includes(clean)) {
      setPreferredColors((prev) => [...prev.slice(-5), clean]);
    }
  };

  const parsedBudget = Number(budgetInput);
  const validBudget =
    Number.isFinite(parsedBudget) && parsedBudget > 0 ? inrToUsd(parsedBudget) : undefined;

  const handleGenerateAi = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/moodboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          style,
          roomType,
          preferredColors,
          budgetUsd: validBudget,
          notes,
        }),
      });
      const data = (await res.json()) as { moodboard?: MoodboardDocument; error?: string };
      if (!res.ok || !data.moodboard) {
        setErrorMsg(data.error ?? 'Unable to generate AI moodboard.');
        return;
      }
      setBoard(data.moodboard);
      onSaveMoodboard(data.moodboard);
    } catch {
      setErrorMsg('Network error reaching the moodboard generator.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateCurated = () => {
    setErrorMsg(null);
    const curated = buildCuratedMoodboard({
      style,
      roomType,
      preferredColors,
      budgetUsd: validBudget,
      notes,
    });
    setBoard(curated);
    onSaveMoodboard(curated);
  };

  const handleReplaceElement = (opt: ReplacementOption) => {
    if (!board || !replacingElement) return;
    const updatedElements = board.elements.map((el) => {
      if (el.id !== replacingElement.id) return el;
      return {
        ...el,
        title: opt.title,
        description: opt.subtitle,
        colorHex: opt.colorHex,
        secondaryHex: opt.secondaryHex,
        assetId: opt.assetId,
        floorMaterialId: opt.floorMaterialId,
        wallFinishId: opt.wallFinishId,
        variantId: opt.variantId,
        materialType: opt.materialType,
        estimatedPriceUsd: opt.estimatedPriceUsd,
        inLibrary: Boolean(opt.assetId || opt.floorMaterialId || opt.wallFinishId),
      };
    });
    const updated: MoodboardDocument = { ...board, elements: updatedElements };
    setBoard(updated);
    onSaveMoodboard(updated);
    setReplacingElement(null);
  };

  const handleElementColorChange = (elementId: string, colorHex: string) => {
    if (!board) return;
    const updated: MoodboardDocument = {
      ...board,
      elements: board.elements.map((el) => (el.id === elementId ? { ...el, colorHex } : el)),
    };
    setBoard(updated);
    onSaveMoodboard(updated);
  };

  const totalEstimatedInr =
    board?.elements.reduce(
      (sum, el) => sum + (el.estimatedPriceUsd ? usdToInr(el.estimatedPriceUsd) : 0),
      0
    ) ?? 0;
  const maxBudgetInr =
    Number.isFinite(parsedBudget) && parsedBudget > 0 ? Math.round(parsedBudget) : undefined;
  const isOverBudget =
    typeof maxBudgetInr === 'number' && maxBudgetInr > 0 && totalEstimatedInr > maxBudgetInr;
  const replacementOptions = replacingElement ? getReplacementOptions(replacingElement.kind) : [];

  return (
    <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 sm:py-10">
      <div className="mb-8 flex flex-col gap-3 border-b border-[#E0DAD0] pb-6 md:flex-row md:items-end md:justify-between dark:border-[#322F29]">
        <div>
          <p className="text-xs font-medium tracking-[0.12em] text-[#8A7152] uppercase dark:text-[#B59C7A]">
            Material &amp; Colour Direction
          </p>
          <h1 className="mt-1 font-display text-4xl font-medium text-[#1C1B19] sm:text-5xl dark:text-[#F2EFE9]">
            AI Moodboard Studio
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#5F5B53] dark:text-[#A6A096]">
            Coordinate wall colours, flooring, furniture, lighting, fabrics, and decor grounded in your GRUHABUDDY library. Apply the final board straight into{' '}
            <span className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">{activeRoomName}</span>.
          </p>
        </div>
        {board && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onApplyToRoom(board, placeAssets)}
              className="inline-flex items-center gap-2 rounded-sm bg-[#1C1B19] px-5 py-2.5 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
            >
              Apply to 3D Room
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-[360px_1fr]">
        {/* Left Briefing Form */}
        <section className="space-y-6 rounded-sm border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
          <div>
            <h2 className="text-xs font-medium tracking-[0.08em] text-[#8A7152] uppercase dark:text-[#B59C7A]">
              Design Style
            </h2>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {MOODBOARD_STYLES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStyle(s)}
                  className={`rounded-sm border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                    style === s
                      ? 'border-[#1C1B19] bg-[#1C1B19] text-[#F6F4F0] dark:border-[#F2EFE9] dark:bg-[#F2EFE9] dark:text-[#131311]'
                      : 'border-[#D8D1C6] text-[#1C1B19] hover:border-[#8A7152] dark:border-[#3B3730] dark:text-[#F2EFE9]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-[#EFECE6] pt-5 dark:border-[#2B2823]">
            <label className="block text-xs font-medium tracking-[0.08em] text-[#8A7152] uppercase dark:text-[#B59C7A]">
              Room Type
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value as RoomCategory)}
                className="mt-2 w-full rounded-sm border border-[#D8D1C6] bg-[#F9F7F3] px-3 py-2 text-sm font-normal normal-case tracking-normal text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              >
                {MOODBOARD_ROOM_OPTIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="border-t border-[#EFECE6] pt-5 dark:border-[#2B2823]">
            <h2 className="text-xs font-medium tracking-[0.08em] text-[#8A7152] uppercase dark:text-[#B59C7A]">
              Preferred Colours
            </h2>
            <div className="mt-2.5 grid grid-cols-4 gap-2">
              {MOODBOARD_COLOR_SWATCHES.map((sw) => {
                const active = preferredColors.includes(sw.hex.toUpperCase());
                return (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.label}
                    onClick={() => toggleColor(sw.hex)}
                    className={`flex flex-col items-center gap-1 rounded-sm border p-1.5 text-[10px] transition-colors cursor-pointer ${
                      active
                        ? 'border-[#1C1B19] bg-[#F6F4F0] dark:border-[#F2EFE9] dark:bg-[#24221E]'
                        : 'border-[#E0DAD0] hover:border-[#8A7152] dark:border-[#322F29]'
                    }`}
                  >
                    <span
                      className="h-6 w-full rounded-sm border border-black/15"
                      style={{ backgroundColor: sw.hex }}
                    />
                    <span className="w-full truncate text-center text-[#5F5B53] dark:text-[#A6A096]">
                      {sw.label.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-2">
              <input
                type="color"
                aria-label="Pick custom moodboard colour"
                value={customHex}
                onChange={(e) => setCustomHex(e.target.value)}
                className="h-8 w-10 cursor-pointer rounded-sm border border-[#D8D1C6] bg-transparent p-0.5"
              />
              <input
                type="text"
                value={customHex}
                onChange={(e) => setCustomHex(e.target.value)}
                className="w-24 rounded-sm border border-[#D8D1C6] bg-[#F9F7F3] px-2 py-1.5 font-mono text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
              <button
                type="button"
                onClick={handleAddCustomHex}
                className="rounded-sm border border-[#D8D1C6] px-2.5 py-1.5 text-xs font-medium text-[#1C1B19] hover:border-[#565A42] dark:border-[#3B3730] dark:text-[#F2EFE9] cursor-pointer"
              >
                Add
              </button>
            </div>
          </div>

          <div className="space-y-4 border-t border-[#EFECE6] pt-5 dark:border-[#2B2823]">
            <label className="block text-xs font-medium tracking-[0.08em] text-[#8A7152] uppercase dark:text-[#B59C7A]">
              Maximum Budget (₹ INR, optional)
              <input
                type="number"
                min="1000"
                step="5000"
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                placeholder="e.g. 300000"
                className="mt-2 w-full rounded-sm border border-[#D8D1C6] bg-[#F9F7F3] px-3 py-2 font-mono text-sm font-normal normal-case tracking-normal text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
            </label>
            <label className="block text-xs font-medium tracking-[0.08em] text-[#8A7152] uppercase dark:text-[#B59C7A]">
              Material / Atmosphere Notes
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Warm travertine tones, tactile bouclé, sculptural brass lighting…"
                className="mt-2 w-full rounded-sm border border-[#D8D1C6] bg-[#F9F7F3] px-3 py-2 text-xs font-normal normal-case tracking-normal text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
            </label>
          </div>

          {errorMsg && (
            <p className="rounded-sm border border-[#E0C8C5] bg-[#FBECEB] px-3 py-2 text-xs leading-relaxed text-[#7D2B24] dark:border-[#513230] dark:bg-[#2C1E1C] dark:text-[#E59890]">
              {errorMsg}
            </p>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateAi}
              className="flex w-full items-center justify-center gap-2 rounded-sm bg-[#1C1B19] px-4 py-2.5 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] disabled:opacity-55 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {busy ? 'Composing AI Moodboard…' : 'Generate AI Moodboard'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateCurated}
              className="flex w-full items-center justify-center gap-2 rounded-sm border border-[#D8D1C6] bg-white px-4 py-2 text-xs font-medium text-[#1C1B19] transition-colors hover:border-[#565A42] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9] cursor-pointer"
            >
              <SwatchBook className="h-3.5 w-3.5" />
              Build Curated Studio Board
            </button>
          </div>
        </section>

        {/* Right Moodboard Presentation Canvas */}
        <section className="space-y-6">
          {!board ? (
            <div className="flex min-h-[460px] flex-col items-center justify-center rounded-sm border border-dashed border-[#D8D1C6] bg-[#FBF9F5] p-10 text-center dark:border-[#322F29] dark:bg-[#181714]">
              <Palette className="h-8 w-8 text-[#8A7152] dark:text-[#B59C7A]" />
              <h2 className="mt-4 font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                Compose your architectural board
              </h2>
              <p className="mt-2 max-w-md text-sm text-[#5F5B53] dark:text-[#A6A096]">
                Choose your design style, room type, preferred colours, and budget to generate a coordinated material board linked directly to real 3D room finishes and furniture.
              </p>
              <button
                type="button"
                onClick={handleGenerateCurated}
                className="mt-6 inline-flex items-center gap-2 rounded-sm border border-[#1C1B19] px-5 py-2.5 text-xs font-medium text-[#1C1B19] hover:bg-[#1C1B19] hover:text-[#F6F4F0] dark:border-[#F2EFE9] dark:text-[#F2EFE9] dark:hover:bg-[#F2EFE9] dark:hover:text-[#131311] cursor-pointer"
              >
                <SwatchBook className="h-3.5 w-3.5" />
                Start with Curated Studio Board
              </button>
            </div>
          ) : (
            <>
              {/* Header Strip */}
              <div className="rounded-sm border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-sm border border-[#D8D1C6] px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] text-[#8A7152] dark:border-[#3B3730] dark:text-[#B59C7A]">
                        {board.source === 'ai' ? 'AI Generated' : 'Curated Studio Board'}
                      </span>
                      <span className="text-xs text-[#5F5B53] dark:text-[#A6A096]">
                        {board.style} · {board.roomType}
                      </span>
                    </div>
                    <h2 className="mt-2 font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      {board.title}
                    </h2>
                    <p className="mt-1.5 max-w-2xl text-sm text-[#5F5B53] dark:text-[#A6A096]">
                      {board.summary}
                    </p>
                  </div>
                  <div className="shrink-0 text-left sm:text-right">
                    <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-[#8A7152]">
                      Estimated Prices · Total
                    </p>
                    <p className="mt-0.5 font-mono text-2xl font-medium tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                      {formatInr(totalEstimatedInr)}
                    </p>
                    {maxBudgetInr ? (
                      <p
                        className={`text-[11px] font-medium ${
                          isOverBudget
                            ? 'text-[#9F3A26] dark:text-[#E88D7B]'
                            : 'text-[#4D6346] dark:text-[#96BA8B]'
                        }`}
                      >
                        {isOverBudget
                          ? `Budget Exceeded by ${formatInr(totalEstimatedInr - maxBudgetInr)}`
                          : `Within Budget · ${formatInr(maxBudgetInr - totalEstimatedInr)} left`}
                      </p>
                    ) : null}
                    <p className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                      Lighting: {LIGHTING_PRESETS.find((l) => l.id === board.suggestedLightingPreset)?.name}
                    </p>
                  </div>
                </div>

                {/* Coordinated Colour Ribbon */}
                <div className="mt-5 flex h-12 w-full overflow-hidden rounded-sm border border-[#E0DAD0] dark:border-[#322F29]">
                  {board.elements.map((el) => (
                    <div
                      key={`ribbon_${el.id}`}
                      title={`${el.label}: ${el.colorHex}`}
                      className="flex-1"
                      style={{ backgroundColor: el.colorHex }}
                    />
                  ))}
                </div>

                {/* Apply Bar */}
                <div className="mt-5 flex flex-col gap-3 border-t border-[#EFECE6] pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#2B2823]">
                  <label className="inline-flex items-center gap-2 text-xs text-[#5F5B53] dark:text-[#A6A096] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={placeAssets}
                      onChange={(e) => setPlaceAssets(e.target.checked)}
                    />
                    Also place / replace linked 3D furniture, lighting &amp; decor in room
                  </label>
                  <button
                    type="button"
                    onClick={() => onApplyToRoom(board, placeAssets)}
                    className="inline-flex items-center justify-center gap-2 rounded-sm bg-[#565A42] px-5 py-2 text-xs font-medium text-[#F6F4F0] hover:bg-[#1C1B19] dark:bg-[#B59C7A] dark:text-[#131311] cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Apply Moodboard to Editable 3D Room
                  </button>
                </div>
              </div>

              {/* Moodboard Element Grid */}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {board.elements.map((el) => {
                  const linkedAsset = el.assetId ? getAssetById(el.assetId) : undefined;
                  return (
                    <article
                      key={el.id}
                      className="flex flex-col overflow-hidden rounded-sm border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#1B1A17]"
                    >
                      <div className="relative flex h-40 w-full items-center justify-center overflow-hidden border-b border-[#EFECE6] bg-[#F2EEE7] dark:border-[#2B2823] dark:bg-[#23211C]">
                        {linkedAsset ? (
                          <AssetThumb
                            asset={linkedAsset}
                            variant={{
                              ...(linkedAsset.variants.find((v) => v.id === el.variantId) ??
                                linkedAsset.variants[0] ?? {
                                  id: el.id,
                                  label: el.title,
                                  color: el.colorHex,
                                }),
                              color: el.colorHex,
                              secondaryColor: el.secondaryHex ?? linkedAsset.variants[0]?.secondaryColor,
                            }}
                            className="h-full w-full"
                          />
                        ) : (
                          <div
                            className="h-full w-full"
                            style={{
                              background: el.secondaryHex
                                ? `linear-gradient(135deg, ${el.colorHex} 0%, ${el.colorHex} 60%, ${el.secondaryHex} 100%)`
                                : el.colorHex,
                            }}
                          />
                        )}
                        <span className="absolute left-2.5 top-2.5 rounded-sm bg-[#1C1B19]/80 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-[#F6F4F0]">
                          {KIND_LABELS[el.kind]}
                        </span>
                        {el.inLibrary && (
                          <span className="absolute right-2.5 top-2.5 rounded-sm bg-[#565A42] px-1.5 py-0.5 text-[10px] font-medium text-white">
                            In Library
                          </span>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col p-4">
                        <p className="text-[11px] text-[#8A7152] dark:text-[#B59C7A]">{el.label}</p>
                        <h3 className="mt-0.5 text-sm font-semibold text-[#1C1B19] dark:text-[#F2EFE9]">
                          {el.title}
                        </h3>
                        <p className="mt-1 flex-1 text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                          {el.description}
                        </p>

                        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EFECE6] pt-3 dark:border-[#2B2823]">
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              aria-label={`Change colour for ${el.title}`}
                              value={/^#[0-9a-fA-F]{6}$/.test(el.colorHex) ? el.colorHex : '#DED6C8'}
                              onChange={(e) => handleElementColorChange(el.id, e.target.value)}
                              className="h-6 w-6 cursor-pointer rounded-sm border border-[#D8D1C6] bg-transparent p-0"
                            />
                            <span className="font-mono text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                              {el.colorHex.toUpperCase()}
                            </span>
                            {el.estimatedPriceUsd !== undefined && (
                              <span className="ml-1 font-mono text-[11px] text-[#8A7152]">
                                Est. {formatInr(usdToInr(el.estimatedPriceUsd))}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setReplacingElement(el)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#D8D1C6] px-2.5 py-1 text-[11px] font-medium text-[#1C1B19] hover:border-[#565A42] dark:border-[#3B3730] dark:text-[#F2EFE9] cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Replace
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Architectural Recommendations */}
              {board.recommendations.length > 0 && (
                <div className="rounded-sm border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
                  <h3 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                    Styling &amp; Material Recommendations
                  </h3>
                  <ul className="mt-3 space-y-2 text-sm text-[#5F5B53] dark:text-[#A6A096]">
                    {board.recommendations.map((rec, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8A7152]" />
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-[11px] text-[#8E887E]">
                    All prices shown are <strong>Estimated Prices</strong> in INR (₹)—not verified market prices. Elements marked &ldquo;In Library&rdquo; apply directly inside the 3D Studio.
                  </p>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Replace Element Modal */}
      {replacingElement && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="replace-mb-title"
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-sm border border-[#E0DAD0] bg-[#F6F4F0] p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
            <div className="flex items-center justify-between border-b border-[#E0DAD0] pb-4 dark:border-[#322F29]">
              <div>
                <p className="text-[11px] uppercase tracking-[0.1em] text-[#8A7152]">
                  Replace {KIND_LABELS[replacingElement.kind]}
                </p>
                <h2
                  id="replace-mb-title"
                  className="mt-0.5 font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]"
                >
                  Choose an alternative for {replacingElement.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setReplacingElement(null)}
                aria-label="Close replacement picker"
                className="flex h-9 w-9 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid flex-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
              {replacementOptions.map((opt) => {
                const asset = opt.assetId ? getAssetById(opt.assetId) : undefined;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleReplaceElement(opt)}
                    className="flex items-center gap-3 rounded-sm border border-[#E0DAD0] bg-white p-3 text-left transition-colors hover:border-[#565A42] dark:border-[#322F29] dark:bg-[#131311] dark:hover:border-[#B59C7A] cursor-pointer"
                  >
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-sm border border-black/10 bg-[#F2EEE7]">
                      {asset ? (
                        <AssetThumb
                          asset={asset}
                          variant={
                            asset.variants.find((v) => v.id === opt.variantId) ??
                            asset.variants[0] ?? {
                              id: opt.id,
                              label: opt.title,
                              color: opt.colorHex,
                            }
                          }
                          className="h-full w-full"
                        />
                      ) : (
                        <div className="h-full w-full" style={{ backgroundColor: opt.colorHex }} />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[#1C1B19] dark:text-[#F2EFE9]">
                        {opt.title}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                        {opt.subtitle}
                      </p>
                      {opt.estimatedPriceUsd !== undefined && (
                        <p className="mt-1 font-mono text-[10px] text-[#8A7152]">
                          Est. {formatInr(usdToInr(opt.estimatedPriceUsd))}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
