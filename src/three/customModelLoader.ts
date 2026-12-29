import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import type { CustomModelFormat, ItemMaterialOverride } from '../types/scene';
import { PBR_MATERIAL_PRESETS, getObjectPbrTextureSet } from './pbrMaterials';

export const MAX_CUSTOM_MODEL_BYTES = 25 * 1024 * 1024; // 25 MB
export const SUPPORTED_MODEL_FORMATS: CustomModelFormat[] = ['glb', 'gltf', 'obj', 'fbx', 'stl'];

export function detectModelFormat(fileName: string): CustomModelFormat | null {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'glb' || ext === 'gltf' || ext === 'obj' || ext === 'fbx' || ext === 'stl') {
    return ext;
  }
  return null;
}

export interface ParsedCustomModel {
  group: THREE.Group;
  dimensions: { width: number; depth: number; height: number };
  hasEmbeddedMaterials: boolean;
  meshCount: number;
  vertexCount: number;
  warnings: string[];
}

function normalizeModelToFloor(rawObject: THREE.Object3D): {
  group: THREE.Group;
  dimensions: { width: number; depth: number; height: number };
  meshCount: number;
  vertexCount: number;
  scaleNote?: string;
} {
  const container = new THREE.Group();
  container.add(rawObject);

  rawObject.updateMatrixWorld(true);
  const initialBox = new THREE.Box3().setFromObject(rawObject);
  const initialSize = new THREE.Vector3();
  initialBox.getSize(initialSize);

  const maxDim = Math.max(initialSize.x, initialSize.y, initialSize.z, 0.0001);
  let scaleNote: string | undefined;

  // Normalize extreme CAD units (millimeters or centimeters) to believable meter scale
  let autoScale = 1;
  if (maxDim > 80) {
    autoScale = 1.6 / maxDim;
    scaleNote = `Auto-scaled from ${maxDim.toFixed(0)} units to ~1.6 m (likely mm/cm export).`;
  } else if (maxDim > 12) {
    autoScale = 2.0 / maxDim;
    scaleNote = `Auto-scaled from ${maxDim.toFixed(1)} m to 2.0 m to fit typical room proportions.`;
  } else if (maxDim < 0.08) {
    autoScale = 0.85 / maxDim;
    scaleNote = `Auto-scaled tiny model (${(maxDim * 100).toFixed(1)} cm) up to 0.85 m.`;
  }

  rawObject.scale.multiplyScalar(autoScale);
  rawObject.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(rawObject);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  // Pivot cleanly at bottom-center (floor flush Y = 0)
  rawObject.position.x -= center.x;
  rawObject.position.z -= center.z;
  rawObject.position.y -= box.min.y;

  let meshCount = 0;
  let vertexCount = 0;
  rawObject.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      meshCount += 1;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const posAttr = mesh.geometry?.attributes?.position;
      if (posAttr) vertexCount += posAttr.count;
      if (mesh.geometry && !mesh.geometry.attributes.normal) {
        mesh.geometry.computeVertexNormals();
      }
    }
  });

  return {
    group: container,
    dimensions: {
      width: Number(Math.max(0.1, size.x).toFixed(2)),
      depth: Number(Math.max(0.1, size.z).toFixed(2)),
      height: Number(Math.max(0.1, size.y).toFixed(2)),
    },
    meshCount,
    vertexCount,
    scaleNote,
  };
}

export async function parseCustomModelBuffer(
  buffer: ArrayBuffer,
  format: CustomModelFormat
): Promise<ParsedCustomModel> {
  const warnings: string[] = [];
  let rawObject: THREE.Object3D;
  let hasEmbeddedMaterials = false;

  if (format === 'glb' || format === 'gltf') {
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      try {
        loader.parse(buffer, '', resolve, reject);
      } catch (err) {
        reject(err);
      }
    });
    rawObject = gltf.scene;
    hasEmbeddedMaterials = true;
    if (format === 'gltf') {
      warnings.push(
        'Note: external .bin or texture image files referenced by a standalone .gltf cannot be resolved automatically; self-contained .glb files preserve all textures.'
      );
    }
  } else if (format === 'obj') {
    const text = new TextDecoder('utf-8').decode(buffer);
    const loader = new OBJLoader();
    const obj = loader.parse(text);
    const defaultMat = new THREE.MeshStandardMaterial({
      color: '#D7CFC2',
      roughness: 0.72,
      metalness: 0.04,
    });
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.material = defaultMat.clone();
      }
    });
    rawObject = obj;
    warnings.push('OBJ files do not embed PBR textures; applied a neutral architectural stone finish you can customize.');
  } else if (format === 'fbx') {
    const loader = new FBXLoader();
    rawObject = loader.parse(buffer, '');
    hasEmbeddedMaterials = true;
    warnings.push('FBX materials loaded where embedded; external texture files referenced by local paths will fall back to solid colours.');
  } else {
    // STL
    const loader = new STLLoader();
    const geometry = loader.parse(buffer);
    geometry.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: '#D8D1C6',
      roughness: 0.68,
      metalness: 0.06,
    });
    rawObject = new THREE.Mesh(geometry, mat);
    warnings.push('STL files contain geometry only; applied a matte ceramic finish you can recolor in the studio.');
  }

  const normalized = normalizeModelToFloor(rawObject);
  if (normalized.meshCount === 0) {
    throw new Error('The selected file contains no renderable 3D mesh geometry.');
  }
  if (normalized.scaleNote) {
    warnings.push(normalized.scaleNote);
  }

  return {
    group: normalized.group,
    dimensions: normalized.dimensions,
    hasEmbeddedMaterials,
    meshCount: normalized.meshCount,
    vertexCount: normalized.vertexCount,
    warnings,
  };
}

