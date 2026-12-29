import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  Columns2,
  Download,
  ImagePlus,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ComparisonImageEntry,
  ComparisonSourceKind,
  SavedComparison,
} from '../types/scene';

interface ComparisonModalProps {
  open: boolean;
  projectName: string;
  originalPhotoUrl?: string | null;
  baselineSnapshotUrl?: string | null;
  onCaptureLiveRender: () => string | null;
  onClose: () => void;
}

const SOURCE_BADGES: Record<ComparisonSourceKind, string> = {
  original_photo: 'Original Photo',
  baseline_3d: 'Initial 3D Snapshot',
  ai_preview: 'AI Image Preview (Not 3D)',
  render_3d: 'Live 3D Render (WebGL PBR)',
};

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load comparison image'));
    img.src = src;
  });
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const ir = img.width / img.height;
  const dr = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (ir > dr) {
    sw = img.height * dr;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / dr;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function comparisonsStorageKey(projectName: string): string {
  const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'room';
  return `gruhabuddy_comparisons_v1_${slug}`;
}

function readSavedComparisons(projectName: string): SavedComparison[] {
  try {
    const raw = localStorage.getItem(comparisonsStorageKey(projectName));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

function writeSavedComparisons(projectName: string, list: SavedComparison[]): boolean {
  try {
    localStorage.setItem(comparisonsStorageKey(projectName), JSON.stringify(list.slice(0, 6)));
    return true;
  } catch {
    // Trim oldest entries once if near quota
    try {
      localStorage.setItem(comparisonsStorageKey(projectName), JSON.stringify(list.slice(0, 2)));
      return true;
    } catch {
      return false;
    }
  }
}

async function toCompactJpeg(dataUrl: string, maxW = 760, quality = 0.78): Promise<string> {
  try {
    const img = await loadImageElement(dataUrl);
    const scale = Math.min(1, maxW / img.width);
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const ctx = c.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  } catch {
    return dataUrl;
  }
}

export function ComparisonModal({
  open,
  projectName,
  originalPhotoUrl,
  baselineSnapshotUrl,
  onCaptureLiveRender,
  onClose,
}: ComparisonModalProps) {
  const [splitPct, setSplitPct] = useState(50);
  const [layout, setLayout] = useState<'slider' | 'side_by_side'>('slider');
  const [dragging, setDragging] = useState(false);
  const [liveRenderUrl, setLiveRenderUrl] = useState<string | null>(null);
  const [uploadedOriginal, setUploadedOriginal] = useState<string | null>(null);
  const [uploadedAiPreview, setUploadedAiPreview] = useState<string | null>(null);
  const [beforeId, setBeforeId] = useState<string>('');
  const [afterId, setAfterId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [savedComparisons, setSavedComparisons] = useState<SavedComparison[]>(() =>
    readSavedComparisons(projectName)
  );

  const stageRef = useRef<HTMLDivElement | null>(null);
  const origInputRef = useRef<HTMLInputElement | null>(null);
  const aiInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSavedComparisons(readSavedComparisons(projectName));
  }, [projectName]);

  useEffect(() => {
    if (!open) return;
    setNotice(null);
    setSavedComparisons(readSavedComparisons(projectName));
    const fresh = onCaptureLiveRender();
    setLiveRenderUrl(fresh);
  }, [open, projectName]);

  const entries = useMemo<ComparisonImageEntry[]>(() => {
    const list: ComparisonImageEntry[] = [];
    const effectiveOriginal = uploadedOriginal ?? originalPhotoUrl;
    if (effectiveOriginal) {
      list.push({
        id: 'orig_photo',
        label: 'Original Room Photo',
        sourceKind: 'original_photo',
        dataUrl: effectiveOriginal,
        createdAt: new Date().toISOString(),
      });
    }
    if (baselineSnapshotUrl) {
      list.push({
        id: 'baseline_3d',
        label: 'Initial 3D Room Snapshot',
        sourceKind: 'baseline_3d',
        dataUrl: baselineSnapshotUrl,
        createdAt: new Date().toISOString(),
      });
    }
    if (uploadedAiPreview) {
      list.push({
        id: 'ai_preview',
        label: 'AI Design Preview Image',
        sourceKind: 'ai_preview',
        dataUrl: uploadedAiPreview,
        note: 'Flat AI concept image — not editable 3D geometry.',
        createdAt: new Date().toISOString(),
      });
    }
    if (liveRenderUrl) {
      list.push({
        id: 'render_3d',
        label: 'Current Live 3D Render',
        sourceKind: 'render_3d',
        dataUrl: liveRenderUrl,
        createdAt: new Date().toISOString(),
      });
    }
    return list;
  }, [originalPhotoUrl, uploadedOriginal, baselineSnapshotUrl, uploadedAiPreview, liveRenderUrl]);

  useEffect(() => {
    if (entries.length === 0) return;
    if (!entries.some((e) => e.id === beforeId)) {
      const preferredBefore =
        entries.find((e) => e.sourceKind === 'original_photo') ??
        entries.find((e) => e.sourceKind === 'baseline_3d') ??
        entries[0];
      setBeforeId(preferredBefore.id);
    }
    if (!entries.some((e) => e.id === afterId)) {
      const preferredAfter =
        entries.find((e) => e.sourceKind === 'render_3d') ??
        entries.find((e) => e.sourceKind === 'ai_preview') ??
        entries[entries.length - 1];
      setAfterId(preferredAfter.id);
    }
  }, [entries, beforeId, afterId]);

  if (!open) return null;

  const beforeEntry = entries.find((e) => e.id === beforeId) ?? entries[0];
  const afterEntry = entries.find((e) => e.id === afterId) ?? entries[entries.length - 1];

  const updateFromClientX = (clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(4, Math.min(96, pct)));
  };

  const handleFileUpload = (file: File | undefined, kind: 'orig' | 'ai') => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setNotice('Please choose a JPG, PNG, or WEBP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setNotice('Image must be under 10 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (kind === 'orig') {
          setUploadedOriginal(reader.result);
          setBeforeId('orig_photo');
        } else {
          setUploadedAiPreview(reader.result);
          setAfterId('ai_preview');
        }
        setNotice(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const buildCompositePng = async (): Promise<string | null> => {
    if (!beforeEntry || !afterEntry) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 980;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#F6F4F0';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Header
    ctx.fillStyle = '#8A7152';
    ctx.font = '600 18px sans-serif';
    ctx.fillText('GRUHABUDDY · BEFORE & AFTER COMPARISON', 48, 46);
    ctx.fillStyle = '#1C1B19';
    ctx.font = '500 30px Georgia, serif';
    ctx.fillText(projectName, 48, 82);

    const imgY = 108;
    const imgH = 790;
    const imgW = canvas.width - 96;
    const imgX = 48;

    const [imgBefore, imgAfter] = await Promise.all([
      loadImageElement(beforeEntry.dataUrl),
      loadImageElement(afterEntry.dataUrl),
    ]);

    if (layout === 'side_by_side') {
      const gap = 24;
      const halfW = (imgW - gap) / 2;
      drawCover(ctx, imgBefore, imgX, imgY, halfW, imgH);
      drawCover(ctx, imgAfter, imgX + halfW + gap, imgY, halfW, imgH);
      // Labels
      ctx.fillStyle = 'rgba(28,27,25,0.82)';
      ctx.fillRect(imgX + 16, imgY + 16, 300, 36);
      ctx.fillRect(imgX + halfW + gap + 16, imgY + 16, 340, 36);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 16px sans-serif';
      ctx.fillText(`BEFORE · ${SOURCE_BADGES[beforeEntry.sourceKind]}`, imgX + 28, imgY + 40);
      ctx.fillText(`AFTER · ${SOURCE_BADGES[afterEntry.sourceKind]}`, imgX + halfW + gap + 28, imgY + 40);
    } else {
      drawCover(ctx, imgAfter, imgX, imgY, imgW, imgH);
      const splitW = Math.round((splitPct / 100) * imgW);
      ctx.save();
      ctx.beginPath();
      ctx.rect(imgX, imgY, splitW, imgH);
      ctx.clip();
      drawCover(ctx, imgBefore, imgX, imgY, imgW, imgH);
      ctx.restore();

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(imgX + splitW - 2, imgY, 4, imgH);

      ctx.fillStyle = 'rgba(28,27,25,0.82)';
      ctx.fillRect(imgX + 16, imgY + 16, 310, 36);
      ctx.fillRect(imgX + imgW - 356, imgY + 16, 340, 36);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 16px sans-serif';
      ctx.fillText(`BEFORE · ${SOURCE_BADGES[beforeEntry.sourceKind]}`, imgX + 28, imgY + 40);
      ctx.fillText(`AFTER · ${SOURCE_BADGES[afterEntry.sourceKind]}`, imgX + imgW - 344, imgY + 40);
    }

    ctx.fillStyle = '#5F5B53';
    ctx.font = '400 14px sans-serif';
    ctx.fillText(
      `Captured ${new Date().toLocaleString()} · Source types are explicitly labeled. Flat AI previews are distinct from real-time WebGL 3D renders.`,
      48,
      942
    );

    return canvas.toDataURL('image/png');
  };

  const handleSaveAndDownload = async (download: boolean) => {
    if (!beforeEntry || !afterEntry) return;
    setSaving(true);
    setNotice(null);
    try {
      const composite = await buildCompositePng();
      if (!composite) {
        setNotice('Could not generate composite comparison.');
        return;
      }
      const thumb = await toCompactJpeg(composite);
      const saved: SavedComparison = {
        id: `cmp_${Date.now().toString(36)}`,
        projectName,
        beforeLabel: SOURCE_BADGES[beforeEntry.sourceKind],
        beforeSourceKind: beforeEntry.sourceKind,
        afterLabel: SOURCE_BADGES[afterEntry.sourceKind],
        afterSourceKind: afterEntry.sourceKind,
        thumbnailDataUrl: thumb,
        createdAt: new Date().toISOString(),
      };
      const nextList = [saved, ...savedComparisons].slice(0, 6);
      setSavedComparisons(nextList);
      const persisted = writeSavedComparisons(projectName, nextList);
      if (download) {
        const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'room';
        const link = document.createElement('a');
        link.href = composite;
        link.download = `${slug}-before-after.png`;
        link.click();
        setNotice(
          persisted
            ? 'Comparison captured, saved to this browser, and downloaded as PNG.'
            : 'Comparison downloaded as PNG (browser storage full — not persisted).'
        );
      } else {
        setNotice(
          persisted
            ? 'Comparison saved to this browser gallery below.'
            : 'Saved for this session only (browser storage quota reached).'
        );
      }
    } catch {
      setNotice('Unable to compose comparison PNG.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-sm border border-[#E0DAD0] bg-[#F6F4F0] p-5 sm:p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E0DAD0] pb-4 dark:border-[#322F29]">
          <div>
            <p className="text-xs font-medium text-[#8A7152] dark:text-[#B59C7A]">
              Before &amp; After Verification
            </p>
            <h2
              id="compare-modal-title"
              className="mt-0.5 font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]"
            >
              Interactive comparison studio
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison studio"
            className="flex h-9 w-9 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Controls Row */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-[#5F5B53] dark:text-[#A6A096]">
              Before:
              <select
                value={beforeEntry?.id ?? ''}
                onChange={(e) => setBeforeId(e.target.value)}
                className="rounded-sm border border-[#D8D1C6] bg-white px-2.5 py-1.5 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              >
                {entries.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label} ({SOURCE_BADGES[e.sourceKind]})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-[#5F5B53] dark:text-[#A6A096]">
              After:
              <select
                value={afterEntry?.id ?? ''}
                onChange={(e) => setAfterId(e.target.value)}
                className="rounded-sm border border-[#D8D1C6] bg-white px-2.5 py-1.5 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              >
                {entries.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label} ({SOURCE_BADGES[e.sourceKind]})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={origInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleFileUpload(e.target.files?.[0], 'orig')}
            />
            <input
              ref={aiInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleFileUpload(e.target.files?.[0], 'ai')}
            />
            <button
              type="button"
              onClick={() => origInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-sm border border-[#D8D1C6] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#1C1B19] hover:border-[#565A42] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9] cursor-pointer"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Add Photo
            </button>
            <button
              type="button"
              onClick={() => aiInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-sm border border-[#D8D1C6] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#1C1B19] hover:border-[#565A42] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9] cursor-pointer"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Add AI Preview
            </button>
            <button
              type="button"
              onClick={() => {
                const fresh = onCaptureLiveRender();
                if (fresh) {
                  setLiveRenderUrl(fresh);
                  setAfterId('render_3d');
                  setNotice('Refreshed live 3D render from viewport.');
                }
              }}
              className="inline-flex items-center gap-1 rounded-sm border border-[#D8D1C6] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#1C1B19] hover:border-[#565A42] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9] cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5" />
              Refresh 3D
            </button>
            <div className="flex rounded-sm border border-[#D8D1C6] bg-[#EFECE6] p-0.5 dark:border-[#3B3730] dark:bg-[#24221E]">
              <button
                type="button"
                onClick={() => setLayout('slider')}
                aria-label="Slider comparison view"
                className={`inline-flex items-center gap-1 rounded-sm px-2 py-1 text-[11px] font-medium cursor-pointer ${
                  layout === 'slider'
                    ? 'bg-white text-[#1C1B19] dark:bg-[#131311] dark:text-[#F2EFE9]'
                    : 'text-[#5F5B53] dark:text-[#A6A096]'
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
                Slider
              </button>
              <button
                type="button"
                onClick={() => setLayout('side_by_side')}
                aria-label="Side by side comparison view"
                className={`inline-flex items-center gap-1 rounded-sm px-2 py-1 text-[11px] font-medium cursor-pointer ${
                  layout === 'side_by_side'
                    ? 'bg-white text-[#1C1B19] dark:bg-[#131311] dark:text-[#F2EFE9]'
                    : 'text-[#5F5B53] dark:text-[#A6A096]'
                }`}
              >
                <Columns2 className="h-3 w-3" />
                Side by Side
              </button>
            </div>
          </div>
        </div>

        {/* Comparison Stage */}
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
          {beforeEntry && afterEntry ? (
            layout === 'slider' ? (
              <div
                ref={stageRef}
                role="slider"
                tabIndex={0}
                aria-label="Draggable before and after comparison slider"
                aria-valuemin={4}
                aria-valuemax={96}
                aria-valuenow={Math.round(splitPct)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') setSplitPct((p) => Math.max(4, p - 3));
                  if (e.key === 'ArrowRight') setSplitPct((p) => Math.min(96, p + 3));
                }}
                onPointerDown={(e) => {
                  setDragging(true);
                  updateFromClientX(e.clientX);
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (dragging) updateFromClientX(e.clientX);
                }}
                onPointerUp={() => setDragging(false)}
                onPointerCancel={() => setDragging(false)}
                className="relative aspect-[16/9] w-full cursor-ew-resize select-none overflow-hidden rounded-sm border border-[#E0DAD0] bg-[#131311] touch-none dark:border-[#322F29]"
              >
                <img
                  src={afterEntry.dataUrl}
                  alt={afterEntry.label}
                  draggable={false}
                  className="h-full w-full object-contain"
                />
                <div
                  className="absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  <img
                    src={beforeEntry.dataUrl}
                    alt={beforeEntry.label}
                    draggable={false}
                    className="h-full w-full object-contain"
                  />
                </div>

                {/* Handle */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow"
                  style={{ left: `${splitPct}%` }}
                >
                  <div className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#D8D1C6] bg-[#1C1B19] text-white shadow-md">
                    <ArrowLeftRight className="h-4 w-4" />
                  </div>
                </div>

                <span className="pointer-events-none absolute left-3 top-3 rounded-sm bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white">
                  Before · {SOURCE_BADGES[beforeEntry.sourceKind]}
                </span>
                <span className="pointer-events-none absolute right-3 top-3 rounded-sm bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white">
                  After · {SOURCE_BADGES[afterEntry.sourceKind]}
                </span>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <figure className="relative overflow-hidden rounded-sm border border-[#E0DAD0] bg-[#131311] dark:border-[#322F29]">
                  <img
                    src={beforeEntry.dataUrl}
                    alt={beforeEntry.label}
                    className="aspect-[16/10] w-full object-contain"
                  />
                  <figcaption className="absolute left-2.5 top-2.5 rounded-sm bg-black/75 px-2 py-0.5 text-[11px] font-medium text-white">
                    Before · {SOURCE_BADGES[beforeEntry.sourceKind]}
                  </figcaption>
                </figure>
                <figure className="relative overflow-hidden rounded-sm border border-[#E0DAD0] bg-[#131311] dark:border-[#322F29]">
                  <img
                    src={afterEntry.dataUrl}
                    alt={afterEntry.label}
                    className="aspect-[16/10] w-full object-contain"
                  />
                  <figcaption className="absolute left-2.5 top-2.5 rounded-sm bg-black/75 px-2 py-0.5 text-[11px] font-medium text-white">
                    After · {SOURCE_BADGES[afterEntry.sourceKind]}
                  </figcaption>
                </figure>
              </div>
            )
          ) : (
            <div className="flex h-64 items-center justify-center rounded-sm border border-dashed border-[#D8D1C6] text-xs text-[#5F5B53]">
              Upload a room photo or capture a 3D render to compare.
            </div>
          )}

          {notice && (
            <p className="mt-3 rounded-sm border border-[#C9D2C0] bg-[#EEF2EA] px-3 py-2 text-xs text-[#3D4A34] dark:border-[#3F4A36] dark:bg-[#1E231A] dark:text-[#C8D4BC]">
              {notice}
            </p>
          )}

          {/* Saved Comparisons Strip */}
          {savedComparisons.length > 0 && (
            <div className="mt-4 border-t border-[#E0DAD0] pt-4 dark:border-[#322F29]">
              <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-[#8A7152]">
                Saved comparisons (this session)
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {savedComparisons.map((cmp) => (
                  <div
                    key={cmp.id}
                    className="group relative overflow-hidden rounded-sm border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#131311]"
                  >
                    <img
                      src={cmp.thumbnailDataUrl}
                      alt={`${cmp.beforeLabel} vs ${cmp.afterLabel}`}
                      className="aspect-[16/10] w-full object-cover"
                    />
                    <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                      <span className="truncate">
                        {cmp.beforeLabel} → {cmp.afterLabel}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <a
                          href={cmp.thumbnailDataUrl}
                          download={`${cmp.id}.png`}
                          aria-label="Download saved comparison"
                          className="text-[#1C1B19] hover:text-[#565A42] dark:text-[#F2EFE9]"
                        >
                          <Download className="h-3 w-3" />
                        </a>
                        <button
                          type="button"
                          aria-label="Delete saved comparison"
                          onClick={() => {
                            const next = savedComparisons.filter((item) => item.id !== cmp.id);
                            setSavedComparisons(next);
                            writeSavedComparisons(projectName, next);
                          }}
                          className="text-[#8E887E] hover:text-[#9A3A31] cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-4 flex flex-col gap-3 border-t border-[#E0DAD0] pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#322F29]">
          <p className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
            Source badges explicitly distinguish original photographs, flat AI image previews, and real-time WebGL 3D renders.
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={saving || !beforeEntry || !afterEntry}
              onClick={() => void handleSaveAndDownload(false)}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#D8D1C6] bg-white px-3.5 py-2 text-xs font-medium text-[#1C1B19] hover:border-[#565A42] disabled:opacity-45 dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9] cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              Save Snapshot
            </button>
            <button
              type="button"
              disabled={saving || !beforeEntry || !afterEntry}
              onClick={() => void handleSaveAndDownload(true)}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#1C1B19] px-4 py-2 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] disabled:opacity-45 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Capture &amp; Download PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
