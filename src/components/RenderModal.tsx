import { useEffect, useState } from 'react';
import { Camera, Download, FileText, X } from 'lucide-react';
import {
  CEILING_FINISHES,
  FLOOR_MATERIALS,
  LIGHTING_PRESETS,
  WALL_PALETTE,
} from '../lib/catalog';
import {
  formatInr,
  getBudgetStatusLabel,
  getItemUnitPriceInr,
  hasCustomItemPrice,
} from '../lib/currency';
import { generateDesignReportPdf } from '../lib/pdfReport';
import type {
  BudgetBreakdown,
  MeasurementUnit,
  MoodboardDocument,
  RenderOutputResolution,
  RenderQuality,
  RenderSettings,
  SceneDocument,
} from '../types/scene';
import type { RenderCapabilities } from '../three/RoomViewport';

interface RenderModalProps {
  open: boolean;
  defaultQuality: RenderQuality;
  renderSettings?: RenderSettings;
  scene: SceneDocument;
  budget: BudgetBreakdown;
  unit?: MeasurementUnit;
  moodboard?: MoodboardDocument | null;
  originalPhotoUrl?: string | null;
  beforeDataUrl?: string | null;
  onClose: () => void;
  onCapture: (quality: RenderQuality, resolution?: RenderOutputResolution) => string | null;
  onCaptureAdditionalViews?: (quality: RenderQuality) => { label: string; dataUrl: string }[];
  getCapabilities?: () => RenderCapabilities;
  onOpenFullCompare?: () => void;
}

const QUALITY_INFO: { id: RenderQuality; label: string; note: string }[] = [
  { id: 'draft', label: 'Draft', note: 'Fast editing pass · 1024px shadows' },
  { id: 'high', label: 'High Quality', note: 'Enhanced lighting, normal/AO maps & soft shadows' },
  { id: 'ultra', label: 'Ultra Presentation', note: 'Max practical PBR shadows, IBL & glass transmission' },
];