export interface MaterialApplyOptions {
  anisotropy?: number;
  highRes?: boolean;
  isSoftwareGl?: boolean;
}

function upgradeToPhysicalMaterial(src: THREE.MeshStandardMaterial): THREE.MeshPhysicalMaterial {
  if (src instanceof THREE.MeshPhysicalMaterial) {
    return src.clone();
  }
  const phys = new THREE.MeshPhysicalMaterial({
    name: src.name,
    color: src.color.clone(),
    map: src.map,
    normalMap: src.normalMap,
    normalScale: src.normalScale.clone(),
    roughnessMap: src.roughnessMap,
    metalnessMap: src.metalnessMap,
    aoMap: src.aoMap,
    aoMapIntensity: src.aoMapIntensity,
    bumpMap: src.bumpMap,
    bumpScale: src.bumpScale,
    emissive: src.emissive.clone(),
    emissiveMap: src.emissiveMap,
    emissiveIntensity: src.emissiveIntensity,
    roughness: src.roughness,
    metalness: src.metalness,
    transparent: src.transparent,
    opacity: src.opacity,
    side: src.side,
    depthWrite: src.depthWrite,
    alphaTest: src.alphaTest,
    envMapIntensity: src.envMapIntensity,
    vertexColors: src.vertexColors,
  });
  phys.userData = { ...src.userData };
  return phys;
}

function cloneTextureWithScale(
  tex: THREE.CanvasTexture,
  scaleX: number,
  scaleY: number,
  anisotropy?: number
): THREE.CanvasTexture {
  const c = tex.clone();
  c.wrapS = THREE.RepeatWrapping;
  c.wrapT = THREE.RepeatWrapping;
  c.repeat.set(scaleX, scaleY);
  c.colorSpace = tex.colorSpace;
  c.channel = tex.channel;
  if (anisotropy !== undefined) c.anisotropy = Math.max(1, anisotropy);
  c.userData = { ...(c.userData ?? {}), __isClonedTex: true };
  c.needsUpdate = true;
  return c;
}

/**
 * Safely clones and upgrades materials on a single furniture/model group instance
 * to MeshPhysicalMaterial with real procedural PBR textures so customizing one
 * object NEVER mutates another object sharing the same material.
 */
