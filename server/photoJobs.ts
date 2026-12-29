import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import {
  FAST_ANALYSIS_MODEL,
  FAST_SCENE_MODEL,
  classifyGeminiError,
  getGeminiContext,
  getMissingKeyMessage,
  recordGeminiFailure,
  recordGeminiSuccess,
  runGeminiWithRetry,
  scrubSecrets,
} from './gemini.ts';
import { FLOOR_MATERIALS, LIGHTING_PRESETS, WALL_PALETTE } from '../src/lib/catalog.ts';
import {
  buildCompactAnalysisCatalog,
  buildCompactCatalogForPrompt,
  buildEditableSceneFromPhotoSpec,
  buildInitialShellResult,
  buildStage4PartialResult,
  sanitizePhotoAnalysis,
} from '../src/lib/photoTo3d.ts';
import type {
  PhotoDesignRequirements,
  PhotoJobErrorInfo,
  PhotoJobKind,
  PhotoJobSnapshot,
  PhotoJobStage,
  PhotoJobStatus,
  PhotoJobTimings,
  PhotoMimeType,
  PhotoRoomAnalysis,
  PhotoTo3DResult,
  RoomCategory,
} from '../src/types/scene.ts';

const VALID_FLOOR_IDS = FLOOR_MATERIALS.map((f) => f.id).join(', ');
const VALID_WALL_IDS = WALL_PALETTE.map((w) => `${w.id}=${w.color}`).join(', ');
const VALID_LIGHT_IDS = LIGHTING_PRESETS.map((l) => l.id).join(', ');

const COMPACT_ANALYSIS_CATALOG = buildCompactAnalysisCatalog();
const COMPACT_SCENE_CATALOG = buildCompactCatalogForPrompt();

export const FAST_PHOTO_ANALYSIS_INSTRUCTION = `Architectural room vision analyst. Return ONLY concise JSON matching the schema.
Rules:
- Never claim exact mm measurements from photos. If user dimensions are given, honor them; else mark confidence="low" (or "medium" only with clear cues) and dimensionConfirmationNeeded=true.
- Walls: north=-Z (far straight), south=+Z (behind camera), west=-X (left), east=+X (right).
- Keep summary <= 18 words, notes <= 10 words, max 2 short warnings.
- Optionally match detected items to assetId from: ${COMPACT_ANALYSIS_CATALOG}
- Floors: ${VALID_FLOOR_IDS}
- Wall surfaces: plaster, wallpaper, marble, stone, wood, tiles, concrete
- Ceilings: matte_white, warm_plaster, oak_slats, dark_charcoal
- Lighting: ${VALID_LIGHT_IDS}`;

export const FAST_PHOTO_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    roomType: {
      type: 'string',
      enum: ['living', 'bedroom', 'kitchen', 'dining', 'bathroom', 'office', 'study', 'studio'],
    },
    roomTypeConfidence: { type: 'string', enum: ['detected', 'estimated'] },
    dimensions: {
      type: 'object',
      properties: {
        width: { type: 'number' },
        length: { type: 'number' },
        height: { type: 'number' },
        confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
        note: { type: 'string' },
      },
      required: ['width', 'length', 'height', 'confidence', 'note'],
    },
    walls: {
      type: 'object',
      properties: {
        primaryColor: { type: 'string' },
        surfaceType: {
          type: 'string',
          enum: ['plaster', 'wallpaper', 'marble', 'stone', 'wood', 'tiles', 'concrete'],
        },
      },
      required: ['primaryColor', 'surfaceType'],
    },
    floor: {
      type: 'object',
      properties: {
        material: { type: 'string' },
        colorTint: { type: 'string' },
      },
      required: ['material'],
    },
    ceiling: {
      type: 'object',
      properties: {
        finish: { type: 'string' },
        color: { type: 'string' },
      },
      required: ['finish', 'color'],
    },
    lighting: {
      type: 'object',
      properties: {
        preset: { type: 'string' },
        sources: { type: 'array', items: { type: 'string' } },
      },
      required: ['preset', 'sources'],
    },
    openings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['window', 'door'] },
          wall: { type: 'string', enum: ['north', 'south', 'east', 'west'] },
          offset: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
          sillHeight: { type: 'number' },
          confidence: { type: 'string', enum: ['detected', 'estimated'] },
        },
        required: ['type', 'wall', 'width', 'height', 'confidence'],
      },
    },
    detectedItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          category: { type: 'string' },
          approximateColor: { type: 'string' },
          approximateMaterial: { type: 'string' },
          matchedAssetId: { type: 'string' },
          confidence: { type: 'string', enum: ['detected', 'estimated'] },
        },
        required: ['label', 'category', 'confidence'],
      },
    },
    architecturalFeatures: { type: 'array', items: { type: 'string' } },
    cornersVisible: { type: 'integer' },
    summary: { type: 'string' },
    uncertaintyWarnings: { type: 'array', items: { type: 'string' } },
    dimensionConfirmationNeeded: { type: 'boolean' },
  },
  required: ['roomType', 'dimensions', 'walls', 'floor', 'ceiling', 'lighting', 'openings', 'detectedItems', 'summary'],
};

