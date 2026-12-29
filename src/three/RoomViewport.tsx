import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  BuildingViewMode,
  CameraPresetId,
  CameraViewMode,
  RenderOutputResolution,
  RenderQuality,
  RenderSettings,
  SceneDocument,
  SceneItem,
  StaircaseConfig,
  TransformMode,
  WallOpening,
  WallSide,
  WallSurfaceType,
} from '../types/scene';
import { LIGHTING_PRESETS } from '../lib/catalog';
import {
  getBuildingSlabThickness,
  getFloorElevations,
  getStaircaseLocalLayout,
  getStaircaseSlabOpening,
  getWalkableSurfaceAt,
  isMultiFloor,
  localToWorldXZ,
  syncActiveFloorIntoBuilding,
  type FloorOpeningCutout,
} from '../lib/building';
import { clampItemToRoom, snapValue } from '../lib/sceneLogic';
import { loadCustomModelBinary } from '../lib/modelStore';
import {
  createCeilingTexture,
  createContactShadowTexture,
  createFloorTextureSet,
  createPlasterBumpTexture,
  createWallTextureSet,
} from './textures';
import { buildFurnitureGroup, disposeGroup } from './furniture';
import { buildStaircaseGroup, buildStairwellGuardrails } from './staircase';
import { applyMaterialOverrideToGroup, parseCustomModelBuffer } from './customModelLoader';

export interface RenderCapabilities {
  isSoftwareGl: boolean;
  maxTextureSize: number;
  supports4k: boolean;
  supportsTransmission: boolean;
}

export interface RoomViewportHandle {
  renderSnapshot: (quality: RenderQuality, resolution?: RenderOutputResolution) => string | null;
  capturePresetSnapshot: (
    preset: CameraPresetId,
    quality: RenderQuality,
    resolution?: RenderOutputResolution
  ) => string | null;
  captureBuildingSnapshot: (
    mode: 'building' | 'exploded',
    quality: RenderQuality,
    resolution?: RenderOutputResolution
  ) => string | null;
  getRenderCapabilities: () => RenderCapabilities;
  resetCamera: () => void;
  setCameraPreset: (preset: CameraPresetId) => void;
  getCameraState: () => { position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number } } | null;
  setCameraState: (position: { x: number; y: number; z: number }, target: { x: number; y: number; z: number }) => void;
}

interface RoomViewportProps {
  sceneDoc: SceneDocument;
  selectedItemId: string | null;
  selectedStairId?: string | null;
  previewStaircase?: StaircaseConfig | null;
  transformMode: TransformMode;
  viewMode: CameraViewMode;
  buildingViewMode?: BuildingViewMode;
  explodeGap?: number;
  showGrid: boolean;
  snapToGrid?: boolean;
  allowYAxis?: boolean;
  renderSettings?: RenderSettings;
  collidingIds?: string[];
  darkTheme: boolean;
  onSelectItem: (itemId: string | null) => void;
  onSelectStair?: (stairId: string) => void;
  onWalkLocationChange?: (label: string | null) => void;
  onUpdateItemTransform: (
    itemId: string,
    patch: { x: number; y: number; z: number; rotationY: number; scale: number }
  ) => void;
}

// Pre-allocated scratch objects to avoid GC in animation loops
const _camTarget = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _ndc = new THREE.Vector2();

function detectSoftwareGl(): boolean {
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

/** Approximate blackbody RGB color for artificial lighting temperature (2000K–6500K). */
function kelvinToColor(kelvin: number): THREE.Color {
  const temp = Math.min(6500, Math.max(2000, kelvin)) / 100;
  let r: number;
  let g: number;
  let b: number;
  if (temp <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(temp) - 161.1195681661;
    b = temp <= 19 ? 0 : 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(temp - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
    b = 255;
  }
  return new THREE.Color(
    Math.min(1, Math.max(0, r / 255)),
    Math.min(1, Math.max(0, g / 255)),
    Math.min(1, Math.max(0, b / 255))
  );
}

/** Procedural architectural HDR-like environment scene synced to lighting preset for authentic IBL reflections. */
function buildArchitecturalEnvScene(
  skyColorHex: string,
  groundColorHex: string,
  sunColorHex: string,
  isNight: boolean
): THREE.Scene {
  const envScene = new THREE.Scene();
  const sky = new THREE.Color(skyColorHex);
  const gnd = new THREE.Color(groundColorHex);
  const sun = new THREE.Color(sunColorHex);

  // Surrounding sky dome hemisphere box
  const boxGeo = new THREE.BoxGeometry(20, 12, 20);
  const wallMat = new THREE.MeshBasicMaterial({
    color: sky.clone().lerp(gnd, 0.35),
    side: THREE.BackSide,
  });
  const room = new THREE.Mesh(boxGeo, wallMat);
  room.position.y = 4;
  envScene.add(room);

  // Floor bounce plane
  const floorPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 20),
    new THREE.MeshBasicMaterial({ color: gnd.clone().multiplyScalar(isNight ? 0.45 : 0.85), side: THREE.DoubleSide })
  );
  floorPlane.rotation.x = -Math.PI / 2;
  floorPlane.position.y = -1.9;
  envScene.add(floorPlane);

  // Luminous ceiling sky panel
  const ceilPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({
      color: sky.clone().multiplyScalar(isNight ? 0.4 : 1.45),
      side: THREE.DoubleSide,
    })
  );
  ceilPanel.rotation.x = Math.PI / 2;
  ceilPanel.position.y = 9.8;
  envScene.add(ceilPanel);

  // Warm key window / sun softbox strip on west side for crisp glass/metal specular highlights
  const keyPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 5),
    new THREE.MeshBasicMaterial({
      color: sun.clone().multiplyScalar(isNight ? 0.55 : 2.6),
      side: THREE.DoubleSide,
    })
  );
  keyPanel.position.set(-9.5, 4.8, 0);
  keyPanel.lookAt(0, 2, 0);
  envScene.add(keyPanel);

  // Cool architectural fill panel on opposite side
  const fillPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 4.5),
    new THREE.MeshBasicMaterial({
      color: sky.clone().lerp(new THREE.Color('#FFFFFF'), 0.35).multiplyScalar(isNight ? 0.35 : 1.35),
      side: THREE.DoubleSide,
    })
  );
  fillPanel.position.set(9.5, 4.2, 2);
  fillPanel.lookAt(0, 2, 0);
  envScene.add(fillPanel);

  // Warm interior pendant highlight accent
  const accentStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 1.4),
    new THREE.MeshBasicMaterial({
      color: isNight ? new THREE.Color('#FFD29A').multiplyScalar(1.9) : new THREE.Color('#FFF4E0').multiplyScalar(1.5),
      side: THREE.DoubleSide,
    })
  );
  accentStrip.position.set(0, 8.2, -3.5);
  accentStrip.lookAt(0, 0, 0);
  envScene.add(accentStrip);

  return envScene;
}

/** Creates a vertical gradient sky backdrop texture behind recessed window openings. */
function createSkyBackdropTexture(topHex: string, horizonHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.68, horizonHex);
  grad.addColorStop(1, horizonHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Normalizes ExtrudeGeometry UVs on a wall segment to [0..1] across its span and height. */
function normalizeWallExtrudeUvs(geo: THREE.ExtrudeGeometry, span: number, height: number): void {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (!pos || !uv) return;
  const invW = 1 / Math.max(0.01, span);
  const invH = 1 / Math.max(0.01, height);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, (x + span / 2) * invW, y * invH);
  }
  uv.needsUpdate = true;
}

