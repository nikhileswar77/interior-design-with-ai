import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type { AssetCatalogItem, MaterialVariant, SceneItem } from '../types/scene';
import { buildFurnitureGroup, disposeGroup } from './furniture';
import { buildMaterialSampleGroup } from './furnitureExtended';
import { createContactShadowTexture } from './textures';

export function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function buildPreviewGroup(
  asset: AssetCatalogItem,
  variant: MaterialVariant,
  contactShadowTex: THREE.CanvasTexture
): THREE.Group {
  if (asset.modelId) {
    const mockItem: SceneItem = {
      id: `preview_${asset.id}`,
      assetId: asset.id,
      modelId: asset.modelId,
      name: asset.name,
      category: asset.category,
      position: { x: 0, y: 0, z: 0 },
      rotationY: 0,
      scale: 1,
      variantId: variant.id,
      color: variant.color,
      secondaryColor: variant.secondaryColor,
      dimensions: { ...asset.dimensions },
      priceUsd: asset.priceUsd,
      wallMounted: asset.wallMounted,
      ceilingMounted: asset.ceilingMounted,
    };
    return buildFurnitureGroup(mockItem, contactShadowTex);
  }
  if (asset.materialSampleType) {
    return buildMaterialSampleGroup(asset.materialSampleType, variant.color, variant.secondaryColor);
  }
  return buildMaterialSampleGroup('concrete', variant.color, variant.secondaryColor);
}

/** Auto-frame a camera tightly on an object from an architectural 3/4 catalog angle */
export function frameCameraOnObject(
  camera: THREE.PerspectiveCamera,
  obj: THREE.Object3D,
  angleOffset = { azim: 0.62, elev: 0.34 },
  padding = 1.38
): { center: THREE.Vector3; radius: number } {
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) {
    camera.position.set(2, 1.5, 2.2);
    camera.lookAt(0, 0.5, 0);
    return { center: new THREE.Vector3(0, 0.5, 0), radius: 1.2 };
  }
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const radius = Math.max(size.length() * 0.5, 0.25);
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.6, camera.aspect));
  const minFov = Math.min(vFov, hFov);
  const dist = (radius / Math.sin(minFov / 2)) * padding * 0.85;

  const x = center.x + Math.cos(angleOffset.elev) * Math.sin(angleOffset.azim) * dist;
  const y = center.y + Math.sin(angleOffset.elev) * dist;
  const z = center.z + Math.cos(angleOffset.elev) * Math.cos(angleOffset.azim) * dist;

  camera.position.set(x, y, z);
  camera.near = Math.max(0.02, dist * 0.02);
  camera.far = Math.max(25, dist * 12);
  camera.updateProjectionMatrix();
  camera.lookAt(center);
  return { center, radius };
}

// ---------------------------------------------------------------------------
// SINGLE SHARED OFFSCREEN THUMBNAIL RENDERER + LRU CACHE
// ---------------------------------------------------------------------------
const THUMB_SIZE = 320;
const MAX_CACHE_ENTRIES = 160;
const thumbCache = new Map<string, string>();
const inFlight = new Map<string, Promise<string | null>>();

interface SharedRendererState {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  envTarget: THREE.WebGLRenderTarget;
  shadowTex: THREE.CanvasTexture;
  broken: boolean;
}

let shared: SharedRendererState | null = null;
let queueChain: Promise<void> = Promise.resolve();

function getCacheKey(asset: AssetCatalogItem, variant: MaterialVariant): string {
  return `${asset.id}|${variant.id}|${variant.color}|${variant.secondaryColor ?? ''}`;
}

export function getCachedAssetThumbnail(
  asset: AssetCatalogItem,
  variant: MaterialVariant
): string | undefined {
  const key = getCacheKey(asset, variant);
  const hit = thumbCache.get(key);
  if (hit) {
    // Refresh LRU order
    thumbCache.delete(key);
    thumbCache.set(key, hit);
  }
  return hit;
}

function getSharedRenderer(): SharedRendererState | null {
  if (shared?.broken) return null;
  if (shared) return shared;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_SIZE;
    canvas.height = THUMB_SIZE;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    renderer.setPixelRatio(1);
    renderer.setSize(THUMB_SIZE, THUMB_SIZE, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.86;
    renderer.shadowMap.enabled = false; // Contact shadow + soft studio lights keep offscreen rendering instant & crisp

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.65;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#FFFBF4', '#B2A898', 0.72);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#FFF5E4', 1.45);
    key.position.set(4.5, 6.5, 5);
    scene.add(key);
    const fill = new THREE.DirectionalLight('#CFDCEB', 0.52);
    fill.position.set(-4.5, 3, -1.5);
    scene.add(fill);
    const rim = new THREE.DirectionalLight('#FFEED4', 0.45);
    rim.position.set(0, 4, -5);
    scene.add(rim);

    const camera = new THREE.PerspectiveCamera(34, 1.25, 0.05, 50);
    const shadowTex = createContactShadowTexture();

    shared = { renderer, scene, camera, envTarget, shadowTex, broken: false };
    return shared;
  } catch {
    shared = {
      renderer: null as unknown as THREE.WebGLRenderer,
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      envTarget: null as unknown as THREE.WebGLRenderTarget,
      shadowTex: null as unknown as THREE.CanvasTexture,
      broken: true,
    };
    return null;
  }
}

