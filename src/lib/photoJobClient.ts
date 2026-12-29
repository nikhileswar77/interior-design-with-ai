import type {
  PhotoDesignRequirements,
  PhotoJobKind,
  PhotoJobSnapshot,
  PhotoRoomAnalysis,
} from '../types/scene';

const ACTIVE_JOB_STORAGE_KEY = 'gruhabuddy_active_photo_job_v1';
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_CONSECUTIVE_POLL_ERRORS = 5;

export interface ActiveJobRef {
  jobId: string;
  ownerToken: string;
  kind: PhotoJobKind;
  savedAt: string;
}

export interface JobCreateResponse {
  jobId: string;
  ownerToken: string;
  job: PhotoJobSnapshot;
}

export class PhotoJobRequestError extends Error {
  status: number;
  code: string;
  retryable: boolean;
  upstreamStatus?: number;

  constructor(
    message: string,
    status = 0,
    code = 'network_error',
    retryable = true,
    upstreamStatus?: number
  ) {
    super(message);
    this.name = 'PhotoJobRequestError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.upstreamStatus = upstreamStatus;
  }
}

export function saveActivePhotoJob(ref: ActiveJobRef | null): void {
  try {
    if (!ref) {
      sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, JSON.stringify(ref));
  } catch {
    // Ignore storage quota/privacy mode failures
  }
}

export function loadActivePhotoJob(): ActiveJobRef | null {
  try {
    const raw = sessionStorage.getItem(ACTIVE_JOB_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveJobRef>;
    if (
      typeof parsed?.jobId !== 'string' ||
      typeof parsed?.ownerToken !== 'string' ||
      (parsed.kind !== 'analyze' && parsed.kind !== 'generate')
    ) {
      return null;
    }
    // Discard stale resume tokens older than 20 minutes
    const age = Date.now() - Date.parse(parsed.savedAt ?? '');
    if (!Number.isFinite(age) || age > 20 * 60_000) {
      saveActivePhotoJob(null);
      return null;
    }
    return {
      jobId: parsed.jobId,
      ownerToken: parsed.ownerToken,
      kind: parsed.kind,
      savedAt: parsed.savedAt ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function describeHttpStatus(status: number): string {
  if (status === 401) return 'API key authentication failed. Verify your server key in Settings > Secrets.';
  if (status === 403) return 'Access to this generation job was denied or expired. Please start a new job.';
  if (status === 404) return 'This generation job has expired or was cleaned up. Please start a new run.';
  if (status === 413) return 'Uploaded photographs are too large. Try fewer photos or smaller images.';
  if (status === 429) return 'Rate limit reached temporarily. Please wait a moment and try again.';
  if (status === 502 || status === 503 || status === 504) {
    return 'The server is temporarily busy or unreachable. Retrying shortly…';
  }
  return `Server returned HTTP ${status}.`;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  options: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
  externalSignal?: AbortSignal
): Promise<T> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new PhotoJobRequestError('Request cancelled.', 0, 'aborted', false);
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const serverMessage =
        typeof parsed?.error === 'string' && parsed.error.trim()
          ? parsed.error.trim()
          : describeHttpStatus(res.status);
      const code =
        typeof parsed?.code === 'string' && parsed.code.trim()
          ? parsed.code.trim()
          : res.status >= 500 || res.status === 429
            ? 'transient_http'
            : `http_${res.status}`;
      const upstreamStatus =
        typeof parsed?.upstreamStatus === 'number' ? parsed.upstreamStatus : undefined;
      const nonRetryable =
        code === 'quota_exhausted' ||
        code === 'missing_key' ||
        code === 'invalid_key' ||
        code === 'permission_denied' ||
        code === 'bad_request' ||
        code === 'model_not_found' ||
        res.status === 400 ||
        res.status === 401 ||
        res.status === 403 ||
        res.status === 404 ||
        res.status === 413;
      const retryable =
        !nonRetryable &&
        (code === 'timeout' ||
          code === 'rate_limited' ||
          code === 'invalid_response' ||
          code === 'upstream_error' ||
          code === 'transient_http' ||
          res.status === 408 ||
          res.status === 500 ||
          res.status === 502 ||
          res.status === 503 ||
          res.status === 504);
      throw new PhotoJobRequestError(serverMessage, res.status, code, retryable, upstreamStatus);
    }

    if (parsed === null) {
      throw new PhotoJobRequestError(
        'Received an unexpected non-JSON response from the server. Retrying…',
        res.status,
        'invalid_json',
        true
      );
    }

    return parsed as T;
  } catch (err: unknown) {
    if (err instanceof PhotoJobRequestError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (externalSignal?.aborted) {
        throw new PhotoJobRequestError('Request cancelled.', 0, 'aborted', false);
      }
      throw new PhotoJobRequestError(
        'Connection timed out waiting for the server. Your background job may still be running.',
        408,
        'client_timeout',
        true
      );
    }
    throw new PhotoJobRequestError(
      'Temporary connection interruption. Checking whether your job can be resumed…',
      0,
      'network_error',
      true
    );
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

export function createClientRequestKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function startPhotoAnalyzeJob(payload: {
  images: { mimeType: string; base64: string }[];
  optionalDimensions?: { width?: number; length?: number; height?: number };
  notes?: string;
  clientRequestKey: string;
}): Promise<JobCreateResponse> {
  return fetchJsonWithTimeout<JobCreateResponse>(
    '/api/photo-jobs/analyze',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    20_000
  );
}

export async function startPhotoGenerateJob(payload: {
  analysis: PhotoRoomAnalysis;
  requirements: PhotoDesignRequirements;
  clientRequestKey: string;
}): Promise<JobCreateResponse> {
  return fetchJsonWithTimeout<JobCreateResponse>(
    '/api/photo-jobs/generate',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    20_000
  );
}

export async function fetchPhotoJobStatus(
  jobId: string,
  ownerToken: string,
  signal?: AbortSignal
): Promise<PhotoJobSnapshot> {
  const data = await fetchJsonWithTimeout<{ job: PhotoJobSnapshot }>(
    `/api/photo-jobs/${encodeURIComponent(jobId)}`,
    {
      method: 'GET',
      headers: { 'X-Job-Token': ownerToken },
      cache: 'no-store',
    },
    12_000,
    signal
  );
  return data.job;
}

export async function cancelPhotoJob(jobId: string, ownerToken: string): Promise<PhotoJobSnapshot> {
  const data = await fetchJsonWithTimeout<{ job: PhotoJobSnapshot }>(
    `/api/photo-jobs/${encodeURIComponent(jobId)}/cancel`,
    {
      method: 'POST',
      headers: { 'X-Job-Token': ownerToken },
    },
    10_000
  );
  return data.job;
}

export async function retryPhotoJob(jobId: string, ownerToken: string): Promise<JobCreateResponse> {
  return fetchJsonWithTimeout<JobCreateResponse>(
    `/api/photo-jobs/${encodeURIComponent(jobId)}/retry`,
    {
      method: 'POST',
      headers: { 'X-Job-Token': ownerToken },
    },
    15_000
  );
}

function waitMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new PhotoJobRequestError('Polling stopped.', 0, 'aborted', false));
      return;
    }
    const timer = window.setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new PhotoJobRequestError('Polling stopped.', 0, 'aborted', false));
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