export function applyMaterialOverrideToGroup(
  group: THREE.Group,
  primaryHex: string,
  override?: ItemMaterialOverride,
  forceTintAllMeshes = false,
  options: MaterialApplyOptions = {}
): void {
  const matType = override?.materialType ?? 'default';
  const hasExplicitNumeric =
    override?.roughness !== undefined ||
    override?.metalness !== undefined ||
    override?.opacity !== undefined ||
    override?.textureScale !== undefined ||
    override?.normalScale !== undefined ||
    override?.aoStrength !== undefined ||
    override?.clearcoat !== undefined ||
    override?.ior !== undefined ||
    override?.transmission !== undefined ||
    override?.anisotropy !== undefined ||
    override?.sheen !== undefined;

  if (matType === 'default' && !hasExplicitNumeric && !forceTintAllMeshes) {
    return;
  }

  const preset = PBR_MATERIAL_PRESETS[matType] ?? PBR_MATERIAL_PRESETS.default;
  const targetColor = new THREE.Color(primaryHex);
  const pbrSet =
    matType !== 'default' && matType !== 'glass'
      ? getObjectPbrTextureSet(matType, options.anisotropy ?? 4, options.highRes ?? false)
      : null;
  const texScale = Math.max(0.25, Math.min(4, override?.textureScale ?? 1));
  const useSoftwareGl = options.isSoftwareGl ?? false;

  group.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || mesh.name === '__contact_shadow') return;

    // Ensure normals exist for accurate PBR shading
    if (mesh.geometry && !mesh.geometry.attributes.normal) {
      mesh.geometry.computeVertexNormals();
    }

    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cloned = materials.map((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const shouldRetint = forceTintAllMeshes || m.userData?.__isPrimary !== false;
      const isMetallicType = matType === 'metal' || matType === 'brushed_metal';
      // Leave dark metal hardware & structural frames untouched on multi-material procedural models
      if (!forceTintAllMeshes && m.metalness > 0.72 && !isMetallicType && matType !== 'glass') {
        return m;
      }

      const next = upgradeToPhysicalMaterial(m);
      if (shouldRetint) {
        next.color.copy(targetColor);
      }

      if (matType !== 'default') {
        next.roughness = preset.roughness;
        next.metalness = preset.metalness;
        next.envMapIntensity = preset.envMapIntensity;
        next.transparent = preset.transparent ?? false;
        next.opacity = preset.opacity ?? 1;
        next.depthWrite = preset.depthWrite ?? true;

        // Reset physical extensions cleanly before applying new preset
        next.clearcoat = preset.clearcoat ?? 0;
        next.clearcoatRoughness = preset.clearcoatRoughness ?? 0.25;
        next.sheen = preset.sheen ?? 0;
        next.sheenRoughness = preset.sheenRoughness ?? 0.65;
        if (next.sheen > 0) {
          next.sheenColor.copy(targetColor).lerp(new THREE.Color('#FFFFFF'), 0.45);
        }
        next.ior = preset.ior ?? 1.5;
        next.anisotropy = preset.anisotropy ?? 0;
        next.anisotropyRotation = preset.anisotropyRotation ?? 0;

        if (matType === 'glass') {
          const desiredTransmission = override?.transmission ?? preset.transmission ?? 0.92;
          if (useSoftwareGl) {
            next.transmission = 0;
            next.transparent = true;
            next.opacity = override?.opacity ?? 0.34;
            next.depthWrite = false;
          } else {
            next.transmission = desiredTransmission;
            next.transparent = true;
            next.opacity = override?.opacity ?? 1;
            next.thickness = preset.thickness ?? 0.09;
            next.attenuationColor.copy(targetColor);
            next.attenuationDistance = preset.attenuationDistance ?? 1.4;
            next.depthWrite = desiredTransmission < 0.15 ? false : true;
          }
          next.map = null;
          next.normalMap = null;
          next.roughnessMap = null;
          next.aoMap = null;
          next.bumpMap = null;
          next.side = THREE.DoubleSide;
        } else {
          next.transmission = 0;
          if (pbrSet) {
            const repX = preset.defaultRepeat * texScale;
            const repY = preset.defaultRepeat * texScale;
            next.map = cloneTextureWithScale(pbrSet.map, repX, repY, options.anisotropy);
            next.normalMap = cloneTextureWithScale(pbrSet.normalMap, repX, repY, options.anisotropy);
            next.roughnessMap = cloneTextureWithScale(pbrSet.roughnessMap, repX, repY, options.anisotropy);
            next.aoMap = cloneTextureWithScale(pbrSet.aoMap, repX, repY, options.anisotropy);
            next.bumpMap = null;
            // When roughnessMap is active, Three.js multiplies roughness * roughnessMap.g;
            // use ~1.0 when no manual override is given so the map's micro-roughness shines accurately.
            const nScale = override?.normalScale ?? preset.normalScale;
            next.normalScale.set(nScale, nScale);
            next.aoMapIntensity = override?.aoStrength ?? preset.aoIntensity;
            if (override?.roughness === undefined) {
              next.roughness = 1.0;
            }
          }
        }
      }

      // Explicit per-object numeric overrides (always honoring explicit 0 values!)
      if (override?.roughness !== undefined) next.roughness = override.roughness;
      if (override?.metalness !== undefined) next.metalness = override.metalness;
      if (override?.clearcoat !== undefined) next.clearcoat = override.clearcoat;
      if (override?.ior !== undefined) next.ior = override.ior;
      if (override?.anisotropy !== undefined) next.anisotropy = override.anisotropy;
      if (override?.sheen !== undefined) {
        next.sheen = override.sheen;
        next.sheenColor.copy(targetColor).lerp(new THREE.Color('#FFFFFF'), 0.45);
      }
      if (override?.normalScale !== undefined) {
        next.normalScale.set(override.normalScale, override.normalScale);
      }
      if (override?.aoStrength !== undefined) {
        next.aoMapIntensity = override.aoStrength;
      }
      if (override?.transmission !== undefined && !useSoftwareGl) {
        next.transmission = override.transmission;
        next.transparent = override.transmission > 0.02 || (override.opacity ?? 1) < 0.99;
      }
      if (override?.opacity !== undefined) {
        next.opacity = override.opacity;
        if (next.transmission <= 0.02) {
          next.transparent = override.opacity < 0.99;
          next.depthWrite = override.opacity >= 0.99;
        }
      }

      next.needsUpdate = true;
      return next;
    });

    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
  });
}
