import { createHash } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

/**
 * Ordered list of explicitly named server-side Gemini API key variables.
 * Extend this list only with approved server-side environment variable names.
 */
export const GEMINI_KEY_ENV_VARS = ['GEMINI_API_KEY', 'GEMINI_API_KEY2'] as const;

const PLACEHOLDER_VALUES = new Set([
  'MY_GEMINI_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'YOUR_API_KEY',
  'REPLACE_ME',
  'INSERT_API_KEY',
  'CHANGEME',
]);

export const DEFAULT_GEMINI_MODEL = 'gemini-helium';
/** Fast vision/extraction model for Photo-to-3D room analysis (minimal thinking overhead). */
export const FAST_ANALYSIS_MODEL = 'gemini-3.5-flash-lite';
/** Low-latency structured scene model for Photo-to-3D JSON assembly. */
export const FAST_SCENE_MODEL = 'gemini-helium';

export type GeminiStatusCode =
  | 'connected'
  | 'unverified'
  | 'missing_key'
  | 'invalid_key'
  | 'permission_denied'
  | 'quota_exhausted'
  | 'rate_limited'
  | 'timeout'
  | 'invalid_response'
  | 'model_not_found'
  | 'bad_request'
  | 'upstream_error';

export interface ClassifiedGeminiError {
  code: Exclude<GeminiStatusCode, 'connected' | 'unverified'>;
  httpStatus: number;
  upstreamStatus?: number;
  retryAfterMs?: number;
  message: string;
  retryable: boolean;
}

export interface GeminiHealthSnapshot {
  keyConfigured: boolean;
  keySource: string | null;
  aiConfigured: boolean;
  aiVerified: boolean;
  aiStatus: GeminiStatusCode;
  checkedAt: string | null;
  message: string;
}

interface ResolvedKey {
  apiKey: string;
  keySource: string;
  keyHash: string;
}

interface CachedClient {
  keyHash: string;
  keySource: string;
  ai: GoogleGenAI;
}

interface CachedHealth {
  keyHash: string;
  keySource: string;
  status: GeminiStatusCode;
  verified: boolean;
  checkedAtMs: number;
  message: string;
}

let cachedClient: CachedClient | null = null;
let cachedHealth: CachedHealth | null = null;
let inflightVerify: Promise<GeminiHealthSnapshot> | null = null;

const HEALTH_TTL_CONNECTED_MS = 60_000;
const HEALTH_TTL_BLOCKED_MS = 120_000; // avoid hammering quota-exhausted or invalid keys
const HEALTH_TTL_TRANSIENT_MS = 15_000;

function isUsableKeyValue(raw: string | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (PLACEHOLDER_VALUES.has(trimmed.toUpperCase())) return null;
  return trimmed;
}

function hashKey(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

/**
 * Resolves the first usable server-side Gemini API key from GEMINI_KEY_ENV_VARS.
 * Kept module-private so the raw secret never leaves this file.
 */
function resolveActiveKey(): ResolvedKey | null {
  for (const envName of GEMINI_KEY_ENV_VARS) {
    const valid = isUsableKeyValue(process.env[envName]);
    if (valid) {
      return {
        apiKey: valid,
        keySource: envName,
        keyHash: hashKey(valid),
      };
    }
  }
  return null;
}

/** Removes API-key-like tokens from diagnostic strings before logging or returning. */
export function scrubSecrets(text: string): string {
  let out = text.replace(/AIza[0-9A-Za-z_-]{8,}/g, '[REDACTED]');
  for (const envName of GEMINI_KEY_ENV_VARS) {
    const val = process.env[envName]?.trim();
    if (val && val.length >= 6) {
      out = out.split(val).join('[REDACTED]');
    }
  }
  return out;
}

export function getMissingKeyMessage(featureLabel = 'AI features'): string {
  return `${featureLabel} require a valid Gemini API key configured as GEMINI_API_KEY (or fallback GEMINI_API_KEY2) in Settings > Secrets. All manual 3D room editing, materials, lighting, and asset placement remain fully available.`;
}

/**
 * Returns the centralized shared GoogleGenAI client instance for the active server key.
 * Reuses the client instance while the active key stays unchanged.
 */
export function getGeminiContext(): { ai: GoogleGenAI; keySource: string; keyHash: string } | null {
  const resolved = resolveActiveKey();
  if (!resolved) {
    cachedClient = null;
    return null;
  }
  if (!cachedClient || cachedClient.keyHash !== resolved.keyHash) {
    cachedClient = {
      keyHash: resolved.keyHash,
      keySource: resolved.keySource,
      ai: new GoogleGenAI({
        apiKey: resolved.apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
          timeout: 65_000,
        },
      }),
    };
  }
  return {
    ai: cachedClient.ai,
    keySource: cachedClient.keySource,
    keyHash: cachedClient.keyHash,
  };
}