export interface PollJobOptions {
  jobId: string;
  ownerToken: string;
  signal: AbortSignal;
  onUpdate: (job: PhotoJobSnapshot) => void;
  onConnectionIssue?: (message: string | null) => void;
}

/**
 * Polls an asynchronous Photo-to-3D job using short HTTP requests with adaptive
 * spacing and bounded exponential backoff on transient network hiccups.
 */
export async function pollPhotoJob(options: PollJobOptions): Promise<PhotoJobSnapshot> {
  let attempt = 0;
  let consecutiveErrors = 0;

  while (true) {
    try {
      const job = await fetchPhotoJobStatus(options.jobId, options.ownerToken, options.signal);
      if (consecutiveErrors > 0) {
        options.onConnectionIssue?.(null);
      }
      consecutiveErrors = 0;
      options.onUpdate(job);

      if (job.status === 'completed' || job.status === 'failed' || job.status === 'canceled') {
        return job;
      }

      const delay = attempt < 2 ? 900 : attempt < 6 ? 1300 : 1900;
      attempt += 1;
      await waitMs(delay, options.signal);
    } catch (err: unknown) {
      if (options.signal.aborted) {
        throw err;
      }
      const reqErr =
        err instanceof PhotoJobRequestError
          ? err
          : new PhotoJobRequestError('Connection interrupted while checking progress.', 0, 'network_error', true);

      // Do not retry non-retryable auth/expiration errors
      if (!reqErr.retryable || consecutiveErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
        throw reqErr;
      }

      consecutiveErrors += 1;
      const backoffMs = Math.min(8000, Math.round(900 * Math.pow(1.8, consecutiveErrors - 1)));
      options.onConnectionIssue?.(
        `Connection interrupted — reconnecting to job (attempt ${consecutiveErrors}/${MAX_CONSECUTIVE_POLL_ERRORS})…`
      );
      await waitMs(backoffMs, options.signal);
    }
  }
}