export const RoomViewport = forwardRef<RoomViewportHandle, RoomViewportProps>(
  function RoomViewport(
    {
      sceneDoc,
      selectedItemId,
      selectedStairId = null,
      previewStaircase = null,
      transformMode,
      viewMode,
      buildingViewMode = 'floor',
      explodeGap = 2.6,
      showGrid,
      snapToGrid = false,
      allowYAxis = false,
      renderSettings,
      collidingIds = [],
      darkTheme,
      onSelectItem,
      onSelectStair,
      onWalkLocationChange,
      onUpdateItemTransform,
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);
    const [webglError, setWebglError] = useState<string | null>(null);

    const onSelectRef = useRef(onSelectItem);
    const onSelectStairRef = useRef(onSelectStair);
    const onWalkLocRef = useRef(onWalkLocationChange);
    const onTransformRef = useRef(onUpdateItemTransform);
    const sceneDocRef = useRef(sceneDoc);
    const viewModeRef = useRef(viewMode);
    const buildingModeRef = useRef<BuildingViewMode>(buildingViewMode);
    const explodeGapRef = useRef<number>(explodeGap);
    const selectedIdRef = useRef(selectedItemId);
    const selectedStairRef = useRef<string | null>(selectedStairId);
    const previewStairRef = useRef<StaircaseConfig | null>(previewStaircase);
    const darkRef = useRef(darkTheme);
    const snapRef = useRef(snapToGrid);
    const collidingRef = useRef<string[]>(collidingIds);
    const renderSettingsRef = useRef<RenderSettings | undefined>(renderSettings);
    const allowYRef = useRef(allowYAxis);
    const walkerFootYRef = useRef<number>(0);
    const walkerFloorBaseYRef = useRef<number>(0);
    const lastWalkLabelRef = useRef<string>('');
    const explodedAnimRef = useRef<number>(buildingViewMode === 'exploded' ? 1 : 0);
    const explodedTargetRef = useRef<number>(buildingViewMode === 'exploded' ? 1 : 0);
    const animFloorEntriesRef = useRef<Array<{ grp: THREE.Group; baseY: number; idx: number }>>([]);
    const animStairEntriesRef = useRef<Array<{ grp: THREE.Group; baseY: number; fromIdx: number }>>([]);
    const animGuideEntriesRef = useRef<
      Array<{
        line: THREE.Line;
        type: 'corner' | 'stair';
        x: number;
        z: number;
        fromIdx: number;
        toIdx: number;
        fromBaseY: number;
        toBaseY: number;
        stairHeight: number;
      }>
    >([]);
    const shellSigRef = useRef<string>('');
    const buildingSigRef = useRef<string>('');
    const envPresetSigRef = useRef<string>('');

    onSelectRef.current = onSelectItem;
    onSelectStairRef.current = onSelectStair;
    onWalkLocRef.current = onWalkLocationChange;
    onTransformRef.current = onUpdateItemTransform;
    sceneDocRef.current = sceneDoc;
    viewModeRef.current = viewMode;
    buildingModeRef.current = buildingViewMode;
    explodeGapRef.current = explodeGap;
    explodedTargetRef.current = buildingViewMode === 'exploded' ? 1 : 0;
    selectedIdRef.current = selectedItemId;
    selectedStairRef.current = selectedStairId;
    previewStairRef.current = previewStaircase;
    darkRef.current = darkTheme;
    snapRef.current = snapToGrid;
    collidingRef.current = collidingIds;
    renderSettingsRef.current = renderSettings;
    allowYRef.current = allowYAxis;

    const engineRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      orbit: OrbitControls;
      gizmo: TransformControls;
      roomGroup: THREE.Group;
      itemsGroup: THREE.Group;
      stairsGroup: THREE.Group;
      buildingGroup: THREE.Group;
      gridHelper: THREE.GridHelper;
      hemiLight: THREE.HemisphereLight;
      keyLight: THREE.DirectionalLight;
      fillLight: THREE.DirectionalLight;
      warmPool: THREE.PointLight;
      ceilingLight: THREE.PointLight;
      spotLight: THREE.SpotLight;
      windowSoftbox?: THREE.RectAreaLight;
      selectionRing: THREE.Mesh;
      itemMap: Map<string, THREE.Group>;
      itemSignatureMap: Map<string, string>;
      customModelCache: Map<string, THREE.Group>;
      customModelLoading: Set<string>;
      contactShadowTex: THREE.CanvasTexture;
      plasterBumpTex: THREE.CanvasTexture;
      floorDispose?: () => void;
      wallDisposes: Array<() => void>;
      buildingDisposes: Array<() => void>;
      ceilingTex?: THREE.CanvasTexture;
      envRT?: THREE.WebGLRenderTarget;
      composer?: EffectComposer;
      bloomPass?: UnrealBloomPass;
      isSoftwareGl: boolean;
      requestRender: () => void;
      startCameraTransition: (pos: THREE.Vector3, target: THREE.Vector3) => void;
      renderFrame: () => void;
    } | null>(null);

    // Helper: compute physically grounded lighting rig from doc + quality settings
    const applyLighting = (doc: SceneDocument) => {
      const eng = engineRef.current;
      if (!eng) return;
      const rs = renderSettingsRef.current;
      const presetInfo =
        LIGHTING_PRESETS.find((p) => p.id === doc.lighting.preset) ?? LIGHTING_PRESETS[0];
      const { brightness, exposure, warmth } = doc.lighting;

      const sunAzimuthDeg = doc.lighting.sunAzimuth ?? presetInfo.sunAzimuth;
      const sunElevationDeg = doc.lighting.sunElevation ?? presetInfo.sunElevation;
      const sunIntensity = doc.lighting.sunIntensity ?? presetInfo.sunIntensity;
      const ambientIntensity = doc.lighting.ambientIntensity ?? presetInfo.ambientIntensity;
      const ceilingInt = doc.lighting.ceilingLightIntensity ?? presetInfo.ceilingLightIntensity;
      const pendantInt = doc.lighting.pendantLightIntensity ?? presetInfo.pendantLightIntensity;
      const spotInt = doc.lighting.spotLightIntensity ?? presetInfo.spotLightIntensity;
      const colorTempK = doc.lighting.artificialColorTemp ?? presetInfo.artificialColorTemp;
      const isNight = doc.lighting.preset === 'night_time' || doc.lighting.preset === 'evening_warm';
      const isHighQuality =
        (doc.lighting.qualityMode ?? (rs?.quality === 'draft' ? 'preview' : 'high')) === 'high';

      // Move directional sunlight smoothly from azimuth & elevation
      const azRad = THREE.MathUtils.degToRad(sunAzimuthDeg);
      const elRad = THREE.MathUtils.degToRad(Math.max(6, Math.min(85, sunElevationDeg)));
      const orbitDist = 13;
      const sx = orbitDist * Math.cos(elRad) * Math.sin(azRad);
      const sy = orbitDist * Math.sin(elRad);
      const sz = orbitDist * Math.cos(elRad) * Math.cos(azRad);
      eng.keyLight.position.set(sx, sy, sz);

      const baseSun = new THREE.Color(presetInfo.sunColor);
      const warmTint = new THREE.Color('#FFD29D').lerp(new THREE.Color('#FFFFFF'), 1 - warmth * 0.45);
      // White balance offset: -1 (cool crisp daylight) to +1 (warm tungsten editorial)
      const wb = Math.max(-1, Math.min(1, doc.lighting.whiteBalance ?? 0));
      const wbColor =
        wb >= 0
          ? new THREE.Color('#FFFFFF').lerp(new THREE.Color('#FFDBB0'), wb * 0.42)
          : new THREE.Color('#FFFFFF').lerp(new THREE.Color('#C9DCFA'), -wb * 0.42);
      eng.keyLight.color.copy(baseSun).lerp(warmTint, 0.25).multiply(wbColor);
      eng.keyLight.intensity = Math.max(0.05, sunIntensity * brightness);
      eng.keyLight.shadow.radius = doc.lighting.shadowSoftness ?? (isHighQuality ? 3.2 : 1.6);

      // Ambient hemisphere fill + indirect room surface bounce tint
      const skyTint = new THREE.Color(presetInfo.skyColor).multiply(wbColor);
      const groundTint = new THREE.Color(presetInfo.groundColor);
      if (doc.surfaces.floorColorTint && /^#[0-9a-fA-F]{6}$/.test(doc.surfaces.floorColorTint)) {
        groundTint.lerp(new THREE.Color(doc.surfaces.floorColorTint), 0.22);
      }
      if (doc.surfaces.wallColor && /^#[0-9a-fA-F]{6}$/.test(doc.surfaces.wallColor)) {
        skyTint.lerp(new THREE.Color(doc.surfaces.wallColor), 0.14);
      }
      eng.hemiLight.color.copy(skyTint);
      eng.hemiLight.groundColor.copy(groundTint);
      eng.hemiLight.intensity =
        (ambientIntensity + (rs?.aoStrength ?? 0.5) * 0.12) * brightness;

      eng.fillLight.color.copy(skyTint);
      eng.fillLight.intensity = (isNight ? 0.16 : 0.38) * brightness;

      // Artificial fixture tint from Kelvin color temperature + optional user color override
      const fixtureColor = kelvinToColor(colorTempK).multiply(wbColor);
      if (doc.lighting.artificialColor && /^#[0-9a-fA-F]{6}$/.test(doc.lighting.artificialColor)) {
        fixtureColor.lerp(new THREE.Color(doc.lighting.artificialColor), 0.72);
      }

      const isMultiWalk = viewModeRef.current === 'walkthrough' && isMultiFloor(doc);
      const levelBaseY = isMultiWalk ? walkerFloorBaseYRef.current : 0;
      const ceilingY = levelBaseY + Math.max(2.3, doc.dimensions.height - 0.16);
      eng.ceilingLight.position.set(0, ceilingY, -doc.dimensions.length * 0.08);
      eng.ceilingLight.color.copy(fixtureColor);
      eng.ceilingLight.intensity = ceilingInt * 1.65 * brightness;

      // Pendant light (reuses warmPool)
      eng.warmPool.position.set(0, levelBaseY + Math.max(1.85, doc.dimensions.height - 0.72), 0.1);
      eng.warmPool.color.copy(fixtureColor);
      eng.warmPool.intensity = pendantInt * 1.55 * brightness;

      // Architectural directional spotlight centered over seating/focal zone
      eng.spotLight.position.set(doc.dimensions.width * 0.18, ceilingY, -doc.dimensions.length * 0.18);
      eng.spotLight.target.position.set(0, levelBaseY + 0.35, 0);
      eng.spotLight.color.copy(fixtureColor);
      eng.spotLight.intensity = spotInt * 2.4 * brightness;
      eng.spotLight.castShadow = !eng.isSoftwareGl && isHighQuality && spotInt > 0.25;

      // Refresh procedural architectural PMREM environment when preset changes
      const envSig = `${doc.lighting.preset}|${isNight ? 'n' : 'd'}`;
      if (envPresetSigRef.current !== envSig) {
        envPresetSigRef.current = envSig;
        const envScene = buildArchitecturalEnvScene(
          presetInfo.skyColor,
          presetInfo.groundColor,
          presetInfo.sunColor,
          isNight
        );
        const pmrem = new THREE.PMREMGenerator(eng.renderer);
        const nextRT = pmrem.fromScene(envScene, 0.04);
        pmrem.dispose();
        envScene.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh) {
            m.geometry?.dispose();
            (m.material as THREE.Material)?.dispose();
          }
        });
        eng.envRT?.dispose();
        eng.envRT = nextRT;
        eng.scene.environment = nextRT.texture;
      }

      if (eng.bloomPass) {
        const qualityNow = rs?.quality ?? 'high';
        eng.bloomPass.enabled = !eng.isSoftwareGl && qualityNow !== 'draft';
        eng.bloomPass.strength = qualityNow === 'ultra' ? 0.14 : 0.08;
        eng.bloomPass.threshold = isNight ? 0.85 : 1.08;
      }

      // Align window softbox RectAreaLight with the primary room window opening
      if (eng.windowSoftbox) {
        const primaryWin = doc.openings.find((o) => o.type === 'window' && (o.wall === 'west' || o.wall === 'north')) ??
          doc.openings.find((o) => o.type === 'window');
        const { width, length, height } = doc.dimensions;
        if (primaryWin) {
          eng.windowSoftbox.width = Math.max(1.2, Math.min(4.8, primaryWin.width));
          eng.windowSoftbox.height = Math.max(1.0, Math.min(3.2, primaryWin.height));
          const wy = primaryWin.sillHeight + primaryWin.height / 2;
          if (primaryWin.wall === 'west') {
            eng.windowSoftbox.position.set(-width / 2 + 0.14, wy, primaryWin.offset);
          } else if (primaryWin.wall === 'east') {
            eng.windowSoftbox.position.set(width / 2 - 0.14, wy, primaryWin.offset);
          } else if (primaryWin.wall === 'north') {
            eng.windowSoftbox.position.set(primaryWin.offset, wy, -length / 2 + 0.14);
          } else {
            eng.windowSoftbox.position.set(primaryWin.offset, wy, length / 2 - 0.14);
          }
          eng.windowSoftbox.lookAt(0, height * 0.36, 0);
        }
        eng.windowSoftbox.color.copy(skyTint);
        eng.windowSoftbox.intensity =
          (isNight ? 0.3 : rs?.lightingQuality === 'enhanced' || isHighQuality ? 2.85 : 1.5) *
          Math.max(0.35, brightness);
      }

      // Reflections (PMREM environment) scale naturally between day & night
      const envBase = isNight ? 0.22 : 0.48;
      eng.scene.environmentIntensity = (rs?.reflectionIntensity ?? 0.72) * envBase * (isHighQuality ? 1.18 : 0.9);
      eng.renderer.toneMappingExposure = Math.min(1.42, Math.max(0.7, exposure * 0.96));

      // Atmospheric background & fog shift cleanly with time of day (expanded for multi-storey views)
      const isBldgView = buildingModeRef.current !== 'floor' && isMultiFloor(doc);
      const targetBg = darkRef.current ? presetInfo.backdropDark : presetInfo.backdropLight;
      eng.scene.background = new THREE.Color(targetBg);
      eng.scene.fog = new THREE.Fog(targetBg, isBldgView ? 32 : 18, isBldgView ? 78 : 44);

      // Scale directional shadow camera frustum dynamically so multi-storey shadows never clip
      const shadowSpan = isBldgView
        ? Math.max(11, Math.max(doc.dimensions.width, doc.dimensions.length) * 1.45)
        : Math.max(6.5, Math.max(doc.dimensions.width, doc.dimensions.length) * 0.92);
      if (Math.abs(eng.keyLight.shadow.camera.right - shadowSpan) > 0.2) {
        eng.keyLight.shadow.camera.left = -shadowSpan;
        eng.keyLight.shadow.camera.right = shadowSpan;
        eng.keyLight.shadow.camera.top = shadowSpan;
        eng.keyLight.shadow.camera.bottom = -shadowSpan;
        eng.keyLight.shadow.camera.far = isBldgView ? 48 : 30;
        eng.keyLight.shadow.camera.updateProjectionMatrix();
      }

      if (!eng.isSoftwareGl) {
        const nextRes = isHighQuality
          ? rs?.quality === 'ultra'
            ? Math.max(2048, rs.shadowResolution ?? 4096)
            : Math.max(2048, rs?.shadowResolution ?? 2048)
          : 1024;
        if (eng.keyLight.shadow.mapSize.width !== nextRes) {
          eng.keyLight.shadow.mapSize.width = nextRes;
          eng.keyLight.shadow.mapSize.height = nextRes;
          eng.keyLight.shadow.map?.dispose();
          eng.keyLight.shadow.map = null;
        }
      }
    };

    // Helper: rebuild architectural room shell
    const rebuildRoomShell = (doc: SceneDocument) => {
      const eng = engineRef.current;
      if (!eng) return;
      while (eng.roomGroup.children.length > 0) {
        const child = eng.roomGroup.children[0];
        eng.roomGroup.remove(child);
        disposeGroup(child);
      }
      eng.floorDispose?.();
      for (const d of eng.wallDisposes) d();
      eng.wallDisposes = [];
      eng.ceilingTex?.dispose();

      const { width, length, height } = doc.dimensions;
      const halfW = width / 2;
      const halfL = length / 2;
      const wallThick = 0.14;
      const maxAniso = eng.renderer.capabilities.getMaxAnisotropy();

      // Floor with adaptive high-res procedural PBR albedo + tangent-space normal + AO + roughness maps
      const highResPbr = !eng.isSoftwareGl && renderSettingsRef.current?.quality !== 'draft';
      const aoStrength = renderSettingsRef.current?.aoStrength ?? 0.55;
      const floorSet = createFloorTextureSet(doc.surfaces.floorMaterial, maxAniso, width, length, highResPbr);
      eng.floorDispose = floorSet.dispose;
      const defaultFloorRough =
        doc.surfaces.floorMaterial === 'honed_travertine' ||
        doc.surfaces.floorMaterial === 'terrazzo_stone'
          ? 0.36
          : doc.surfaces.floorMaterial === 'microcement'
            ? 0.68
            : 0.56;
      const isStoneFloor =
        doc.surfaces.floorMaterial === 'honed_travertine' ||
        doc.surfaces.floorMaterial === 'terrazzo_stone';
      const floorMesh = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.08, 0.12, length + 0.08),
        new THREE.MeshPhysicalMaterial({
          color: doc.surfaces.floorColorTint || '#FFFFFF',
          map: floorSet.map,
          normalMap: floorSet.normalMap,
          normalScale: new THREE.Vector2(isStoneFloor ? 0.55 : 0.72, isStoneFloor ? 0.55 : 0.72),
          aoMap: floorSet.aoMap,
          aoMapIntensity: aoStrength * 0.65,
          roughnessMap: floorSet.roughnessMap,
          roughness: doc.surfaces.floorRoughness ?? defaultFloorRough,
          metalness: 0.02,
          clearcoat: isStoneFloor ? 0.34 : 0.12,
          clearcoatRoughness: isStoneFloor ? 0.2 : 0.34,
          envMapIntensity: isStoneFloor ? 1.25 : 0.96,
        })
      );
      floorMesh.position.y = -0.06;
      floorMesh.receiveShadow = true;
      eng.roomGroup.add(floorMesh);

      // Exterior thin plinth shadow skirt for crisp architectural presentation
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.36, 0.16, length + 0.36),
        new THREE.MeshStandardMaterial({
          color: darkRef.current ? '#23221E' : '#DAD4C8',
          roughness: 0.85,
          metalness: 0.02,
        })
      );
      plinth.position.y = -0.18;
      plinth.receiveShadow = true;
      eng.roomGroup.add(plinth);

      // Independent per-wall material helper (color, surface texture, normal/AO, roughness)
      const wallTexCache = new Map<WallSurfaceType, ReturnType<typeof createWallTextureSet>>();
      const getWallTex = (surface: WallSurfaceType) => {
        let found = wallTexCache.get(surface);
        if (!found) {
          found = createWallTextureSet(surface, maxAniso, highResPbr);
          wallTexCache.set(surface, found);
          eng.wallDisposes.push(found.dispose);
        }
        return found;
      };

      const makeWallMat = (side: WallSide) => {
        const wallCfg = doc.surfaces.walls?.[side];
        const useAccent =
          !wallCfg && doc.surfaces.accentWallSide === side && Boolean(doc.surfaces.accentWallColor);
        const color = wallCfg?.color ?? (useAccent ? doc.surfaces.accentWallColor! : doc.surfaces.wallColor);
        const surfaceType: WallSurfaceType = wallCfg?.surfaceType ?? doc.surfaces.wallSurfaceType ?? 'plaster';
        const roughness =
          wallCfg?.roughness ??
          doc.surfaces.wallRoughness ??
          (surfaceType === 'marble' ? 0.22 : surfaceType === 'tiles' ? 0.3 : 0.88);
        const tex = getWallTex(surfaceType);
        const nStr = surfaceType === 'wood' || surfaceType === 'stone' || surfaceType === 'tiles' ? 0.78 : 0.32;
        return new THREE.MeshPhysicalMaterial({
          color,
          map: surfaceType === 'plaster' ? null : tex.map,
          normalMap: tex.normalMap,
          normalScale: new THREE.Vector2(nStr, nStr),
          aoMap: tex.aoMap,
          aoMapIntensity: aoStrength * 0.5,
          roughness,
          metalness: surfaceType === 'marble' ? 0.03 : 0.0,
          clearcoat: surfaceType === 'marble' ? 0.55 : surfaceType === 'tiles' ? 0.42 : 0,
          clearcoatRoughness: surfaceType === 'marble' ? 0.16 : 0.24,
          envMapIntensity: surfaceType === 'marble' ? 1.2 : 0.85,
        });
      };

      const baseboardMat = new THREE.MeshStandardMaterial({
        color: '#E7E2D9',
        roughness: 0.65,
        metalness: 0.02,
      });

      const addWallBaseboard = (side: 'north' | 'south' | 'east' | 'west') => {
        const bh = 0.11;
        const bt = 0.025;
        if (side === 'north' || side === 'south') {
          const z = side === 'north' ? -halfL + bt / 2 : halfL - bt / 2;
          const bb = new THREE.Mesh(new THREE.BoxGeometry(width, bh, bt), baseboardMat);
          bb.position.set(0, bh / 2, z);
          eng.roomGroup.add(bb);
        } else {
          const x = side === 'west' ? -halfW + bt / 2 : halfW - bt / 2;
          const bb = new THREE.Mesh(new THREE.BoxGeometry(bt, bh, length), baseboardMat);
          bb.position.set(x, bh / 2, 0);
          eng.roomGroup.add(bb);
        }
      };

      const isWalk = viewModeRef.current === 'walkthrough';
      const presetInfo =
        LIGHTING_PRESETS.find((p) => p.id === doc.lighting.preset) ?? LIGHTING_PRESETS[0];
      const isNightTime = doc.lighting.preset === 'night_time' || doc.lighting.preset === 'evening_warm';
      const skyTex = createSkyBackdropTexture(
        isNightTime ? '#101828' : presetInfo.skyColor,
        isNightTime ? '#253147' : presetInfo.backdropLight
      );
      eng.wallDisposes.push(() => skyTex.dispose());
      const skyBackdropMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.DoubleSide });

      // Builds a solid or real-cutout architectural wall mesh so window glass transmits genuine sky/backdrop!
      const buildWallMesh = (
        side: WallSide,
        span: number,
        wallH: number,
        mat: THREE.Material,
        openingsOnWall: WallOpening[]
      ): THREE.Mesh => {
        const winHoles =
          wallH >= height - 0.05
            ? openingsOnWall.filter((o) => o.type === 'window' && o.width > 0.3 && o.height > 0.3)
            : [];
        if (winHoles.length === 0) {
          return new THREE.Mesh(new THREE.BoxGeometry(span, wallH, wallThick), mat);
        }
        const shape = new THREE.Shape();
        shape.moveTo(-span / 2, 0);
        shape.lineTo(span / 2, 0);
        shape.lineTo(span / 2, wallH);
        shape.lineTo(-span / 2, wallH);
        shape.closePath();

        for (const op of winHoles) {
          // For west/east walls, convert world offset to wall-local X after rotation
          const localCenter = side === 'west' ? -op.offset : side === 'south' ? -op.offset : op.offset;
          const x0 = Math.max(-span / 2 + 0.16, localCenter - op.width / 2);
          const x1 = Math.min(span / 2 - 0.16, localCenter + op.width / 2);
          const y0 = Math.max(0.14, op.sillHeight);
          const y1 = Math.min(wallH - 0.14, op.sillHeight + op.height);
          if (x1 - x0 > 0.25 && y1 - y0 > 0.25) {
            const hole = new THREE.Path();
            hole.moveTo(x0, y0);
            hole.lineTo(x1, y0);
            hole.lineTo(x1, y1);
            hole.lineTo(x0, y1);
            hole.closePath();
            shape.holes.push(hole);
          }
        }
        const geo = new THREE.ExtrudeGeometry(shape, { depth: wallThick, bevelEnabled: false });
        geo.translate(0, 0, -wallThick / 2);
        normalizeWallExtrudeUvs(geo, span, wallH);
        return new THREE.Mesh(geo, mat);
      };

      // North (-Z) and West (-X) are full primary studio walls
      const northOpenings = doc.openings.filter((o) => o.wall === 'north');
      const northWall = buildWallMesh('north', width + wallThick * 2, height, makeWallMat('north'), northOpenings);
      northWall.position.set(0, 0, -halfL - wallThick / 2);
      if (northOpenings.filter((o) => o.type === 'window').length === 0) northWall.position.y = height / 2;
      northWall.receiveShadow = true;
      eng.roomGroup.add(northWall);
      addWallBaseboard('north');

      const westOpenings = doc.openings.filter((o) => o.wall === 'west');
      const westWall = buildWallMesh('west', length + wallThick, height, makeWallMat('west'), westOpenings);
      westWall.rotation.y = Math.PI / 2;
      if (westOpenings.filter((o) => o.type === 'window').length === 0) {
        westWall.position.set(-halfW - wallThick / 2, height / 2, 0);
      } else {
        westWall.position.set(-halfW - wallThick / 2, 0, 0);
      }
      westWall.receiveShadow = true;
      eng.roomGroup.add(westWall);
      addWallBaseboard('west');

      // East & South walls are low architectural cutaways in Orbit/Top view for unobstructed visibility,
      // and full walls in Walkthrough mode!
      const eastH = isWalk ? height : 0.24;
      const eastOpenings = isWalk ? doc.openings.filter((o) => o.wall === 'east') : [];
      const eastWall = buildWallMesh('east', length + wallThick, eastH, makeWallMat('east'), eastOpenings);
      eastWall.rotation.y = -Math.PI / 2;
      eastWall.position.set(halfW + wallThick / 2, eastOpenings.filter((o) => o.type === 'window').length === 0 ? eastH / 2 : 0, 0);
      eastWall.receiveShadow = true;
      eng.roomGroup.add(eastWall);

      const southH = isWalk ? height : 0.24;
      const southOpenings = isWalk ? doc.openings.filter((o) => o.wall === 'south') : [];
      const southWall = buildWallMesh('south', width + wallThick * 2, southH, makeWallMat('south'), southOpenings);
      southWall.rotation.y = Math.PI;
      southWall.position.set(0, southOpenings.filter((o) => o.type === 'window').length === 0 ? southH / 2 : 0, halfL + wallThick / 2);
      southWall.receiveShadow = true;
      eng.roomGroup.add(southWall);

      // Subtle architectural ceiling (visible from walkthrough or if toggled in high view)
      if (doc.surfaces.showCeiling && isWalk) {
        const ceilTex = createCeilingTexture(doc.surfaces.ceilingFinish, maxAniso);
        eng.ceilingTex = ceilTex;
        const ceil = new THREE.Mesh(
          new THREE.PlaneGeometry(width + 0.1, length + 0.1),
          new THREE.MeshStandardMaterial({
            color: doc.surfaces.ceilingFinish === 'oak_slats' ? '#FFFFFF' : doc.surfaces.ceilingColor,
            map: ceilTex,
            roughness: 0.92,
            side: THREE.DoubleSide,
          })
        );
        ceil.rotation.x = Math.PI / 2;
        ceil.position.y = height;
        eng.roomGroup.add(ceil);
      }

      // Render architectural openings (windows with mullions + sheer linen curtains; doors with jambs)
      const frameMat = new THREE.MeshStandardMaterial({
        color: '#2F2D29',
        roughness: 0.34,
        metalness: 0.85,
      });
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: isNightTime ? '#1D2936' : '#EDF4F8',
        emissive: isNightTime ? '#182436' : '#FFF6E6',
        emissiveIntensity: isNightTime ? 0.08 : 0.14,
        roughness: 0.04,
        metalness: 0.0,
        ior: 1.52,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        envMapIntensity: isNightTime ? 1.65 : 1.45,
        transmission: eng.isSoftwareGl ? 0 : 0.88,
        thickness: 0.04,
        transparent: true,
        opacity: eng.isSoftwareGl ? (isNightTime ? 0.36 : 0.42) : 0.96,
      });
      const curtainMat = new THREE.MeshStandardMaterial({
        color: '#EFEAE0',
        roughness: 0.96,
        transparent: true,
        opacity: 0.72,
      });
      const doorWoodMat = new THREE.MeshStandardMaterial({
        color: '#6A503B',
        roughness: 0.52,
        metalness: 0.04,
      });
      const bronzeMat = new THREE.MeshStandardMaterial({
        color: '#9A805F',
        roughness: 0.28,
        metalness: 0.9,
      });

      const addOpening = (op: WallOpening) => {
        if (op.wall === 'east' && !isWalk && op.type === 'door') {
          // Place subtle door threshold marker on cutaway edge so room layout stays legible
          const marker = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.25, op.width), doorWoodMat);
          marker.position.set(halfW + 0.07, 0.125, op.offset);
          eng.roomGroup.add(marker);
          return;
        }
        if (op.wall === 'south' && !isWalk) return;

        const g = new THREE.Group();
        const oy = op.sillHeight + op.height / 2;

        if (op.type === 'window') {
          // Exterior sky gradient backdrop slightly behind recessed wall so glass refracts authentic daylight/night sky
          const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(op.width + 0.12, op.height + 0.12), skyBackdropMat);
          backdrop.position.z = -wallThick - 0.12;
          g.add(backdrop);

          const pane = new THREE.Mesh(new THREE.PlaneGeometry(op.width, op.height), glassMat);
          pane.position.z = -wallThick * 0.45;
          g.add(pane);
          // Recessed perimeter mullions & sill ledge
          const t = 0.05;
          const depth = wallThick + 0.05;
          const topBar = new THREE.Mesh(new THREE.BoxGeometry(op.width + t * 2, t, depth), frameMat);
          topBar.position.set(0, op.height / 2, -wallThick * 0.45);
          g.add(topBar);
          const botBar = new THREE.Mesh(new THREE.BoxGeometry(op.width + t * 2, t + 0.015, depth + 0.04), frameMat);
          botBar.position.set(0, -op.height / 2, -wallThick * 0.35);
          g.add(botBar);
          for (const mx of [-op.width / 2, 0, op.width / 2]) {
            const m = new THREE.Mesh(new THREE.BoxGeometry(t, op.height, depth), frameMat);
            m.position.set(mx, 0, -wallThick * 0.45);
            g.add(m);
          }
          // Flanking sheer curtains
          for (const side of [-1, 1]) {
            const drape = new THREE.Mesh(
              new THREE.BoxGeometry(0.32, Math.min(height - 0.18, op.height + 0.35), 0.07),
              curtainMat
            );
            drape.position.set(side * (op.width / 2 + 0.14), (height / 2) - oy, 0.08);
            g.add(drape);
          }
        } else {
          const panel = new THREE.Mesh(new THREE.BoxGeometry(op.width, op.height, 0.06), doorWoodMat);
          g.add(panel);
          const jambT = 0.06;
          for (const s of [-1, 1]) {
            const j = new THREE.Mesh(new THREE.BoxGeometry(jambT, op.height + jambT, 0.11), frameMat);
            j.position.x = s * (op.width / 2 + jambT / 2);
            g.add(j);
          }
          const head = new THREE.Mesh(new THREE.BoxGeometry(op.width + jambT * 2, jambT, 0.11), frameMat);
          head.position.y = op.height / 2 + jambT / 2;
          g.add(head);
          const handle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.05), bronzeMat);
          handle.position.set(op.width / 2 - 0.12, -0.05, 0.05);
          g.add(handle);
        }

        if (op.wall === 'west') {
          g.position.set(-halfW + 0.015, oy, op.offset);
          g.rotation.y = Math.PI / 2;
        } else if (op.wall === 'east') {
          g.position.set(halfW - 0.015, oy, op.offset);
          g.rotation.y = -Math.PI / 2;
        } else if (op.wall === 'north') {
          g.position.set(op.offset, oy, -halfL + 0.015);
        } else {
          g.position.set(op.offset, oy, halfL - 0.015);
          g.rotation.y = Math.PI;
        }
        eng.roomGroup.add(g);
      };

      doc.openings.forEach(addOpening);
      // Adjust grid helper scale
      eng.gridHelper.position.y = 0.004;
      eng.gridHelper.scale.set(width / 10, 1, length / 10);
      eng.keyLight.target.position.set(0, 0, 0);
    };

    // Helper: create a slab mesh with EXACT rotated polygon openings for incoming staircases
    const buildSlabWithHoles = (
      width: number,
      length: number,
      thickness: number,
      cutouts: FloorOpeningCutout[],
      mat: THREE.Material,
      edgeMat: THREE.Material
    ): THREE.Mesh => {
      const hw = width / 2 + 0.14;
      const hl = length / 2 + 0.14;
      const shape = new THREE.Shape();
      shape.moveTo(-hw, -hl);
      shape.lineTo(hw, -hl);
      shape.lineTo(hw, hl);
      shape.lineTo(-hw, hl);
      shape.closePath();

      for (const c of cutouts) {
        const clamped = c.corners.map((p) => ({
          x: Math.max(-hw + 0.16, Math.min(hw - 0.16, p.x)),
          z: Math.max(-hl + 0.16, Math.min(hl - 0.16, p.z)),
        }));
        const xs = clamped.map((p) => p.x);
        const zs = clamped.map((p) => p.z);
        if (Math.max(...xs) - Math.min(...xs) > 0.35 && Math.max(...zs) - Math.min(...zs) > 0.35) {
          const hole = new THREE.Path();
          hole.moveTo(clamped[0].x, clamped[0].z);
          for (let i = 1; i < clamped.length; i++) hole.lineTo(clamped[i].x, clamped[i].z);
          hole.closePath();
          shape.holes.push(hole);
        }
      }

      const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
      geo.rotateX(Math.PI / 2);
      const mesh = new THREE.Mesh(geo, [mat, edgeMat]);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      return mesh;
    };

    // Helper: rebuild staircases (active floor mode) OR complete connected multi-storey / exploded / walkable building
    const rebuildBuildingAndStairs = (doc: SceneDocument, overrideMode?: BuildingViewMode) => {
      const eng = engineRef.current;
      if (!eng) return;

      while (eng.stairsGroup.children.length > 0) {
        const ch = eng.stairsGroup.children[0];
        eng.stairsGroup.remove(ch);
        disposeGroup(ch);
      }
      while (eng.buildingGroup.children.length > 0) {
        const ch = eng.buildingGroup.children[0];
        eng.buildingGroup.remove(ch);
        disposeGroup(ch);
      }
      for (const d of eng.buildingDisposes) d();
      eng.buildingDisposes = [];
      animFloorEntriesRef.current = [];
      animStairEntriesRef.current = [];
      animGuideEntriesRef.current = [];

      const synced = syncActiveFloorIntoBuilding(doc);
      const hasMulti = isMultiFloor(synced);
      const stairs = [...(synced.staircases ?? [])];
      const preview = previewStairRef.current;
      const isWalkMulti = viewModeRef.current === 'walkthrough' && hasMulti;
      const mode: BuildingViewMode = isWalkMulti ? 'building' : overrideMode ?? buildingModeRef.current;

      // In FLOOR VIEW (non-walkthrough), show active floor + rising stairs + ghost upper-slab collar + arrival cutout guardrails
      if (mode === 'floor' || !hasMulti) {
        eng.roomGroup.visible = true;
        eng.itemsGroup.visible = true;
        eng.buildingGroup.visible = false;
        eng.stairsGroup.visible = true;

        if (hasMulti) {
          const activeId = synced.activeFloorId ?? synced.floors![0].id;
          const elevs = getFloorElevations(synced);
          const activeElev = elevs.find((e) => e.floor.id === activeId);
          const slabThick = getBuildingSlabThickness(synced);

          const drawList = preview ? [...stairs, preview] : stairs;
          for (const stair of drawList) {
            const isPrev = preview?.id === stair.id;
            if (stair.fromFloorId === activeId) {
              const sg = buildStaircaseGroup(stair, { preview: isPrev, isSoftwareGl: eng.isSoftwareGl });
              eng.stairsGroup.add(sg);

              // Show subtle upper-floor slab opening collar so stair connection above reads unmistakably!
              const topY = activeElev ? activeElev.floorToFloorHeight : stair.totalHeight;
              const op = getStaircaseSlabOpening(stair);
              const collarShape = new THREE.Shape();
              const padOut = 0.55;
              const xs = op.corners.map((p) => p.x);
              const zs = op.corners.map((p) => p.z);
              const cMinX = Math.min(...xs) - padOut;
              const cMaxX = Math.max(...xs) + padOut;
              const cMinZ = Math.min(...zs) - padOut;
              const cMaxZ = Math.max(...zs) + padOut;
              collarShape.moveTo(cMinX, cMinZ);
              collarShape.lineTo(cMaxX, cMinZ);
              collarShape.lineTo(cMaxX, cMaxZ);
              collarShape.lineTo(cMinX, cMaxZ);
              collarShape.closePath();
              const hole = new THREE.Path();
              hole.moveTo(op.corners[0].x, op.corners[0].z);
              for (let i = 1; i < 4; i++) hole.lineTo(op.corners[i].x, op.corners[i].z);
              hole.closePath();
              collarShape.holes.push(hole);
              const collarGeo = new THREE.ExtrudeGeometry(collarShape, { depth: slabThick, bevelEnabled: false });
              collarGeo.rotateX(Math.PI / 2);
              const collar = new THREE.Mesh(
                collarGeo,
                new THREE.MeshStandardMaterial({
                  color: isPrev ? '#565A42' : '#D6CFC2',
                  roughness: 0.78,
                  transparent: true,
                  opacity: isPrev ? 0.42 : 0.34,
                })
              );
              collar.position.y = topY;
              eng.stairsGroup.add(collar);

              // Protective stairwell guardrails on the ghost upper slab opening
              const guard = buildStairwellGuardrails(op, topY, eng.isSoftwareGl);
              eng.stairsGroup.add(guard);

              if (selectedStairRef.current === stair.id && !isPrev) {
                const borderPts = op.corners.map((p) => new THREE.Vector3(p.x, 0.025, p.z));
                const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
                const border = new THREE.LineLoop(
                  borderGeo,
                  new THREE.LineBasicMaterial({ color: '#565A42' })
                );
                eng.stairsGroup.add(border);
              }
            } else if (stair.toFloorId === activeId) {
              // Exact rotated recessed stairwell opening + protective guardrails on the arrival floor
              const op = getStaircaseSlabOpening(stair);
              const holeShape = new THREE.Shape();
              holeShape.moveTo(op.corners[0].x, op.corners[0].z);
              for (let i = 1; i < op.corners.length; i++) holeShape.lineTo(op.corners[i].x, op.corners[i].z);
              holeShape.closePath();
              const cutoutGeo = new THREE.ShapeGeometry(holeShape);
              cutoutGeo.rotateX(Math.PI / 2);
              const cutout = new THREE.Mesh(
                cutoutGeo,
                new THREE.MeshBasicMaterial({
                  color: '#1C1B19',
                  transparent: true,
                  opacity: 0.38,
                  side: THREE.DoubleSide,
                  depthWrite: false,
                })
              );
              cutout.position.y = 0.01;
              eng.stairsGroup.add(cutout);
              const framePts = op.corners.map((p) => new THREE.Vector3(p.x, 0.022, p.z));
              const frame = new THREE.LineLoop(
                new THREE.BufferGeometry().setFromPoints(framePts),
                new THREE.LineBasicMaterial({ color: isPrev ? '#565A42' : '#8A7152' })
              );
              eng.stairsGroup.add(frame);

              // Real protective stairwell guardrails around the 3 non-exit edges!
              eng.stairsGroup.add(buildStairwellGuardrails(op, 0, eng.isSoftwareGl));
            }
          }
        }
        return;
      }

      // FULL BUILDING, EXPLODED, OR MULTI-STOREY WALKTHROUGH VIEW
      eng.roomGroup.visible = false;
      eng.itemsGroup.visible = false;
      eng.gridHelper.visible = false;
      eng.selectionRing.visible = false;
      eng.gizmo.detach();
      eng.stairsGroup.visible = false;
      eng.buildingGroup.visible = true;

      const elevations = getFloorElevations(synced);
      const visibleLevels = elevations.filter((e) => e.floor.visible !== false);
      const slabThick = getBuildingSlabThickness(synced);
      const maxAniso = eng.renderer.capabilities.getMaxAnisotropy();
      const animFactor = isWalkMulti ? 0 : overrideMode === 'exploded' ? 1 : overrideMode === 'building' ? 0 : explodedAnimRef.current;
      const gap = explodeGapRef.current * animFactor;
      const yOffsetMap = new Map<string, number>();

      const edgeMat = new THREE.MeshStandardMaterial({
        color: darkRef.current ? '#2B2924' : '#CBC3B5',
        roughness: 0.85,
        metalness: 0.04,
      });
      const frameMat = new THREE.MeshStandardMaterial({
        color: '#2F2D29',
        roughness: 0.34,
        metalness: 0.84,
      });
      const winGlassMat = new THREE.MeshPhysicalMaterial({
        color: '#EDF3F7',
        emissive: '#FFF5E4',
        emissiveIntensity: 0.34,
        roughness: 0.08,
        metalness: 0.05,
        transparent: true,
        opacity: 0.56,
      });
      const doorWoodMat = new THREE.MeshStandardMaterial({
        color: '#6A503B',
        roughness: 0.54,
        metalness: 0.04,
      });
      const balconyGlassMat = new THREE.MeshPhysicalMaterial({
        color: '#E6F0F4',
        roughness: 0.04,
        metalness: 0.0,
        ior: 1.52,
        clearcoat: 1.0,
        envMapIntensity: 1.4,
        transmission: eng.isSoftwareGl ? 0 : 0.86,
        thickness: 0.02,
        transparent: true,
        opacity: eng.isSoftwareGl ? 0.3 : 0.92,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      let maxW = 6;
      let maxL = 6;
      let topMostY = 0;

      // Grounded architectural site plinth beneath Ground Floor
      if (visibleLevels.length > 0 && !isWalkMulti) {
        const gFloor = visibleLevels[0].floor;
        const plinth = new THREE.Mesh(
          new THREE.BoxGeometry(gFloor.dimensions.width + 0.9, 0.22, gFloor.dimensions.length + 0.9),
          new THREE.MeshStandardMaterial({
            color: darkRef.current ? '#21201C' : '#D4CEC2',
            roughness: 0.92,
            metalness: 0.02,
          })
        );
        plinth.position.y = -slabThick - 0.11;
        plinth.receiveShadow = true;
        eng.buildingGroup.add(plinth);
      }

      const allRenderStairs = preview ? [...stairs, preview] : stairs;

      visibleLevels.forEach((entry, vIdx) => {
        const { floor, baseY } = entry;
        const { width, length, height } = floor.dimensions;
        maxW = Math.max(maxW, width);
        maxL = Math.max(maxL, length);
        const yOffset = baseY + vIdx * gap;
        yOffsetMap.set(floor.id, yOffset);
        topMostY = Math.max(topMostY, yOffset + height);

        const floorGrp = new THREE.Group();
        floorGrp.position.y = yOffset;
        floorGrp.userData.floorId = floor.id;
        animFloorEntriesRef.current.push({ grp: floorGrp, baseY, idx: vIdx });

        // Exact rotated slab opening cutouts for all incoming staircases (including preview!)
        const incomingCutouts = allRenderStairs
          .filter((s) => s.toFloorId === floor.id)
          .map((s) => getStaircaseSlabOpening(s));

        const floorSet = createFloorTextureSet(floor.surfaces.floorMaterial, maxAniso, width, length);
        eng.buildingDisposes.push(floorSet.dispose);

        const slabMat = new THREE.MeshPhysicalMaterial({
          color: floor.surfaces.floorColorTint || '#FFFFFF',
          map: floorSet.map,
          normalMap: floorSet.normalMap,
          normalScale: new THREE.Vector2(0.55, 0.55),
          aoMap: floorSet.aoMap,
          aoMapIntensity: 0.35,
          roughnessMap: floorSet.roughnessMap,
          roughness: floor.surfaces.floorRoughness ?? 0.56,
          metalness: 0.03,
        });
        const slabMesh = buildSlabWithHoles(width, length, slabThick, incomingCutouts, slabMat, edgeMat);
        floorGrp.add(slabMesh);

        // Dark architectural shadow-gap perimeter rim beneath slab edge (never blocks stairwell cutouts)
        const rimT = 0.08;
        const rimY = -slabThick - 0.02;
        const nRim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.32, 0.04, rimT), frameMat);
        nRim.position.set(0, rimY, -(length + 0.32) / 2 + rimT / 2);
        const sRim = nRim.clone();
        sRim.position.z = (length + 0.32) / 2 - rimT / 2;
        const wRim = new THREE.Mesh(new THREE.BoxGeometry(rimT, 0.04, length + 0.32), frameMat);
        wRim.position.set(-(width + 0.32) / 2 + rimT / 2, rimY, 0);
        const eRim = wRim.clone();
        eRim.position.x = (width + 0.32) / 2 - rimT / 2;
        floorGrp.add(nRim, sRim, wRim, eRim);

        // Protective stairwell guardrails around every punched opening on this floor!
        for (const cutout of incomingCutouts) {
          floorGrp.add(buildStairwellGuardrails(cutout, 0, eng.isSoftwareGl));
        }

        // Walls: full height on all 4 sides in Walk mode; clean architectural dollhouse cutaway otherwise
        const wt = 0.14;
        const hw = width / 2;
        const hl = length / 2;
        const bWallTexCache = new Map<WallSurfaceType, ReturnType<typeof createWallTextureSet>>();
        const getBWallTex = (surface: WallSurfaceType) => {
          let found = bWallTexCache.get(surface);
          if (!found) {
            found = createWallTextureSet(surface, maxAniso, false);
            bWallTexCache.set(surface, found);
            eng.buildingDisposes.push(found.dispose);
          }
          return found;
        };
        const makeWMat = (side: WallSide) => {
          const wcfg = floor.surfaces.walls?.[side];
          const color = wcfg?.color ?? floor.surfaces.wallColor;
          const surfType: WallSurfaceType = wcfg?.surfaceType ?? floor.surfaces.wallSurfaceType ?? 'plaster';
          const tex = getBWallTex(surfType);
          return new THREE.MeshStandardMaterial({
            color,
            map: surfType === 'plaster' ? null : tex.map,
            normalMap: tex.normalMap,
            normalScale: new THREE.Vector2(surfType === 'plaster' ? 0.25 : 0.65, surfType === 'plaster' ? 0.25 : 0.65),
            roughness: wcfg?.roughness ?? floor.surfaces.wallRoughness ?? 0.86,
            metalness: surfType === 'marble' ? 0.03 : 0.02,
          });
        };

        const nWall = new THREE.Mesh(new THREE.BoxGeometry(width + wt * 2, height, wt), makeWMat('north'));
        nWall.position.set(0, height / 2, -hl - wt / 2);
        nWall.castShadow = true;
        nWall.receiveShadow = true;
        floorGrp.add(nWall);

        const wWall = new THREE.Mesh(new THREE.BoxGeometry(wt, height, length + wt), makeWMat('west'));
        wWall.position.set(-hw - wt / 2, height / 2, 0);
        wWall.castShadow = true;
        wWall.receiveShadow = true;
        floorGrp.add(wWall);

        const eastH = isWalkMulti ? height : mode === 'exploded' ? 0.3 : 0.42;
        const eWall = new THREE.Mesh(new THREE.BoxGeometry(wt, eastH, length + wt), makeWMat('east'));
        eWall.position.set(hw + wt / 2, eastH / 2, 0);
        eWall.receiveShadow = true;
        floorGrp.add(eWall);

        const southH = isWalkMulti ? height : 0.24;
        const sParapet = new THREE.Mesh(new THREE.BoxGeometry(width + wt * 2, southH, wt), makeWMat('south'));
        sParapet.position.set(0, southH / 2, hl + wt / 2);
        floorGrp.add(sParapet);

        // Crisp upper-floor glass balcony edge strip along south facade in Full Building cutaway
        if (!isWalkMulti && vIdx > 0 && mode === 'building') {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.72, 0.016), balconyGlassMat);
          rail.position.set(0, southH + 0.36, hl + wt / 2);
          const cap = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.032, 0.048), frameMat);
          cap.position.set(0, southH + 0.72, hl + wt / 2);
          floorGrp.add(rail, cap);
        }

        // Openings (windows & doors)
        for (const op of floor.openings) {
          if (op.wall === 'south' && !isWalkMulti) continue;
          if (op.wall === 'east' && !isWalkMulti) continue;
          const og = new THREE.Group();
          const oy = op.sillHeight + op.height / 2;
          if (op.type === 'window') {
            og.add(new THREE.Mesh(new THREE.PlaneGeometry(op.width, op.height), winGlassMat));
            const tb = new THREE.Mesh(new THREE.BoxGeometry(op.width + 0.08, 0.045, 0.08), frameMat);
            tb.position.y = op.height / 2;
            const bb = tb.clone();
            bb.position.y = -op.height / 2;
            og.add(tb, bb);
          } else {
            og.add(new THREE.Mesh(new THREE.BoxGeometry(op.width, op.height, 0.06), doorWoodMat));
          }
          if (op.wall === 'west') {
            og.position.set(-hw + 0.015, oy, op.offset);
            og.rotation.y = Math.PI / 2;
          } else if (op.wall === 'north') {
            og.position.set(op.offset, oy, -hl + 0.015);
          } else if (op.wall === 'east') {
            og.position.set(hw - 0.015, oy, op.offset);
            og.rotation.y = -Math.PI / 2;
          } else {
            og.position.set(op.offset, oy, hl - 0.015);
            og.rotation.y = Math.PI;
          }
          floorGrp.add(og);
        }

        // Furniture inside this floor (including per-object PBR material overrides)
        const bldgMatOpts = { anisotropy: maxAniso, highRes: false, isSoftwareGl: eng.isSoftwareGl };
        for (const item of floor.items) {
          if (item.hidden) continue;
          if (item.ceilingMounted && !isWalkMulti) continue;
          const ov = item.materialOverride;
          if (item.customModel) {
            const cached = eng.customModelCache.get(item.customModel.id);
            if (cached) {
              const g = cached.clone(true);
              if (ov || item.color !== item.originalColor) {
                applyMaterialOverrideToGroup(g, item.color, ov, true, bldgMatOpts);
              }
              g.position.set(item.position.x, item.position.y, item.position.z);
              g.rotation.set(0, item.rotationY, 0);
              g.scale.setScalar(item.scale);
              floorGrp.add(g);
            }
          } else {
            const g = buildFurnitureGroup(item, eng.contactShadowTex);
            if (ov) {
              applyMaterialOverrideToGroup(g, item.color, ov, false, bldgMatOpts);
            }
            g.position.set(item.position.x, item.position.y, item.position.z);
            g.rotation.set(0, item.rotationY, 0);
            g.scale.setScalar(item.scale);
            floorGrp.add(g);
          }
        }

        // Subtle ceiling cover on top level in Walk mode only
        if (isWalkMulti && vIdx === visibleLevels.length - 1) {
          const ceil = new THREE.Mesh(
            new THREE.PlaneGeometry(width + 0.1, length + 0.1),
            new THREE.MeshStandardMaterial({ color: floor.surfaces.ceilingColor, roughness: 0.92, side: THREE.DoubleSide })
          );
          ceil.rotation.x = Math.PI / 2;
          ceil.position.y = height;
          floorGrp.add(ceil);
        }

        // Highlight active floor gently in exploded mode
        if (animFactor > 0.15 && floor.id === synced.activeFloorId) {
          const ring = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(width + 0.36, 0.06, length + 0.36)),
            new THREE.LineBasicMaterial({ color: '#8A7152' })
          );
          ring.position.y = 0.02;
          floorGrp.add(ring);
        }

        eng.buildingGroup.add(floorGrp);
      });

      // Roof fascia cornice rim on top floor in Building cutaway mode
      if (visibleLevels.length > 0 && mode === 'building' && !isWalkMulti) {
        const topEntry = visibleLevels[visibleLevels.length - 1];
        const topY = (yOffsetMap.get(topEntry.floor.id) ?? 0) + topEntry.floor.dimensions.height;
        const rw = topEntry.floor.dimensions.width + 0.42;
        const rl = topEntry.floor.dimensions.length + 0.42;
        const capMat = new THREE.MeshStandardMaterial({
          color: darkRef.current ? '#26241F' : '#DCD5C8',
          roughness: 0.72,
          metalness: 0.08,
        });
        const rimT = 0.22;
        const rimH = 0.16;
        const nRim = new THREE.Mesh(new THREE.BoxGeometry(rw, rimH, rimT), capMat);
        nRim.position.set(0, topY + rimH / 2, -rl / 2 + rimT / 2);
        const wRim = new THREE.Mesh(new THREE.BoxGeometry(rimT, rimH, rl), capMat);
        wRim.position.set(-rw / 2 + rimT / 2, topY + rimH / 2, 0);
        eng.buildingGroup.add(nRim, wRim);
      }

      // Vertical corner alignment guides in Exploded mode (dynamically animated with floor separation)
      if (!isWalkMulti && visibleLevels.length > 1) {
        const guideMat = new THREE.LineBasicMaterial({
          color: '#8A7152',
          transparent: true,
          opacity: 0.38 * animFactor,
        });
        const topEntry = visibleLevels[visibleLevels.length - 1];
        const hw = maxW / 2 + 0.14;
        const hl = maxL / 2 + 0.14;
        for (const [gx, gz] of [
          [-hw, -hl],
          [hw, -hl],
          [-hw, hl],
          [hw, hl],
        ]) {
          const pts = [new THREE.Vector3(gx, 0, gz), new THREE.Vector3(gx, topMostY, gz)];
          const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), guideMat);
          line.visible = animFactor > 0.04;
          eng.buildingGroup.add(line);
          animGuideEntriesRef.current.push({
            line,
            type: 'corner',
            x: gx,
            z: gz,
            fromIdx: 0,
            toIdx: visibleLevels.length - 1,
            fromBaseY: 0,
            toBaseY: topEntry.baseY + topEntry.floor.dimensions.height,
            stairHeight: 0,
          });
        }
      }

      // Connecting staircases aligned flush with floor elevations
      for (const stair of allRenderStairs) {
        const fromY = yOffsetMap.get(stair.fromFloorId);
        if (fromY === undefined) continue;
        const toY = yOffsetMap.get(stair.toFloorId);
        const isPrev = preview?.id === stair.id;
        const sg = buildStaircaseGroup(stair, { preview: isPrev, isSoftwareGl: eng.isSoftwareGl });
        sg.position.y = fromY;
        const trueFrom = elevations.find((e) => e.floor.id === stair.fromFloorId)?.baseY ?? fromY;
        const trueTo = elevations.find((e) => e.floor.id === stair.toFloorId)?.baseY ?? fromY + stair.totalHeight;
        const spanH = trueTo - trueFrom;
        if (toY !== undefined && spanH > 0 && Math.abs(spanH - stair.totalHeight) > 0.05) {
          sg.scale.y = spanH / Math.max(0.5, stair.totalHeight);
        }
        eng.buildingGroup.add(sg);
        const fromVIdx = visibleLevels.findIndex((e) => e.floor.id === stair.fromFloorId);
        const toVIdx = visibleLevels.findIndex((e) => e.floor.id === stair.toFloorId);
        if (fromVIdx >= 0) {
          animStairEntriesRef.current.push({ grp: sg, baseY: trueFrom, fromIdx: fromVIdx });
        }

        if (!isWalkMulti && toY !== undefined && fromVIdx >= 0 && toVIdx >= 0) {
          const lineMat = new THREE.LineBasicMaterial({
            color: '#565A42',
            transparent: true,
            opacity: 0.45 * animFactor,
          });
          const pts = [
            new THREE.Vector3(stair.position.x, fromY + spanH, stair.position.z),
            new THREE.Vector3(stair.position.x, toY, stair.position.z),
          ];
          const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat);
          line.visible = animFactor > 0.04;
          eng.buildingGroup.add(line);
          animGuideEntriesRef.current.push({
            line,
            type: 'stair',
            x: stair.position.x,
            z: stair.position.z,
            fromIdx: fromVIdx,
            toIdx: toVIdx,
            fromBaseY: trueFrom,
            toBaseY: trueTo,
            stairHeight: spanH,
          });
        }
      }
    };

    // Helper: sync furniture meshes against SceneDocument.items
    const syncFurniture = (items: SceneItem[]) => {
      const eng = engineRef.current;
      if (!eng) return;

      const activeIds = new Set(items.map((i) => i.id));
      // Remove deleted items
      for (const [id, grp] of eng.itemMap.entries()) {
        if (!activeIds.has(id)) {
          if (eng.gizmo.object === grp) eng.gizmo.detach();
          eng.itemsGroup.remove(grp);
          disposeGroup(grp);
          eng.itemMap.delete(id);
          eng.itemSignatureMap.delete(id);
        }
      }

      const maxAniso = eng.renderer.capabilities.getMaxAnisotropy();
      const highResPbr = !eng.isSoftwareGl && renderSettingsRef.current?.quality !== 'draft';
      const matOpts = { anisotropy: maxAniso, highRes: highResPbr, isSoftwareGl: eng.isSoftwareGl };

      for (const item of items) {
        const ov = item.materialOverride;
        const ovSig = ov
          ? `${ov.materialType ?? ''}:${ov.roughness ?? ''}:${ov.metalness ?? ''}:${ov.opacity ?? ''}:${ov.textureScale ?? ''}:${ov.normalScale ?? ''}:${ov.aoStrength ?? ''}:${ov.clearcoat ?? ''}:${ov.ior ?? ''}:${ov.transmission ?? ''}:${ov.anisotropy ?? ''}:${ov.sheen ?? ''}`
          : '';
        const sig = `${item.customModel?.id ?? item.modelId}|${item.color}|${item.secondaryColor ?? ''}|${ovSig}|${highResPbr ? 'hi' : 'lo'}`;
        let grp = eng.itemMap.get(item.id);
        if (!grp || eng.itemSignatureMap.get(item.id) !== sig) {
          if (grp) {
            if (eng.gizmo.object === grp) eng.gizmo.detach();
            eng.itemsGroup.remove(grp);
            disposeGroup(grp);
          }

          if (item.customModel) {
            const cachedProto = eng.customModelCache.get(item.customModel.id);
            if (cachedProto) {
              grp = cachedProto.clone(true);
              grp.userData.itemId = item.id;
              const hasOverride =
                Boolean(ov?.materialType && ov.materialType !== 'default') ||
                ov?.roughness !== undefined ||
                ov?.metalness !== undefined ||
                ov?.opacity !== undefined ||
                ov?.textureScale !== undefined ||
                ov?.normalScale !== undefined ||
                ov?.aoStrength !== undefined ||
                ov?.clearcoat !== undefined ||
                ov?.ior !== undefined ||
                ov?.transmission !== undefined ||
                ov?.anisotropy !== undefined ||
                ov?.sheen !== undefined ||
                item.color !== item.originalColor;
              if (hasOverride) {
                applyMaterialOverrideToGroup(grp, item.color, ov, true, matOpts);
              }
            } else {
              // Lightweight placeholder while loading binary from IndexedDB
              grp = new THREE.Group();
              grp.userData.itemId = item.id;
              const ph = new THREE.Mesh(
                new THREE.BoxGeometry(item.dimensions.width, item.dimensions.height, item.dimensions.depth),
                new THREE.MeshStandardMaterial({
                  color: item.color,
                  transparent: true,
                  opacity: 0.35,
                  wireframe: true,
                })
              );
              ph.position.y = item.dimensions.height / 2;
              grp.add(ph);

              const customRef = item.customModel;
              if (!eng.customModelLoading.has(customRef.id)) {
                eng.customModelLoading.add(customRef.id);
                loadCustomModelBinary(customRef.id)
                  .then((rec) => (rec ? parseCustomModelBuffer(rec.buffer, rec.format) : null))
                  .then((parsed) => {
                    eng.customModelLoading.delete(customRef.id);
                    if (!parsed) return;
                    eng.customModelCache.set(customRef.id, parsed.group);
                    // Trigger clean rebuild for all instances referencing this model
                    for (const [k, v] of eng.itemSignatureMap.entries()) {
                      if (v.startsWith(`${customRef.id}|`)) eng.itemSignatureMap.delete(k);
                    }
                    syncFurniture(sceneDocRef.current.items);
                    eng.requestRender();
                  })
                  .catch(() => {
                    eng.customModelLoading.delete(customRef.id);
                  });
              }
            }
          } else {
            grp = buildFurnitureGroup(item, eng.contactShadowTex);
            if (ov) {
              applyMaterialOverrideToGroup(grp, item.color, ov, false, matOpts);
            }
          }

          eng.itemsGroup.add(grp);
          eng.itemMap.set(item.id, grp);
          eng.itemSignatureMap.set(item.id, sig);
        }
        grp.position.set(item.position.x, item.position.y, item.position.z);
        grp.rotation.set(0, item.rotationY, 0);
        grp.scale.setScalar(item.scale);
        grp.visible = item.hidden
          ? false
          : item.ceilingMounted
            ? viewModeRef.current === 'walkthrough'
            : true;
      }

      // Attach gizmo & selection halo (skip gizmo when locked or hidden)
      const selId = selectedIdRef.current;
      if (selId && viewModeRef.current !== 'walkthrough') {
        const target = eng.itemMap.get(selId);
        const item = items.find((i) => i.id === selId);
        if (target && item && !item.hidden) {
          if (item.locked) {
            eng.gizmo.detach();
          } else {
            eng.gizmo.attach(target);
          }
          eng.selectionRing.visible = true;
          eng.selectionRing.position.set(target.position.x, 0.018, target.position.z);
          const r = Math.max(item.dimensions.width, item.dimensions.depth) * 0.56 * item.scale;
          eng.selectionRing.scale.set(r, r, 1);
          const isColliding = collidingRef.current.includes(selId);
          (eng.selectionRing.material as THREE.MeshBasicMaterial).color.set(
            item.locked ? '#8A7152' : isColliding ? '#B86B2B' : '#565A42'
          );
        } else {
          eng.gizmo.detach();
          eng.selectionRing.visible = false;
        }
      } else {
        eng.gizmo.detach();
        eng.selectionRing.visible = false;
      }
    };

    useImperativeHandle(ref, () => ({
      getRenderCapabilities(): RenderCapabilities {
        const eng = engineRef.current;
        if (!eng) {
          return {
            isSoftwareGl: true,
            maxTextureSize: 2048,
            supports4k: false,
            supportsTransmission: false,
          };
        }
        const maxTex = eng.renderer.capabilities.maxTextureSize ?? 2048;
        return {
          isSoftwareGl: eng.isSoftwareGl,
          maxTextureSize: maxTex,
          supports4k: !eng.isSoftwareGl && maxTex >= 4096,
          supportsTransmission: !eng.isSoftwareGl,
        };
      },
      renderSnapshot(quality: RenderQuality, resolution: RenderOutputResolution = 'viewport'): string | null {
        const eng = engineRef.current;
        if (!eng) return null;
        const prevPR = eng.renderer.getPixelRatio();
        const prevSize = new THREE.Vector2();
        eng.renderer.getSize(prevSize);
        const prevAspect = eng.camera.aspect;
        const prevGrid = eng.gridHelper.visible;
        const prevRing = eng.selectionRing.visible;
        const prevGizmo = eng.gizmo.getHelper().visible;

        eng.gridHelper.visible = false;
        eng.selectionRing.visible = false;
        eng.gizmo.getHelper().visible = false;
        eng.gizmo.detach();

        const maxTex = eng.renderer.capabilities.maxTextureSize ?? 2048;
        const want4k = resolution === '4k' && !eng.isSoftwareGl && maxTex >= 4096;
        const want1080 = resolution === '1080p' || (resolution === '4k' && !want4k);

        if (want4k) {
          eng.renderer.setPixelRatio(1);
          eng.renderer.setSize(3840, 2160, false);
          eng.camera.aspect = 16 / 9;
          eng.camera.updateProjectionMatrix();
        } else if (want1080) {
          const w = eng.isSoftwareGl ? 1280 : 1920;
          const h = eng.isSoftwareGl ? 720 : 1080;
          eng.renderer.setPixelRatio(1);
          eng.renderer.setSize(w, h, false);
          eng.camera.aspect = 16 / 9;
          eng.camera.updateProjectionMatrix();
        } else {
          const targetPR =
            quality === 'ultra' ? (eng.isSoftwareGl ? 1.5 : 2.5) : quality === 'high' ? (eng.isSoftwareGl ? 1.15 : 1.75) : 0.9;
          eng.renderer.setPixelRatio(targetPR);
        }

        eng.renderFrame();
        const dataUrl = eng.renderer.domElement.toDataURL('image/png');

        // Restore live viewport dimensions, aspect, and overlays
        if (want4k || want1080) {
          eng.renderer.setPixelRatio(prevPR);
          eng.renderer.setSize(prevSize.x, prevSize.y, false);
          eng.camera.aspect = prevAspect;
          eng.camera.updateProjectionMatrix();
        } else {
          eng.renderer.setPixelRatio(prevPR);
        }
        eng.gridHelper.visible = prevGrid;
        eng.selectionRing.visible = prevRing;
        eng.gizmo.getHelper().visible = prevGizmo;
        if (selectedIdRef.current) {
          const item = sceneDocRef.current.items.find((i) => i.id === selectedIdRef.current);
          const grp = eng.itemMap.get(selectedIdRef.current);
          if (item && grp && !item.locked && !item.hidden) {
            eng.gizmo.attach(grp);
          }
        }
        eng.requestRender();
        return dataUrl;
      },
      capturePresetSnapshot(
        preset: CameraPresetId,
        quality: RenderQuality,
        resolution: RenderOutputResolution = 'viewport'
      ): string | null {
        const eng = engineRef.current;
        if (!eng) return null;
        const d = sceneDocRef.current.dimensions;
        const prevPos = eng.camera.position.clone();
        const prevTarget = eng.orbit.target.clone();
        const prevPR = eng.renderer.getPixelRatio();
        const prevSize = new THREE.Vector2();
        eng.renderer.getSize(prevSize);
        const prevAspect = eng.camera.aspect;
        const prevGrid = eng.gridHelper.visible;
        const prevRing = eng.selectionRing.visible;
        const prevGizmo = eng.gizmo.getHelper().visible;

        if (preset === 'wide') {
          eng.camera.position.set(d.width * 0.95, d.height * 1.32, d.length * 1.2);
          eng.orbit.target.set(0, 0.65, -0.15);
        } else if (preset === 'eye_level') {
          eng.camera.position.set(d.width * 0.28, 1.58, d.length * 0.44);
          eng.orbit.target.set(-0.15, 1.15, -d.length * 0.35);
        } else if (preset === 'corner') {
          eng.camera.position.set(d.width * 0.46, 2.05, d.length * 0.46);
          eng.orbit.target.set(-d.width * 0.2, 0.75, -d.length * 0.2);
        } else if (preset === 'top') {
          eng.camera.position.set(0, Math.max(d.width, d.length) * 1.45, 0.01);
          eng.orbit.target.set(0, 0, 0);
        } else if (preset === 'front') {
          eng.camera.position.set(0, d.height * 0.62, d.length * 1.55);
          eng.orbit.target.set(0, d.height * 0.36, -0.35);
        }

        eng.gridHelper.visible = false;
        eng.selectionRing.visible = false;
        eng.gizmo.getHelper().visible = false;
        eng.gizmo.detach();
        eng.camera.lookAt(eng.orbit.target);
        eng.camera.updateMatrixWorld();

        const maxTex = eng.renderer.capabilities.maxTextureSize ?? 2048;
        const want4k = resolution === '4k' && !eng.isSoftwareGl && maxTex >= 4096;
        const want1080 = resolution === '1080p' || (resolution === '4k' && !want4k);

        if (want4k) {
          eng.renderer.setPixelRatio(1);
          eng.renderer.setSize(3840, 2160, false);
          eng.camera.aspect = 16 / 9;
          eng.camera.updateProjectionMatrix();
        } else if (want1080) {
          const w = eng.isSoftwareGl ? 1280 : 1920;
          const h = eng.isSoftwareGl ? 720 : 1080;
          eng.renderer.setPixelRatio(1);
          eng.renderer.setSize(w, h, false);
          eng.camera.aspect = 16 / 9;
          eng.camera.updateProjectionMatrix();
        } else {
          const targetPR = quality === 'ultra' ? (eng.isSoftwareGl ? 1.35 : 2.0) : quality === 'high' ? 1.35 : 0.9;
          eng.renderer.setPixelRatio(targetPR);
        }

        eng.renderFrame();
        const dataUrl = eng.renderer.domElement.toDataURL('image/png');

        if (want4k || want1080) {
          eng.renderer.setPixelRatio(prevPR);
          eng.renderer.setSize(prevSize.x, prevSize.y, false);
          eng.camera.aspect = prevAspect;
          eng.camera.updateProjectionMatrix();
        } else {
          eng.renderer.setPixelRatio(prevPR);
        }
        eng.camera.position.copy(prevPos);
        eng.orbit.target.copy(prevTarget);
        eng.camera.lookAt(prevTarget);
        eng.orbit.update();
        eng.gridHelper.visible = prevGrid;
        eng.selectionRing.visible = prevRing;
        eng.gizmo.getHelper().visible = prevGizmo;
        if (selectedIdRef.current) {
          const item = sceneDocRef.current.items.find((i) => i.id === selectedIdRef.current);
          const grp = eng.itemMap.get(selectedIdRef.current);
          if (item && grp && !item.locked && !item.hidden) eng.gizmo.attach(grp);
        }
        eng.requestRender();
        return dataUrl;
      },
      captureBuildingSnapshot(
        mode: 'building' | 'exploded',
        quality: RenderQuality,
        resolution: RenderOutputResolution = 'viewport'
      ): string | null {
        const eng = engineRef.current;
        if (!eng) return null;
        const doc = syncActiveFloorIntoBuilding(sceneDocRef.current);
        if (!isMultiFloor(doc)) return null;
        const prevPos = eng.camera.position.clone();
        const prevTarget = eng.orbit.target.clone();
        const prevPR = eng.renderer.getPixelRatio();
        const prevSize = new THREE.Vector2();
        eng.renderer.getSize(prevSize);
        const prevAspect = eng.camera.aspect;
        const prevGrid = eng.gridHelper.visible;
        const prevRing = eng.selectionRing.visible;
        const prevGizmo = eng.gizmo.getHelper().visible;
        const prevMode = buildingModeRef.current;

        rebuildBuildingAndStairs(doc, mode);
        const elevs = getFloorElevations(doc).filter((e) => e.floor.visible !== false);
        const totalH =
          elevs.length > 0
            ? elevs[elevs.length - 1].topY + (mode === 'exploded' ? (elevs.length - 1) * explodeGapRef.current : 0)
            : doc.dimensions.height;
        const span = Math.max(doc.dimensions.width, doc.dimensions.length);
        const dist = Math.max(10.5, span * 1.4 + totalH * 0.92);

        eng.camera.position.set(dist * 0.72, totalH * 0.68 + 1.8, dist * 0.88);
        eng.orbit.target.set(0, totalH * 0.44, 0);
        eng.camera.lookAt(eng.orbit.target);
        eng.camera.updateMatrixWorld();

        const maxTex = eng.renderer.capabilities.maxTextureSize ?? 2048;
        const want4k = resolution === '4k' && !eng.isSoftwareGl && maxTex >= 4096;
        const want1080 = resolution === '1080p' || (resolution === '4k' && !want4k);

        if (want4k) {
          eng.renderer.setPixelRatio(1);
          eng.renderer.setSize(3840, 2160, false);
          eng.camera.aspect = 16 / 9;
          eng.camera.updateProjectionMatrix();
        } else if (want1080) {
          const w = eng.isSoftwareGl ? 1280 : 1920;
          const h = eng.isSoftwareGl ? 720 : 1080;
          eng.renderer.setPixelRatio(1);
          eng.renderer.setSize(w, h, false);
          eng.camera.aspect = 16 / 9;
          eng.camera.updateProjectionMatrix();
        } else {
          const targetPR = quality === 'ultra' ? (eng.isSoftwareGl ? 1.35 : 2.0) : quality === 'high' ? 1.35 : 0.9;
          eng.renderer.setPixelRatio(targetPR);
        }

        eng.renderFrame();
        const dataUrl = eng.renderer.domElement.toDataURL('image/png');

        if (want4k || want1080) {
          eng.renderer.setPixelRatio(prevPR);
          eng.renderer.setSize(prevSize.x, prevSize.y, false);
          eng.camera.aspect = prevAspect;
          eng.camera.updateProjectionMatrix();
        } else {
          eng.renderer.setPixelRatio(prevPR);
        }
        rebuildBuildingAndStairs(doc, prevMode);
        eng.camera.position.copy(prevPos);
        eng.orbit.target.copy(prevTarget);
        eng.camera.lookAt(prevTarget);
        eng.orbit.update();
        eng.gridHelper.visible = prevGrid;
        eng.selectionRing.visible = prevRing;
        eng.gizmo.getHelper().visible = prevGizmo;
        eng.requestRender();
        return dataUrl;
      },
      resetCamera() {
        const eng = engineRef.current;
        if (!eng) return;
        const doc = sceneDocRef.current;
        const d = doc.dimensions;
        if (buildingModeRef.current !== 'floor' && isMultiFloor(doc)) {
          const elevs = getFloorElevations(doc).filter((e) => e.floor.visible !== false);
          const totalH =
            elevs.length > 0
              ? elevs[elevs.length - 1].topY +
                (buildingModeRef.current === 'exploded' ? (elevs.length - 1) * explodeGapRef.current : 0)
              : d.height;
          const dist = Math.max(10.5, Math.max(d.width, d.length) * 1.4 + totalH * 0.92);
          eng.startCameraTransition(
            new THREE.Vector3(dist * 0.72, totalH * 0.68 + 1.8, dist * 0.88),
            new THREE.Vector3(0, totalH * 0.44, 0)
          );
          return;
        }
        eng.startCameraTransition(
          new THREE.Vector3(d.width * 0.92, d.height * 1.42, d.length * 1.12),
          new THREE.Vector3(-0.2, 0.72, -0.25)
        );
      },
      setCameraPreset(preset: CameraPresetId) {
        const eng = engineRef.current;
        if (!eng) return;
        const d = sceneDocRef.current.dimensions;
        const sel = selectedIdRef.current
          ? sceneDocRef.current.items.find((i) => i.id === selectedIdRef.current)
          : undefined;
        if (preset === 'wide') {
          eng.startCameraTransition(
            new THREE.Vector3(d.width * 0.95, d.height * 1.32, d.length * 1.2),
            new THREE.Vector3(0, 0.65, -0.15)
          );
        } else if (preset === 'eye_level') {
          eng.startCameraTransition(
            new THREE.Vector3(d.width * 0.28, 1.58, d.length * 0.44),
            new THREE.Vector3(-0.15, 1.15, -d.length * 0.35)
          );
        } else if (preset === 'corner') {
          eng.startCameraTransition(
            new THREE.Vector3(d.width * 0.46, 2.05, d.length * 0.46),
            new THREE.Vector3(-d.width * 0.2, 0.75, -d.length * 0.2)
          );
        } else if (preset === 'closeup') {
          const tx = sel?.position.x ?? 0;
          const ty = (sel?.position.y ?? 0) + (sel?.dimensions.height ?? 0.8) * 0.5;
          const tz = sel?.position.z ?? 0;
          const dist = Math.max(1.8, (sel ? Math.max(sel.dimensions.width, sel.dimensions.depth) : 1.5) * 1.4);
          eng.startCameraTransition(
            new THREE.Vector3(tx + dist * 0.7, ty + dist * 0.45, tz + dist * 0.78),
            new THREE.Vector3(tx, ty, tz)
          );
        } else if (preset === 'top') {
          eng.startCameraTransition(
            new THREE.Vector3(0, Math.max(d.width, d.length) * 1.45, 0.01),
            new THREE.Vector3(0, 0, 0)
          );
        } else if (preset === 'front') {
          eng.startCameraTransition(
            new THREE.Vector3(0, d.height * 0.62, d.length * 1.55),
            new THREE.Vector3(0, d.height * 0.36, -0.35)
          );
        }
      },
      getCameraState() {
        const eng = engineRef.current;
        if (!eng) return null;
        return {
          position: {
            x: Number(eng.camera.position.x.toFixed(2)),
            y: Number(eng.camera.position.y.toFixed(2)),
            z: Number(eng.camera.position.z.toFixed(2)),
          },
          target: {
            x: Number(eng.orbit.target.x.toFixed(2)),
            y: Number(eng.orbit.target.y.toFixed(2)),
            z: Number(eng.orbit.target.z.toFixed(2)),
          },
        };
      },
      setCameraState(position, target) {
        const eng = engineRef.current;
        if (!eng) return;
        eng.startCameraTransition(
          new THREE.Vector3(position.x, position.y, position.z),
          new THREE.Vector3(target.x, target.y, target.z)
        );
      },
    }));

    // Mount WebGL renderer ONCE
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();
      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: false,
        });
      } catch {
        setWebglError('WebGL2 graphics acceleration is unavailable in this browser or device.');
        return;
      }
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(container.clientWidth || 960, container.clientHeight || 640);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const bgHex = darkRef.current ? '#171613' : '#E5DFD4';
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.Fog(bgHex, 18, 42);

      // Architectural PBR Environment reflection (updated dynamically per lighting preset in applyLighting)
      const initPreset =
        LIGHTING_PRESETS.find((p) => p.id === sceneDocRef.current.lighting.preset) ?? LIGHTING_PRESETS[0];
      const pmremInit = new THREE.PMREMGenerator(renderer);
      const initEnvScene = buildArchitecturalEnvScene(
        initPreset.skyColor,
        initPreset.groundColor,
        initPreset.sunColor,
        initPreset.id === 'night_time' || initPreset.id === 'evening_warm'
      );
      const initEnvRT = pmremInit.fromScene(initEnvScene, 0.04);
      pmremInit.dispose();
      initEnvScene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.isMesh) {
          m.geometry?.dispose();
          (m.material as THREE.Material)?.dispose();
        }
      });
      scene.environment = initEnvRT.texture;
      scene.environmentIntensity = 0.34;
      envPresetSigRef.current = `${initPreset.id}|${initPreset.id === 'night_time' || initPreset.id === 'evening_warm' ? 'n' : 'd'}`;

      const aspect = (container.clientWidth || 960) / (container.clientHeight || 640);
      const camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 80);
      const initDims = sceneDocRef.current.dimensions;
      camera.position.set(initDims.width * 0.88, initDims.height * 1.38, initDims.length * 1.24);

      const orbit = new OrbitControls(camera, renderer.domElement);
      orbit.enableDamping = !isSoftwareGl;
      orbit.dampingFactor = 0.06;
      orbit.minDistance = 2.0;
      orbit.maxDistance = 19;
      orbit.maxPolarAngle = Math.PI * 0.49;
      orbit.target.set(-0.1, 0.65, -0.35);
      orbit.update();

      const gizmo = new TransformControls(camera, renderer.domElement);
      gizmo.setSize(0.75);
      scene.add(gizmo.getHelper());

      // Warm/cool 3-point lighting rig
      const hemiLight = new THREE.HemisphereLight('#DCE6F2', '#7C6D5A', 0.8);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight('#FFEAD0', 2.1);
      keyLight.position.set(-7.5, 9.5, 5.5);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 28;
      const d = 6.5;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
      scene.add(keyLight);
      scene.add(keyLight.target);

      const fillLight = new THREE.DirectionalLight('#D8E3EF', 0.6);
      fillLight.position.set(7, 5, -4);
      scene.add(fillLight);

      const warmPool = new THREE.PointLight('#FFD89D', 1.1, 14, 1.8);
      warmPool.position.set(0, 2.25, 0.1);
      scene.add(warmPool);

      const ceilingLight = new THREE.PointLight('#FFF0D6', 0.65, 16, 1.6);
      ceilingLight.position.set(0, initDims.height - 0.16, -0.2);
      scene.add(ceilingLight);

      const spotLight = new THREE.SpotLight('#FFF2DE', 0.85, 16, Math.PI / 3.8, 0.68, 1.5);
      spotLight.position.set(initDims.width * 0.18, initDims.height - 0.16, -initDims.length * 0.18);
      spotLight.target.position.set(0, 0.35, 0);
      spotLight.shadow.mapSize.width = 1024;
      spotLight.shadow.mapSize.height = 1024;
      spotLight.shadow.bias = -0.0005;
      scene.add(spotLight);
      scene.add(spotLight.target);

      // Studio window softbox RectAreaLight (skipped on software WebGL for performance)
      let windowSoftbox: THREE.RectAreaLight | undefined;
      if (!isSoftwareGl) {
        RectAreaLightUniformsLib.init();
        windowSoftbox = new THREE.RectAreaLight('#E6EFF8', 1.6, 3.6, 2.2);
        windowSoftbox.position.set(-initDims.width / 2 + 0.15, initDims.height * 0.56, 0);
        windowSoftbox.lookAt(0, initDims.height * 0.35, 0);
        scene.add(windowSoftbox);
      }

      const roomGroup = new THREE.Group();
      const itemsGroup = new THREE.Group();
      const stairsGroup = new THREE.Group();
      const buildingGroup = new THREE.Group();
      buildingGroup.visible = false;
      scene.add(roomGroup);
      scene.add(itemsGroup);
      scene.add(stairsGroup);
      scene.add(buildingGroup);

      const gridHelper = new THREE.GridHelper(10, 20, '#8A7152', '#C5BEB2');
      gridHelper.position.y = 0.004;
      (gridHelper.material as THREE.Material).opacity = 0.35;
      (gridHelper.material as THREE.Material).transparent = true;
      scene.add(gridHelper);

      const selectionRing = new THREE.Mesh(
        new THREE.RingGeometry(0.92, 1.0, 48),
        new THREE.MeshBasicMaterial({
          color: '#565A42',
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      selectionRing.rotation.x = -Math.PI / 2;
      selectionRing.visible = false;
      scene.add(selectionRing);

      const contactShadowTex = createContactShadowTexture();
      const plasterBumpTex = createPlasterBumpTexture(renderer.capabilities.getMaxAnisotropy());

      // GPU-only subtle architectural post-processing composer (bypassed on software WebGL and Draft mode)
      let composer: EffectComposer | undefined;
      let bloomPass: UnrealBloomPass | undefined;
      if (!isSoftwareGl) {
        const initW = container.clientWidth || 960;
        const initH = container.clientHeight || 640;
        composer = new EffectComposer(renderer);
        composer.addPass(new RenderPass(scene, camera));
        bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.1, 0.32, 1.08);
        bloomPass.enabled = (renderSettingsRef.current?.quality ?? 'high') !== 'draft';
        composer.addPass(bloomPass);
        composer.addPass(new OutputPass());
      }

      const renderFrame = () => {
        if (composer && bloomPass?.enabled) {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }
      };

      // On-demand render scheduler with afterDraw() pacing for software WebGL
      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let disposed = false;

      let transActive = false;
      let transGoalPos = new THREE.Vector3();
      let transGoalTarget = new THREE.Vector3();

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || !gl.fenceSync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      const pressedKeys = new Set<string>();
      let lastTime = performance.now();

      function requestRender() {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(() => {
          if (disposed) return;
          renderDirty = false;
          const now = performance.now();
          const dt = Math.min(0.05, (now - lastTime) / 1000);
          lastTime = now;

          let needsAnother = false;

          // Smooth camera transition
          if (transActive && viewModeRef.current !== 'walkthrough') {
            const k = 1 - Math.exp(-8 * dt);
            camera.position.lerp(transGoalPos, k);
            orbit.target.lerp(transGoalTarget, k);
            if (
              camera.position.distanceTo(transGoalPos) < 0.03 &&
              orbit.target.distanceTo(transGoalTarget) < 0.03
            ) {
              camera.position.copy(transGoalPos);
              orbit.target.copy(transGoalTarget);
              transActive = false;
            } else {
              needsAnother = true;
            }
          }

          // Smooth vertical Exploded View floor separation animation (with live guide updates)
          if (
            viewModeRef.current !== 'walkthrough' &&
            isMultiFloor(sceneDocRef.current) &&
            animFloorEntriesRef.current.length > 1 &&
            Math.abs(explodedAnimRef.current - explodedTargetRef.current) > 0.005
          ) {
            const k = 1 - Math.exp(-7 * dt);
            explodedAnimRef.current += (explodedTargetRef.current - explodedAnimRef.current) * k;
            const gapNow = explodeGapRef.current * explodedAnimRef.current;
            for (const fe of animFloorEntriesRef.current) {
              fe.grp.position.y = fe.baseY + fe.idx * gapNow;
            }
            for (const se of animStairEntriesRef.current) {
              se.grp.position.y = se.baseY + se.fromIdx * gapNow;
            }
            for (const ge of animGuideEntriesRef.current) {
              const posAttr = ge.line.geometry.getAttribute('position') as THREE.BufferAttribute;
              if (ge.type === 'corner') {
                posAttr.setXYZ(0, ge.x, 0, ge.z);
                posAttr.setXYZ(1, ge.x, ge.toBaseY + ge.toIdx * gapNow, ge.z);
              } else {
                const y0 = ge.fromBaseY + ge.fromIdx * gapNow + ge.stairHeight;
                const y1 = ge.toBaseY + ge.toIdx * gapNow;
                posAttr.setXYZ(0, ge.x, y0, ge.z);
                posAttr.setXYZ(1, ge.x, y1, ge.z);
              }
              posAttr.needsUpdate = true;
              ge.line.visible = explodedAnimRef.current > 0.04;
              (ge.line.material as THREE.LineBasicMaterial).opacity =
                (ge.type === 'corner' ? 0.38 : 0.45) * explodedAnimRef.current;
            }
            needsAnother = true;
          } else if (Math.abs(explodedAnimRef.current - explodedTargetRef.current) <= 0.005 && explodedAnimRef.current !== explodedTargetRef.current) {
            explodedAnimRef.current = explodedTargetRef.current;
          }

          // First-person WASD walkthrough movement with REAL MULTI-STOREY STAIR CLIMBING!
          if (viewModeRef.current === 'walkthrough' && pressedKeys.size > 0) {
            camera.getWorldDirection(_fwd);
            _fwd.y = 0;
            if (_fwd.lengthSq() > 0.0001) _fwd.normalize();
            _right.crossVectors(_fwd, _up).normalize();
            const speed = 2.6 * dt;
            let moveX = 0;
            let moveZ = 0;
            if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) {
              moveX += _fwd.x * speed;
              moveZ += _fwd.z * speed;
            }
            if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) {
              moveX -= _fwd.x * speed;
              moveZ -= _fwd.z * speed;
            }
            if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) {
              moveX += _right.x * speed;
              moveZ += _right.z * speed;
            }
            if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) {
              moveX -= _right.x * speed;
              moveZ -= _right.z * speed;
            }

            const doc = syncActiveFloorIntoBuilding(sceneDocRef.current);
            if (isMultiFloor(doc)) {
              const prevX = camera.position.x;
              const prevZ = camera.position.z;
              const nextX = prevX + moveX;
              const nextZ = prevZ + moveZ;
              const hit = getWalkableSurfaceAt(doc, nextX, nextZ, walkerFootYRef.current);
              if (hit) {
                const dyTarget = hit.y - walkerFootYRef.current;
                const eyeHeight = 1.58;
                const nextFootY = walkerFootYRef.current + dyTarget * Math.min(1, 14 * dt);
                const actualDy = nextFootY - walkerFootYRef.current;
                walkerFootYRef.current = nextFootY;
                camera.position.set(nextX, nextFootY + eyeHeight, nextZ);
                orbit.target.x += moveX;
                orbit.target.z += moveZ;
                orbit.target.y += actualDy;

                const floorHit = getFloorElevations(doc).find((e) => e.floor.id === hit.floorId);
                if (floorHit && Math.abs(floorHit.baseY - walkerFloorBaseYRef.current) > 0.05) {
                  walkerFloorBaseYRef.current = floorHit.baseY;
                  applyLighting(doc);
                }
                const label = hit.onStairId
                  ? 'On Staircase · climbing between floors'
                  : (floorHit?.floor.name ?? 'Walkthrough');
                if (label !== lastWalkLabelRef.current) {
                  lastWalkLabelRef.current = label;
                  onWalkLocRef.current?.(label);
                }
              }
            } else {
              const dims = doc.dimensions;
              camera.position.x = THREE.MathUtils.clamp(camera.position.x + moveX, -dims.width / 2 + 0.45, dims.width / 2 - 0.45);
              camera.position.z = THREE.MathUtils.clamp(camera.position.z + moveZ, -dims.length / 2 + 0.45, dims.length / 2 - 0.45);
              orbit.target.x += moveX;
              orbit.target.z += moveZ;
              camera.position.y = 1.62;
            }
            needsAnother = true;
          }

          // 360 Turntable rotation
          if (viewModeRef.current === 'turntable') {
            const angle = dt * 0.32;
            const dx = camera.position.x - orbit.target.x;
            const dz = camera.position.z - orbit.target.z;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            camera.position.x = orbit.target.x + dx * cos - dz * sin;
            camera.position.z = orbit.target.z + dx * sin + dz * cos;
            needsAnother = true;
          }

          orbit.update();
          renderFrame();

          const done = () => {
            renderBusy = false;
            if (renderDirty || needsAnother) requestRender();
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      }

      const startCameraTransition = (pos: THREE.Vector3, target: THREE.Vector3) => {
        if (isSoftwareGl) {
          camera.position.copy(pos);
          orbit.target.copy(target);
          orbit.update();
          transActive = false;
          requestRender();
          return;
        }
        transGoalPos.copy(pos);
        transGoalTarget.copy(target);
        transActive = true;
        requestRender();
      };

      engineRef.current = {
        renderer,
        scene,
        camera,
        orbit,
        gizmo,
        roomGroup,
        itemsGroup,
        stairsGroup,
        buildingGroup,
        gridHelper,
        hemiLight,
        keyLight,
        fillLight,
        warmPool,
        ceilingLight,
        spotLight,
        windowSoftbox,
        selectionRing,
        itemMap: new Map(),
        itemSignatureMap: new Map(),
        customModelCache: new Map(),
        customModelLoading: new Set(),
        contactShadowTex,
        plasterBumpTex,
        wallDisposes: [],
        buildingDisposes: [],
        envRT: initEnvRT,
        composer,
        bloomPass,
        isSoftwareGl,
        requestRender,
        startCameraTransition,
        renderFrame,
      };

      orbit.addEventListener('change', requestRender);
      orbit.addEventListener('start', () => {
        transActive = false;
      });

      // Gizmo dragging disables OrbitControls and syncs clamped coordinates back to React state
      gizmo.addEventListener('dragging-changed', (ev) => {
        const isDragging = Boolean((ev as unknown as { value: boolean }).value);
        orbit.enabled = !isDragging;
        if (!isDragging && gizmo.object) {
          const itemId = gizmo.object.userData.itemId as string | undefined;
          const item = sceneDocRef.current.items.find((i) => i.id === itemId);
          if (item && itemId) {
            const useSnap = snapRef.current;
            const rawX = useSnap ? snapValue(gizmo.object.position.x, 0.25) : gizmo.object.position.x;
            const rawZ = useSnap ? snapValue(gizmo.object.position.z, 0.25) : gizmo.object.position.z;
            const rawRot = useSnap
              ? snapValue(gizmo.object.rotation.y, Math.PI / 12)
              : gizmo.object.rotation.y;
            const clamped = clampItemToRoom(
              {
                ...item,
                position: {
                  x: rawX,
                  y: item.wallMounted || allowYRef.current ? gizmo.object.position.y : item.position.y,
                  z: rawZ,
                },
                rotationY: rawRot,
                scale: gizmo.object.scale.x,
              },
              sceneDocRef.current.dimensions
            );
            gizmo.object.position.set(clamped.position.x, clamped.position.y, clamped.position.z);
            gizmo.object.rotation.set(0, clamped.rotationY, 0);
            gizmo.object.scale.setScalar(clamped.scale);
            selectionRing.position.set(clamped.position.x, 0.018, clamped.position.z);
            onTransformRef.current(itemId, {
              x: clamped.position.x,
              y: clamped.position.y,
              z: clamped.position.z,
              rotationY: clamped.rotationY,
              scale: clamped.scale,
            });
          }
        }
      });
      gizmo.addEventListener('change', requestRender);

      // Raycasting selection (distinguish click vs orbit drag)
      const raycaster = new THREE.Raycaster();
      let downX = 0;
      let downY = 0;
      const onPointerDown = (e: PointerEvent) => {
        downX = e.clientX;
        downY = e.clientY;
      };
      const onPointerUp = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
        if (viewModeRef.current === 'walkthrough') return;
        const rect = renderer.domElement.getBoundingClientRect();
        _ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        _ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(_ndc, camera);
        const stairRoot = buildingModeRef.current === 'floor' ? stairsGroup.children : buildingGroup.children;
        const stairHits = raycaster.intersectObjects(stairRoot, true);
        for (const hit of stairHits) {
          let curr: THREE.Object3D | null = hit.object;
          while (curr && !curr.userData.stairId && !curr.userData.itemId) {
            curr = curr.parent;
          }
          if (curr?.userData.stairId) {
            onSelectStairRef.current?.(curr.userData.stairId as string);
            return;
          }
        }
        if (buildingModeRef.current === 'floor') {
          const hits = raycaster.intersectObjects(itemsGroup.children, true);
          for (const hit of hits) {
            let curr: THREE.Object3D | null = hit.object;
            while (curr && !curr.userData.itemId) {
              curr = curr.parent;
            }
            if (curr?.userData.itemId && curr.visible) {
              onSelectRef.current(curr.userData.itemId as string);
              return;
            }
          }
          onSelectRef.current(null);
        }
      };
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      // Keyboard listeners for walkthrough movement
      const onKeyDown = (e: KeyboardEvent) => {
        if (
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement ||
          e.target instanceof HTMLSelectElement
        ) {
          return;
        }
        if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
          pressedKeys.add(e.code);
          if (viewModeRef.current === 'walkthrough') {
            requestRender();
          }
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        pressedKeys.delete(e.code);
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);

      // WebGL context loss safety
      const onLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const onRestored = () => {
        setContextLost(false);
        requestRender();
      };
      renderer.domElement.addEventListener('webglcontextlost', onLost);
      renderer.domElement.addEventListener('webglcontextrestored', onRestored);

      // Resize observer
      const ro = new ResizeObserver(() => {
        if (!container || disposed) return;
        const w = container.clientWidth || 640;
        const h = container.clientHeight || 480;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        composer?.setSize(w, h);
        requestRender();
      });
      ro.observe(container);

      // Initial scene build
      gridHelper.visible = showGrid && buildingModeRef.current === 'floor';
      applyLighting(sceneDocRef.current);
      rebuildRoomShell(sceneDocRef.current);
      syncFurniture(sceneDocRef.current.items);
      rebuildBuildingAndStairs(sceneDocRef.current);
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
      requestRender();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        ro.disconnect();
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('webglcontextlost', onLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
        orbit.dispose();
        gizmo.dispose();
        composer?.dispose();
        engineRef.current?.envRT?.dispose();
        contactShadowTex.dispose();
        plasterBumpTex.dispose();
        engineRef.current?.floorDispose?.();
        for (const wd of engineRef.current?.wallDisposes ?? []) wd();
        for (const bd of engineRef.current?.buildingDisposes ?? []) bd();
        engineRef.current?.ceilingTex?.dispose();
        engineRef.current?.customModelCache.forEach((grp) => disposeGroup(grp));
        engineRef.current?.customModelCache.clear();
        disposeGroup(roomGroup);
        disposeGroup(itemsGroup);
        disposeGroup(stairsGroup);
        disposeGroup(buildingGroup);
        renderer.dispose();
        engineRef.current = null;
      };
    }, []);

    // Sync scene mutations with lightweight signatures so sliders/dragging avoid regenerating all textures
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      applyLighting(sceneDoc);

      const shellSig = JSON.stringify({
        d: sceneDoc.dimensions,
        s: sceneDoc.surfaces,
        o: sceneDoc.openings,
        preset: sceneDoc.lighting.preset,
        dark: darkTheme,
        q: renderSettings?.quality ?? 'high',
        ao: renderSettings?.aoStrength ?? 0.55,
        vm: viewMode === 'walkthrough' ? 'w' : 'o',
      });
      if (shellSigRef.current !== shellSig) {
        shellSigRef.current = shellSig;
        rebuildRoomShell(sceneDoc);
      }

      syncFurniture(sceneDoc.items);

      const bldgSig = JSON.stringify({
        bm: buildingViewMode,
        eg: explodeGap,
        ss: selectedStairId,
        pv: previewStaircase,
        dark: darkTheme,
        af: sceneDoc.activeFloorId,
        st: sceneDoc.staircases,
        fl: sceneDoc.floors?.map((f) => ({
          id: f.id,
          v: f.visible,
          d: f.dimensions,
          s: f.surfaces,
          o: f.openings,
          it: f.id === sceneDoc.activeFloorId ? sceneDoc.items : f.items,
        })),
        activeItems: buildingViewMode !== 'floor' ? sceneDoc.items : undefined,
      });
      if (buildingSigRef.current !== bldgSig) {
        buildingSigRef.current = bldgSig;
        rebuildBuildingAndStairs(sceneDoc);
      }

      eng.gridHelper.visible =
        showGrid &&
        viewMode !== 'walkthrough' &&
        (buildingViewMode === 'floor' || !isMultiFloor(sceneDoc));
      if (!eng.isSoftwareGl && renderSettings) {
        const pr =
          renderSettings.quality === 'ultra'
            ? Math.min(window.devicePixelRatio, 2)
            : renderSettings.quality === 'high'
              ? Math.min(window.devicePixelRatio, 1.5)
              : 1.0;
        eng.renderer.setPixelRatio(pr);
      }
      eng.requestRender();
    }, [sceneDoc, showGrid, darkTheme, renderSettings, buildingViewMode, explodeGap, selectedStairId, previewStaircase, viewMode]);

    // Frame full multi-storey or exploded building smoothly when switching exploration mode
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      if (viewModeRef.current === 'walkthrough') return;
      const doc = sceneDocRef.current;
      const d = doc.dimensions;
      explodedTargetRef.current = buildingViewMode === 'exploded' ? 1 : 0;
      if (buildingViewMode !== 'floor' && isMultiFloor(doc)) {
        eng.orbit.maxDistance = 42;
        eng.orbit.maxPolarAngle = Math.PI * 0.56;
        const elevs = getFloorElevations(doc).filter((e) => e.floor.visible !== false);
        const totalH =
          elevs.length > 0
            ? elevs[elevs.length - 1].topY +
              (buildingViewMode === 'exploded' ? (elevs.length - 1) * explodeGapRef.current : 0)
            : d.height;
        const dist = Math.max(10.5, Math.max(d.width, d.length) * 1.4 + totalH * 0.92);
        eng.startCameraTransition(
          new THREE.Vector3(dist * 0.72, totalH * 0.68 + 1.8, dist * 0.88),
          new THREE.Vector3(0, totalH * 0.44, 0)
        );
      } else {
        eng.orbit.maxDistance = 19;
        eng.orbit.maxPolarAngle = Math.PI * 0.49;
        eng.startCameraTransition(
          new THREE.Vector3(d.width * 0.92, d.height * 1.42, d.length * 1.12),
          new THREE.Vector3(-0.2, 0.72, -0.25)
        );
      }
      eng.requestRender();
    }, [buildingViewMode]);

    // Sync theme backdrop using current lighting preset atmosphere
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      applyLighting(sceneDocRef.current);
      eng.requestRender();
    }, [darkTheme]);

    // Sync snapping settings
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.gizmo.setTranslationSnap(snapToGrid ? 0.25 : null);
      eng.gizmo.setRotationSnap(snapToGrid ? Math.PI / 12 : null);
    }, [snapToGrid]);

    // Sync selection & gizmo mode
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.gizmo.setMode(transformMode);
      if (transformMode === 'translate') {
        const selItem = sceneDocRef.current.items.find((i) => i.id === selectedItemId);
        eng.gizmo.showX = true;
        eng.gizmo.showY = Boolean(allowYAxis || selItem?.wallMounted);
        eng.gizmo.showZ = true;
      } else if (transformMode === 'rotate') {
        eng.gizmo.showX = false;
        eng.gizmo.showY = true;
        eng.gizmo.showZ = false;
      } else {
        eng.gizmo.showX = true;
        eng.gizmo.showY = true;
        eng.gizmo.showZ = true;
      }
      syncFurniture(sceneDocRef.current.items);
      eng.requestRender();
    }, [selectedItemId, transformMode, collidingIds, allowYAxis]);

    // Sync camera view mode transitions
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      const doc = syncActiveFloorIntoBuilding(sceneDocRef.current);
      const d = doc.dimensions;
      rebuildRoomShell(doc);
      rebuildBuildingAndStairs(doc);

      if (viewMode === 'top') {
        onWalkLocRef.current?.(null);
        eng.orbit.maxPolarAngle = Math.PI * 0.49;
        _camGoal.set(0, Math.max(d.width, d.length) * 1.45, 0.01);
        _camTarget.set(0, 0, 0);
        eng.startCameraTransition(_camGoal, _camTarget);
      } else if (viewMode === 'front') {
        onWalkLocRef.current?.(null);
        eng.orbit.maxPolarAngle = Math.PI * 0.52;
        _camGoal.set(0, d.height * 0.62, d.length * 1.55);
        _camTarget.set(0, d.height * 0.36, -0.35);
        eng.startCameraTransition(_camGoal, _camTarget);
      } else if (viewMode === 'walkthrough') {
        eng.gizmo.detach();
        eng.selectionRing.visible = false;
        eng.orbit.maxPolarAngle = Math.PI * 0.85;
        eng.orbit.minDistance = 0.4;
        eng.orbit.maxDistance = 24;

        if (isMultiFloor(doc)) {
          const elevs = getFloorElevations(doc);
          const activeElev = elevs.find((e) => e.floor.id === doc.activeFloorId) ?? elevs[0];
          const footY = activeElev ? activeElev.baseY : 0;
          walkerFootYRef.current = footY;
          walkerFloorBaseYRef.current = footY;
          applyLighting(doc);
          lastWalkLabelRef.current = activeElev?.floor.name ?? 'Ground Floor';
          onWalkLocRef.current?.(lastWalkLabelRef.current);

          // Spawn standing neatly facing the staircase approach so climbing is immediately intuitive!
          const stair = (doc.staircases ?? []).find((s) => s.fromFloorId === activeElev?.floor.id);
          if (stair) {
            const layout = getStaircaseLocalLayout(stair);
            const entryW = localToWorldXZ(layout.entryLocal.x, layout.entryLocal.z, stair);
            const lookW = localToWorldXZ(layout.entryLocal.x, layout.entryLocal.z + 1.2, stair);
            const camX = THREE.MathUtils.clamp(entryW.x, -d.width / 2 + 0.5, d.width / 2 - 0.5);
            const camZ = THREE.MathUtils.clamp(entryW.z, -d.length / 2 + 0.5, d.length / 2 - 0.5);
            eng.camera.position.set(camX, footY + 1.58, camZ);
            eng.orbit.target.set(lookW.x, footY + 1.48, lookW.z);
            eng.orbit.update();
          } else {
            eng.camera.position.set(0, footY + 1.58, Math.max(0.5, d.length * 0.34));
            eng.orbit.target.set(0, footY + 1.45, -d.length * 0.35);
            eng.orbit.update();
          }
          eng.requestRender();
        } else {
          onWalkLocRef.current?.(null);
          _camGoal.set(0, 1.62, Math.max(0.5, d.length * 0.36));
          _camTarget.set(0, 1.45, -d.length * 0.35);
          eng.startCameraTransition(_camGoal, _camTarget);
        }
      } else if (viewMode === 'turntable') {
        onWalkLocRef.current?.(null);
        eng.orbit.maxPolarAngle = Math.PI * 0.49;
        _camGoal.set(d.width * 0.92, d.height * 1.38, d.length * 1.05);
        _camTarget.set(0, 0.65, 0);
        eng.startCameraTransition(_camGoal, _camTarget);
        eng.requestRender();
      } else {
        onWalkLocRef.current?.(null);
        eng.orbit.maxPolarAngle = Math.PI * 0.49;
        eng.orbit.minDistance = 2.0;
        _camGoal.set(d.width * 0.92, d.height * 1.42, d.length * 1.12);
        _camTarget.set(-0.2, 0.72, -0.25);
        eng.startCameraTransition(_camGoal, _camTarget);
      }
      syncFurniture(sceneDocRef.current.items);
    }, [viewMode]);

    return (
      <div className="relative h-full w-full overflow-hidden">
        <div
          ref={mountRef}
          data-testid="room-canvas-container"
          className="h-full w-full cursor-grab active:cursor-grabbing"
          aria-label="Interactive 3D room design viewport"
        />
        {(contextLost || webglError) && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#F6F4F0] dark:bg-[#131311] p-6 text-center">
            <div className="max-w-sm space-y-2">
              <p className="font-display text-2xl">{webglError ? '3D Viewport Unavailable' : 'Viewport paused'}</p>
              <p className="text-sm text-[#5F5B53] dark:text-[#A6A096]">
                {webglError ??
                  'WebGL graphics context was interrupted. Restore or reload the tab to continue editing.'}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }
);
