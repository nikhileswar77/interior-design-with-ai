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
  preparing_images: 'Preparing image',
  analyzing_vision: 'Analysing with Gemini',
  validating_geometry: 'Constructing 3D scene',
  constructing_scene: 'Constructing 3D scene',
  refining_geometry: 'Refining geometry',
  applying_materials_lighting: 'Applying materials and lighting',
  finalising_model: 'Finalising 3D model',
};

const MAX_JOBS = 60;
const JOB_TTL_MS = 20 * 60_000;
const MAX_JOB_RUNTIME_MS = 180_000;
const CACHE_TTL_ANALYSIS_MS = 20 * 60_000;
const CACHE_TTL_SCENE_MS = 15 * 60_000;
const MAX_CACHE_ENTRIES = 40;
const ANALYSIS_GEMINI_TIMEOUT_MS = 60_000;
const SCENE_GEMINI_TIMEOUT_MS = 65_000;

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

interface StreamMetrics {
  ttftMs?: number;
  outputChars: number;
  streamChunks: number;
}

type StreamProgressCallback = (metrics: StreamMetrics) => void;

/**
 * Streams a Gemini Interactions API JSON response with SDK-internal retries disabled
 * so our outer retry layer handles timeouts, rate limits, and incomplete JSON cleanly.
 */