function extractRetryAfterMs(err: unknown): number | undefined {
  const anyErr = err as { headers?: { get?: (k: string) => string | null } | Record<string, unknown> };
  const headers = anyErr?.headers;
  let raw: string | null | undefined;
  if (headers && typeof headers.get === 'function') {
    raw = headers.get('retry-after');
  } else if (headers && typeof headers === 'object') {
    raw = String((headers as Record<string, unknown>)['retry-after'] ?? (headers as Record<string, unknown>)['Retry-After'] ?? '');
  }
  if (!raw) return undefined;
  const secs = Number(raw);
  if (Number.isFinite(secs) && secs > 0) return Math.min(15_000, Math.round(secs * 1000));
  return undefined;
}

/** Maps upstream SDK errors to clear, safe, user-facing diagnostics without exposing secrets. */
export function classifyGeminiError(err: unknown, modelName = DEFAULT_GEMINI_MODEL): ClassifiedGeminiError {
  const anyErr = err as {
    status?: number;
    statusCode?: number;
    code?: string | number;
    message?: string;
    name?: string;
  };
  if (anyErr?.name === 'AbortError' || anyErr?.code === 'ABORT_ERR') {
    return {
      code: 'upstream_error',
      httpStatus: 499,
      message: 'The AI request was cancelled.',
      retryable: false,
    };
  }
  const rawStatus =
    typeof anyErr?.status === 'number'
      ? anyErr.status
      : typeof anyErr?.statusCode === 'number'
        ? anyErr.statusCode
        : typeof anyErr?.code === 'number'
          ? anyErr.code
          : 500;
  const messageCandidate =
    err instanceof Error
      ? err.message
      : typeof anyErr?.message === 'string'
        ? anyErr.message
        : String(err ?? '');
  const rawMessage = scrubSecrets(messageCandidate);
  const lower = rawMessage.toLowerCase();
  const retryAfterMs = extractRetryAfterMs(err);

  if (anyErr?.code === 'invalid_response' || lower.includes('unexpected end of json') || err instanceof SyntaxError) {
    return {
      code: 'invalid_response',
      httpStatus: 502,
      upstreamStatus: rawStatus !== 500 ? rawStatus : undefined,
      message: 'The AI response was incomplete or invalid JSON. Please retry—your uploaded photos and completed stages are preserved.',
      retryable: true,
    };
  }

  if (
    anyErr?.name === 'RequestTimeoutError' ||
    rawStatus === 408 ||
    rawStatus === 504 ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return {
      code: 'timeout',
      httpStatus: 504,
      upstreamStatus: rawStatus,
      message: 'The Gemini request timed out before finishing. Please retry—your uploaded photos and completed stages are preserved.',
      retryable: true,
    };
  }

  const isInvalidKey =
    rawStatus === 401 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('invalid_api_key');

  if (isInvalidKey) {
    return {
      code: 'invalid_key',
      httpStatus: 401,
      upstreamStatus: rawStatus,
      message:
        'The configured Gemini API key was rejected as invalid. Please verify GEMINI_API_KEY (or fallback GEMINI_API_KEY2) in Settings > Secrets.',
      retryable: false,
    };
  }

  if (rawStatus === 403 || lower.includes('permission_denied') || lower.includes('permission denied')) {
    return {
      code: 'permission_denied',
      httpStatus: 403,
      upstreamStatus: rawStatus,
      message:
        'The configured Gemini API key does not have permission to access this model or API. Please check your key permissions in Settings > Secrets.',
      retryable: false,
    };
  }

  if (rawStatus === 429) {
    const isQuota =
      lower.includes('quota') ||
      lower.includes('resource_exhausted') ||
      lower.includes('billing') ||
      lower.includes('exceeded your current quota') ||
      lower.includes('daily limit');
    if (isQuota) {
      return {
        code: 'quota_exhausted',
        httpStatus: 429,
        upstreamStatus: 429,
        message:
          'Gemini API quota has been exhausted for the active key. Requests are not retried automatically—please wait for quota reset or update your key tier in Settings > Secrets.',
        retryable: false,
      };
    }
    return {
      code: 'rate_limited',
      httpStatus: 429,
      upstreamStatus: 429,
      retryAfterMs,
      message:
        'Gemini API rate limit reached temporarily. Please wait a moment and try again.',
      retryable: true,
    };
  }

  if (rawStatus === 404 || lower.includes('not_found') || lower.includes('model not found')) {
    return {
      code: 'model_not_found',
      httpStatus: 404,
      upstreamStatus: 404,
      message: `The requested Gemini model (${modelName}) was not found or is unavailable for the active key.`,
      retryable: false,
    };
  }

  if (rawStatus === 400) {
    return {
      code: 'bad_request',
      httpStatus: 400,
      upstreamStatus: 400,
      message: 'The AI request could not be processed with the provided input. Please check your request and try again.',
      retryable: false,
    };
  }

  return {
    code: 'upstream_error',
    httpStatus: rawStatus >= 500 && rawStatus <= 599 ? rawStatus : 502,
    upstreamStatus: rawStatus,
    message: 'Unable to reach the Gemini API service right now. Please try again shortly.',
    retryable: rawStatus >= 500 || rawStatus === 0 || lower.includes('network') || lower.includes('econnreset') || lower.includes('fetch failed'),
  };
}