export const FAST_PHOTO_GENERATE_INSTRUCTION = `3D spatial layout engine. Output ONLY compact JSON matching the schema.
Rules:
- Room center (0,0,0). X: [-width/2,+width/2] (west→east), Z: [-length/2,+length/2] (north→south), Y=0 floor.
- Leave >=1.0m clear in front of doors; do not block tall windows.
- Place 6 to 14 complementary REAL assetId items from the catalog below. Never invent assetId strings.
- Keep rationale <= 22 words.
- Floors: ${VALID_FLOOR_IDS}
- Walls: ${VALID_WALL_IDS}
- Lighting: ${VALID_LIGHT_IDS}
- Ceilings: matte_white, warm_plaster, oak_slats, dark_charcoal
Catalog (id|category|WxDxH|price):
${COMPACT_SCENE_CATALOG}`;

export const FAST_PHOTO_GENERATE_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    roomType: {
      type: 'string',
      enum: ['living', 'bedroom', 'kitchen', 'dining', 'bathroom', 'office', 'study', 'studio'],
    },
    rationale: { type: 'string' },
    budgetNote: { type: 'string' },
    surfaces: {
      type: 'object',
      properties: {
        wallColor: { type: 'string' },
        wallFinish: { type: 'string' },
        wallSurfaceType: {
          type: 'string',
          enum: ['plaster', 'wallpaper', 'marble', 'stone', 'wood', 'tiles', 'concrete'],
        },
        wallRoughness: { type: 'number' },
        floorMaterial: { type: 'string' },
        floorColorTint: { type: 'string' },
        floorRoughness: { type: 'number' },
        ceilingFinish: { type: 'string' },
        ceilingColor: { type: 'string' },
      },
      required: ['wallColor', 'floorMaterial', 'ceilingFinish'],
    },
    lighting: {
      type: 'object',
      properties: {
        preset: { type: 'string' },
        brightness: { type: 'number' },
        exposure: { type: 'number' },
        warmth: { type: 'number' },
      },
      required: ['preset'],
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          assetId: { type: 'string' },
          variantId: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          z: { type: 'number' },
          rotationY: { type: 'number' },
          scale: { type: 'number' },
          color: { type: 'string' },
          secondaryColor: { type: 'string' },
          materialType: {
            type: 'string',
            enum: ['default', 'fabric', 'linen', 'velvet', 'suede', 'leather', 'wood', 'brushed_metal', 'metal', 'glass', 'marble', 'granite', 'stone', 'concrete', 'ceramic', 'tiles', 'painted'],
          },
        },
        required: ['assetId', 'x', 'z'],
      },
    },
  },
  required: ['name', 'roomType', 'rationale', 'surfaces', 'lighting', 'items'],
};

const STAGE_LABELS: Record<PhotoJobStage, string> = {
  preparing_images: 'Preparing & validating photos',
  analyzing_vision: 'Analyzing room geometry with Gemini',
  validating_geometry: 'Validating dimensions & openings',
  dimensions_architecture: 'Room dimensions & architecture',
  shell_surfaces: 'Floor, walls & ceiling',
  openings: 'Doors & windows',
  furniture: 'Furniture placement',
  finishing: 'Materials, lighting & decor',
};

const MAX_JOBS = 60;
const JOB_TTL_MS = 20 * 60_000;
const MAX_JOB_RUNTIME_MS = 180_000;
const CACHE_TTL_ANALYSIS_MS = 20 * 60_000;
const CACHE_TTL_SCENE_MS = 15 * 60_000;
const MAX_CACHE_ENTRIES = 40;
const ANALYSIS_GEMINI_TIMEOUT_MS = 45_000;
const SCENE_GEMINI_TIMEOUT_MS = 50_000;

export interface AnalyzeJobInput {
  images: { mime_type: PhotoMimeType; data: string }[];
  optionalDimensions?: { width?: number; length?: number; height?: number };
  notes?: string;
}

