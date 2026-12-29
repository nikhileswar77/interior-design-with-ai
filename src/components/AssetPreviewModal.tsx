import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Download, Plus, RotateCcw, X } from 'lucide-react';
import { formatInr, usdToInr } from '../lib/currency';
import { formatDimension } from '../lib/sceneLogic';
import {
  buildPreviewGroup,
  detectSoftwareGl,
  exportAssetToGlb,
  frameCameraOnObject,
} from '../three/assetEngine';
import { disposeGroup } from '../three/furniture';
import { createContactShadowTexture } from '../three/textures';
import type { AssetCatalogItem, MeasurementUnit } from '../types/scene';

interface AssetPreviewModalProps {
  asset: AssetCatalogItem;
  initialVariantId?: string;
  unit: MeasurementUnit;
  onClose: () => void;
  onPlaceAsset: (asset: AssetCatalogItem, variantId: string) => void;
}

export function AssetPreviewModal({
  asset,
  initialVariantId,
  unit,
  onClose,
  onPlaceAsset,
}: AssetPreviewModalProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [variantId, setVariantId] = useState(
    initialVariantId && asset.variants.some((v) => v.id === initialVariantId)
      ? initialVariantId
      : asset.variants[0].id
  );
  const [glError, setGlError] = useState<string | null>(null);
  const [exportState, setExportState] = useState<{
    status: 'idle' | 'working' | 'done' | 'error';
    note?: string;
  }>({ status: 'idle' });
  const resetCamRef = useRef<(() => void) | null>(null);

  const activeVariant =
    asset.variants.find((v) => v.id === variantId) ?? asset.variants[0];

  const isPlaceable = Boolean(asset.modelId || asset.floorMaterialId || asset.wallFinishId);
  const placementLabel = asset.floorMaterialId
    ? 'Flooring finish'
    : asset.wallFinishId
      ? 'Wall finish'
      : asset.ceilingMounted
        ? 'Ceiling mounted'
        : asset.wallMounted
          ? 'Wall mounted'
          : asset.modelId
            ? 'Floor standing'
            : 'Material / Reference';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const sw = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !sw,
        alpha: false,
        powerPreference: 'default',
      });
    } catch {
      setGlError('3D preview requires WebGL, which is unavailable in this browser.');
      return;
    }

    const w = Math.max(320, container.clientWidth);
    const h = Math.max(260, container.clientHeight);
    renderer.setPixelRatio(sw ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.85;
    renderer.shadowMap.enabled = !sw;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#E8E2D8');

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.62;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#FFFDF8', '#AFA595', 0.68);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#FFF5E4', 1.48);
    key.position.set(4.5, 7, 5);
    if (!sw) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 0.5;
      key.shadow.camera.far = 20;
      const d = 3.5;
      key.shadow.camera.left = -d;
      key.shadow.camera.right = d;
      key.shadow.camera.top = d;
      key.shadow.camera.bottom = -d;
      key.shadow.bias = -0.0005;
    }
    scene.add(key);

    const fill = new THREE.DirectionalLight('#CFDCEB', 0.52);
    fill.position.set(-4.5, 3, -1.5);
    scene.add(fill);

    const rim = new THREE.DirectionalLight('#FFEED4', 0.45);
    rim.position.set(0, 4, -5);
    scene.add(rim);

    // Subtle studio ground disc
    const floorGeo = new THREE.CircleGeometry(6, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#DED7CC',
      roughness: 0.94,
      metalness: 0.0,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    floor.position.y = -0.002;
    floor.visible = !asset.ceilingMounted && !asset.wallMounted;
    scene.add(floor);

    const shadowTex = createContactShadowTexture();
    const modelGroup = buildPreviewGroup(asset, activeVariant, shadowTex);
    scene.add(modelGroup);

    const camera = new THREE.PerspectiveCamera(34, w / h, 0.05, 60);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 0.7;
    controls.maxDistance = 12;
    controls.maxPolarAngle = asset.ceilingMounted ? Math.PI * 0.88 : Math.PI * 0.495;

    const isFlatFront =
      asset.modelId === 'wall_art_linen' ||
      asset.modelId === 'floor_mirror_arch' ||
      asset.modelId === 'wall_sconce_brass' ||
      asset.modelId === 'fluted_wall_panel' ||
      asset.modelId === 'curtain_linen_pair';

    const applyFrame = () => {
      const { center, radius } = frameCameraOnObject(
        camera,
        modelGroup,
        asset.modelId === 'rug_woven'
          ? { azim: 0.45, elev: 0.78 }
          : isFlatFront
            ? { azim: 0.32, elev: 0.14 }
            : asset.ceilingMounted
              ? { azim: 0.6, elev: 0.08 }
              : { azim: 0.64, elev: 0.32 },
        1.42
      );
      controls.target.copy(center);
      controls.minDistance = Math.max(0.45, radius * 0.9);
      controls.maxDistance = Math.max(6, radius * 5.2);
      controls.update();
    };
    applyFrame();
    resetCamRef.current = applyFrame;

    // Gentle on-demand + software-GL safe loop
    let rafId = 0;
    let alive = true;
    let needsRender = true;
    let userInteracting = false;

    const markDirty = () => {
      needsRender = true;
    };
    controls.addEventListener('change', markDirty);
    controls.addEventListener('start', () => {
      userInteracting = true;
    });
    controls.addEventListener('end', () => {
      userInteracting = false;
      needsRender = true;
    });

    const onResize = () => {
      if (!container) return;
      const nw = Math.max(240, container.clientWidth);
      const nh = Math.max(220, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      needsRender = true;
    };
    window.addEventListener('resize', onResize);

    const tick = () => {
      if (!alive) return;
      controls.update();
      if (needsRender || userInteracting) {
        needsRender = false;
        renderer.render(scene, camera);
      }
      if (sw) {
        setTimeout(() => {
          if (alive) rafId = requestAnimationFrame(tick);
        }, 45);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);

    return () => {
      alive = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      scene.remove(modelGroup);
      disposeGroup(modelGroup);
      floorGeo.dispose();
      floorMat.dispose();
      shadowTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      resetCamRef.current = null;
    };
  }, [asset, activeVariant]);

  const handleExportGlb = async () => {
    setExportState({ status: 'working' });
    try {
      const { filename, bytes } = await exportAssetToGlb(asset, activeVariant);
      setExportState({
        status: 'done',
        note: `Saved ${filename} (${Math.max(1, Math.round(bytes / 1024))} KB)`,
      });
    } catch {
      setExportState({
        status: 'error',
        note: 'Could not export this model right now.',
      });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="asset-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#131311]/75 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden border border-[#322F29] bg-[#F6F4F0] shadow-2xl dark:bg-[#1B1A17] md:flex-row">
        {/* Interactive 3D Viewport */}
        <div className="relative h-72 w-full bg-[#EFEBE4] md:h-auto md:min-h-[460px] md:flex-1">
          <div ref={mountRef} className="h-full w-full" />
          {glError && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#EFEBE4] p-6 text-center text-xs text-[#5F5B53]">
              {glError}
            </div>
          )}
          <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2 bg-[#F6F4F0]/90 px-2.5 py-1 text-[11px] font-medium text-[#5F5B53]">
            <span>Drag to rotate · Scroll to zoom</span>
          </div>
          <button
            type="button"
            onClick={() => resetCamRef.current?.()}
            aria-label="Reset camera view"
            title="Reset view"
            className="absolute bottom-3 right-3 inline-flex h-8 w-8 items-center justify-center border border-[#D8D1C6] bg-[#F6F4F0] text-[#1C1B19] hover:bg-white cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Asset Details & Controls */}
        <div className="flex w-full shrink-0 flex-col overflow-y-auto p-5 md:w-80 md:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium text-[#8A7152] dark:text-[#B59C7A]">
                {placementLabel}
              </p>
              <h2
                id="asset-preview-title"
                className="mt-1 font-display text-2xl font-medium leading-tight text-[#1C1B19] dark:text-[#F2EFE9]"
              >
                {asset.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close 3D preview"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-[#5F5B53] hover:bg-[#EFECE6] hover:text-[#1C1B19] dark:text-[#A6A096] dark:hover:bg-[#2A2823] dark:hover:text-[#F2EFE9] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
            {asset.description}
          </p>

          {/* Dimensions & Price */}
          <dl className="mt-4 grid grid-cols-2 gap-3 border-y border-[#E0DAD0] py-3 text-xs dark:border-[#322F29]">
            <div>
              <dt className="text-[11px] text-[#8E887E]">Dimensions (W×D×H)</dt>
              <dd className="mt-0.5 font-mono text-[11px] font-medium text-[#1C1B19] tabular-nums dark:text-[#F2EFE9]">
                {formatDimension(asset.dimensions.width, unit)} ×{' '}
                {formatDimension(asset.dimensions.depth, unit)} ×{' '}
                {formatDimension(asset.dimensions.height, unit)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#8E887E]">Estimated Price (INR)</dt>
              <dd className="mt-0.5 font-mono text-sm font-medium text-[#1C1B19] tabular-nums dark:text-[#F2EFE9]">
                {formatInr(usdToInr(asset.priceUsd))}
              </dd>
            </div>
          </dl>

          {/* Live Material & Color Variants */}
          <div className="mt-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                Material finish
              </span>
              <span className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                {activeVariant.label}
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {asset.variants.map((v) => {
                const selected = v.id === activeVariant.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setVariantId(v.id);
                      setExportState({ status: 'idle' });
                    }}
                    title={v.label}
                    aria-label={`Select ${v.label} finish`}
                    aria-pressed={selected}
                    className={`flex items-center gap-2 rounded-sm border px-2 py-1.5 text-[11px] transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#1C1B19] bg-white font-medium text-[#1C1B19] dark:border-[#F2EFE9] dark:bg-[#131311] dark:text-[#F2EFE9]'
                        : 'border-[#E0DAD0] text-[#5F5B53] hover:border-[#8A7152] dark:border-[#322F29] dark:text-[#A6A096]'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                      style={{
                        backgroundColor: v.color,
                        boxShadow: v.secondaryColor
                          ? `inset 0 -5px 0 0 ${v.secondaryColor}`
                          : undefined,
                      }}
                    />
                    <span>{v.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Actions */}
          <div className="mt-auto space-y-2 pt-6">
            <button
              type="button"
              disabled={!isPlaceable}
              onClick={() => {
                onPlaceAsset(asset, activeVariant.id);
                onClose();
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm bg-[#1C1B19] px-4 py-2.5 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {asset.floorMaterialId
                ? 'Apply flooring to room'
                : asset.wallFinishId
                  ? 'Apply wall finish to room'
                  : isPlaceable
                    ? 'Add to Room'
                    : 'Configured in Room tab'}
            </button>

            <button
              type="button"
              onClick={handleExportGlb}
              disabled={exportState.status === 'working'}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm border border-[#D8D1C6] bg-white px-4 py-2 text-xs font-medium text-[#1C1B19] transition-colors hover:bg-[#EFECE6] disabled:opacity-60 dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              {exportState.status === 'working' ? 'Exporting GLB…' : 'Export .glb model'}
            </button>

            {exportState.note && (
              <p
                className={`text-center text-[11px] ${
                  exportState.status === 'error'
                    ? 'text-[#9A3A31] dark:text-[#E07B72]'
                    : 'text-[#565A42] dark:text-[#B59C7A]'
                }`}
              >
                {exportState.note}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
