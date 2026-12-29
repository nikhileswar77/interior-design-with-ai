import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { SceneItem } from '../types/scene';
import { buildFurnitureGroup, disposeGroup } from './furniture';
import { buildLuxurySwimmingPool, POOL_BOUNDS } from './poolWater';
import {
  createContactShadowTexture,
  createFloorTextureSet,
  createPlasterBumpTexture,
} from './textures';

export type ResidenceStopId = 'overview' | 'living' | 'kitchen' | 'bedroom' | 'courtyard';

export interface ResidenceHotspotDef {
  id: ResidenceStopId;
  label: string;
  subtitle: string;
  materials: string;
  templateRoomType?: 'living' | 'kitchen' | 'bedroom' | 'dining';
  position: [number, number, number];
  camPos: [number, number, number];
  camTarget: [number, number, number];
}

export interface ArchElementInfo {
  id: string;
  title: string;
  material: string;
  detail: string;
}

export const RESIDENCE_HOTSPOTS: ResidenceHotspotDef[] = [
  {
    id: 'overview',
    label: 'Overview',
    subtitle: 'Modern Courtyard Pavilion · 195 m² conceptual envelope',
    materials: 'Limewash plaster, European oak, honed travertine, blackened steel',
    position: [1.5, 2.2, 0],
    camPos: [12.0, 4.75, 16.4],
    camTarget: [0.2, 0.8, 0.3],
  },
  {
    id: 'living',
    label: 'Living Room',
    subtitle: 'Double-aspect lounge overlooking the reflecting pool',
    materials: 'Sand bouclé L-sofa, honed travertine monolith, fluted walnut screen',
    templateRoomType: 'living',
    position: [-2.8, 1.35, -0.8],
    camPos: [-0.2, 2.35, 5.4],
    camTarget: [-3.0, 0.85, -1.1],
  },
  {
    id: 'kitchen',
    label: 'Kitchen & Dining',
    subtitle: 'Monolith limestone island and gallery dining volume',
    materials: 'Walnut millwork, limestone island, aged bronze accents, smoked oak',
    templateRoomType: 'kitchen',
    position: [2.75, 1.45, -1.2],
    camPos: [5.4, 2.65, 5.4],
    camTarget: [2.7, 0.95, -1.2],
  },
  {
    id: 'bedroom',
    label: 'Bedroom Suite',
    subtitle: 'Private east sanctuary behind a limewash acoustic partition',
    materials: 'Ivory linen platform bed, ceramic lighting, brushed European oak',
    templateRoomType: 'bedroom',
    position: [7.45, 1.35, -3.0],
    camPos: [7.7, 2.5, 4.1],
    camTarget: [7.45, 0.95, -3.1],
  },
  {
    id: 'courtyard',
    label: 'Courtyard Pool',
    subtitle: 'Recessed mosaic swimming pool with real-time architectural reflections',
    materials: 'Glazed glass-mosaic tile, honed travertine coping, animated caustics',
    position: [-2.5, 0.55, 4.0],
    camPos: [-6.4, 1.9, 8.3],
    camTarget: [-1.75, 0.15, 2.35],
  },
];