export interface GenerateJobInput {
  analysis: PhotoRoomAnalysis;
  requirements: PhotoDesignRequirements;
}

interface InternalJobRecord {
  jobId: string;
  ownerToken: string;
  requestKeyHash?: string;
  fingerprint: string;
  kind: PhotoJobKind;
  status: PhotoJobStatus;
  stage: PhotoJobStage;
  progressPercent: number;
  completedStages: PhotoJobStage[];
  createdAtMs: number;
  updatedAtMs: number;
  analysis?: PhotoRoomAnalysis;
  partialResult?: PhotoTo3DResult;
  result?: PhotoTo3DResult;
  timings: PhotoJobTimings;
  error?: PhotoJobErrorInfo;
  retryCount: number;
  controller?: AbortController;
  // Retained strictly in memory until analysis completes (or freed on cleanup) so retry works safely
  analyzeInput?: AnalyzeJobInput;
  generateInput?: GenerateJobInput;
}

interface CacheEntry<T> {
  value: T;
  createdAtMs: number;
  modelUsed: string;
}

const jobs = new Map<string, InternalJobRecord>();
const analysisCache = new Map<string, CacheEntry<PhotoRoomAnalysis>>();
const sceneCache = new Map<string, CacheEntry<PhotoTo3DResult>>();

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function setBoundedCache<T>(
  map: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  modelUsed: string
): void {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey) map.delete(oldestKey);
  }
  map.set(key, { value, createdAtMs: Date.now(), modelUsed });
}

function getFreshCache<T>(
  map: Map<string, CacheEntry<T>>,
  key: string,
  ttlMs: number
): CacheEntry<T> | null {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() - hit.createdAtMs > ttlMs) {
    map.delete(key);
    return null;
  }
  return hit;
}

function sweepExpired(): void {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    const age = now - job.updatedAtMs;
    if (job.status === 'running' && now - job.createdAtMs > MAX_JOB_RUNTIME_MS) {
      job.controller?.abort();
      job.status = 'failed';
      job.error = {
        code: 'timeout',
        message: 'Generation exceeded the server time limit. Completed stages were preserved—try retrying.',
        retryable: true,
      };
      job.updatedAtMs = now;
      job.controller = undefined;
    } else if (age > JOB_TTL_MS && job.status !== 'running') {
      job.analyzeInput = undefined;
      job.generateInput = undefined;
      jobs.delete(id);
    }
  }
  for (const [key, entry] of analysisCache.entries()) {
    if (now - entry.createdAtMs > CACHE_TTL_ANALYSIS_MS) analysisCache.delete(key);
  }
  for (const [key, entry] of sceneCache.entries()) {
    if (now - entry.createdAtMs > CACHE_TTL_SCENE_MS) sceneCache.delete(key);
  }
}

const cleanupInterval = setInterval(sweepExpired, 60_000);
if (typeof cleanupInterval.unref === 'function') cleanupInterval.unref();

function evictIfFull(): void {
  if (jobs.size < MAX_JOBS) return;
  const sorted = Array.from(jobs.values()).sort((a, b) => a.updatedAtMs - b.updatedAtMs);
  for (const job of sorted) {
    if (job.status !== 'running' && job.status !== 'queued') {
      job.analyzeInput = undefined;
      job.generateInput = undefined;
      jobs.delete(job.jobId);
      if (jobs.size < MAX_JOBS) break;
    }
  }
}

