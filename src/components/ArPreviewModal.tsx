import { useEffect, useState } from 'react';
import { Compass, Download, Eye, Info, Smartphone, X } from 'lucide-react';
import { getAssetById } from '../lib/catalog';
import { exportAssetToGlb } from '../three/assetEngine';
import type { CameraViewMode, SceneItem } from '../types/scene';

interface ArPreviewModalProps {
  open: boolean;
  selectedItem: SceneItem | null;
  onClose: () => void;
  onStartViewMode: (mode: CameraViewMode) => void;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function ArPreviewModal({
  open,
  selectedItem,
  onClose,
  onStartViewMode,
}: ArPreviewModalProps) {
  const [arSupported, setArSupported] = useState<boolean | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open) {
      setExportStatus(null);
      return;
    }
    let active = true;
    const xr = (
      navigator as Navigator & { xr?: { isSessionSupported: (mode: string) => Promise<boolean> } }
    ).xr;
    if (xr && typeof xr.isSessionSupported === 'function') {
      xr.isSessionSupported('immersive-ar')
        .then((ok) => {
          if (active) setArSupported(ok);
        })
        .catch(() => {
          if (active) setArSupported(false);
        });
    } else {
      setArSupported(false);
    }
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const catalogAsset = selectedItem ? getAssetById(selectedItem.assetId) : undefined;
  const canExportGlb = Boolean(selectedItem && catalogAsset && catalogAsset.modelId);

  const handleExportGlb = async () => {
    if (!selectedItem || !catalogAsset) return;
    setExporting(true);
    setExportStatus(null);
    try {
      const result = await exportAssetToGlb(catalogAsset, {
        id: selectedItem.variantId || 'custom',
        label: selectedItem.variantId || 'Custom',
        color: selectedItem.color,
        secondaryColor: selectedItem.secondaryColor,
      });
      setExportStatus({
        kind: 'ok',
        text: `Exported ${result.filename} (${formatBytes(result.bytes)}). Ready for Android Scene Viewer or AR tools.`,
      });
    } catch {
      setExportStatus({
        kind: 'err',
        text: 'Could not export this item to GLB in the current browser context.',
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ar-modal-title"
    >
      <div className="w-full max-w-xl rounded-sm border border-[#E0DAD0] bg-[#F6F4F0] p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
        <div className="flex items-start justify-between gap-4 border-b border-[#E0DAD0] pb-4 dark:border-[#322F29]">
          <div>
            <p className="text-xs font-medium text-[#8A7152] dark:text-[#B59C7A]">
              Immersive Preview
            </p>
            <h2
              id="ar-modal-title"
              className="mt-1 font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]"
            >
              AR & walkthrough modes
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close immersive preview"
            className="flex h-9 w-9 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex items-start gap-3 border border-[#E0DAD0] bg-white p-4 text-xs leading-relaxed text-[#5F5B53] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#A6A096]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#8A7152]" />
          <div>
            <p className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
              WebXR AR status:{' '}
              {arSupported === null
                ? 'Checking device support…'
                : arSupported
                  ? 'Immersive AR advertised by browser'
                  : 'Not supported on this browser/device'}
            </p>
            <p className="mt-1">
              {arSupported
                ? 'This browser reports WebXR immersive-ar support. In-browser live camera placement requires an active plane-tracking session, which is not enabled here; export a real .glb file below for native AR viewers.'
                : 'Live camera AR is unavailable in desktop or standard browsers without WebXR AR hardware. You can export the selected 3D furniture piece as a real .glb model for mobile AR viewers, or explore immediately with Walkthrough and 360° orbit.'}
            </p>
          </div>
        </div>

        {/* Real GLB Export for AR */}
        <div className="mt-4 border border-[#E0DAD0] bg-white p-4 dark:border-[#322F29] dark:bg-[#131311]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                Export 3D model (.glb) for mobile AR
              </p>
              <p className="mt-0.5 text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                {canExportGlb && selectedItem
                  ? `Selected: ${selectedItem.name} (${selectedItem.dimensions.width.toFixed(2)}×${selectedItem.dimensions.depth.toFixed(2)} m)`
                  : 'Select a furniture piece in the 3D room to export its .glb model.'}
              </p>
            </div>
            <button
              type="button"
              disabled={!canExportGlb || exporting}
              onClick={handleExportGlb}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm bg-[#1C1B19] px-3.5 py-2 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] disabled:opacity-40 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? 'Exporting…' : 'Export .glb'}
            </button>
          </div>

          {exportStatus && (
            <p
              className={`mt-2.5 text-[11px] ${
                exportStatus.kind === 'ok'
                  ? 'text-[#3D4A34] dark:text-[#C8D4BC]'
                  : 'text-[#9A3A31] dark:text-[#E07B72]'
              }`}
            >
              {exportStatus.text}
            </p>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              onStartViewMode('walkthrough');
              onClose();
            }}
            className="flex flex-col border border-[#E0DAD0] bg-white p-4 text-left transition-colors hover:border-[#565A42] dark:border-[#322F29] dark:bg-[#131311] dark:hover:border-[#B59C7A] cursor-pointer"
          >
            <Eye className="h-4 w-4 text-[#565A42] dark:text-[#B59C7A]" />
            <span className="mt-3 text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
              First-person walkthrough
            </span>
            <span className="mt-1 text-xs text-[#5F5B53] dark:text-[#A6A096]">
              Explore at eye level (1.62 m) with enclosed walls and WASD movement.
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onStartViewMode('turntable');
              onClose();
            }}
            className="flex flex-col border border-[#E0DAD0] bg-white p-4 text-left transition-colors hover:border-[#565A42] dark:border-[#322F29] dark:bg-[#131311] dark:hover:border-[#B59C7A] cursor-pointer"
          >
            <Compass className="h-4 w-4 text-[#565A42] dark:text-[#B59C7A]" />
            <span className="mt-3 text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
              360° room exploration
            </span>
            <span className="mt-1 text-xs text-[#5F5B53] dark:text-[#A6A096]">
              Smooth architectural turntable showcasing materials and proportions.
            </span>
          </button>
        </div>

        <div className="mt-5 border-t border-[#E0DAD0] pt-4 text-[11px] leading-relaxed text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]">
          <div className="flex items-start gap-2">
            <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8A7152]" />
            <span>
              <strong>Android Scene Viewer:</strong> opens exported <code className="font-mono">.glb</code> files directly.{' '}
              <strong>iOS Quick Look:</strong> requires converting <code className="font-mono">.glb</code> to <code className="font-mono">.usdz</code> externally (not converted inside this browser).
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