export interface ProjectedHotspot {
  id: ResidenceStopId;
  label: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface HeroResidenceHandle {
  focusStop: (id: ResidenceStopId) => void;
  resetView: () => void;
  zoomIntoStudio: () => void;
}

interface HeroResidenceProps {
  activeStop: ResidenceStopId;
  scrollProgress: number; // 0..1
  eveningMode: boolean;
  onHotspotsProjected: (points: ProjectedHotspot[]) => void;
  onElementClick: (info: ArchElementInfo | null) => void;
  onReady: () => void;
  onFallback: () => void;
}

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

function makeSceneItem(
  id: string,
  modelId: SceneItem['modelId'],
  x: number,
  y: number,
  z: number,
  rotationY: number,
  color: string,
  secondaryColor?: string,
  scale = 1
): SceneItem {
  return {
    id,
    assetId: id,
    modelId,
    name: id,
    category: 'decor',
    position: { x, y, z },
    rotationY,
    scale,
    variantId: 'v',
    color,
    secondaryColor,
    dimensions: { width: 1, depth: 1, height: 1 },
    priceUsd: 0,
  };
}

function tagElement(obj: THREE.Object3D, info: ArchElementInfo) {
  obj.traverse((child) => {
    child.userData.archInfo = info;
  });
}

// Smooth scroll camera waypoints corresponding to 0.0 -> 0.34 -> 0.68 -> 1.0
const SCROLL_KEYS = [
  { t: 0.0, pos: [12.0, 4.75, 16.4] as const, target: [0.2, 0.8, 0.3] as const },
  { t: 0.34, pos: [-0.2, 2.35, 5.4] as const, target: [-3.0, 0.85, -1.1] as const },
  { t: 0.68, pos: [5.4, 2.65, 5.4] as const, target: [2.7, 0.95, -1.2] as const },
  { t: 1.0, pos: [7.7, 2.5, 4.1] as const, target: [7.45, 0.95, -3.1] as const },
];

function sampleScrollPose(t: number, outPos: THREE.Vector3, outTarget: THREE.Vector3) {
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  for (let i = 0; i < SCROLL_KEYS.length - 1; i++) {
    const a = SCROLL_KEYS[i];
    const b = SCROLL_KEYS[i + 1];
    if (clamped >= a.t && clamped <= b.t) {
      const local = (clamped - a.t) / (b.t - a.t);
      const ease = local * local * (3 - 2 * local);
      outPos.set(
        THREE.MathUtils.lerp(a.pos[0], b.pos[0], ease),
        THREE.MathUtils.lerp(a.pos[1], b.pos[1], ease),
        THREE.MathUtils.lerp(a.pos[2], b.pos[2], ease)
      );
      outTarget.set(
        THREE.MathUtils.lerp(a.target[0], b.target[0], ease),
        THREE.MathUtils.lerp(a.target[1], b.target[1], ease),
        THREE.MathUtils.lerp(a.target[2], b.target[2], ease)
      );
      return;
    }
  }
}

export const HeroResidenceScene = forwardRef<HeroResidenceHandle, HeroResidenceProps>(
  function HeroResidenceScene(
    {
      activeStop,
      scrollProgress,
      eveningMode,
      onHotspotsProjected,
      onElementClick,
      onReady,
      onFallback,
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [failed, setFailed] = useState(false);

    const scrollRef = useRef(scrollProgress);
    const activeStopRef = useRef<ResidenceStopId>(activeStop);
    const eveningRef = useRef(eveningMode);
    const manualFocusRef = useRef<ResidenceStopId | null>(null);
    const zoomExitRef = useRef(false);
    const onProjectRef = useRef(onHotspotsProjected);
    const onElementRef = useRef(onElementClick);
    const onReadyRef = useRef(onReady);
    const onFallbackRef = useRef(onFallback);

    scrollRef.current = scrollProgress;
    activeStopRef.current = activeStop;
    eveningRef.current = eveningMode;
    onProjectRef.current = onHotspotsProjected;
    onElementRef.current = onElementClick;
    onReadyRef.current = onReady;
    onFallbackRef.current = onFallback;

    const triggerRef = useRef<(() => void) | null>(null);

    useImperativeHandle(ref, () => ({
      focusStop(id: ResidenceStopId) {
        manualFocusRef.current = id;
        triggerRef.current?.();
      },
      resetView() {
        manualFocusRef.current = 'overview';
        triggerRef.current?.();
      },
      zoomIntoStudio() {
        zoomExitRef.current = true;
        triggerRef.current?.();
      },
    }));

    const lastScrollSeen = useRef(scrollProgress);
    useEffect(() => {
      if (Math.abs(scrollProgress - lastScrollSeen.current) > 0.015) {
        manualFocusRef.current = null;
        lastScrollSeen.current = scrollProgress;
      }
      triggerRef.current?.();
    }, [scrollProgress]);

    useEffect(() => {
      triggerRef.current?.();
    }, [eveningMode, activeStop]);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      let renderer: THREE.WebGLRenderer;
      const isSoftwareGl = detectSoftwareGl();

      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          alpha: false,
        });
      } catch {
        setFailed(true);
        onFallbackRef.current();
        return;
      }

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.94;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(container.clientWidth || 1280, container.clientHeight || 800);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const dayBg = new THREE.Color('#E5DFD4');
      const duskBg = new THREE.Color('#14171D');
      scene.background = dayBg.clone();
      scene.fog = new THREE.Fog('#E5DFD4', 24, 54);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      scene.environmentIntensity = 0.36;
      pmrem.dispose();

      const w = container.clientWidth || 1280;
      const h = container.clientHeight || 800;
      const initialAspect = w / h;
      const camera = new THREE.PerspectiveCamera(
        initialAspect < 0.85 ? 58 : initialAspect < 1.15 ? 48 : 38,
        initialAspect,
        0.1,
        90
      );
      camera.position.set(16.0, 7.2, 18.6);
      const currentTarget = new THREE.Vector3(-0.85, 0.95, -0.45);
      const goalPos = new THREE.Vector3(13.2, 5.9, 15.8);
      const goalTarget = new THREE.Vector3(-0.85, 0.95, -0.45);
      camera.lookAt(currentTarget);

      // Lighting rig
      const hemi = new THREE.HemisphereLight('#EDF3FA', '#705D47', 0.44);
      scene.add(hemi);

