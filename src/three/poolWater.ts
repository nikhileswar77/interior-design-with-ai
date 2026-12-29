import * as THREE from 'three';

export interface PoolBounds {
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  waterY: number;
  floorY: number;
}

export const POOL_BOUNDS: PoolBounds = {
  centerX: -2.5,
  centerZ: 4.0,
  width: 5.8,
  depth: 3.0,
  waterY: 0.085,
  floorY: -1.1,
};

export interface LuxuryPoolController {
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  hasPlanarReflection: boolean;
  update: (
    timeSec: number,
    eveningBlend: number,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera
  ) => void;
  dispose: () => void;
}

function createPoolTileTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Soft mineral grout base
  ctx.fillStyle = '#38545C';
  ctx.fillRect(0, 0, size, size);

  const tiles = 16;
  const step = size / tiles;
  const grout = 2;

  let seed = 4177;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let row = 0; row < tiles; row++) {
    for (let col = 0; col < tiles; col++) {
      const r = rand();
      const hue = 188 + (r - 0.5) * 10;
      const sat = 30 + (rand() - 0.5) * 12;
      const light = 30 + (rand() - 0.5) * 12;
      ctx.fillStyle = `hsl(${hue.toFixed(1)}, ${sat.toFixed(1)}%, ${light.toFixed(1)}%)`;
      const x = col * step + grout * 0.5;
      const y = row * step + grout * 0.5;
      const w = step - grout;
      const h = step - grout;
      ctx.fillRect(x, y, w, h);

      // Subtle glass glaze sheen gradient across each mosaic tile
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, 'rgba(185, 232, 238, 0.14)');
      grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.02)');
      grad.addColorStop(1, 'rgba(12, 32, 38, 0.18)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

const CAUSTICS_GLSL = /* glsl */ `
  float causticWave(vec2 p, float t) {
    vec2 i = p;
    float c = 0.0;
    float inten = 0.065;
    for (int n = 0; n < 3; n++) {
      float tt = t * (1.0 - (3.2 / float(n + 1)));
      i = p + vec2(
        cos(tt - i.x) + sin(tt + i.y),
        sin(tt - i.y) + cos(tt + i.x)
      );
      c += 1.0 / max(0.08, length(vec2(
        p.x / (sin(i.x + tt) / inten),
        p.y / (cos(i.y + tt) / inten)
      )));
    }
    c /= 3.0;
    c = 1.15 - pow(c, 1.35);
    return clamp(pow(abs(c), 7.0), 0.0, 1.0);
  }
`;

export function buildLuxurySwimmingPool(
  isSoftwareGl: boolean,
  maxAniso: number,
  tagInfo: (obj: THREE.Object3D) => void
): LuxuryPoolController {
  const { centerX, centerZ, width, depth, waterY, floorY } = POOL_BOUNDS;
  const wallHeight = waterY - floorY + 0.04;
  const group = new THREE.Group();
  group.name = 'luxury_swimming_pool';

  const tileTex = createPoolTileTexture(maxAniso);
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];

  // Shared submerged caustics + tile shader factory
  const basinUniforms = {
    uTime: { value: 0 },
    uEvening: { value: 0 },
    uTileMap: { value: tileTex },
    uWaterY: { value: waterY },
    uFloorY: { value: floorY },
    uLightPos0: { value: new THREE.Vector3(centerX - 1.75, -0.45, centerZ - depth * 0.5 + 0.08) },
    uLightPos1: { value: new THREE.Vector3(centerX, -0.45, centerZ - depth * 0.5 + 0.08) },
    uLightPos2: { value: new THREE.Vector3(centerX + 1.75, -0.45, centerZ - depth * 0.5 + 0.08) },
  };

  function makeBasinMaterial(repeatX: number, repeatY: number): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: basinUniforms.uTime,
        uEvening: basinUniforms.uEvening,
        uTileMap: basinUniforms.uTileMap,
        uWaterY: basinUniforms.uWaterY,
        uFloorY: basinUniforms.uFloorY,
        uLightPos0: basinUniforms.uLightPos0,
        uLightPos1: basinUniforms.uLightPos1,
        uLightPos2: basinUniforms.uLightPos2,
        uRepeat: { value: new THREE.Vector2(repeatX, repeatY) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uEvening;
        uniform sampler2D uTileMap;
        uniform float uWaterY;
        uniform float uFloorY;
        uniform vec3 uLightPos0;
        uniform vec3 uLightPos1;
        uniform vec3 uLightPos2;
        uniform vec2 uRepeat;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        ${CAUSTICS_GLSL}

        float ledGlow(vec3 p, vec3 lp) {
          float d = length(p - lp);
          return 1.0 / (1.0 + d * d * 0.95);
        }

        void main() {
          vec3 tile = texture2D(uTileMap, vUv * uRepeat).rgb;
          float subDepth = clamp(uWaterY - vWorldPos.y, 0.0, 1.4);
          float depthNorm = subDepth / max(0.01, uWaterY - uFloorY);

          // Subtle Beer-Lambert underwater attenuation across submerged walls/floor
          vec3 absorbDay = exp(-vec3(0.45, 0.16, 0.12) * subDepth * 1.15);
          vec3 absorbNight = exp(-vec3(0.7, 0.35, 0.25) * subDepth * 1.2);
          vec3 absorb = mix(absorbDay, absorbNight, uEvening);

          // Animated dual-layer caustics projected from sunlit water surface
          vec2 cUv = vWorldPos.xz * 1.35 + vWorldNormal.xy * 0.25;
          float c1 = causticWave(cUv, uTime * 0.85);
          float c2 = causticWave(cUv * 1.45 + vec2(3.1, -1.7), -uTime * 0.65);
          float caustic = clamp(c1 * 0.65 + c2 * 0.55, 0.0, 1.0);
          float upFacing = 0.45 + 0.55 * clamp(vWorldNormal.y, 0.0, 1.0);
          float causticFade = smoothstep(0.0, 0.15, subDepth) * upFacing;

          // Directional daylight shading
          vec3 sunDir = normalize(vec3(-0.55, 0.72, 0.42));
          float ndl = max(0.28, dot(vWorldNormal, sunDir));
          vec3 baseLight = mix(vec3(0.95, 0.98, 1.0) * ndl * 1.08, vec3(0.2, 0.28, 0.34), uEvening);

          // 3 recessed underwater LED sconces glowing outward through the water
          float leds = ledGlow(vWorldPos, uLightPos0) + ledGlow(vWorldPos, uLightPos1) + ledGlow(vWorldPos, uLightPos2);
          vec3 ledCol = mix(vec3(0.32, 0.85, 0.92) * 0.35, vec3(0.34, 0.88, 0.96) * 2.1, uEvening);

          vec3 col = tile * absorb * baseLight;
          col += mix(vec3(0.72, 0.94, 0.96) * 0.62, vec3(0.24, 0.78, 0.86) * 0.45, uEvening) * caustic * causticFade;
          col += tile * ledCol * leds;
          col += vec3(0.45, 0.9, 0.95) * caustic * leds * mix(0.18, 0.65, uEvening);

          // Subtle edge ambient occlusion near pool floor/wall seams
          float seamAO = 0.84 + 0.16 * smoothstep(0.0, 0.35, vWorldPos.y - uFloorY);
          col *= mix(1.0, seamAO, 1.0 - abs(vWorldNormal.y) * 0.6);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    ownedMats.push(mat);
    return mat;
  }

  // Pool Floor
  const floorGeo = new THREE.PlaneGeometry(width, depth);
  ownedGeos.push(floorGeo);
  const floorMesh = new THREE.Mesh(floorGeo, makeBasinMaterial(3.4, 1.8));
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.set(centerX, floorY, centerZ);
  group.add(floorMesh);

  // 4 Inner Tiled Basin Walls
  const wallNSGeo = new THREE.PlaneGeometry(width, wallHeight);
  const wallEWGeo = new THREE.PlaneGeometry(depth, wallHeight);
  ownedGeos.push(wallNSGeo, wallEWGeo);
  const wallNSMat = makeBasinMaterial(3.4, 0.75);
  const wallEWMat = makeBasinMaterial(1.8, 0.75);

  const wallN = new THREE.Mesh(wallNSGeo, wallNSMat);
  wallN.position.set(centerX, (waterY + 0.04 + floorY) * 0.5, centerZ - depth * 0.5);
  group.add(wallN);

  const wallS = new THREE.Mesh(wallNSGeo, wallNSMat);
  wallS.rotation.y = Math.PI;
  wallS.position.set(centerX, (waterY + 0.04 + floorY) * 0.5, centerZ + depth * 0.5);
  group.add(wallS);

  const wallW = new THREE.Mesh(wallEWGeo, wallEWMat);
  wallW.rotation.y = Math.PI / 2;
  wallW.position.set(centerX - width * 0.5, (waterY + 0.04 + floorY) * 0.5, centerZ);
  group.add(wallW);

  const wallE = new THREE.Mesh(wallEWGeo, wallEWMat);
  wallE.rotation.y = -Math.PI / 2;
  wallE.position.set(centerX + width * 0.5, (waterY + 0.04 + floorY) * 0.5, centerZ);
  group.add(wallE);

  // Submerged Architectural Entry Steps (east shallow end)
  const stepMat = makeBasinMaterial(0.8, 1.4);
  const travStripMat = new THREE.MeshStandardMaterial({ color: '#D7CFC1', roughness: 0.58 });
  ownedMats.push(travStripMat);
  for (let i = 0; i < 3; i++) {
    const sw = 0.42;
    const sh = (i + 1) * 0.28;
    const stepGeo = new THREE.BoxGeometry(sw, sh, depth - 0.14);
    ownedGeos.push(stepGeo);
    const step = new THREE.Mesh(stepGeo, stepMat);
    step.position.set(
      centerX + width * 0.5 - 0.21 - (2 - i) * sw,
      floorY + sh * 0.5,
      centerZ
    );
    group.add(step);

    const nosingGeo = new THREE.BoxGeometry(0.055, 0.032, depth - 0.14);
    ownedGeos.push(nosingGeo);
    const nosing = new THREE.Mesh(nosingGeo, travStripMat);
    nosing.position.set(
      step.position.x - sw * 0.5 + 0.025,
      floorY + sh + 0.008,
      centerZ
    );
    group.add(nosing);
  }

  // Sculpted Brushed-Bronze Entry Handrail
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: '#A58862',
    roughness: 0.24,
    metalness: 0.9,
  });
  ownedMats.push(bronzeMat);
  const railCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(centerX + width * 0.5 + 0.24, 0.04, centerZ - 0.95),
    new THREE.Vector3(centerX + width * 0.5 + 0.24, 0.62, centerZ - 0.95),
    new THREE.Vector3(centerX + width * 0.5 - 0.65, 0.52, centerZ - 0.95),
    new THREE.Vector3(centerX + width * 0.5 - 0.82, -0.35, centerZ - 0.95),
  ]);
  const railGeo = new THREE.TubeGeometry(railCurve, 24, 0.024, 10, false);
  ownedGeos.push(railGeo);
  group.add(new THREE.Mesh(railGeo, bronzeMat));

  // 3 Underwater Recessed LED Fixtures on North Wall
  const ledLensMat = new THREE.MeshStandardMaterial({
    color: '#C7FAFF',
    emissive: '#4CE0F0',
    emissiveIntensity: 0.6,
    roughness: 0.15,
  });
  ownedMats.push(ledLensMat);
  const bezelGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.035, 18);
  const lensGeo = new THREE.CylinderGeometry(0.082, 0.082, 0.042, 18);
  ownedGeos.push(bezelGeo, lensGeo);
  for (const lx of [centerX - 1.75, centerX, centerX + 1.75]) {
    const bezel = new THREE.Mesh(bezelGeo, bronzeMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(lx, -0.45, centerZ - depth * 0.5 + 0.015);
    group.add(bezel);
    const lens = new THREE.Mesh(lensGeo, ledLensMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(lx, -0.45, centerZ - depth * 0.5 + 0.018);
    group.add(lens);
  }

  // Bullnose Overhanging Honed Travertine Coping Frame + Recessed Infinity Drainage Slot
  const copingMat = new THREE.MeshStandardMaterial({
    color: '#EBE4D8',
    roughness: 0.52,
    metalness: 0.02,
  });
  const channelMat = new THREE.MeshStandardMaterial({
    color: '#1D2022',
    roughness: 0.5,
    metalness: 0.72,
  });
  const copingGlowMat = new THREE.MeshStandardMaterial({
    color: '#FFE6BF',
    emissive: '#FFC977',
    emissiveIntensity: 0.2,
    roughness: 0.25,
  });
  ownedMats.push(copingMat, channelMat, copingGlowMat);

  const cw = 0.28;
  const ch = 0.065;
  const copings: [number, number, number, number][] = [
    [centerX, centerZ - depth * 0.5 - cw * 0.42, width + cw * 2, cw], // North
    [centerX, centerZ + depth * 0.5 + cw * 0.42, width + cw * 2, cw], // South
    [centerX - width * 0.5 - cw * 0.42, centerZ, cw, depth], // West
    [centerX + width * 0.5 + cw * 0.42, centerZ, cw, depth], // East
  ];
  for (const [cx, cz, sx, sz] of copings) {
    const cg = new THREE.BoxGeometry(sx, ch, sz);
    ownedGeos.push(cg);
    const cm = new THREE.Mesh(cg, copingMat);
    cm.position.set(cx, 0.145, cz);
    cm.receiveShadow = true;
    cm.castShadow = true;
    group.add(cm);
  }

  // Warm recessed LED cove line tucked directly beneath the North & West coping lip
  const coveN = new THREE.BoxGeometry(width - 0.12, 0.02, 0.028);
  const coveW = new THREE.BoxGeometry(0.028, 0.02, depth - 0.12);
  ownedGeos.push(coveN, coveW);
  const coveNMesh = new THREE.Mesh(coveN, copingGlowMat);
  coveNMesh.position.set(centerX, 0.11, centerZ - depth * 0.5 + 0.014);
  group.add(coveNMesh);
  const coveWMesh = new THREE.Mesh(coveW, copingGlowMat);
  coveWMesh.position.set(centerX - width * 0.5 + 0.014, 0.11, centerZ);
  group.add(coveWMesh);

  // Subtle stainless overflow slot bordering south edge
  const slotGeo = new THREE.BoxGeometry(width + cw * 1.4, 0.016, 0.045);
  ownedGeos.push(slotGeo);
  const slot = new THREE.Mesh(slotGeo, channelMat);
  slot.position.set(centerX, 0.015, centerZ + depth * 0.5 + cw + 0.04);
  group.add(slot);

  // Real-time Planar Reflection Setup (gracefully falls back if unavailable)
  const rtSize = isSoftwareGl ? 256 : 512;
  let reflectRT: THREE.WebGLRenderTarget | null = null;
  try {
    reflectRT = new THREE.WebGLRenderTarget(rtSize, rtSize, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });
  } catch {
    reflectRT = null;
  }

  const virtualCam = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -waterY + 0.01);
  const _forward = new THREE.Vector3();
  const _target = new THREE.Vector3();

  // Animated Optical Water Surface Shader (multi-wave ripples + Fresnel + real-time reflection + depth tint)
  const waterGeo = new THREE.PlaneGeometry(
    width,
    depth,
    isSoftwareGl ? 32 : 64,
    isSoftwareGl ? 16 : 32
  );
  ownedGeos.push(waterGeo);

  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uEvening: { value: 0 },
      uHasReflect: { value: reflectRT ? 1.0 : 0.0 },
      uReflectMap: { value: reflectRT ? reflectRT.texture : tileTex },
      uTexMatrix: { value: textureMatrix },
      uSunDir: { value: new THREE.Vector3(-0.55, 0.72, 0.42).normalize() },
      uCenter: { value: new THREE.Vector2(centerX, centerZ) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform mat4 uTexMatrix;
      varying vec3 vWorldPos;
      varying vec4 vReflectCoord;
      varying float vWaveH;

      float waveHeight(vec2 p, float t) {
        float w = 0.0;
        w += sin(dot(p, vec2(2.3, 1.4)) + t * 1.45) * 0.008;
        w += sin(dot(p, vec2(-1.8, 3.1)) + t * 1.9) * 0.0055;
        w += sin(dot(p, vec2(4.2, -2.5)) + t * 2.5) * 0.0032;
        return w;
      }

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float h = waveHeight(wp.xz, uTime);
        wp.y += h;
        vWorldPos = wp.xyz;
        vWaveH = h;
        vReflectCoord = uTexMatrix * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uEvening;
      uniform float uHasReflect;
      uniform sampler2D uReflectMap;
      uniform vec3 uSunDir;
      uniform vec2 uCenter;
      varying vec3 vWorldPos;
      varying vec4 vReflectCoord;
      varying float vWaveH;

      float rippleHeight(vec2 p, float t) {
        float w = 0.0;
        w += sin(dot(p, vec2(3.1, 1.8)) + t * 1.55) * 0.011;
        w += sin(dot(p, vec2(-2.7, 4.1)) + t * 2.05) * 0.0075;
        w += sin(dot(p, vec2(6.5, -4.3)) + t * 2.7) * 0.0042;
        w += sin(dot(p, vec2(-8.2, -5.1)) + t * 3.1) * 0.0025;
        // Subtle expanding concentric rings from serene breeze
        float r1 = length(p - (uCenter + vec2(-0.9, 0.25)));
        w += sin(r1 * 11.0 - t * 2.8) * exp(-r1 * 0.65) * 0.006;
        float r2 = length(p - (uCenter + vec2(1.15, -0.45)));
        w += sin(r2 * 13.0 - t * 3.2) * exp(-r2 * 0.72) * 0.0045;
        return w;
      }

      vec3 calcNormal(vec2 p, float t) {
        float e = 0.055;
        float hc = rippleHeight(p, t);
        float hx = rippleHeight(p + vec2(e, 0.0), t);
        float hz = rippleHeight(p + vec2(0.0, e), t);
        return normalize(vec3((hc - hx) / e, 1.0, (hc - hz) / e));
      }

      void main() {
        vec3 N = calcNormal(vWorldPos.xz, uTime);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float NoV = clamp(dot(N, V), 0.0, 1.0);

        // Schlick Fresnel (F0 = 0.02 for clear water IOR 1.333)
        float fresnel = 0.02 + 0.98 * pow(1.0 - NoV, 4.2);
        fresnel = clamp(fresnel * 1.15 + 0.08, 0.08, 0.92);

        // Analytical sky fallback reflection
        vec3 R = reflect(-V, N);
        vec3 skyDay = mix(vec3(0.84, 0.87, 0.9), vec3(0.56, 0.7, 0.82), clamp(R.y, 0.0, 1.0));
        vec3 skyNight = mix(vec3(0.09, 0.12, 0.17), vec3(0.03, 0.05, 0.09), clamp(R.y, 0.0, 1.0));
        vec3 fallbackRefl = mix(skyDay, skyNight, uEvening);

        // Sample real-time planar reflection with wave-normal distortion
        vec3 reflColor = fallbackRefl;
        if (uHasReflect > 0.5 && vReflectCoord.w > 0.0001) {
          vec2 projUv = vReflectCoord.xy / vReflectCoord.w;
          projUv += N.xz * 0.032;
          projUv = clamp(projUv, 0.002, 0.998);
          reflColor = mix(fallbackRefl, texture2D(uReflectMap, projUv).rgb, 0.9);
        }

        // Depth-tinted clear aqua refraction base color
        vec3 shallowTint = mix(vec3(0.18, 0.52, 0.56), vec3(0.05, 0.24, 0.29), uEvening);
        vec3 deepTint = mix(vec3(0.06, 0.22, 0.28), vec3(0.02, 0.08, 0.12), uEvening);
        vec3 waterTint = mix(shallowTint, deepTint, clamp(1.0 - NoV, 0.0, 1.0));

        // Crisp sunlight specular glint (multiplied down at dusk)
        vec3 H = normalize(uSunDir + V);
        float specSharp = pow(max(dot(N, H), 0.0), 190.0);
        float specBroad = pow(max(dot(N, H), 0.0), 28.0);
        vec3 sunCol = mix(vec3(1.0, 0.94, 0.82), vec3(0.6, 0.72, 0.9), uEvening);
        vec3 spec = sunCol * (specSharp * mix(2.2, 0.22, uEvening) + specBroad * mix(0.24, 0.06, uEvening));

        // Subtle warm architectural glow reflected along north coping edge at dusk
        float edgeGlow = smoothstep(0.45, 0.0, (vWorldPos.z - (uCenter.y - 1.5)));
        vec3 duskRim = vec3(0.95, 0.72, 0.42) * edgeGlow * uEvening * 0.24;

        // Subtle sparkling foam/meniscus highlight right at the stone perimeter
        float dx = 2.9 - abs(vWorldPos.x - uCenter.x);
        float dz = 1.5 - abs(vWorldPos.z - uCenter.y);
        float edgeDist = min(dx, dz);
        float meniscus = smoothstep(0.12, 0.0, edgeDist) * (0.28 + 0.15 * sin(uTime * 2.2 + vWorldPos.x * 5.0));

        vec3 finalColor = mix(waterTint, reflColor, fresnel) + spec + duskRim;
        finalColor += mix(vec3(0.76, 0.9, 0.92), vec3(0.85, 0.7, 0.5), uEvening) * meniscus * 0.22;

        // Transparent center lets real tiled basin, steps, LEDs & caustics shine clearly through
        float alpha = clamp(mix(0.38, 0.88, fresnel) + specSharp * 0.45, 0.34, 0.94);

        gl_FragColor = vec4(finalColor, alpha);
      }
    `,
  });
  ownedMats.push(waterMat);

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(centerX, waterY, centerZ);
  waterMesh.renderOrder = 2;
  group.add(waterMesh);
  tagInfo(waterMesh);
  tagInfo(floorMesh);

  function update(
    timeSec: number,
    eveningBlend: number,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera
  ) {
    basinUniforms.uTime.value = timeSec;
    basinUniforms.uEvening.value = eveningBlend;
    waterMat.uniforms.uTime.value = timeSec;
    waterMat.uniforms.uEvening.value = eveningBlend;
    ledLensMat.emissiveIntensity = THREE.MathUtils.lerp(0.5, 2.8, eveningBlend);
    copingGlowMat.emissiveIntensity = THREE.MathUtils.lerp(0.15, 1.9, eveningBlend);

    if (!reflectRT) return;

    // Reflect virtual camera cleanly across y = waterY while keeping right-handed winding
    virtualCam.fov = camera.fov;
    virtualCam.aspect = camera.aspect;
    virtualCam.near = camera.near;
    virtualCam.far = camera.far;
    virtualCam.position.set(
      camera.position.x,
      2 * waterY - camera.position.y,
      camera.position.z
    );
    _forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _forward.y = -_forward.y;
    _target.copy(virtualCam.position).add(_forward);
    virtualCam.up.set(0, 1, 0);
    virtualCam.lookAt(_target);
    virtualCam.updateMatrixWorld();
    virtualCam.updateProjectionMatrix();

    // Build projective texture matrix mapping water world positions -> reflection RT UVs
    textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    textureMatrix.multiply(virtualCam.projectionMatrix);
    textureMatrix.multiply(virtualCam.matrixWorldInverse);

    const prevRT = renderer.getRenderTarget();
    const prevClip = renderer.clippingPlanes;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;

    waterMesh.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.clippingPlanes = [clipPlane];
    renderer.setRenderTarget(reflectRT);
    renderer.clear();
    renderer.render(scene, virtualCam);

    renderer.setRenderTarget(prevRT);
    renderer.clippingPlanes = prevClip;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    waterMesh.visible = true;
  }

  function dispose() {
    reflectRT?.dispose();
    tileTex.dispose();
    for (const g of ownedGeos) g.dispose();
    for (const m of ownedMats) m.dispose();
  }

  return {
    group,
    waterMesh,
    hasPlanarReflection: Boolean(reflectRT),
    update,
    dispose,
  };
}