async function streamGeminiJsonText(
  ctx: NonNullable<ReturnType<typeof getGeminiContext>>,
  params: {
    model: string;
    system_instruction: string;
    input: string | Array<{ type: 'image'; mime_type: PhotoMimeType; data: string } | { type: 'text'; text: string }>;
    response_format: {
      type: 'text';
      mime_type: 'application/json';
      schema: Record<string, unknown>;
    };
  },
  options: {
    timeoutMs: number;
    signal: AbortSignal;
    onProgress?: StreamProgressCallback;
  }
): Promise<{ rawText: string; parsed: unknown; metrics: StreamMetrics }> {
  const startedAt = Date.now();
  const stream = await ctx.ai.interactions.create(
    {
      model: params.model,
      system_instruction: params.system_instruction,
      input: params.input,
      store: false,
      stream: true,
      generation_config: { thinking_level: 'minimal' },
      response_format: params.response_format,
    },
    {
      timeout_ms: options.timeoutMs,
      retries: { strategy: 'none' },
      signal: options.signal,
    }
  );

  let rawText = '';
  let ttftMs: number | undefined;
  let streamChunks = 0;
  let lastReportMs = 0;

  for await (const event of stream) {
    if (options.signal.aborted) {
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    }
    if (event.event_type === 'error') {
      const msg = event.error?.message || 'Gemini stream returned an error event.';
      const code = event.error?.code;
      const numericCode = typeof code === 'number' ? code : 502;
      throw Object.assign(new Error(scrubSecrets(msg)), {
        status: numericCode,
        code: typeof code === 'string' ? code : numericCode,
      });
    }
    if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
      if (ttftMs === undefined) {
        ttftMs = Math.max(1, Date.now() - startedAt);
      }
      rawText += event.delta.text;
      streamChunks += 1;
      const now = Date.now();
      if (options.onProgress && (streamChunks === 1 || now - lastReportMs >= 120)) {
        lastReportMs = now;
        options.onProgress({
          ttftMs,
          outputChars: rawText.length,
          streamChunks,
        });
      }
    }
  }

  const metrics: StreamMetrics = {
    ttftMs,
    outputChars: rawText.length,
    streamChunks,
  };
  options.onProgress?.(metrics);

  const trimmed = rawText.trim();
  if (!trimmed) {
    throw Object.assign(new Error('Gemini returned an empty streamed response.'), {
      status: 502,
      code: 'invalid_response',
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw Object.assign(new Error('Gemini stream ended with incomplete or invalid JSON.'), {
      status: 502,
      code: 'invalid_response',
    });
  }

  return { rawText: trimmed, parsed, metrics };
}

/** Shared optimized Gemini vision analysis call (streaming fast model + fallback + bounded retries). */
export async function executeFastPhotoAnalysis(
  input: AnalyzeJobInput,
  options: {
    signal?: AbortSignal;
    skipCache?: boolean;
    onProgress?: StreamProgressCallback;
    onAttempt?: (attempt: number) => void;
  } = {}
): Promise<{
  analysis: PhotoRoomAnalysis;
  geminiMs: number;
  cacheHit: boolean;
  modelUsed: string;
  ttftMs?: number;
  outputChars?: number;
  streamChunks?: number;
  attemptCount: number;
}> {
  const fingerprint = buildAnalysisFingerprint(input);
  if (!options.skipCache) {
    const cached = getFreshCache(analysisCache, fingerprint, CACHE_TTL_ANALYSIS_MS);
    if (cached) {
      return {
        analysis: cached.value,
        geminiMs: 0,
        cacheHit: true,
        modelUsed: cached.modelUsed,
        attemptCount: 0,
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
  let totalAttempts = 0;

  const invokeModel = async (model: string) =>
    runGeminiWithRetry(
      ({ signal }) =>
        streamGeminiJsonText(
          ctx,
          {
            model,
            system_instruction: FAST_PHOTO_ANALYSIS_INSTRUCTION,
            input: contentBlocks,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: FAST_PHOTO_ANALYSIS_SCHEMA,
            },
          },
          {
            timeoutMs: ANALYSIS_GEMINI_TIMEOUT_MS,
            signal,
            onProgress: options.onProgress,
          }
        ),
      {
        modelName: model,
        maxRetries: 2,
        baseDelayMs: 700,
        timeoutMs: ANALYSIS_GEMINI_TIMEOUT_MS,
        signal: options.signal,
        onAttempt: (attempt) => options.onAttempt?.(totalAttempts + attempt),
      }
    );

  let streamOut: { rawText: string; parsed: unknown; metrics: StreamMetrics };
  try {
    const res = await invokeModel(FAST_ANALYSIS_MODEL);
    streamOut = res.value;
    totalAttempts += res.attempts;
    recordGeminiSuccess(ctx.keyHash, ctx.keySource);
  } catch (err: unknown) {
    const classified = classifyGeminiError(err, FAST_ANALYSIS_MODEL);
    // Automatic graceful fallback if the fast lite model isn't enabled on this key
    if (classified.code === 'model_not_found' && !options.signal?.aborted) {
      modelUsed = FAST_SCENE_MODEL;
      const res = await invokeModel(FAST_SCENE_MODEL);
      streamOut = res.value;
      totalAttempts += res.attempts;
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);
    } else {
      throw err;
    }
  }

  const analysis = sanitizePhotoAnalysis(streamOut.parsed, input.optionalDimensions);
  const geminiMs = Date.now() - t0;
  setBoundedCache(analysisCache, fingerprint, analysis, modelUsed);

  return {
    analysis,
    geminiMs,
    cacheHit: false,
    modelUsed,
    ttftMs: streamOut.metrics.ttftMs,
    outputChars: streamOut.metrics.outputChars,
    streamChunks: streamOut.metrics.streamChunks,
    attemptCount: totalAttempts,
  };
}

/** Shared optimized Gemini structured scene generator (streaming, NO redundant image uploads). */
export async function executeFastPhotoSceneGen(
  input: GenerateJobInput,
  options: {
    signal?: AbortSignal;
    skipCache?: boolean;
    onProgress?: StreamProgressCallback;
    onAttempt?: (attempt: number) => void;
  } = {}
): Promise<{
  result: PhotoTo3DResult;
  geminiMs: number;
  assemblyMs: number;
  cacheHit: boolean;
  modelUsed: string;
  ttftMs?: number;
  outputChars?: number;
  streamChunks?: number;
  attemptCount: number;
  deduplicatedCount?: number;
}> {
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
        attemptCount: 0,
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
  let modelUsed = FAST_SCENE_MODEL;
  let totalAttempts = 0;

  const invokeSceneModel = async (model: string, maxRetries: number) =>
    runGeminiWithRetry(
      ({ signal }) =>
        streamGeminiJsonText(
          ctx,
          {
            model,
            system_instruction: FAST_PHOTO_GENERATE_INSTRUCTION,
            input: `RoomAnalysis:${JSON.stringify(compactAnalysis)}\nBrief:${JSON.stringify(compactReq)}`,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: FAST_PHOTO_GENERATE_SCHEMA,
            },
          },
          {
            timeoutMs: SCENE_GEMINI_TIMEOUT_MS,
            signal,
            onProgress: options.onProgress,
          }
        ),
      {
        modelName: model,
        maxRetries,
        baseDelayMs: 750,
        timeoutMs: SCENE_GEMINI_TIMEOUT_MS,
        signal: options.signal,
        onAttempt: (attempt) => options.onAttempt?.(totalAttempts + attempt),
      }
    );

  let streamOut: { rawText: string; parsed: unknown; metrics: StreamMetrics };
  try {
    // Do not sleep/retry on the same rate-limited model before checking the fallback model
    const res = await invokeSceneModel(FAST_SCENE_MODEL, 0);
    streamOut = res.value;
    totalAttempts += res.attempts;
    recordGeminiSuccess(ctx.keyHash, ctx.keySource);
  } catch (err: unknown) {
    const classified = classifyGeminiError(err, FAST_SCENE_MODEL);
    // Verified live: some keys rate-limit gemini-helium while gemini-3.5-flash-lite responds cleanly
    if (
      (classified.code === 'rate_limited' || classified.code === 'model_not_found') &&
      !options.signal?.aborted
    ) {
      modelUsed = FAST_ANALYSIS_MODEL;
      const res = await invokeSceneModel(FAST_ANALYSIS_MODEL, 1);
      streamOut = res.value;
      totalAttempts += res.attempts;
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);
    } else {
      throw err;
    }
  }
  const geminiMs = Date.now() - t0;

  const tAsm = Date.now();
  const result = buildEditableSceneFromPhotoSpec(
    streamOut.parsed,
    safeAnalysis,
    `Redesigned ${safeAnalysis.roomType[0].toUpperCase()}${safeAnalysis.roomType.slice(1)} Room`
  );
  const assemblyMs = Math.max(1, Date.now() - tAsm);

  setBoundedCache(sceneCache, fingerprint, result, modelUsed);

  return {
    result,
    geminiMs,
    assemblyMs,
    cacheHit: false,
    modelUsed,
    ttftMs: streamOut.metrics.ttftMs,
    outputChars: streamOut.metrics.outputChars,
    streamChunks: streamOut.metrics.streamChunks,
    attemptCount: totalAttempts,
  };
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
  job.updatedAtMs = Date.now();

  void (async () => {
    try {
      const {
        analysis,
        geminiMs,
        cacheHit,
        modelUsed,
        ttftMs,
        outputChars,
        streamChunks,
        attemptCount,
      } = await executeFastPhotoAnalysis(input, {
        signal: controller.signal,
        skipCache: job.retryCount > 0,
        onAttempt: (attempt) => {
          job.timings = { ...job.timings, attemptCount: attempt };
          job.updatedAtMs = Date.now();
        },
        onProgress: (metrics) => {
          job.timings = {
            ...job.timings,
            ttftMs: metrics.ttftMs,
            outputChars: metrics.outputChars,
            streamChunks: metrics.streamChunks,
          };
          job.updatedAtMs = Date.now();
        },
      });

      if (controller.signal.aborted) {
        throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
      }

      addCompletedStage(job, 'analyzing_vision');
      job.stage = 'validating_geometry';
      job.updatedAtMs = Date.now();

      job.analysis = analysis;
      addCompletedStage(job, 'validating_geometry');
      job.status = 'completed';
      job.timings = {
        ...job.timings,
        geminiMs,
        ttftMs,
        outputChars,
        streamChunks,
        attemptCount,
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
      console.error(
        `[photo-jobs] analyze failed code=${classified.code} status=${classified.upstreamStatus ?? classified.httpStatus} model=${FAST_ANALYSIS_MODEL} durationMs=${Date.now() - job.createdAtMs} retryable=${classified.retryable} detail=${scrubSecrets(anyErr?.message ?? classified.code).slice(0, 180)}`
      );

      job.status = 'failed';
      job.error = {
        code: classified.code,
        message: classified.message,
        retryable: classified.retryable,
        ...(classified.upstreamStatus !== undefined ? { upstreamStatus: classified.upstreamStatus } : {}),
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
  job.stage = 'refining_geometry';
  job.updatedAtMs = Date.now();

  void (async () => {
    try {
      const {
        result,
        geminiMs,
        assemblyMs,
        cacheHit,
        modelUsed,
        ttftMs,
        outputChars,
        streamChunks,
        attemptCount,
      } = await executeFastPhotoSceneGen(input, {
        signal: controller.signal,
        skipCache: job.retryCount > 0,
        onAttempt: (attempt) => {
          job.timings = { ...job.timings, attemptCount: attempt };
          job.updatedAtMs = Date.now();
        },
        onProgress: (metrics) => {
          job.timings = {
            ...job.timings,
            ttftMs: metrics.ttftMs,
            outputChars: metrics.outputChars,
            streamChunks: metrics.streamChunks,
          };
          job.updatedAtMs = Date.now();
        },
      });

      if (controller.signal.aborted) {
        throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
      }

      // Stage: publish core furniture geometry before applying final material/lighting overrides
      job.partialResult = buildStage4PartialResult(result);
      addCompletedStage(job, 'refining_geometry');
      job.stage = 'applying_materials_lighting';
      job.timings = {
        ...job.timings,
        geminiMs,
        assemblyMs,
        ttftMs,
        outputChars,
        streamChunks,
        attemptCount,
        cacheHit,
        modelUsed,
      };
      job.updatedAtMs = Date.now();

      // Stage: final materials, lighting, rugs, curtains & decorative assets
      job.partialResult = result;
      addCompletedStage(job, 'applying_materials_lighting');
      job.stage = 'finalising_model';
      job.result = result;
      addCompletedStage(job, 'finalising_model');
      job.status = 'completed';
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
      console.error(
        `[photo-jobs] generate failed code=${classified.code} status=${classified.upstreamStatus ?? classified.httpStatus} model=${FAST_SCENE_MODEL} durationMs=${Date.now() - job.createdAtMs} retryable=${classified.retryable} detail=${scrubSecrets(anyErr?.message ?? classified.code).slice(0, 180)}`
      );

      job.status = 'failed';
      job.error = {
        code: classified.code,
        message: `${classified.message} Your room shell and openings remain intact and editable.`,
        retryable: classified.retryable,
        ...(classified.upstreamStatus !== undefined ? { upstreamStatus: classified.upstreamStatus } : {}),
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
    stage: 'constructing_scene',
    // Shell with dimensions, floor, walls, ceiling & openings is built immediately
    completedStages: ['constructing_scene'],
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