      const sun = new THREE.DirectionalLight('#FFE4BA', 1.48);
      sun.position.set(-12, 13, 10);
      sun.castShadow = !isSoftwareGl;
      sun.shadow.mapSize.width = 1024;
      sun.shadow.mapSize.height = 1024;
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 42;
      const sd = 14;
      sun.shadow.camera.left = -sd;
      sun.shadow.camera.right = sd;
      sun.shadow.camera.top = sd;
      sun.shadow.camera.bottom = -sd;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.03;
      scene.add(sun);

      const coolRim = new THREE.DirectionalLight('#B8CBE0', 0.34);
      coolRim.position.set(15, 7, -10);
      scene.add(coolRim);

      const livingLamp = new THREE.PointLight('#FFD395', 1.4, 10, 1.6);
      livingLamp.position.set(-2.8, 2.35, -0.6);
      scene.add(livingLamp);

      const kitchenLamp = new THREE.PointLight('#FFD8A6', 1.25, 9, 1.6);
      kitchenLamp.position.set(2.75, 2.45, -1.2);
      scene.add(kitchenLamp);

      const bedLamp = new THREE.PointLight('#FFCCA0', 1.35, 8, 1.6);
      bedLamp.position.set(7.45, 2.15, -3.1);
      scene.add(bedLamp);

      // Subtle cool-aqua underwater pool bounce lighting kissing the coping & facade at dusk
      const poolGlowLight = new THREE.PointLight('#5AD9E8', 0.45, 8.5, 1.6);
      poolGlowLight.position.set(POOL_BOUNDS.centerX, 0.65, POOL_BOUNDS.centerZ);
      scene.add(poolGlowLight);

      // Shared textures
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const oakFloorSet = createFloorTextureSet('european_oak', maxAniso, 11, 9);
      const travFloorSet = createFloorTextureSet('honed_travertine', maxAniso, 16, 12);
      const plasterBump = createPlasterBumpTexture(maxAniso);
      const contactShadow = createContactShadowTexture();

      const root = new THREE.Group();
      scene.add(root);

      // Horizon ground plane cut cleanly around the recessed pool basin (x: -5.4..0.4, z: 2.5..5.5)
      const groundDay = new THREE.Color('#C4BCB0');
      const groundDusk = new THREE.Color('#13161C');
      const groundMat = new THREE.MeshStandardMaterial({
        color: groundDay.clone(),
        roughness: 0.96,
        metalness: 0.0,
      });
      const pxMin = POOL_BOUNDS.centerX - POOL_BOUNDS.width * 0.5; // -5.4
      const pxMax = POOL_BOUNDS.centerX + POOL_BOUNDS.width * 0.5; // 0.4
      const pzMin = POOL_BOUNDS.centerZ - POOL_BOUNDS.depth * 0.5; // 2.5
      const pzMax = POOL_BOUNDS.centerZ + POOL_BOUNDS.depth * 0.5; // 5.5

      const groundSlabs: [number, number, number, number][] = [
        [110, pzMin + 55, 0, (-55 + pzMin) * 0.5], // North
        [110, 55 - pzMax, 0, (pzMax + 55) * 0.5], // South
        [pxMin + 55, POOL_BOUNDS.depth, (-55 + pxMin) * 0.5, POOL_BOUNDS.centerZ], // West
        [55 - pxMax, POOL_BOUNDS.depth, (pxMax + 55) * 0.5, POOL_BOUNDS.centerZ], // East
      ];
      for (const [gw, gd, gx, gz] of groundSlabs) {
        const gMesh = new THREE.Mesh(new THREE.PlaneGeometry(gw, gd), groundMat);
        gMesh.rotation.x = -Math.PI / 2;
        gMesh.position.set(gx, -0.28, gz);
        gMesh.receiveShadow = true;
        root.add(gMesh);
      }