function timingSafeMatch(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function addCompletedStage(job: InternalJobRecord, stage: PhotoJobStage): void {
  if (!job.completedStages.includes(stage)) {
    job.completedStages.push(stage);
  }
}

function toSnapshot(job: InternalJobRecord): PhotoJobSnapshot {
  const isActive = job.status === 'queued' || job.status === 'running';
  const nonRetryableCode =
    job.error?.code === 'missing_key' ||
    job.error?.code === 'invalid_key' ||
    job.error?.code === 'permission_denied' ||
    job.error?.code === 'quota_exhausted';
  return {
    jobId: job.jobId,
    kind: job.kind,
    status: job.status,
    stage: job.stage,
    stageLabel: STAGE_LABELS[job.stage],
    progressPercent: job.progressPercent,
    completedStages: [...job.completedStages],
    createdAt: new Date(job.createdAtMs).toISOString(),
    updatedAt: new Date(job.updatedAtMs).toISOString(),
    ...(job.analysis ? { analysis: job.analysis } : {}),
    ...(job.partialResult ? { partialResult: job.partialResult } : {}),
    ...(job.result ? { result: job.result } : {}),
    timings: { ...job.timings },
    ...(job.error ? { error: { ...job.error } } : {}),
    retryCount: job.retryCount,
    canRetry:
      (job.status === 'failed' || job.status === 'canceled') &&
      !nonRetryableCode &&
      Boolean(job.analyzeInput || job.generateInput),
    canCancel: isActive,
  };
}

function buildAnalysisFingerprint(input: AnalyzeJobInput): string {
  const h = createHash('sha256');
  for (const img of input.images) {
    h.update(img.mime_type);
    h.update(':');
    h.update(img.data);
    h.update('|');
  }
  h.update(JSON.stringify(input.optionalDimensions ?? {}));
  h.update('|');
  h.update((input.notes ?? '').trim());
  return h.digest('hex');
}

function buildSceneFingerprint(input: GenerateJobInput): string {
  return sha256(JSON.stringify({ a: input.analysis, r: input.requirements }));
}

function findDuplicateActiveJob(
  kind: PhotoJobKind,
  fingerprint: string,
  requestKeyHash?: string
): InternalJobRecord | null {
  const now = Date.now();
  for (const job of jobs.values()) {
    if (job.kind !== kind) continue;
    if (requestKeyHash && job.requestKeyHash === requestKeyHash && now - job.createdAtMs < 120_000) {
      return job;
    }
    if (
      job.fingerprint === fingerprint &&
      (job.status === 'queued' || job.status === 'running') &&
      now - job.createdAtMs < 120_000
    ) {
      return job;
    }
  }
  return null;
}

/** Shared optimized Gemini vision analysis call (fast model + fallback + bounded retries). */
export async function executeFastPhotoAnalysis(
  input: AnalyzeJobInput,
  options: { signal?: AbortSignal; skipCache?: boolean } = {}
): Promise<{ analysis: PhotoRoomAnalysis; geminiMs: number; cacheHit: boolean; modelUsed: string }> {
  const fingerprint = buildAnalysisFingerprint(input);
  if (!options.skipCache) {
    const cached = getFreshCache(analysisCache, fingerprint, CACHE_TTL_ANALYSIS_MS);
    if (cached) {
      return {
        analysis: cached.value,
        geminiMs: 0,
        cacheHit: true,
        modelUsed: cached.modelUsed,
      };
    }
  }

  const ctx = getGeminiContext();
  if (!ctx) {
    throw Object.assign(new Error(getMissingKeyMessage('Photo-to-3D vision analysis')), {
      status: 503,
      code: 'missing_key',
    });
  }

  const contentBlocks = [
    ...input.images.map((img) => ({
      type: 'image' as const,
      mime_type: img.mime_type,
      data: img.data,
    })),
    {
      type: 'text' as const,
      text: `Analyze ${input.images.length} room photo(s). UserDims(m): ${JSON.stringify(input.optionalDimensions ?? {})}. Notes: ${(input.notes ?? '').slice(0, 350) || 'none'}.`,
    },
  ];

  const t0 = Date.now();
  let modelUsed = FAST_ANALYSIS_MODEL;
  let rawText = '';

  const invokeModel = async (model: string) =>
    runGeminiWithRetry(
      () =>
        ctx.ai.interactions.create({
          model,
          system_instruction: FAST_PHOTO_ANALYSIS_INSTRUCTION,
          input: contentBlocks,
          store: false,
          generation_config: { thinking_level: 'minimal' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: FAST_PHOTO_ANALYSIS_SCHEMA,
          },
        }),
      {
        modelName: model,
        maxRetries: 2,
        baseDelayMs: 650,
        timeoutMs: ANALYSIS_GEMINI_TIMEOUT_MS,
        signal: options.signal,
      }
    );

  try {
    const interaction = await invokeModel(FAST_ANALYSIS_MODEL);
    rawText = interaction.output_text?.trim() ?? '';
    recordGeminiSuccess(ctx.keyHash, ctx.keySource);
  } catch (err: unknown) {
    const classified = classifyGeminiError(err, FAST_ANALYSIS_MODEL);
    // Automatic graceful fallback if the fast lite model isn't enabled on this key
    if (classified.code === 'model_not_found' && !options.signal?.aborted) {
      modelUsed = FAST_SCENE_MODEL;
      const interaction = await invokeModel(FAST_SCENE_MODEL);
      rawText = interaction.output_text?.trim() ?? '';
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);
    } else {
      throw err;
    }
  }

  if (!rawText) {
    throw Object.assign(new Error('Vision analysis returned an empty response. Please try again.'), {
      status: 502,
      code: 'upstream_error',
    });
  }

  const parsed = JSON.parse(rawText);
  const analysis = sanitizePhotoAnalysis(parsed, input.optionalDimensions);
  const geminiMs = Date.now() - t0;
  setBoundedCache(analysisCache, fingerprint, analysis, modelUsed);

  return { analysis, geminiMs, cacheHit: false, modelUsed };
}