const RESOLUTION_INFO: { id: RenderOutputResolution; label: string }[] = [
  { id: 'viewport', label: 'Viewport' },
  { id: '1080p', label: '1080p' },
  { id: '4k', label: '4K' },
];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPresentationReportHtml(
  scene: SceneDocument,
  budget: BudgetBreakdown,
  imageDataUrl: string,
  qualityLabel: string
): string {
  const floorArea = (scene.dimensions.width * scene.dimensions.length).toFixed(1);
  const floorLabel =
    FLOOR_MATERIALS.find((f) => f.id === scene.surfaces.floorMaterial)?.name ??
    scene.surfaces.floorMaterial;
  const wallLabel =
    WALL_PALETTE.find((w) => w.id === scene.surfaces.wallFinish)?.name ??
    scene.surfaces.wallFinish;
  const ceilingLabel =
    CEILING_FINISHES.find((c) => c.id === scene.surfaces.ceilingFinish)?.name ??
    scene.surfaces.ceilingFinish;
  const lightingLabel =
    LIGHTING_PRESETS.find((l) => l.id === scene.lighting.preset)?.name ??
    scene.lighting.preset;

  const visibleItems = scene.items.filter((i) => !i.hidden);

  // Build deduplicated room colour palette for presentation sheet
  const paletteEntries: { label: string; hex: string }[] = [
    { label: 'Main wall', hex: scene.surfaces.wallColor },
  ];
  if (scene.surfaces.walls) {
    (['north', 'south', 'east', 'west'] as const).forEach((side) => {
      const cfg = scene.surfaces.walls?.[side];
      if (cfg?.color && cfg.color.toUpperCase() !== scene.surfaces.wallColor.toUpperCase()) {
        paletteEntries.push({ label: `${side[0].toUpperCase()}${side.slice(1)} wall`, hex: cfg.color });
      }
    });
  } else if (scene.surfaces.accentWallColor && scene.surfaces.accentWallSide) {
    paletteEntries.push({ label: 'Accent wall', hex: scene.surfaces.accentWallColor });
  }
  if (scene.surfaces.floorColorTint && scene.surfaces.floorColorTint.toUpperCase() !== '#FFFFFF') {
    paletteEntries.push({ label: 'Floor tint', hex: scene.surfaces.floorColorTint });
  }
  paletteEntries.push({ label: 'Ceiling', hex: scene.surfaces.ceilingColor });
  const seenHex = new Set(paletteEntries.map((p) => p.hex.toUpperCase()));
  for (const item of visibleItems) {
    const h = item.color.toUpperCase();
    if (!seenHex.has(h) && paletteEntries.length < 10) {
      seenHex.add(h);
      paletteEntries.push({ label: item.name, hex: h });
    }
  }
  const paletteHtml = paletteEntries
    .map(
      (p) => `<div class="swatch"><span class="chip" style="background:${escapeHtml(p.hex)}"></span><div class="swatch-lbl">${escapeHtml(p.label)}</div><div class="swatch-hex mono">${escapeHtml(p.hex.toUpperCase())}</div></div>`
    )
    .join('');
  const rowsHtml =
    visibleItems.length === 0
      ? `<tr><td colspan="5" class="muted">No visible items in room.</td></tr>`
      : visibleItems
          .map((item) => {
            const hasCustom = hasCustomItemPrice(item);
            const effInr = getItemUnitPriceInr(item);
            const dims = `${item.dimensions.width.toFixed(2)}×${item.dimensions.depth.toFixed(2)}×${item.dimensions.height.toFixed(2)} m`;
            return `<tr>
              <td><strong>${escapeHtml(item.name)}</strong>${item.locked ? ' <span class="tag">Locked</span>' : ''}</td>
              <td class="cap">${escapeHtml(item.category)}</td>
              <td class="mono">${dims}</td>
              <td>${hasCustom ? 'User-entered' : 'Estimated Price'}</td>
              <td class="mono right">${formatInr(effInr)}</td>
            </tr>`;
          })
          .join('');

  const generatedDate = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const targetRow =
    budget.targetBudgetInr !== undefined
      ? `<div class="sum-row"><span>Maximum budget</span><span class="mono">${formatInr(budget.targetBudgetInr)}</span></div>
         <div class="sum-row"><span>Budget status</span><span>${getBudgetStatusLabel(budget.budgetStatus)}</span></div>
         <div class="sum-row ${budget.overBudget ? 'over' : 'ok'}"><span>${budget.overBudget ? 'Exceeded by' : 'Remaining budget'}</span><span class="mono">${formatInr(Math.abs(budget.remainingInr ?? 0))}</span></div>`
      : '';

  const installRow =
    budget.installationInr > 0
      ? `<div class="sum-row"><span>Estimated installation (12%)</span><span class="mono">${formatInr(budget.installationInr)}</span></div>`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(scene.name)} — GruhaBuddy Design Presentation</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1C1B19; background: #F6F4F0; line-height: 1.5; }
  .sheet { max-width: 960px; margin: 28px auto; background: #FFFFFF; border: 1px solid #E0DAD0; padding: 40px 44px; }
  .eyebrow { font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #8A7152; margin: 0; }
  h1 { font-family: Georgia, "Times New Roman", serif; font-weight: 500; font-size: 36px; margin: 6px 0 4px; }
  .sub { font-size: 13px; color: #5F5B53; margin: 0; }
  .header { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; border-bottom: 1px solid #E0DAD0; padding-bottom: 20px; }
  .meta { text-align: right; font-size: 12px; color: #5F5B53; }
  .hero { margin: 24px 0 28px; border: 1px solid #E0DAD0; background: #EAE6DE; }
  .hero img { display: block; width: 100%; height: auto; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 28px; }
  .spec { border: 1px solid #E0DAD0; background: #F9F7F3; padding: 12px 14px; }
  .spec .lbl { font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: #8A7152; }
  .spec .val { font-size: 14px; font-weight: 600; margin-top: 4px; }
  h2 { font-family: Georgia, "Times New Roman", serif; font-weight: 500; font-size: 22px; margin: 28px 0 12px; padding-bottom: 6px; border-bottom: 1px solid #EFECE6; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #5F5B53; border-bottom: 1px solid #D8D1C6; padding: 8px 6px; }
  td { border-bottom: 1px solid #EFECE6; padding: 9px 6px; vertical-align: top; }
  .right { text-align: right; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
  .cap { text-transform: capitalize; }
  .muted { color: #5F5B53; font-style: italic; }
  .tag { display: inline-block; margin-left: 6px; font-size: 10px; padding: 1px 5px; border: 1px solid #D8D1C6; color: #8A7152; }
  .summary { max-width: 420px; margin-left: auto; margin-top: 18px; border: 1px solid #E0DAD0; background: #F9F7F3; padding: 16px 18px; font-size: 13px; }
  .sum-row { display: flex; justify-content: space-between; padding: 4px 0; }
  .sum-total { border-top: 1px solid #D8D1C6; margin-top: 8px; padding-top: 10px; font-weight: 700; font-size: 16px; }
  .over { color: #9A3A31; font-weight: 600; }
  .ok { color: #4A5A3F; font-weight: 600; }
  .swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 10px; margin-bottom: 24px; }
  .swatch { border: 1px solid #E0DAD0; background: #F9F7F3; padding: 8px; }
  .chip { display: block; height: 32px; width: 100%; border: 1px solid rgba(0,0,0,0.12); margin-bottom: 6px; }
  .swatch-lbl { font-size: 11px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .swatch-hex { font-size: 10px; color: #5F5B53; }
  .note { margin-top: 28px; font-size: 11px; color: #5F5B53; border-top: 1px solid #EFECE6; padding-top: 14px; }
  @media print {
    body { background: #FFFFFF; }
    .sheet { margin: 0; border: none; padding: 0; max-width: none; }
    .hero img { max-height: 460px; object-fit: contain; }
  }
</style>
</head>
<body>
  <main class="sheet">
    <header class="header">
      <div>
        <p class="eyebrow">GruhaBuddy · Design Presentation</p>
        <h1>${escapeHtml(scene.name)}</h1>
        <p class="sub">${escapeHtml(scene.roomType)} room · ${scene.dimensions.width.toFixed(1)} × ${scene.dimensions.length.toFixed(1)} × ${scene.dimensions.height.toFixed(1)} m (${floorArea} m²)</p>
      </div>
      <div class="meta">
        <div>${escapeHtml(generatedDate)}</div>
        <div>Capture: ${escapeHtml(qualityLabel)}</div>
      </div>
    </header>

    <figure class="hero">
      <img src="${imageDataUrl}" alt="${escapeHtml(scene.name)} rendered view" />
    </figure>

    <section class="grid">
      <div class="spec"><div class="lbl">Walls</div><div class="val">${escapeHtml(wallLabel)} (${escapeHtml(scene.surfaces.wallColor)})</div></div>
      <div class="spec"><div class="lbl">Flooring</div><div class="val">${escapeHtml(floorLabel)}</div></div>
      <div class="spec"><div class="lbl">Ceiling</div><div class="val">${escapeHtml(ceilingLabel)}</div></div>
      <div class="spec"><div class="lbl">Lighting</div><div class="val">${escapeHtml(lightingLabel)}</div></div>
    </section>

    <h2>Colour & Finish Palette</h2>
    <section class="swatches">${paletteHtml}</section>

    <h2>Furniture & Lighting Schedule</h2>
    <table>
      <thead>
        <tr>
          <th>Piece</th>
          <th>Category</th>
          <th>Dimensions (W×D×H)</th>
          <th>Price Source</th>
          <th class="right">Est. Amount (₹ INR)</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <section class="summary">
      <div class="sum-row"><span>Furniture &amp; decor</span><span class="mono">${formatInr(budget.furnitureInr)}</span></div>
      <div class="sum-row"><span>Lighting</span><span class="mono">${formatInr(budget.lightingInr)}</span></div>
      <div class="sum-row"><span>Flooring (${floorArea} m²)</span><span class="mono">${formatInr(budget.flooringInr)}</span></div>
      <div class="sum-row"><span>Wall finishes</span><span class="mono">${formatInr(budget.wallFinishInr)}</span></div>
      ${installRow}
      <div class="sum-row sum-total"><span>Total estimated cost</span><span class="mono">${formatInr(budget.totalInr)}</span></div>
      ${targetRow}
    </section>

    <p class="note">
      Image captured with real-time WebGL PBR rasterization and ACES Filmic tone mapping (not offline ray tracing). All prices labeled "Estimated Prices" are indicative estimates in Indian Rupees (₹ INR) calculated application-side and are not verified market or vendor quotes. Open this file in any browser and use Print → Save as PDF for client sharing.
    </p>
  </main>
</body>
</html>`;
}

export function RenderModal({
  open,
  defaultQuality,
  renderSettings,
  scene,
  budget,
  unit = 'metric',
  moodboard,
  originalPhotoUrl,
  beforeDataUrl,
  onClose,
  onCapture,
  onCaptureAdditionalViews,
  getCapabilities,
  onOpenFullCompare,
}: RenderModalProps) {
  const [quality, setQuality] = useState<RenderQuality>(defaultQuality);
  const [resolution, setResolution] = useState<RenderOutputResolution>('1080p');
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [captureStage, setCaptureStage] = useState('Preparing lighting & tone mapping…');
  const [progressPct, setProgressPct] = useState(0);
  const [compareMode, setCompareMode] = useState(false);
  const [splitPct, setSplitPct] = useState(50);
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  const caps = open && getCapabilities ? getCapabilities() : null;

  const runCapture = (q: RenderQuality, res: RenderOutputResolution = resolution) => {
    setQuality(q);
    setResolution(res);
    setCapturing(true);
    setReportNotice(null);
    setCaptureStage('Preparing lighting, PBR maps & tone mapping…');
    setProgressPct(35);
    window.setTimeout(() => {
      const resLabel =
        res === '4k' && caps && !caps.supports4k
          ? 'capped HD frame'
          : res === '4k'
            ? '3840×2160 frame'
            : res === '1080p'
              ? '1080p frame'
              : 'viewport frame';
      setCaptureStage(`Capturing ${resLabel}…`);
      setProgressPct(75);
      const url = onCapture(q, res);
      setDataUrl(url);
      setProgressPct(100);
      setCapturing(false);
    }, 60);
  };

  useEffect(() => {
    if (open) {
      setCompareMode(false);
      setSplitPct(50);
      setReportNotice(null);
      const initialRes: RenderOutputResolution = defaultQuality === 'ultra' ? '4k' : '1080p';
      runCapture(defaultQuality, initialRes);
    } else {
      setDataUrl(null);
      setProgressPct(0);
    }
  }, [open]);

  if (!open) return null;

  const canCompare = Boolean(beforeDataUrl && dataUrl && beforeDataUrl !== dataUrl);
  const projectSlug = scene.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'gruhabuddy-room';
  const qualityLabel = QUALITY_INFO.find((q) => q.id === quality)?.label ?? quality;

  const handleDownloadPng = () => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${projectSlug}-${quality}-${resolution}.png`;
    link.click();
  };

  const handleExportReport = () => {
    if (!dataUrl) return;
    const html = buildPresentationReportHtml(scene, budget, dataUrl, qualityLabel);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${projectSlug}-presentation.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    setReportNotice(`Downloaded ${projectSlug}-presentation.html.`);
  };

  const handleDownloadPdf = () => {
    if (!dataUrl) return;
    try {
      const extraViews = onCaptureAdditionalViews ? onCaptureAdditionalViews(quality) : [];
      const fileName = generateDesignReportPdf({
        scene,
        budget,
        unit,
        heroRenderUrl: dataUrl,
        additionalViews: extraViews,
        originalPhotoUrl,
        moodboard,
        qualityLabel,
      });
      setReportNotice(`Downloaded architectural PDF report: ${fileName}`);
    } catch {
      setReportNotice('Unable to build the PDF report right now. Please try again.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="render-modal-title"
    >
      <div className="w-full max-w-3xl rounded-sm border border-[#E0DAD0] bg-[#F6F4F0] p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
        <div className="flex items-start justify-between gap-4 border-b border-[#E0DAD0] pb-4 dark:border-[#322F29]">
          <div>
            <p className="text-xs font-medium text-[#8A7152] dark:text-[#B59C7A]">
              Real-Time WebGL PBR Capture
            </p>
            <h2
              id="render-modal-title"
              className="mt-1 font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]"
            >
              Visualization & presentation
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close render preview"
            className="flex h-9 w-9 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {QUALITY_INFO.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => runCapture(opt.id, resolution)}
              className={`rounded-sm border px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                quality === opt.id
                  ? 'border-[#1C1B19] bg-[#1C1B19] text-[#F6F4F0] dark:border-[#F2EFE9] dark:bg-[#F2EFE9] dark:text-[#131311]'
                  : 'border-[#D8D1C6] text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#F2EFE9] dark:hover:bg-[#24221E]'
              }`}
            >
              <span className="font-medium">{opt.label}</span>
            </button>
          ))}

          <span className="mx-1 h-4 w-px bg-[#D8D1C6] dark:bg-[#3B3730]" aria-hidden="true" />

          {RESOLUTION_INFO.map((resOpt) => (
            <button
              key={resOpt.id}
              type="button"
              onClick={() => runCapture(quality, resOpt.id)}
              title={
                resOpt.id === '4k' && caps && !caps.supports4k
                  ? 'GPU reports limited resolution — adapts automatically'
                  : `Capture at ${resOpt.label}`
              }
              className={`rounded-sm border px-2.5 py-1.5 font-mono text-[11px] font-medium transition-colors cursor-pointer ${
                resolution === resOpt.id
                  ? 'border-[#565A42] bg-[#565A42] text-[#F6F4F0] dark:border-[#B59C7A] dark:bg-[#B59C7A] dark:text-[#131311]'
                  : 'border-[#D8D1C6] text-[#5F5B53] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#A6A096] dark:hover:bg-[#24221E]'
              }`}
            >
              {resOpt.label}
            </button>
          ))}

          {canCompare && (
            <button
              type="button"
              onClick={() => setCompareMode((prev) => !prev)}
              className={`rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                compareMode
                  ? 'border-[#565A42] bg-[#565A42] text-[#F6F4F0] dark:border-[#B59C7A] dark:bg-[#B59C7A] dark:text-[#131311]'
                  : 'border-[#D8D1C6] text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#F2EFE9] dark:hover:bg-[#24221E]'
              }`}
            >
              {compareMode ? 'Exit compare' : 'Before / After'}
            </button>
          )}
        </div>
        <p className="mt-2 text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
          {QUALITY_INFO.find((q) => q.id === quality)?.note}
          {resolution === '4k' && caps && !caps.supports4k
            ? ' · Adaptive cap active on this GPU/software renderer.'
            : resolution === '4k'
              ? ' · 3840×2160 export enabled.'
              : ''}
        </p>

        <div className="relative mt-4 flex aspect-[16/9] w-full items-center justify-center overflow-hidden border border-[#E0DAD0] bg-[#EAE6DE] dark:border-[#322F29] dark:bg-[#131311]">
          {capturing ? (
            <div className="flex w-64 flex-col items-center gap-2.5 text-xs text-[#5F5B53] dark:text-[#A6A096]">
              <Camera className="h-4 w-4 text-[#8A7152]" />
              <span>{captureStage}</span>
              <div className="h-1 w-full overflow-hidden rounded-full bg-[#D8D1C6] dark:bg-[#2A2823]">
                <div
                  className="h-full bg-[#565A42] transition-all duration-150 dark:bg-[#B59C7A]"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          ) : dataUrl ? (
            compareMode && beforeDataUrl ? (
              <div className="relative h-full w-full select-none">
                <img
                  src={dataUrl}
                  alt={`${scene.name} updated render`}
                  className="h-full w-full object-contain"
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  <img
                    src={beforeDataUrl}
                    alt={`${scene.name} initial snapshot`}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 w-px bg-white/90 shadow-sm"
                  style={{ left: `${splitPct}%` }}
                />
                <span className="pointer-events-none absolute left-3 top-3 rounded-sm bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white">
                  Before
                </span>
                <span className="pointer-events-none absolute right-3 top-3 rounded-sm bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white">
                  After
                </span>
              </div>
            ) : (
              <img
                src={dataUrl}
                alt={`${scene.name} ${qualityLabel} render`}
                className="h-full w-full object-contain"
              />
            )
          ) : (
            <p className="text-xs text-[#5F5B53] dark:text-[#A6A096]">
              Render preview unavailable. Keep the 3D viewport visible and try again.
            </p>
          )}
        </div>

        {compareMode && canCompare && (
          <div className="mt-3 flex items-center gap-3 text-xs text-[#5F5B53] dark:text-[#A6A096]">
            <span>Before</span>
            <input
              type="range"
              min="5"
              max="95"
              value={splitPct}
              aria-label="Before and after comparison position"
              onChange={(e) => setSplitPct(Number(e.target.value))}
              className="flex-1"
            />
            <span>After</span>
          </div>
        )}

        {reportNotice && (
          <p className="mt-3 rounded-sm border border-[#C9D2C0] bg-[#EEF2EA] px-3 py-2 text-xs text-[#3D4A34] dark:border-[#3F4A36] dark:bg-[#1E231A] dark:text-[#C8D4BC]">
            {reportNotice}
          </p>
        )}

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-xs text-[11px] leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
            Real-time PBR rasterization with ACES Filmic tone mapping (not offline ray tracing)
            {renderSettings
              ? ` · ${renderSettings.shadowResolution}px shadows · ${Math.round(renderSettings.reflectionIntensity * 100)}% IBL.`
              : '.'}
          </p>
          <div className="flex flex-wrap shrink-0 items-center gap-2">
            {onOpenFullCompare && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFullCompare();
                }}
                className="rounded-sm border border-[#D8D1C6] bg-white px-3 py-2 text-xs font-medium text-[#1C1B19] hover:border-[#565A42] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9] whitespace-nowrap cursor-pointer"
              >
                Full Compare
              </button>
            )}
            <button
              type="button"
              disabled={!dataUrl}
              onClick={handleExportReport}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-sm border border-[#D8D1C6] bg-white px-3 py-2 text-xs font-medium text-[#1C1B19] transition-colors hover:border-[#565A42] disabled:opacity-45 dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9] dark:hover:border-[#B59C7A] whitespace-nowrap cursor-pointer"
            >
              HTML
            </button>
            <button
              type="button"
              disabled={!dataUrl}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#565A42] bg-[#565A42] px-3.5 py-2 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#1C1B19] disabled:opacity-45 dark:border-[#B59C7A] dark:bg-[#B59C7A] dark:text-[#131311] whitespace-nowrap cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              disabled={!dataUrl}
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#1C1B19] px-4 py-2 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] disabled:opacity-45 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Download PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