export function recordGeminiSuccess(keyHash: string, keySource: string): void {
  cachedHealth = {
    keyHash,
    keySource,
    status: 'connected',
    verified: true,
    checkedAtMs: Date.now(),
    message: `Gemini API connectivity verified using ${keySource}.`,
  };
}

export function recordGeminiFailure(
  keyHash: string,
  keySource: string,
  classified: ClassifiedGeminiError
): void {
  // Don't downgrade verified connectivity on a user-triggered 400 bad request payload
  if (classified.code === 'bad_request' && cachedHealth?.keyHash === keyHash) {
    return;
  }
  cachedHealth = {
    keyHash,
    keySource,
    status: classified.code,
    verified: false,
    checkedAtMs: Date.now(),
    message: classified.message,
  };
}

/**
 * Returns the latest known health snapshot WITHOUT making a network call.
 * aiConfigured is true ONLY when live connectivity has been verified.
 */
export function getGeminiStatusSnapshot(): GeminiHealthSnapshot {
  const resolved = resolveActiveKey();
  if (!resolved) {
    return {
      keyConfigured: false,
      keySource: null,
      aiConfigured: false,
      aiVerified: false,
      aiStatus: 'missing_key',
      checkedAt: null,
      message: getMissingKeyMessage('AI features'),
    };
  }

  if (cachedHealth && cachedHealth.keyHash === resolved.keyHash) {
    return {
      keyConfigured: true,
      keySource: resolved.keySource,
      aiConfigured: cachedHealth.verified,
      aiVerified: cachedHealth.verified,
      aiStatus: cachedHealth.status,
      checkedAt: new Date(cachedHealth.checkedAtMs).toISOString(),
      message: cachedHealth.message,
    };
  }

  return {
    keyConfigured: true,
    keySource: resolved.keySource,
    aiConfigured: false,
    aiVerified: false,
    aiStatus: 'unverified',
    checkedAt: null,
    message: `${resolved.keySource} is set on the server, but live Gemini API connectivity has not been verified yet.`,
  };
}

/**
 * Runs a safe, lightweight server-side connectivity check against the Gemini API.
 * Caches results and avoids hammering quota-exhausted or invalid keys.
 */
export async function verifyGeminiConnectivity(force = false): Promise<GeminiHealthSnapshot> {
  const ctx = getGeminiContext();
  if (!ctx) {
    return getGeminiStatusSnapshot();
  }

  const now = Date.now();
  if (cachedHealth && cachedHealth.keyHash === ctx.keyHash) {
    const age = now - cachedHealth.checkedAtMs;
    const isBlocked =
      cachedHealth.status === 'quota_exhausted' ||
      cachedHealth.status === 'invalid_key' ||
      cachedHealth.status === 'permission_denied';
    const ttl = isBlocked
      ? HEALTH_TTL_BLOCKED_MS
      : cachedHealth.verified
        ? HEALTH_TTL_CONNECTED_MS
        : HEALTH_TTL_TRANSIENT_MS;

    // Never repeatedly retry quota-exhausted requests within the cooldown window
    if (age < ttl && (!force || cachedHealth.status === 'quota_exhausted')) {
      return getGeminiStatusSnapshot();
    }
  }

  if (inflightVerify) {
    return inflightVerify;
  }

  inflightVerify = (async () => {
    const startedAt = Date.now();
    const checkController = new AbortController();
    try {
      const interaction = await withAbortSignal(
        ctx.ai.interactions.create(
          {
            model: DEFAULT_GEMINI_MODEL,
            input: 'Reply with OK.',
            store: false,
            generation_config: { thinking_level: 'minimal' },
          },
          {
            timeout_ms: 12_000,
            retries: { strategy: 'none' },
            signal: checkController.signal,
          }
        ),
        checkController.signal,
        12_000
      );
      if (!interaction || (typeof interaction.output_text !== 'string' && !interaction.id)) {
        const fallbackErr = classifyGeminiError(new Error('Empty response from connectivity check'));
        recordGeminiFailure(ctx.keyHash, ctx.keySource, fallbackErr);
        return getGeminiStatusSnapshot();
      }
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);
      return getGeminiStatusSnapshot();
    } catch (err: unknown) {
      const classified = classifyGeminiError(err);
      recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      console.error(
        `[gemini] connectivity check failed code=${classified.code} status=${classified.upstreamStatus ?? classified.httpStatus} durationMs=${Date.now() - startedAt}`
      );
      return getGeminiStatusSnapshot();
    } finally {
      checkController.abort();
      inflightVerify = null;
    }
  })();

  return inflightVerify;
}