/** Shared optimized Gemini structured scene generator (NO redundant image uploads). */
export async function executeFastPhotoSceneGen(
  input: GenerateJobInput,
  options: { signal?: AbortSignal; skipCache?: boolean } = {}
): Promise<{ result: PhotoTo3DResult; geminiMs: number; assemblyMs: number; cacheHit: boolean; modelUsed: string }> {
  const fingerprint = buildSceneFingerprint(input);
  if (!options.skipCache) {
    const cached = getFreshCache(sceneCache, fingerprint, CACHE_TTL_SCENE_MS);
    if (cached) {
      return {
        result: cached.value,
        geminiMs: 0,
        assemblyMs: 1,
        cacheHit: true,
        modelUsed: cached.modelUsed,
      };
    }
  }

  const ctx = getGeminiContext();
  if (!ctx) {
    throw Object.assign(new Error(getMissingKeyMessage('Photo-to-3D scene generation')), {
      status: 503,
      code: 'missing_key',
    });
  }

  const safeAnalysis = sanitizePhotoAnalysis(input.analysis, {
    width: input.analysis.dimensions.width,
    length: input.analysis.dimensions.length,
    height: input.analysis.dimensions.height,
  });
  safeAnalysis.openings = input.analysis.openings;
  safeAnalysis.detectedItems = input.analysis.detectedItems;

  const compactAnalysis = {
    roomType: safeAnalysis.roomType,
    dims: {
      w: safeAnalysis.dimensions.width,
      l: safeAnalysis.dimensions.length,
      h: safeAnalysis.dimensions.height,
    },
    walls: { c: safeAnalysis.walls.primaryColor, s: safeAnalysis.walls.surfaceType },
    floor: safeAnalysis.floor.material,
    ceiling: safeAnalysis.ceiling.finish,
    lighting: safeAnalysis.lighting.preset,
    openings: safeAnalysis.openings.map((o) => ({
      t: o.type,
      wall: o.wall,
      off: o.offset,
      w: o.width,
      h: o.height,
      sill: o.sillHeight,
    })),
    detectedItems: safeAnalysis.detectedItems.map((i) => ({
      label: i.label,
      cat: i.category,
      act: i.action,
      assetId: i.matchedAssetId,
    })),
  };

  const compactReq = {
    instructions: input.requirements.instructions.slice(0, 420),
    roomType: input.requirements.roomType,
    style: input.requirements.style,
    colors: input.requirements.preferredColors.slice(0, 120),
    furniture: input.requirements.furniturePreferences.slice(0, 140),
    materials: input.requirements.materialPreferences.slice(0, 120),
    budgetUsd: input.requirements.budgetUsd,
    preserve: input.requirements.preserveItems.slice(0, 140),
    remove: input.requirements.removeItems.slice(0, 140),
  };

  const t0 = Date.now();
  const interaction = await runGeminiWithRetry(
    () =>
      ctx.ai.interactions.create({
        model: FAST_SCENE_MODEL,
        system_instruction: FAST_PHOTO_GENERATE_INSTRUCTION,
        input: `RoomAnalysis:${JSON.stringify(compactAnalysis)}\nBrief:${JSON.stringify(compactReq)}`,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: FAST_PHOTO_GENERATE_SCHEMA,
        },
      }),
    {
      modelName: FAST_SCENE_MODEL,
      maxRetries: 2,
      baseDelayMs: 700,
      timeoutMs: SCENE_GEMINI_TIMEOUT_MS,
      signal: options.signal,
    }
  );
  recordGeminiSuccess(ctx.keyHash, ctx.keySource);
  const geminiMs = Date.now() - t0;

  const rawText = interaction.output_text?.trim() ?? '';
  if (!rawText) {
    throw Object.assign(new Error('3D scene generator returned an empty response. Please try again.'), {
      status: 502,
      code: 'upstream_error',
    });
  }

  const tAsm = Date.now();
  const parsed = JSON.parse(rawText);
  const result = buildEditableSceneFromPhotoSpec(
    parsed,
    safeAnalysis,
    `Redesigned ${safeAnalysis.roomType[0].toUpperCase()}${safeAnalysis.roomType.slice(1)} Room`
  );
  const assemblyMs = Math.max(1, Date.now() - tAsm);

  setBoundedCache(sceneCache, fingerprint, result, FAST_SCENE_MODEL);

  return { result, geminiMs, assemblyMs, cacheHit: false, modelUsed: FAST_SCENE_MODEL };
}