export function renderAssetThumbnail(
  asset: AssetCatalogItem,
  variant: MaterialVariant
): Promise<string | null> {
  const key = getCacheKey(asset, variant);
  const cached = getCachedAssetThumbnail(asset, variant);
  if (cached) return Promise.resolve(cached);

  const pending = inFlight.get(key);
  if (pending) return pending;

  const task = new Promise<string | null>((resolve) => {
    queueChain = queueChain.then(
      () =>
        new Promise<void>((stepDone) => {
          // Yield to browser paint cycle so scrolling stays fluid
          setTimeout(() => {
            const eng = getSharedRenderer();
            if (!eng) {
              inFlight.delete(key);
              resolve(null);
              stepDone();
              return;
            }
            let group: THREE.Group | null = null;
            try {
              group = buildPreviewGroup(asset, variant, eng.shadowTex);
              eng.scene.add(group);
              eng.camera.aspect = 1.0;
              const isFlatFront =
                asset.modelId === 'wall_art_linen' ||
                asset.modelId === 'floor_mirror_arch' ||
                asset.modelId === 'wall_sconce_brass' ||
                asset.modelId === 'fluted_wall_panel' ||
                asset.modelId === 'curtain_linen_pair';
              const isRug = asset.modelId === 'rug_woven';
              const angle = isRug
                ? { azim: 0.42, elev: 0.85 }
                : isFlatFront
                  ? { azim: 0.28, elev: 0.14 }
                  : asset.ceilingMounted
                    ? { azim: 0.55, elev: 0.08 }
                    : asset.materialSampleType
                      ? { azim: 0.52, elev: 0.42 }
                      : { azim: 0.62, elev: 0.34 };

              frameCameraOnObject(eng.camera, group, angle, isRug ? 1.15 : 1.24);
              eng.renderer.clear();
              eng.renderer.render(eng.scene, eng.camera);
              const url = eng.renderer.domElement.toDataURL('image/png');

              if (thumbCache.size >= MAX_CACHE_ENTRIES) {
                const oldest = thumbCache.keys().next().value;
                if (oldest) thumbCache.delete(oldest);
              }
              thumbCache.set(key, url);
              resolve(url);
            } catch {
              resolve(null);
            } finally {
              if (group) {
                eng.scene.remove(group);
                disposeGroup(group);
              }
              inFlight.delete(key);
              stepDone();
            }
          }, 0);
        })
    );
  });

  inFlight.set(key, task);
  return task;
}

/** Export any procedural PBR asset + active material variant as a real binary .glb file */
export function exportAssetToGlb(
  asset: AssetCatalogItem,
  variant: MaterialVariant
): Promise<{ filename: string; bytes: number }> {
  return new Promise((resolve, reject) => {
    const shadowTex = createContactShadowTexture();
    const group = buildPreviewGroup(asset, variant, shadowTex);
    // Strip contact shadow plane before exporting geometry
    const shadowsToRemove: THREE.Object3D[] = [];
    group.traverse((obj) => {
      if (obj.name === '__contact_shadow') shadowsToRemove.push(obj);
    });
    for (const s of shadowsToRemove) s.parent?.remove(s);
    group.name = asset.name.replace(/[^a-zA-Z0-9]+/g, '_');

    const exporter = new GLTFExporter();
    exporter.parse(
      group,
      (result) => {
        try {
          if (result instanceof ArrayBuffer) {
            const blob = new Blob([result], { type: 'model/gltf-binary' });
            const url = URL.createObjectURL(blob);
            const filename = `${asset.id}-${variant.id}.glb`;
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            resolve({ filename, bytes: result.byteLength });
          } else {
            const json = JSON.stringify(result);
            const blob = new Blob([json], { type: 'model/gltf+json' });
            const url = URL.createObjectURL(blob);
            const filename = `${asset.id}-${variant.id}.gltf`;
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            resolve({ filename, bytes: blob.size });
          }
        } catch (err) {
          reject(err);
        } finally {
          disposeGroup(group);
          shadowTex.dispose();
        }
      },
      (err) => {
        disposeGroup(group);
        shadowTex.dispose();
        reject(err);
      },
      { binary: true }
    );
  });
}