/**
 * Lightweight in-memory per-IP sliding-window rate limiter to protect Gemini routes.
 */
export function createRateLimiter(options: { windowMs: number; maxRequests: number; label: string }) {
  const buckets = new Map<string, number[]>();

  // Periodic cleanup to avoid unbounded memory growth
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [ip, hits] of buckets.entries()) {
      const active = hits.filter((t) => t > cutoff);
      if (active.length === 0) buckets.delete(ip);
      else buckets.set(ip, active);
    }
  }, Math.max(options.windowMs, 60_000));
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const forwarded = req.headers['x-forwarded-for'];
    const rawIp =
      typeof forwarded === 'string' && forwarded.trim()
        ? forwarded.split(',')[0].trim()
        : req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const hits = (buckets.get(rawIp) ?? []).filter((t) => t > cutoff);
    if (hits.length >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((hits[0] + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many ${options.label} requests. Please wait ${retryAfterSec}s before trying again.`,
      });
      return;
    }
    hits.push(now);
    buckets.set(rawIp, hits);
    next();
  };
}

function isAbortError(err: unknown): boolean {
  const anyErr = err as { name?: string; code?: string };
  return anyErr?.name === 'AbortError' || anyErr?.code === 'ABORT_ERR';
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  if (signal.aborted) {
    return Promise.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function withAbortSignal<T>(promise: Promise<T>, signal?: AbortSignal, timeoutMs?: number): Promise<T> {
  if (!signal && !timeoutMs) return promise;
  if (signal?.aborted) {
    return Promise.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
    if (timeoutMs && timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(Object.assign(new Error('Upstream Gemini request timed out.'), { code: 504 }));
      }, timeoutMs);
    }
    promise.then(
      (val) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(val);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }
    );
  });
}

/**
 * Executes a Gemini SDK call with bounded exponential backoff + jitter for transient errors ONLY
 * (408, transient 429 rate_limited, 5xx, incomplete response). Never retries quota_exhausted,
 * invalid_key, permission_denied, bad_request, or model_not_found.
 * Passes a combined per-attempt AbortSignal to the operation so timed-out requests abort cleanly.
 */
export async function runGeminiWithRetry<T>(
  operation: (ctx: { attempt: number; signal: AbortSignal }) => Promise<T>,
  options: {
    modelName?: string;
    maxRetries?: number;
    baseDelayMs?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    onAttempt?: (attempt: number) => void;
  } = {}
): Promise<{ value: T; attempts: number }> {
  const modelName = options.modelName ?? DEFAULT_GEMINI_MODEL;
  const maxRetries = Math.max(0, Math.min(3, options.maxRetries ?? 2));
  const baseDelayMs = options.baseDelayMs ?? 700;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (options.signal?.aborted) {
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    }
    options.onAttempt?.(attempt + 1);

    const attemptController = new AbortController();
    const onExternalAbort = () => attemptController.abort();
    if (options.signal) {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const startedAt = Date.now();
    try {
      const value = await withAbortSignal(
        operation({ attempt: attempt + 1, signal: attemptController.signal }),
        attemptController.signal,
        options.timeoutMs
      );
      return { value, attempts: attempt + 1 };
    } catch (err: unknown) {
      attemptController.abort();
      lastErr = err;
      if (isAbortError(err) && options.signal?.aborted) {
        throw err;
      }
      const classified = classifyGeminiError(err, modelName);
      const shouldRetry = attempt < maxRetries && classified.retryable;
      console.warn(
        `[gemini] attempt=${attempt + 1}/${maxRetries + 1} model=${modelName} code=${classified.code} status=${classified.upstreamStatus ?? classified.httpStatus} durationMs=${Date.now() - startedAt} retry=${shouldRetry}`
      );
      if (!shouldRetry) {
        throw err;
      }
      const expDelay = Math.min(10_000, Math.round(baseDelayMs * Math.pow(2, attempt) + Math.random() * 300));
      const delayMs = classified.retryAfterMs ? Math.max(expDelay, classified.retryAfterMs) : expDelay;
      await sleepWithAbort(delayMs, options.signal);
    } finally {
      if (options.signal) {
        options.signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }
  throw lastErr;
}