function runAnalyzeWorker(job: InternalJobRecord): void {
  const input = job.analyzeInput;
  if (!input) {
    job.status = 'failed';
    job.error = {
      code: 'missing_input',
      message: 'Original photo data is no longer retained. Please re-upload and try again.',
      retryable: false,
    };
    job.updatedAtMs = Date.now();
    return;
  }

  const controller = new AbortController();
  job.controller = controller;
  job.status = 'running';
  job.error = undefined;
  job.stage = 'analyzing_vision';
  job.progressPercent = 35;
  job.updatedAtMs = Date.now();

  void (async () => {
    try {
      const { analysis, geminiMs, cacheHit, modelUsed } = await executeFastPhotoAnalysis(input, {
        signal: controller.signal,
        skipCache: job.retryCount > 0,
      });

      if (controller.signal.aborted) {
        throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
      }

      addCompletedStage(job, 'analyzing_vision');
      job.stage = 'validating_geometry';
      job.progressPercent = 85;
      job.updatedAtMs = Date.now();

      job.analysis = analysis;
      addCompletedStage(job, 'validating_geometry');
      job.status = 'completed';
      job.progressPercent = 100;
      job.timings = {
        ...job.timings,
        geminiMs,
        cacheHit,
        modelUsed,
        totalMs: Date.now() - job.createdAtMs,
      };
      // Free base64 image buffers from RAM immediately after analysis completes
      job.analyzeInput = undefined;
      job.controller = undefined;
      job.updatedAtMs = Date.now();
    } catch (err: unknown) {
      job.controller = undefined;
      const anyErr = err as { name?: string; code?: string; message?: string };
      if (controller.signal.aborted || anyErr?.name === 'AbortError') {
        job.status = 'canceled';
        job.error = {
          code: 'canceled',
          message: 'Room analysis was canceled.',
          retryable: true,
        };
        job.updatedAtMs = Date.now();
        return;
      }

      if (anyErr?.code === 'missing_key') {
        job.status = 'failed';
        job.error = {
          code: 'missing_key',
          message: getMissingKeyMessage('Photo-to-3D vision analysis'),
          retryable: false,
        };
        job.updatedAtMs = Date.now();
        return;
      }

      const classified = classifyGeminiError(err, FAST_ANALYSIS_MODEL);
      const ctx = getGeminiContext();
      if (ctx) recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      if (classified.code === 'upstream_error') {
        console.error('[photo-jobs] analyze failed:', scrubSecrets(anyErr?.message ?? classified.code));
      }

      job.status = 'failed';
      job.error = {
        code: classified.code,
        message: classified.message,
        retryable: classified.retryable,
      };
      job.timings.totalMs = Date.now() - job.createdAtMs;
      job.updatedAtMs = Date.now();
    }
  })();
}

