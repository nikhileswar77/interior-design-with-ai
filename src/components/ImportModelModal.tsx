import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AlertTriangle, Check, FileBox, Upload, X } from 'lucide-react';
import {
  MAX_CUSTOM_MODEL_BYTES,
  SUPPORTED_MODEL_FORMATS,
  detectModelFormat,
  parseCustomModelBuffer,
  type ParsedCustomModel,
} from '../three/customModelLoader';
import { detectSoftwareGl, frameCameraOnObject } from '../three/assetEngine';
import { disposeGroup } from '../three/furniture';
import { inrToUsd } from '../lib/currency';
import { saveCustomModelBinary } from '../lib/modelStore';
import type { AssetCategory, CustomModelFormat, SceneItem } from '../types/scene';

interface ImportModelModalProps {
  open: boolean;
  onClose: () => void;
  onConfirmImport: (item: SceneItem) => void;
}

const CATEGORY_OPTIONS: { id: AssetCategory; label: string }[] = [
  { id: 'sofas', label: 'Sofas & Seating' },
  { id: 'chairs', label: 'Chairs' },
  { id: 'tables', label: 'Tables' },
  { id: 'beds', label: 'Beds' },
  { id: 'cabinets', label: 'Cabinets & Storage' },
  { id: 'lighting', label: 'Lighting' },
  { id: 'decor', label: 'Decor' },
  { id: 'appliances', label: 'Appliances' },
];

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function ImportModelModal({ open, onClose, onConfirmImport }: ImportModelModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewMountRef = useRef<HTMLDivElement | null>(null);
  const parsedGroupRef = useRef<THREE.Group | null>(null);
  const rawFileRef = useRef<{ buffer: ArrayBuffer; format: CustomModelFormat; fileName: string; size: number } | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsedInfo, setParsedInfo] = useState<Omit<ParsedCustomModel, 'group'> & { format: CustomModelFormat; fileName: string; fileSizeBytes: number } | null>(null);
  const [modelName, setModelName] = useState('');
  const [category, setCategory] = useState<AssetCategory>('decor');
  const [priceUsd, setPriceUsd] = useState('0');
  const [saving, setSaving] = useState(false);

  // Clean up on close
  useEffect(() => {
    if (!open) {
      if (parsedGroupRef.current) {
        disposeGroup(parsedGroupRef.current);
        parsedGroupRef.current = null;
      }
      rawFileRef.current = null;
      setParsedInfo(null);
      setError(null);
      setLoading(false);
      setSaving(false);
      setModelName('');
      setPriceUsd('0');
    }
  }, [open]);

  // Mount live 3D preview when a model is parsed
  useEffect(() => {
    if (!open || !parsedInfo || !previewMountRef.current || !parsedGroupRef.current) return;
    const container = previewMountRef.current;
    const isSoftwareGl = detectSoftwareGl();

    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth || 400, container.clientHeight || 280);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.65;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#FFFBF4', '#9A9182', 0.8);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#FFF5E4', 1.4);
    key.position.set(4, 6, 4);
    scene.add(key);

    const grid = new THREE.GridHelper(4, 8, '#8A7152', '#CBC4B8');
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.4;
    scene.add(grid);

    const previewObj = parsedGroupRef.current.clone(true);
    scene.add(previewObj);

    const camera = new THREE.PerspectiveCamera(36, (container.clientWidth || 400) / (container.clientHeight || 280), 0.05, 60);
    const { center } = frameCameraOnObject(camera, previewObj, { azim: 0.65, elev: 0.35 }, 1.45);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.copy(center);
    orbit.enableDamping = !isSoftwareGl;
    orbit.update();

    let disposed = false;
    let rafId = 0;
    const draw = () => {
      if (disposed) return;
      orbit.update();
      renderer.render(scene, camera);
    };
    const schedule = () => {
      if (disposed) return;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(draw);
    };
    orbit.addEventListener('change', schedule);
    draw();

    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = container.clientWidth || 400;
      const h = container.clientHeight || 280;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      schedule();
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      orbit.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, [open, parsedInfo]);

  if (!open) return null;

  const handleFileSelected = async (file: File) => {
    setError(null);
    const format = detectModelFormat(file.name);
    if (!format) {
      setError(`Unsupported format. Please select a ${SUPPORTED_MODEL_FORMATS.map((f) => `.${f}`).join(', ')} file.`);
      return;
    }
    if (file.size === 0) {
      setError('The selected file is empty.');
      return;
    }
    if (file.size > MAX_CUSTOM_MODEL_BYTES) {
      setError(`File exceeds the ${formatBytes(MAX_CUSTOM_MODEL_BYTES)} browser limit. Optimize or decimate the mesh first.`);
      return;
    }

    setLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = await parseCustomModelBuffer(buffer, format);
      if (parsedGroupRef.current) disposeGroup(parsedGroupRef.current);
      parsedGroupRef.current = parsed.group;
      rawFileRef.current = {
        buffer,
        format,
        fileName: file.name,
        size: file.size,
      };
      setModelName(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported 3D Model');
      setParsedInfo({
        dimensions: parsed.dimensions,
        hasEmbeddedMaterials: parsed.hasEmbeddedMaterials,
        meshCount: parsed.meshCount,
        vertexCount: parsed.vertexCount,
        warnings: parsed.warnings,
        format,
        fileName: file.name,
        fileSizeBytes: file.size,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not parse this 3D file.';
      setError(`Failed to load model: ${msg}`);
      setParsedInfo(null);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!parsedInfo || !rawFileRef.current) return;
    setSaving(true);
    try {
      const modelId = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await saveCustomModelBinary({
        id: modelId,
        fileName: rawFileRef.current.fileName,
        format: rawFileRef.current.format,
        fileSizeBytes: rawFileRef.current.size,
        buffer: rawFileRef.current.buffer,
        storedAt: new Date().toISOString(),
      });

      const parsedPriceInr = Number(priceUsd);
      const safeInr = Number.isFinite(parsedPriceInr) && parsedPriceInr >= 0 ? Math.round(parsedPriceInr) : 0;
      const item: SceneItem = {
        id: `item_${modelId}`,
        assetId: modelId,
        modelId: 'side_table_plinth', // fallback identifier if missing
        name: modelName.trim() || parsedInfo.fileName,
        category,
        position: { x: 0, y: 0, z: 0 },
        rotationY: 0,
        scale: 1,
        variantId: 'imported_original',
        color: '#D7CFC2',
        originalColor: '#D7CFC2',
        dimensions: { ...parsedInfo.dimensions },
        priceUsd: inrToUsd(safeInr),
        customPriceInr: safeInr,
        customModel: {
          id: modelId,
          fileName: parsedInfo.fileName,
          format: parsedInfo.format,
          fileSizeBytes: parsedInfo.fileSizeBytes,
          hasEmbeddedMaterials: parsedInfo.hasEmbeddedMaterials,
        },
      };
      onConfirmImport(item);
      onClose();
    } catch {
      setError('Could not store this model locally in your browser.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-model-title"
    >
      <div className="w-full max-w-2xl rounded-sm border border-[#E0DAD0] bg-[#F6F4F0] p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
        <div className="flex items-start justify-between gap-4 border-b border-[#E0DAD0] pb-4 dark:border-[#322F29]">
          <div>
            <p className="text-xs font-medium text-[#8A7152] dark:text-[#B59C7A]">
              Custom 3D Asset Import
            </p>
            <h2
              id="import-model-title"
              className="mt-1 font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]"
            >
              Import your 3D model
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="flex h-9 w-9 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] dark:text-[#A6A096] dark:hover:bg-[#2A2823] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".glb,.gltf,.obj,.fbx,.stl"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFileSelected(file);
            e.target.value = '';
          }}
        />

        {!parsedInfo ? (
          <div className="mt-5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
              className="flex w-full flex-col items-center justify-center rounded-sm border border-dashed border-[#B8B0A3] bg-white px-6 py-12 text-center transition-colors hover:border-[#565A42] disabled:opacity-50 dark:border-[#3E3A33] dark:bg-[#131311] dark:hover:border-[#B59C7A] cursor-pointer"
            >
              {loading ? (
                <FileBox className="h-8 w-8 text-[#8A7152]" />
              ) : (
                <Upload className="h-8 w-8 text-[#8A7152]" />
              )}
              <p className="mt-3 text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                {loading ? 'Parsing 3D geometry…' : 'Choose a 3D model from your device'}
              </p>
              <p className="mt-1 text-xs text-[#5F5B53] dark:text-[#A6A096]">
                Supports GLB, GLTF, OBJ, FBX, and STL · Max 25 MB · Stored locally in browser IndexedDB
              </p>
            </button>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="flex flex-col">
              <div
                ref={previewMountRef}
                className="aspect-[4/3] w-full overflow-hidden rounded-sm border border-[#E0DAD0] bg-[#EAE6DE] dark:border-[#322F29] dark:bg-[#131311]"
              />
              <div className="mt-2.5 flex flex-wrap justify-between gap-2 font-mono text-[11px] tabular-nums text-[#5F5B53] dark:text-[#A6A096]">
                <span>
                  {parsedInfo.dimensions.width} × {parsedInfo.dimensions.depth} × {parsedInfo.dimensions.height} m
                </span>
                <span>
                  .{parsedInfo.format.toUpperCase()} · {formatBytes(parsedInfo.fileSizeBytes)} · {parsedInfo.meshCount} mesh{parsedInfo.meshCount === 1 ? '' : 'es'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-2 self-start text-[11px] font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] cursor-pointer"
              >
                Choose a different file
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <label className="block">
                <span className="font-medium text-[#5F5B53] dark:text-[#A6A096]">Object name</span>
                <input
                  type="text"
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-white px-2.5 py-2 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-medium text-[#5F5B53] dark:text-[#A6A096]">Category</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AssetCategory)}
                    className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-white px-2 py-2 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="font-medium text-[#5F5B53] dark:text-[#A6A096]">Est. cost (₹ INR)</span>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={priceUsd}
                    onChange={(e) => setPriceUsd(e.target.value)}
                    placeholder="e.g. 15000"
                    className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-white px-2.5 py-2 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                  />
                </label>
              </div>

              {parsedInfo.warnings.length > 0 && (
                <div className="space-y-1.5 rounded-sm border border-[#E2C2A3] bg-[#FDF5EC] p-3 text-[11px] leading-relaxed text-[#7F4418] dark:border-[#5C3D24] dark:bg-[#2A1D13] dark:text-[#E5B386]">
                  {parsedInfo.warnings.map((w, idx) => (
                    <div key={idx} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-[11px] leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                Vertices: {parsedInfo.vertexCount.toLocaleString()}. Placed models support Move, Rotate, Scale, Duplicate, Lock, Hide, and material tinting inside the room.
              </p>
            </div>
          </div>
        )}

        {error && (
          <p className="mt-4 rounded-sm border border-[#E0C8C5] bg-[#FBECEB] px-3 py-2 text-xs text-[#7D2B24] dark:border-[#513230] dark:bg-[#2C1E1C] dark:text-[#E59890]">
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center justify-end gap-2 border-t border-[#E0DAD0] pt-4 dark:border-[#322F29]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm px-3.5 py-2 text-xs font-medium text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!parsedInfo || saving}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 rounded-sm bg-[#1C1B19] px-4 py-2 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] disabled:opacity-40 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            {saving ? 'Adding to room…' : 'Place in room'}
          </button>
        </div>
      </div>
    </div>
  );
}