      // Exterior honed travertine terrace plinth framed cleanly around the real recessed pool hole
      const terraceMat = new THREE.MeshStandardMaterial({
        color: '#EDE7DC',
        map: travFloorSet.map,
        bumpMap: travFloorSet.bumpMap,
        bumpScale: 0.015,
        roughness: 0.56,
        metalness: 0.02,
      });
      const terraceGroup = new THREE.Group();
      const txMin = -7.8;
      const txMax = 11.0;
      const tzMin = -5.55;
      const tzMax = 6.05;
      const terraceSlabs: [number, number, number, number][] = [
        [txMax - txMin, pzMin - tzMin, (txMin + txMax) * 0.5, (tzMin + pzMin) * 0.5], // North
        [txMax - txMin, tzMax - pzMax, (txMin + txMax) * 0.5, (pzMax + tzMax) * 0.5], // South
        [pxMin - txMin, pzMax - pzMin, (txMin + pxMin) * 0.5, POOL_BOUNDS.centerZ], // West apron
        [txMax - pxMax, pzMax - pzMin, (pxMax + txMax) * 0.5, POOL_BOUNDS.centerZ], // East apron
      ];
      for (const [tw, td, tx, tz] of terraceSlabs) {
        const tMesh = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.28, td), terraceMat);
        tMesh.position.set(tx, -0.14, tz);
        tMesh.receiveShadow = true;
        terraceGroup.add(tMesh);
      }
      root.add(terraceGroup);
      tagElement(terraceGroup, {
        id: 'terrace',
        title: 'Honed Travertine Terrace',
        material: 'Unfilled Roman travertine slabs',
        detail: 'Frames the recessed swimming pool and continues seamlessly into the open gallery.',
      });

      // Warm European Oak flooring inside Living & Bedroom wings
      const oakMat = new THREE.MeshStandardMaterial({
        color: '#EFE8DC',
        map: oakFloorSet.map,
        bumpMap: oakFloorSet.bumpMap,
        bumpScale: 0.014,
        roughness: 0.56,
        metalness: 0.03,
      });
      const oakZone = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.04, 6.9), oakMat);
      oakZone.position.set(-2.6, 0.02, -1.65);
      oakZone.receiveShadow = true;
      root.add(oakZone);
      tagElement(oakZone, {
        id: 'oak_floor',
        title: 'European Oak Flooring',
        material: 'Wide-plank brushed matte oak',
        detail: 'Low-sheen oil finish anchors the lounge and softens glare from western sunlight.',
      });

      // Private east Bedroom Suite floor zone (completely clear of Kitchen!)
      const bedOakZone = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.04, 6.9), oakMat);
      bedOakZone.position.set(7.6, 0.02, -1.65);
      bedOakZone.receiveShadow = true;
      root.add(bedOakZone);

      // Realistic Recessed 3D Swimming Pool (live planar reflection + animated ripples + caustics + LEDs)
      const poolInfo: ArchElementInfo = {
        id: 'pool',
        title: 'Courtyard Reflecting Pool',
        material: 'Glass-mosaic tile, honed travertine coping & optical water',
        detail:
          'Features live architectural reflections, animated ripples, sunlit caustics, and recessed underwater LEDs.',
      };
      const poolController = buildLuxurySwimmingPool(isSoftwareGl, maxAniso, (obj) => {
        tagElement(obj, poolInfo);
      });
      root.add(poolController.group);

      // Subtle luxury poolside teak & linen loungers on the sunlit east apron
      const teakMat = new THREE.MeshStandardMaterial({ color: '#7D5B3E', roughness: 0.62 });
      const linenMat = new THREE.MeshStandardMaterial({ color: '#EBE5D9', roughness: 0.92 });
      const bronzeAccent = new THREE.MeshStandardMaterial({
        color: '#9A805B',
        roughness: 0.28,
        metalness: 0.88,
      });
      for (const lx of [5.85, 7.15]) {
        const lounger = new THREE.Group();
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.09, 1.95), teakMat);
        frame.position.y = 0.28;
        lounger.add(frame);
        for (const [legX, legZ] of [
          [-0.31, -0.82],
          [0.31, -0.82],
          [-0.31, 0.82],
          [0.31, 0.82],
        ]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.26, 8), bronzeAccent);
          leg.position.set(legX, 0.13, legZ);
          lounger.add(leg);
        }
        const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.09, 1.24), linenMat);
        cushion.position.set(0, 0.36, -0.28);
        lounger.add(cushion);
        const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.09, 0.68), linenMat);
        backrest.position.set(0, 0.5, 0.62);
        backrest.rotation.x = -0.45;
        lounger.add(backrest);
        lounger.position.set(lx, 0, 3.85);
        lounger.castShadow = true;
        lounger.receiveShadow = true;
        root.add(lounger);
      }
      const poolSideTable = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.22, 0.36, 18),
        new THREE.MeshStandardMaterial({ color: '#DCD4C7', roughness: 0.58 })
      );
      poolSideTable.position.set(6.5, 0.18, 4.15);
      root.add(poolSideTable);

      // Architectural stepping slabs across pool approach
      const stepMat = new THREE.MeshStandardMaterial({ color: '#EAE3D6', roughness: 0.62 });
      for (const sx of [1.15, 2.5, 3.85]) {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.72), stepMat);
        slab.position.set(sx, 0.03, 3.9);
        slab.receiveShadow = true;
        root.add(slab);
      }

      // Primary architectural plaster walls
      const wallMat = new THREE.MeshStandardMaterial({
        color: '#DED6C6',
        bumpMap: plasterBump,
        bumpScale: 0.009,
        roughness: 0.9,
      });
      const accentWallMat = new THREE.MeshStandardMaterial({
        color: '#C9BEA9',
        bumpMap: plasterBump,
        bumpScale: 0.011,
        roughness: 0.92,
      });
      const walnutMat = new THREE.MeshStandardMaterial({
        color: '#5B402E',
        roughness: 0.56,
        metalness: 0.04,
      });
      const steelMat = new THREE.MeshStandardMaterial({
        color: '#22211D',
        roughness: 0.34,
        metalness: 0.85,
      });
      const bronzeMat = new THREE.MeshStandardMaterial({
        color: '#A1845E',
        roughness: 0.28,
        metalness: 0.88,
      });
      const glowMat = new THREE.MeshStandardMaterial({
        color: '#FFE5B8',
        emissive: '#FFC977',
        emissiveIntensity: 0.25,
        roughness: 0.3,
      });

      // North full architectural spine wall (runs cleanly behind all 3 wings)
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(16.2, 3.25, 0.24), accentWallMat);
      backWall.position.set(1.85, 1.625, -5.05);
      backWall.castShadow = true;
      backWall.receiveShadow = true;
      root.add(backWall);

      // West end wall behind living room
      const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.25, 7.0), wallMat);
      westWall.position.set(-6.1, 1.625, -1.65);
      westWall.castShadow = true;
      westWall.receiveShadow = true;
      root.add(westWall);

      // East end wall closing the private bedroom suite
      const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.25, 4.1), wallMat);
      eastWall.position.set(9.82, 1.625, -3.1);
      eastWall.castShadow = true;
      eastWall.receiveShadow = true;
      root.add(eastWall);

      // Fluted Walnut Feature Screen between Living & Kitchen/Dining
      const screenGroup = new THREE.Group();
      for (let i = 0; i < 14; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.055, 3.2, 0.14), walnutMat);
        slat.position.set(0.75, 1.6, -4.85 + i * 0.24);
        slat.castShadow = true;
        slat.receiveShadow = true;
        screenGroup.add(slat);
      }
      root.add(screenGroup);
      tagElement(screenGroup, {
        id: 'walnut_screen',
        title: 'Fluted Walnut Louver Screen',
        material: 'Quarter-sawn smoked walnut timber',
        detail: 'Filters daylight and defines the transition from the lounge to the kitchen gallery.',
      });

      // Acoustic plaster partition separating Kitchen/Dining from Private Bedroom Suite
      const suiteWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.25, 4.4), accentWallMat);
      suiteWall.position.set(5.45, 1.625, -2.95);
      suiteWall.castShadow = true;
      suiteWall.receiveShadow = true;
      root.add(suiteWall);
      tagElement(suiteWall, {
        id: 'suite_partition',
        title: 'Limewash Suite Partition',
        material: 'Hand-troweled mineral limewash plaster',
        detail: 'Shields the primary bedroom from kitchen acoustics while keeping front gallery flow open.',
      });

      // Subtle architectural vertical steel window columns facing the courtyard
      const colPositions: [number, number][] = [
        [-5.95, 1.75],
        [-3.0, 1.75],
        [0.75, 1.75],
        [5.45, 1.75],
        [9.82, 1.75],
      ];
      for (const [cx, cz] of colPositions) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.25, 0.11), steelMat);
        col.position.set(cx, 1.625, cz);
        col.castShadow = true;
        root.add(col);
      }

      // Slim steel glazing panes along courtyard facade
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: '#ECF2F6',
        roughness: 0.08,
        metalness: 0.06,
        transparent: true,
        opacity: 0.13,
      });
      const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 3.0), glassMat);
      frontGlass.position.set(-2.6, 1.52, 1.75);
      root.add(frontGlass);

      // Cantilevered Architectural Roof Fascia + warm cedar soffit + subtle cove glow
      const roofGroup = new THREE.Group();
      const backCanopy = new THREE.Mesh(new THREE.BoxGeometry(17.1, 0.26, 3.35), steelMat);
      backCanopy.position.set(1.85, 3.36, -3.55);
      backCanopy.castShadow = true;
      roofGroup.add(backCanopy);

      const soffit = new THREE.Mesh(
        new THREE.BoxGeometry(16.7, 0.05, 3.1),
        new THREE.MeshStandardMaterial({ color: '#9D7852', roughness: 0.65 })
      );
      soffit.position.set(1.85, 3.21, -3.55);
      roofGroup.add(soffit);

      const coveStrip = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.025, 0.045), glowMat);
      coveStrip.position.set(1.85, 3.17, -4.82);
      roofGroup.add(coveStrip);

      const frontBeam = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.16, 0.22), steelMat);
      frontBeam.position.set(1.85, 3.3, 1.75);
      frontBeam.castShadow = true;
      roofGroup.add(frontBeam);

      // Subtle bronze garden bollards along the outer south terrace apron (clear of the recessed pool!)
      for (const bx of [-6.0, 0.9, 5.2, 9.6]) {
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.56, 12), bronzeMat);
        bollard.position.set(bx, 0.28, 5.82);
        root.add(bollard);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.08, 12), glowMat);
        cap.position.set(bx, 0.54, 5.82);
        root.add(cap);
      }

      root.add(roofGroup);

      // Populate real composite PBR furniture across all three spacious, non-overlapping wings
      const furnDefs: SceneItem[] = [
        // Wing 1 — Living Room
        makeSceneItem('rug_liv', 'rug_woven', -2.95, 0, -0.75, 0, '#DDD6C9', '#A89F92', 1.15),
        makeSceneItem('sofa_liv', 'sofa_l_sectional', -3.2, 0, -1.7, 0, '#DCD2C1', '#566143', 1.0),
        makeSceneItem('coffee_liv', 'coffee_table_travertine', -2.75, 0, -0.35, 0, '#DED4C4', undefined, 1.0),
        makeSceneItem('chair_liv', 'armchair_boucle', -1.05, 0, -0.25, -Math.PI * 0.68, '#586245', '#4B3A2C', 1.0),
        makeSceneItem('side_liv', 'side_table_plinth', -5.05, 0, -1.85, 0, '#6A4E38', undefined, 1.0),
        makeSceneItem('tlamp_liv', 'table_lamp_ceramic', -5.05, 0.54, -1.85, 0, '#CFC4B4', '#EDE7DC', 1.0),
        makeSceneItem('media_liv', 'media_console_tv', -0.02, 0, -0.95, -Math.PI / 2, '#5D4533', '#171716', 0.88),
        makeSceneItem('shelf_liv', 'bookshelf_arch', -0.75, 0, -4.65, 0, '#4E3B2B', undefined, 0.92),
        makeSceneItem('flamp_liv', 'floor_lamp_arc', -0.45, 0, -3.75, -0.85, '#9A805F', '#ECE6DB', 1.0),
        makeSceneItem('art_liv', 'wall_art_linen', -2.9, 1.72, -4.88, 0, '#8A7B68', '#9A805F', 1.35),
        // Correct color arg order: primary = lush sage-olive foliage, secondary = stone ceramic pot
        makeSceneItem('tree_liv', 'plant_olive_tree', -5.15, 0, 0.72, 0, '#5D6A49', '#CFC6B7', 1.08),

        // Wing 2 — Kitchen & Dining (strictly x: 1.0 .. 5.2, zero overlap with Bedroom!)
        makeSceneItem('krun', 'kitchen_cabinet_run', 2.55, 0, -4.55, 0, '#5A412F', '#DED7CA', 0.94),
        makeSceneItem('kfridge', 'fridge_tall', 4.6, 0, -4.55, 0, '#4C392B', '#9A805F', 0.95),
        makeSceneItem('kisland', 'kitchen_island', 2.75, 0, -1.9, 0, '#E1D9CB', '#5B4331', 0.98),
        makeSceneItem('dtable', 'dining_table_oak', 2.75, 0, 0.55, 0, '#8A6949', undefined, 0.96),
        makeSceneItem('dc1', 'dining_chair', 2.1, 0, -0.15, 0, '#DFD8CB', '#5B4331', 0.95),
        makeSceneItem('dc2', 'dining_chair', 3.3, 0, -0.15, 0, '#DFD8CB', '#5B4331', 0.95),
        makeSceneItem('dc3', 'dining_chair', 2.1, 0, 1.25, Math.PI, '#DFD8CB', '#5B4331', 0.95),
        makeSceneItem('dc4', 'dining_chair', 3.3, 0, 1.25, Math.PI, '#DFD8CB', '#5B4331', 0.95),

        // Wing 3 — Private Primary Bedroom Suite (strictly x: 5.7 .. 9.6)
        makeSceneItem('rug_bed', 'rug_woven', 7.6, 0, -2.95, 0, '#E3DDD2', '#A89F92', 0.92),
        makeSceneItem('bed_main', 'bed_platform_king', 7.6, 0, -3.55, 0, '#E8E1D4', '#7A5B41', 0.95),
        makeSceneItem('ns_left', 'side_table_plinth', 6.35, 0, -4.15, 0, '#5D4432', undefined, 0.92),
        makeSceneItem('ns_right', 'side_table_plinth', 8.85, 0, -4.15, 0, '#5D4432', undefined, 0.92),
        makeSceneItem('lamp_left', 'table_lamp_ceramic', 6.35, 0.5, -4.15, 0, '#CFC4B4', '#EDE7DC', 0.92),
        makeSceneItem('lamp_right', 'table_lamp_ceramic', 8.85, 0.5, -4.15, 0, '#CFC4B4', '#EDE7DC', 0.92),
        makeSceneItem('art_bed', 'wall_art_linen', 7.6, 1.78, -4.88, 0, '#7D6F5D', '#A1845E', 1.15),

        // Courtyard Sculpted Olive Trees (sage-olive leaves in honed stone planters)
        makeSceneItem('tree_court', 'plant_olive_tree', -6.3, 0, 3.85, 0.7, '#586644', '#CBC2B3', 1.32),
        makeSceneItem('tree_east', 'plant_olive_tree', 9.2, 0, 2.35, 1.8, '#586644', '#CBC2B3', 1.18),
      ];

      for (const fItem of furnDefs) {
        const g = buildFurnitureGroup(fItem, contactShadow);
        g.position.set(fItem.position.x, fItem.position.y, fItem.position.z);
        g.rotation.y = fItem.rotationY;
        g.scale.setScalar(fItem.scale);
        root.add(g);
        if (fItem.id === 'sofa_liv') {
          tagElement(g, {
            id: 'sofa_liv',
            title: 'Modular L-Shaped Sofa',
            material: 'Warm sand bouclé linen & walnut plinth',
            detail: 'Low architectural profile keeps sightlines clear toward the courtyard garden.',
          });
        } else if (fItem.id === 'kisland') {
          tagElement(g, {
            id: 'kisland',
            title: 'Monolith Limestone Island',
            material: 'Honed limestone slab & fluted walnut base',
            detail: 'Sized for generous circulation between cooking zone and oak dining gallery.',
          });
        } else if (fItem.id === 'bed_main') {
          tagElement(g, {
            id: 'bed_main',
            title: 'Low Platform King Bed',
            material: 'Ivory linen upholstery & smoked oak frame',
            detail: 'Tucked quietly inside the east wing behind a limewash acoustic partition.',
          });
        }
      }

      // Pointer parallax & element click raycasting
      const pointerNdc = new THREE.Vector2(0, 0);
      const smoothPointer = new THREE.Vector2(0, 0);
      const raycaster = new THREE.Raycaster();
      let downX = 0;
      let downY = 0;

      const onPointerMove = (e: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        if (!isSoftwareGl) scheduleFrame();
      };
      const onPointerDown = (e: PointerEvent) => {
        downX = e.clientX;
        downY = e.clientY;
      };
      const onPointerUp = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
        const rect = renderer.domElement.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObjects(root.children, true);
        for (const hit of hits) {
          if (hit.object.userData.archInfo) {
            onElementRef.current(hit.object.userData.archInfo as ArchElementInfo);
            return;
          }
        }
        onElementRef.current(null);
      };

      window.addEventListener('pointermove', onPointerMove, { passive: true });
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      const projVec = new THREE.Vector3();
      function emitHotspots() {
        const width = container!.clientWidth || 1280;
        const height = container!.clientHeight || 800;
        const projected: ProjectedHotspot[] = RESIDENCE_HOTSPOTS.filter(
          (hs) => hs.id !== 'overview'
        ).map((hs) => {
          projVec.set(hs.position[0], hs.position[1], hs.position[2]);
          projVec.project(camera);
          const visible = projVec.z > -1 && projVec.z < 1;
          return {
            id: hs.id,
            label: hs.label,
            x: (projVec.x * 0.5 + 0.5) * width,
            y: (-projVec.y * 0.5 + 0.5) * height,
            visible,
          };
        });
        onProjectRef.current(projected);
      }

      let disposed = false;
      let frameId = 0;
      let busy = false;
      let dirty = false;
      let lastTime = performance.now();

      const afterDraw = (cb: () => void) => {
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
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 6);
      };

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      let eveningBlend = eveningRef.current ? 1 : 0;
      const startTime = performance.now();

      function renderStep() {
        if (disposed) return;
        dirty = false;
        const now = performance.now();
        const elapsedSec = (now - startTime) * 0.001;
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        // Lighting mood blend (crisp sunlit day <-> atmospheric twilight)
        const targetEvening = eveningRef.current ? 1 : 0;
        const blend = isSoftwareGl ? 1 : 1 - Math.exp(-3.5 * dt);
        eveningBlend = THREE.MathUtils.lerp(eveningBlend, targetEvening, blend);
        const sky = scene.background as THREE.Color;
        sky.lerp(targetEvening ? duskBg : dayBg, blend);
        (scene.fog as THREE.Fog).color.copy(sky);
        groundMat.color.lerp(targetEvening ? groundDusk : groundDay, blend);
        sun.intensity = THREE.MathUtils.lerp(sun.intensity, targetEvening ? 0.32 : 1.48, blend);
        hemi.intensity = THREE.MathUtils.lerp(hemi.intensity, targetEvening ? 0.2 : 0.44, blend);
        livingLamp.intensity = THREE.MathUtils.lerp(livingLamp.intensity, targetEvening ? 3.5 : 1.4, blend);
        kitchenLamp.intensity = THREE.MathUtils.lerp(kitchenLamp.intensity, targetEvening ? 3.0 : 1.25, blend);
        bedLamp.intensity = THREE.MathUtils.lerp(bedLamp.intensity, targetEvening ? 3.0 : 1.35, blend);
        poolGlowLight.intensity = THREE.MathUtils.lerp(poolGlowLight.intensity, targetEvening ? 2.4 : 0.45, blend);
        glowMat.emissiveIntensity = THREE.MathUtils.lerp(glowMat.emissiveIntensity, targetEvening ? 1.8 : 0.15, blend);
        scene.environmentIntensity = targetEvening ? 0.2 : 0.36;
        renderer.toneMappingExposure = targetEvening ? 0.92 : 0.94;

        // Resolve desired camera goal
        if (zoomExitRef.current) {
          goalPos.set(-1.6, 1.85, 1.6);
          goalTarget.set(-2.9, 1.0, -1.6);
        } else if (manualFocusRef.current) {
          const stop = RESIDENCE_HOTSPOTS.find((h) => h.id === manualFocusRef.current);
          if (stop) {
            goalPos.set(...stop.camPos);
            goalTarget.set(...stop.camTarget);
          }
        } else {
          sampleScrollPose(scrollRef.current, goalPos, goalTarget);
        }

        // Art-directed portrait mobile overview: tuck pavilion smoothly below top hero headline
        if (
          !zoomExitRef.current &&
          camera.aspect < 0.85 &&
          scrollRef.current < 0.16 &&
          (!manualFocusRef.current || manualFocusRef.current === 'overview')
        ) {
          goalPos.set(9.8, 5.8, 24.0);
          goalTarget.set(0.6, 1.9, 0.2);
        }

        // Slow serene cinematic breathing drift on hero overview
        if (
          !prefersReduced &&
          !zoomExitRef.current &&
          scrollRef.current < 0.14 &&
          (!manualFocusRef.current || manualFocusRef.current === 'overview') &&
          !isSoftwareGl
        ) {
          goalPos.x += Math.sin(elapsedSec * 0.28) * 0.36;
          goalPos.y += Math.sin(elapsedSec * 0.22 + 0.8) * 0.1;
        }

        if (!prefersReduced && !zoomExitRef.current && !isSoftwareGl) {
          smoothPointer.lerp(pointerNdc, 1 - Math.exp(-4 * dt));
          goalPos.x += smoothPointer.x * 0.45;
          goalPos.y += smoothPointer.y * 0.22;
        }

        if (isSoftwareGl || prefersReduced) {
          camera.position.copy(goalPos);
          currentTarget.copy(goalTarget);
        } else {
          const k = 1 - Math.exp(-4.2 * dt);
          camera.position.lerp(goalPos, k);
          currentTarget.lerp(goalTarget, k);
        }
        camera.lookAt(currentTarget);

        // Update animated pool ripples, caustics & live planar reflection render target
        poolController.update(elapsedSec, eveningBlend, renderer, scene, camera);

        renderer.render(scene, camera);
        emitHotspots();

        const finish = () => {
          busy = false;
          if (!disposed) {
            if (!prefersReduced || dirty) scheduleFrame();
          }
        };
        if (isSoftwareGl) afterDraw(finish);
        else finish();
      }

      function scheduleFrame() {
        if (disposed) return;
        if (busy) {
          dirty = true;
          return;
        }
        busy = true;
        frameId = requestAnimationFrame(renderStep);
      }

      triggerRef.current = scheduleFrame;

      const ro = new ResizeObserver(() => {
        if (disposed || !container) return;
        const nw = container.clientWidth || 1280;
        const nh = container.clientHeight || 800;
        const nextAspect = nw / nh;
        camera.fov = nextAspect < 0.85 ? 58 : nextAspect < 1.15 ? 48 : 38;
        camera.aspect = nextAspect;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
        scheduleFrame();
      });
      ro.observe(container);

      if (!isSoftwareGl) renderer.compile(scene, camera);
      onReadyRef.current();
      scheduleFrame();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        ro.disconnect();
        window.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        poolController.dispose();
        envTex.dispose();
        oakFloorSet.dispose();
        travFloorSet.dispose();
        plasterBump.dispose();
        contactShadow.dispose();
        disposeGroup(root);
        renderer.dispose();
      };
    }, []);

    if (failed) return null;

    return (
      <div
        ref={mountRef}
        data-testid="landing-3d-canvas"
        className="h-full w-full"
        aria-label="Interactive 3D architectural luxury residence"
      />
    );
  }
);