function runGenerateWorker(job: InternalJobRecord): void {
  const input = job.generateInput;
  if (!input) {
    job.status = 'failed';
    job.error = {
      code: 'missing_input',
      message: 'Room analysis context expired. Please return to Step 2 and try again.',
      retryable: false,
    };
    job.updatedAtMs = Date.now();
    return;
  }

  const controller = new AbortController();
  job.controller = controller;
  job.status = 'running';
  job.error = undefined;
  job.stage = 'furniture';
  job.progressPercent = 58;
  job.updatedAtMs = Date.now();

  void (async () => {
    try {
      const { result, geminiMs, assemblyMs, cacheHit, modelUsed } = await executeFastPhotoSceneGen(input, {
        signal: controller.signal,
        skipCache: job.retryCount > 0,
      });

      if (controller.signal.aborted) {
        throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
      }

      // Stage 4: publish core furniture layout progressively before final finishing touches
      job.partialResult = buildStage4PartialResult(result);
      addCompletedStage(job, 'furniture');
      job.stage = 'finishing';
      job.progressPercent = 86;
      job.timings = {
        ...job.timings,
        geminiMs,
        assemblyMs,
        cacheHit,
        modelUsed,
      };
      job.updatedAtMs = Date.now();

      // Yield one event-loop turn so an in-flight poll can observe Stage 4 furniture first
      await new Promise((resolve) => setTimeout(resolve, 60));

      if (controller.signal.aborted) {
        throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
      }

      // Stage 5: final materials, lighting, rugs, curtains & decorative assets
      job.result = result;
      job.partialResult = result;
      addCompletedStage(job, 'finishing');
      job.status = 'completed';
      job.progressPercent = 100;
      job.timings = {
        ...job.timings,
        totalMs: Date.now() - job.createdAtMs,
      };
      job.controller = undefined;
      job.updatedAtMs = Date.now();
    } catch (err: unknown) {
      job.controller = undefined;
      const anyErr = err as { name?: string; code?: string; message?: string };
      if (controller.signal.aborted || anyErr?.name === 'AbortError') {
        job.status = 'canceled';
        job.error = {
          code: 'canceled',
          message: 'Generation stopped. Your completed room shell and stages were preserved.',
          retryable: true,
        };
        job.updatedAtMs = Date.now();
        return;
      }

      if (anyErr?.code === 'missing_key') {
        job.status = 'failed';
        job.error = {
          code: 'missing_key',
          message: getMissingKeyMessage('Photo-to-3D scene generation'),
          retryable: false,
        };
        job.updatedAtMs = Date.now();
        return;
      }

      const classified = classifyGeminiError(err, FAST_SCENE_MODEL);
      const ctx = getGeminiContext();
      if (ctx) recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      if (classified.code === 'upstream_error') {
        console.error('[photo-jobs] generate failed:', scrubSecrets(anyErr?.message ?? classified.code));
      }

      job.status = 'failed';
      job.error = {
        code: classified.code,
        message: `${classified.message} Your room shell and openings remain intact and editable.`,
        retryable: classified.retryable,
      };
      job.timings.totalMs = Date.now() - job.createdAtMs;
      job.updatedAtMs = Date.now();
    }
  })();
}

export function createAnalyzeJob(
  input: AnalyzeJobInput,
  clientRequestKey?: string
): { jobId: string; ownerToken: string; job: PhotoJobSnapshot; deduplicated: boolean } {
  evictIfFull();
  const payloadBytes = input.images.reduce((sum, img) => sum + img.data.length, 0);
  const fingerprint = buildAnalysisFingerprint(input);
  const requestKeyHash =
    typeof clientRequestKey === 'string' && clientRequestKey.trim()
      ? sha256(clientRequestKey.trim().slice(0, 128))
      : undefined;

  const existing = findDuplicateActiveJob('analyze', fingerprint, requestKeyHash);
  if (existing) {
    return {
      jobId: existing.jobId,
      ownerToken: existing.ownerToken,
      job: toSnapshot(existing),
      deduplicated: true,
    };
  }

  const now = Date.now();
  const job: InternalJobRecord = {
    jobId: randomUUID(),
    ownerToken: randomBytes(24).toString('hex'),
    requestKeyHash,
    fingerprint,
    kind: 'analyze',
    status: 'queued',
    stage: 'preparing_images',
    progressPercent: 15,
    completedStages: ['preparing_images'],
    createdAtMs: now,
    updatedAtMs: now,
    timings: {
      payloadBytes,
      imageCount: input.images.length,
    },
    retryCount: 0,
    analyzeInput: input,
  };
  jobs.set(job.jobId, job);

  // Immediately kick off async processing outside the HTTP request lifecycle
  setImmediate(() => runAnalyzeWorker(job));

  return {
    jobId: job.jobId,
    ownerToken: job.ownerToken,
    job: toSnapshot(job),
    deduplicated: false,
  };
}

export function createGenerateJob(
  input: GenerateJobInput,
  clientRequestKey?: string
): { jobId: string; ownerToken: string; job: PhotoJobSnapshot; deduplicated: boolean } {
  evictIfFull();
  const fingerprint = buildSceneFingerprint(input);
  const requestKeyHash =
    typeof clientRequestKey === 'string' && clientRequestKey.trim()
      ? sha256(clientRequestKey.trim().slice(0, 128))
      : undefined;

  const existing = findDuplicateActiveJob('generate', fingerprint, requestKeyHash);
  if (existing) {
    return {
      jobId: existing.jobId,
      ownerToken: existing.ownerToken,
      job: toSnapshot(existing),
      deduplicated: true,
    };
  }

  const tShell = Date.now();
  const safeAnalysis = sanitizePhotoAnalysis(input.analysis, {
    width: input.analysis.dimensions.width,
    length: input.analysis.dimensions.length,
    height: input.analysis.dimensions.height,
  });
  safeAnalysis.openings = input.analysis.openings;
  safeAnalysis.detectedItems = input.analysis.detectedItems;

  const roomTypeOverride: RoomCategory | undefined =
    input.requirements.roomType && input.requirements.roomType !== 'auto'
      ? input.requirements.roomType
      : undefined;
  const labelRoomType = roomTypeOverride ?? safeAnalysis.roomType;
  const shellResult = buildInitialShellResult(
    safeAnalysis,
    `${labelRoomType[0].toUpperCase()}${labelRoomType.slice(1)} Room — Generating`,
    roomTypeOverride
  );
  const shellMs = Math.max(1, Date.now() - tShell);
  const now = Date.now();

  const job: InternalJobRecord = {
    jobId: randomUUID(),
    ownerToken: randomBytes(24).toString('hex'),
    requestKeyHash,
    fingerprint,
    kind: 'generate',
    status: 'queued',
    stage: 'openings',
    progressPercent: 48,
    // Stages 1, 2, and 3 are built immediately so the editable 3D room opens with zero wait
    completedStages: ['dimensions_architecture', 'shell_surfaces', 'openings'],
    createdAtMs: now,
    updatedAtMs: now,
    partialResult: shellResult,
    timings: {
      shellMs,
    },
    retryCount: 0,
    generateInput: { analysis: safeAnalysis, requirements: input.requirements },
  };
  jobs.set(job.jobId, job);

  setImmediate(() => runGenerateWorker(job));

  return {
    jobId: job.jobId,
    ownerToken: job.ownerToken,
    job: toSnapshot(job),
    deduplicated: false,
  };
}

function authorizeJob(
  jobId: string,
  ownerToken: string | undefined
): { ok: true; job: InternalJobRecord } | { ok: false; status: number; error: string } {
  const job = jobs.get(jobId);
  if (!job) {
    return { ok: false, status: 404, error: 'Generation job not found or expired.' };
  }
  if (!ownerToken || !timingSafeMatch(job.ownerToken, ownerToken)) {
    return { ok: false, status: 403, error: 'Invalid job ownership token.' };
  }
  return { ok: true, job };
}

export function getJobSnapshotForOwner(
  jobId: string,
  ownerToken: string | undefined
): { ok: true; job: PhotoJobSnapshot } | { ok: false; status: number; error: string } {
  const auth = authorizeJob(jobId, ownerToken);
  if (!auth.ok) return auth;
  return { ok: true, job: toSnapshot(auth.job) };
}

export function cancelJobForOwner(
  jobId: string,
  ownerToken: string | undefined
): { ok: true; job: PhotoJobSnapshot } | { ok: false; status: number; error: string } {
  const auth = authorizeJob(jobId, ownerToken);
  if (!auth.ok) return auth;
  const { job } = auth;
  if (job.status === 'queued' || job.status === 'running') {
    job.controller?.abort();
    job.status = 'canceled';
    job.error = {
      code: 'canceled',
      message:
        job.kind === 'generate'
          ? 'Generation canceled. Your completed room shell and openings were preserved.'
          : 'Room analysis canceled.',
      retryable: true,
    };
    job.updatedAtMs = Date.now();
  }
  return { ok: true, job: toSnapshot(job) };
}

export function retryJobForOwner(
  jobId: string,
  ownerToken: string | undefined
): { ok: true; job: PhotoJobSnapshot } | { ok: false; status: number; error: string } {
  const auth = authorizeJob(jobId, ownerToken);
  if (!auth.ok) return auth;
  const { job } = auth;

  if (job.status === 'queued' || job.status === 'running') {
    return { ok: true, job: toSnapshot(job) };
  }
  if (job.status === 'completed') {
    return { ok: true, job: toSnapshot(job) };
  }
  const nonRetryable =
    job.error?.code === 'missing_key' ||
    job.error?.code === 'invalid_key' ||
    job.error?.code === 'permission_denied' ||
    job.error?.code === 'quota_exhausted';
  if (nonRetryable) {
    return {
      ok: false,
      status: 400,
      error: job.error?.message ?? 'This error cannot be retried automatically.',
    };
  }
  if (job.retryCount >= 3) {
    return {
      ok: false,
      status: 429,
      error: 'Maximum retry attempts reached for this job. Please start a fresh generation.',
    };
  }

  job.retryCount += 1;
  job.status = 'queued';
  job.error = undefined;
  job.updatedAtMs = Date.now();

  if (job.kind === 'analyze') {
    setImmediate(() => runAnalyzeWorker(job));
  } else {
    setImmediate(() => runGenerateWorker(job));
  }

  return { ok: true, job: toSnapshot(job) };
}
