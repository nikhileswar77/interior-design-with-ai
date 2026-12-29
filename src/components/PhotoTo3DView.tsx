import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  DoorOpen,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Ruler,
  Save,
  ScanLine,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { FLOOR_MATERIALS, LIGHTING_PRESETS } from '../lib/catalog';
import {
  PhotoJobRequestError,
  cancelPhotoJob,
  createClientRequestKey,
  loadActivePhotoJob,
  pollPhotoJob,
  retryPhotoJob,
  saveActivePhotoJob,
  startPhotoAnalyzeJob,
  startPhotoGenerateJob,
  type ActiveJobRef,
} from '../lib/photoJobClient';
import {
  MAX_PHOTO_UPLOADS,
  PHOTO_DESIGN_STYLES,
  PHOTO_STARTER_PROMPTS,
  mergeProgressiveResult,
  preparePhotoUpload,
} from '../lib/photoTo3d';
import { formatInr, inrToUsd, usdToInr } from '../lib/currency';
import { clampItemToRoom, formatArea, formatDimension } from '../lib/sceneLogic';
import { RoomViewport, type RoomViewportHandle } from '../three/RoomViewport';
import type {
  FlooringMaterialId,
  LightingPreset,
  MeasurementUnit,
  PhotoDetectedOpening,
  PhotoDesignRequirements,
  PhotoJobSnapshot,
  PhotoJobStage,
  PhotoRoomAnalysis,
  PhotoTo3DResult,
  PhotoUploadItem,
  RoomCategory,
  SceneDocument,
  WallSide,
  WallSurfaceType,
} from '../types/scene';

type PhotoStep = 1 | 2 | 3 | 4;

interface PhotoTo3DViewProps {
  unit: MeasurementUnit;
  darkTheme: boolean;
  onOpenInStudio: (scene: SceneDocument, sourcePhotoUrl?: string) => void;
  onSaveProject: (scene: SceneDocument, thumbnailDataUrl?: string) => void;
  onOpenScan: () => void;
}

const ROOM_TYPE_OPTIONS: { id: RoomCategory; label: string }[] = [
  { id: 'living', label: 'Living Room' },
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'dining', label: 'Dining Room' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'office', label: 'Home Office' },
  { id: 'study', label: 'Study' },
  { id: 'bathroom', label: 'Bathroom' },
  { id: 'studio', label: 'Studio' },
];

const WALL_SURFACE_OPTIONS: WallSurfaceType[] = [
  'plaster',
  'wallpaper',
  'marble',
  'stone',
  'wood',
  'tiles',
  'concrete',
];

function formatKb(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatMs(ms?: number): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.max(1, Math.round(ms))}ms`;
}

const PIPELINE_STAGES: { id: PhotoJobStage; label: string }[] = [
  { id: 'preparing_images', label: 'Preparing image' },
  { id: 'analyzing_vision', label: 'Analysing with Gemini' },
  { id: 'constructing_scene', label: 'Constructing 3D scene' },
  { id: 'refining_geometry', label: 'Refining geometry' },
  { id: 'applying_materials_lighting', label: 'Applying materials and lighting' },
  { id: 'finalising_model', label: 'Finalising 3D model' },
];

function computePipelineStageDone(
  id: PhotoJobStage,
  params: {
    hasPhotos: boolean;
    hasAnalysis: boolean;
    analysisJob: PhotoJobSnapshot | null;
    generateJob: PhotoJobSnapshot | null;
  }
): boolean {
  if (id === 'preparing_images') {
    return (
      params.hasAnalysis ||
      params.hasPhotos ||
      (params.analysisJob?.completedStages?.includes('preparing_images') ?? false)
    );
  }
  if (id === 'analyzing_vision') {
    return (
      params.hasAnalysis ||
      (params.analysisJob?.completedStages?.includes('analyzing_vision') ?? false)
    );
  }
  return params.generateJob?.completedStages?.includes(id) ?? false;
}

function hashKeySeed(value: string): string {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function PhotoTo3DView({
  unit,
  darkTheme,
  onOpenInStudio,
  onSaveProject,
  onOpenScan,
}: PhotoTo3DViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetIdRef = useRef<string | null>(null);
  const viewportRef = useRef<RoomViewportHandle | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);
  const submitLockRef = useRef(false);
  const activeJobRef = useRef<ActiveJobRef | null>(null);
  const userEditedIdsRef = useRef<Set<string>>(new Set());
  const sceneRenderStartRef = useRef<number | null>(null);
  const analyzeReqKeyRef = useRef<{ sig: string; key: string } | null>(null);
  const generateReqKeyRef = useRef<{ sig: string; key: string } | null>(null);

  const [step, setStep] = useState<PhotoStep>(1);
  const [photos, setPhotos] = useState<PhotoUploadItem[]>([]);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Optional known room measurements
  const [useKnownDims, setUseKnownDims] = useState(false);
  const [knownWidth, setKnownWidth] = useState('5.4');
  const [knownLength, setKnownLength] = useState('4.5');
  const [knownHeight, setKnownHeight] = useState('2.9');
  const [contextNotes, setContextNotes] = useState('');

  // Async job tracking & progressive feedback
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisJob, setAnalysisJob] = useState<PhotoJobSnapshot | null>(null);
  const [analysis, setAnalysis] = useState<PhotoRoomAnalysis | null>(null);
  const [dimsConfirmed, setDimsConfirmed] = useState(false);

  // Step 3: User Design Requirements
  const [requirements, setRequirements] = useState<PhotoDesignRequirements>({
    instructions: '',
    roomType: 'auto',
    style: 'Modern Luxury',
    preferredColors: '',
    furniturePreferences: '',
    materialPreferences: '',
    budgetUsd: undefined,
    preserveItems: '',
    removeItems: '',
  });
  const [budgetInput, setBudgetInput] = useState('');

  // Step 4: Progressive Editable 3D Scene
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generateJob, setGenerateJob] = useState<PhotoJobSnapshot | null>(null);
  const [connectionNotice, setConnectionNotice] = useState<string | null>(null);
  const [viewportLoadMs, setViewportLoadMs] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [result, setResult] = useState<PhotoTo3DResult | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Live elapsed timer while any background job is active
  useEffect(() => {
    if (!analyzing && !generating) return;
    const started = Date.now();
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec(Math.round((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [analyzing, generating]);

  // Abort active polling on unmount (server job continues & can be resumed via sessionStorage)
  useEffect(() => {
    return () => {
      pollAbortRef.current?.abort();
    };
  }, []);

  const stopPolling = () => {
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
  };

  const applyJobSnapshot = (job: PhotoJobSnapshot) => {
    if (job.kind === 'analyze') {
      setAnalysisJob(job);
      if (job.status === 'completed' && job.analysis) {
        setAnalysis(job.analysis);
        setDimsConfirmed(job.analysis.dimensions.source === 'user');
        setRequirements((prev) => ({
          ...prev,
          roomType: prev.roomType === 'auto' ? job.analysis!.roomType : prev.roomType,
        }));
        setAnalysisError(null);
        setAnalyzing(false);
        saveActivePhotoJob(null);
        activeJobRef.current = null;
        setStep(2);
      } else if (job.status === 'failed' || job.status === 'canceled') {
        setAnalyzing(false);
        setAnalysisError(job.error?.message ?? 'Room analysis could not be completed.');
      }
      return;
    }

    setGenerateJob(job);
    const nextScenePayload = job.result ?? job.partialResult;
    if (nextScenePayload) {
      if (sceneRenderStartRef.current === null) {
        sceneRenderStartRef.current = performance.now();
      }
      setResult((prev) => mergeProgressiveResult(prev, nextScenePayload, userEditedIdsRef.current));
      setStep(4);
    }

    if (job.status === 'completed' && job.result) {
      setGenerating(false);
      setGenerateError(null);
      setConnectionNotice(null);
      saveActivePhotoJob(null);
      activeJobRef.current = null;
      if (sceneRenderStartRef.current !== null) {
        const start = sceneRenderStartRef.current;
        requestAnimationFrame(() => {
          setViewportLoadMs(Math.max(1, Math.round(performance.now() - start)));
        });
      }
    } else if (job.status === 'failed' || job.status === 'canceled') {
      setGenerating(false);
      setConnectionNotice(null);
      setGenerateError(job.error?.message ?? '3D room generation stopped before completing.');
    }
  };

  const beginPollingJob = async (ref: ActiveJobRef) => {
    stopPolling();
    const controller = new AbortController();
    pollAbortRef.current = controller;
    activeJobRef.current = ref;
    saveActivePhotoJob(ref);

    if (ref.kind === 'analyze') {
      setAnalyzing(true);
      setAnalysisError(null);
    } else {
      setGenerating(true);
      setGenerateError(null);
    }

    try {
      const finalJob = await pollPhotoJob({
        jobId: ref.jobId,
        ownerToken: ref.ownerToken,
        signal: controller.signal,
        onUpdate: applyJobSnapshot,
        onConnectionIssue: setConnectionNotice,
      });
      applyJobSnapshot(finalJob);
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      const reqErr = err instanceof PhotoJobRequestError ? err : null;
      setConnectionNotice(null);
      if (ref.kind === 'analyze') {
        setAnalyzing(false);
        setAnalysisError(
          reqErr?.message ?? 'Connection lost while checking analysis progress. Click Resume to check again.'
        );
      } else {
        setGenerating(false);
        setGenerateError(
          reqErr?.message ?? 'Connection lost while updating the 3D scene. Your room shell is preserved—click Resume to continue.'
        );
      }
      if (reqErr && (reqErr.status === 403 || reqErr.status === 404)) {
        saveActivePhotoJob(null);
        activeJobRef.current = null;
      }
    }
  };

  // Auto-resume an interrupted active job after a refresh or transient disconnection
  useEffect(() => {
    const saved = loadActivePhotoJob();
    if (!saved) return;
    void beginPollingJob(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ingestFiles = async (fileList: FileList | File[]) => {
    setUploadError(null);
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const remaining = MAX_PHOTO_UPLOADS - photos.length;
    if (remaining <= 0) {
      setUploadError(`Maximum of ${MAX_PHOTO_UPLOADS} photographs reached.`);
      return;
    }

    const toProcess = files.slice(0, remaining);
    const batchTarget = photos.length + toProcess.length;
    const added: PhotoUploadItem[] = [];
    const errors: string[] = [];

    for (const file of toProcess) {
      try {
        added.push(await preparePhotoUpload(file, batchTarget));
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Failed to load ${file.name}.`);
      }
    }

    if (added.length > 0) {
      setPhotos((prev) => [...prev, ...added]);
    }
    if (errors.length > 0) {
      setUploadError(errors.join(' '));
    }
  };

  const handleReplaceFile = async (file: File) => {
    const targetId = replaceTargetIdRef.current;
    replaceTargetIdRef.current = null;
    if (!targetId) return;
    setUploadError(null);
    try {
      const replacement = await preparePhotoUpload(file, Math.max(1, photos.length));
      setPhotos((prev) => prev.map((p) => (p.id === targetId ? replacement : p)));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not replace photograph.');
    }
  };

  const handleRemovePhoto = (id: string) => {
    setPhotos((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (activePhotoIdx >= next.length) setActivePhotoIdx(Math.max(0, next.length - 1));
      return next;
    });
  };

  const runAnalysis = async () => {
    if (submitLockRef.current || analyzing) return;
    if (photos.length === 0) {
      setAnalysisError('Upload at least one room photograph first.');
      return;
    }
    submitLockRef.current = true;
    setAnalyzing(true);
    setAnalysisError(null);
    setConnectionNotice(null);

    const optionalDimensions = useKnownDims
      ? {
          width: Number(knownWidth) || undefined,
          length: Number(knownLength) || undefined,
          height: Number(knownHeight) || undefined,
        }
      : undefined;

    const analyzeSig = hashKeySeed(
      `${photos.map((p) => `${p.id}:${p.sizeBytes}`).join('|')}|${JSON.stringify(optionalDimensions ?? {})}|${contextNotes.trim()}`
    );
    if (!analyzeReqKeyRef.current || analyzeReqKeyRef.current.sig !== analyzeSig) {
      analyzeReqKeyRef.current = { sig: analyzeSig, key: createClientRequestKey() };
    }

    try {
      const created = await startPhotoAnalyzeJob({
        images: photos.map((p) => ({
          mimeType: p.mimeType,
          base64: p.base64,
        })),
        optionalDimensions,
        notes: contextNotes.trim(),
        clientRequestKey: analyzeReqKeyRef.current.key,
      });
      const ref: ActiveJobRef = {
        jobId: created.jobId,
        ownerToken: created.ownerToken,
        kind: 'analyze',
        savedAt: new Date().toISOString(),
      };
      applyJobSnapshot(created.job);
      if (created.job.status === 'queued' || created.job.status === 'running') {
        await beginPollingJob(ref);
      }
    } catch (err: unknown) {
      setAnalyzing(false);
      setAnalysisError(
        err instanceof Error
          ? err.message
          : 'Unable to start the room analysis job. Please try again.'
      );
    } finally {
      submitLockRef.current = false;
    }
  };

  const runGenerate3D = async () => {
    if (!analysis || submitLockRef.current || generating) return;
    submitLockRef.current = true;
    setGenerating(true);
    setGenerateError(null);
    setConnectionNotice(null);
    setSavedNotice(false);
    setViewportLoadMs(null);
    userEditedIdsRef.current = new Set();
    sceneRenderStartRef.current = performance.now();

    const parsedBudgetInr = Number(budgetInput);
    const payloadReq: PhotoDesignRequirements = {
      ...requirements,
      budgetUsd:
        Number.isFinite(parsedBudgetInr) && parsedBudgetInr > 0
          ? inrToUsd(parsedBudgetInr)
          : undefined,
    };

    const generateSig = hashKeySeed(JSON.stringify({ a: analysis, r: payloadReq }));
    if (!generateReqKeyRef.current || generateReqKeyRef.current.sig !== generateSig) {
      generateReqKeyRef.current = { sig: generateSig, key: createClientRequestKey() };
    }

    try {
      const created = await startPhotoGenerateJob({
        analysis,
        requirements: payloadReq,
        clientRequestKey: generateReqKeyRef.current.key,
      });
      const ref: ActiveJobRef = {
        jobId: created.jobId,
        ownerToken: created.ownerToken,
        kind: 'generate',
        savedAt: new Date().toISOString(),
      };
      // Immediately render Stage 1-3 shell while Stages 4 & 5 run asynchronously on server
      applyJobSnapshot(created.job);
      if (created.job.status === 'queued' || created.job.status === 'running') {
        await beginPollingJob(ref);
      }
    } catch (err: unknown) {
      setGenerating(false);
      setGenerateError(
        err instanceof Error
          ? err.message
          : 'Unable to start 3D room generation. Please try again.'
      );
    } finally {
      submitLockRef.current = false;
    }
  };

  const handleCancelActiveJob = async (kind: 'analyze' | 'generate') => {
    const ref = activeJobRef.current;
    stopPolling();
    if (!ref || ref.kind !== kind) {
      if (kind === 'analyze') setAnalyzing(false);
      else setGenerating(false);
      return;
    }
    try {
      const updated = await cancelPhotoJob(ref.jobId, ref.ownerToken);
      applyJobSnapshot(updated);
    } catch {
      if (kind === 'analyze') {
        setAnalyzing(false);
        setAnalysisError('Stopped waiting for analysis.');
      } else {
        setGenerating(false);
        setGenerateError('Stopped waiting for updates. Your room shell remains editable.');
      }
    }
  };

  const handleRetryOrResume = async (kind: 'analyze' | 'generate') => {
    const ref = activeJobRef.current;
    const snap = kind === 'analyze' ? analysisJob : generateJob;
    if (!ref || ref.kind !== kind) {
      if (kind === 'analyze') void runAnalysis();
      else void runGenerate3D();
      return;
    }

    // If the job was still running on the server during a client network drop, resume polling first
    if (snap && (snap.status === 'queued' || snap.status === 'running')) {
      void beginPollingJob(ref);
      return;
    }

    try {
      if (kind === 'analyze') {
        setAnalyzing(true);
        setAnalysisError(null);
      } else {
        setGenerating(true);
        setGenerateError(null);
      }
      const retried = await retryPhotoJob(ref.jobId, ref.ownerToken);
      applyJobSnapshot(retried.job);
      await beginPollingJob(ref);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to retry this job.';
      if (kind === 'analyze') {
        setAnalyzing(false);
        setAnalysisError(msg);
      } else {
        setGenerating(false);
        setGenerateError(msg);
      }
    }
  };

  const updateOpening = (id: string, patch: Partial<PhotoDetectedOpening>) => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        openings: prev.openings.map((op) =>
          op.id === id ? { ...op, ...patch, confidence: 'detected' } : op
        ),
      };
    });
  };

  const addOpening = (type: 'window' | 'door') => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        openings: [
          ...prev.openings,
          {
            id: `op_${type}_${Date.now()}`,
            type,
            wall: type === 'window' ? 'west' : 'east',
            offset: 0,
            width: type === 'window' ? 1.8 : 0.95,
            height: type === 'window' ? 1.6 : 2.1,
            sillHeight: type === 'window' ? 0.65 : 0,
            confidence: 'detected',
            notes: 'Added by user',
          },
        ],
      };
    });
  };

  const handleInlineTransform = (
    itemId: string,
    patch: { x: number; y: number; z: number; rotationY: number; scale: number }
  ) => {
    userEditedIdsRef.current.add(itemId);
    setResult((prev) => {
      if (!prev) return prev;
      const nextItems = prev.scene.items.map((item) => {
        if (item.id !== itemId) return item;
        return clampItemToRoom(
          {
            ...item,
            position: { x: patch.x, y: patch.y, z: patch.z },
            rotationY: patch.rotationY,
            scale: patch.scale,
          },
          prev.scene.dimensions
        );
      });
      return {
        ...prev,
        scene: { ...prev.scene, items: nextItems, updatedAt: new Date().toISOString() },
      };
    });
  };

  const primaryPhoto = photos[activePhotoIdx] ?? photos[0] ?? null;
  const totalUploadOriginalBytes = photos.reduce((s, p) => s + (p.originalSizeBytes ?? p.sizeBytes), 0);
  const totalUploadCompressedBytes = photos.reduce((s, p) => s + p.sizeBytes, 0);
  const totalCompressionMs = photos.reduce((s, p) => s + (p.compressionMs ?? 0), 0);
  const allOriginalPreserved = photos.length > 0 && photos.every((p) => p.skippedCompression);

  return (
    <main className="mx-auto max-w-[1440px] px-5 py-10 sm:px-8 lg:py-12">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-[#E0DAD0] pb-6 dark:border-[#322F29] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-[#8A7152] dark:text-[#B59C7A]">
            AI Photo-to-3D Room Design
          </p>
          <h1 className="mt-1.5 font-display text-4xl font-medium tracking-tight text-[#1C1B19] dark:text-[#F2EFE9] sm:text-5xl">
            Design from Photo
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
            Upload room photographs, inspect and verify detected geometry with Gemini vision, and generate an actual editable 3D room built from real GRUHABUDDY furniture, finishes, and lighting.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenScan}
          className="inline-flex shrink-0 items-center gap-2 rounded-sm border border-[#D8D1C6] bg-white px-3.5 py-2 text-xs font-medium text-[#1C1B19] hover:border-[#565A42] dark:border-[#3B3730] dark:bg-[#1B1A17] dark:text-[#F2EFE9] whitespace-nowrap cursor-pointer"
        >
          <ScanLine className="h-3.5 w-3.5 text-[#8A7152]" />
          Measure with Room Scan
        </button>
      </div>

      {/* Step Indicator */}
      <nav aria-label="Design from photo steps" className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([
          { id: 1 as PhotoStep, label: '1. Upload photos' },
          { id: 2 as PhotoStep, label: '2. Verify room analysis' },
          { id: 3 as PhotoStep, label: '3. Design brief' },
          { id: 4 as PhotoStep, label: '4. Editable 3D result' },
        ]).map((s) => {
          const unlocked =
            s.id === 1 ||
            (s.id === 2 && Boolean(analysis)) ||
            (s.id === 3 && Boolean(analysis)) ||
            (s.id === 4 && Boolean(result));
          const active = step === s.id;
          return (
            <button
              key={s.id}
              type="button"
              disabled={!unlocked}
              onClick={() => unlocked && setStep(s.id)}
              className={`rounded-sm border px-3 py-2.5 text-left text-xs font-medium transition-colors disabled:opacity-45 cursor-pointer ${
                active
                  ? 'border-[#1C1B19] bg-[#1C1B19] text-[#F6F4F0] dark:border-[#F2EFE9] dark:bg-[#F2EFE9] dark:text-[#131311]'
                  : unlocked
                    ? 'border-[#E0DAD0] bg-white text-[#1C1B19] hover:border-[#8A7152] dark:border-[#322F29] dark:bg-[#1B1A17] dark:text-[#F2EFE9]'
                    : 'border-[#E0DAD0] bg-[#EFECE6] text-[#5F5B53] dark:border-[#322F29] dark:bg-[#1B1A17] dark:text-[#A6A096]'
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </nav>

      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void ingestFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleReplaceFile(f);
          e.target.value = '';
        }}
      />

      {/* STEP 1 — PHOTO UPLOAD */}
      {step === 1 && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="space-y-5 lg:col-span-7">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files) void ingestFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-sm border border-dashed px-6 py-12 text-center transition-colors ${
                isDragging
                  ? 'border-[#565A42] bg-[#EFECE6] dark:border-[#B59C7A] dark:bg-[#24221E]'
                  : 'border-[#B8B0A3] bg-white hover:border-[#565A42] dark:border-[#3E3A33] dark:bg-[#1B1A17] dark:hover:border-[#B59C7A]'
              }`}
            >
              <Upload className="h-8 w-8 text-[#8A7152]" />
              <p className="mt-3 text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                Upload one or multiple photos of the same room
              </p>
              <p className="mt-1 text-xs text-[#5F5B53] dark:text-[#A6A096]">
                Supports JPG, JPEG, PNG, and WEBP · Up to {MAX_PHOTO_UPLOADS} angles · Original quality and aspect ratio preserved
              </p>
            </div>

            {uploadError && (
              <p className="rounded-sm border border-[#E0C8C5] bg-[#FBECEB] px-3 py-2 text-xs text-[#7D2B24] dark:border-[#513230] dark:bg-[#2C1E1C] dark:text-[#E59890]">
                {uploadError}
              </p>
            )}

            {photos.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                    Uploaded photographs ({photos.length}/{MAX_PHOTO_UPLOADS})
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] cursor-pointer"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    Add more
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {photos.map((photo, idx) => (
                    <div
                      key={photo.id}
                      className="overflow-hidden rounded-sm border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#1B1A17]"
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden bg-[#EFECE6] dark:bg-[#24221E]">
                        <img
                          src={photo.dataUrl}
                          alt={photo.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="space-y-1.5 p-2.5 text-[11px]">
                        <p className="truncate font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                          Angle {idx + 1} · {photo.name}
                        </p>
                        <div className="flex items-center justify-between text-[#5F5B53] dark:text-[#A6A096]">
                          <span className="font-mono text-[10px]">{formatKb(photo.sizeBytes)}</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                replaceTargetIdRef.current = photo.id;
                                replaceInputRef.current?.click();
                              }}
                              className="hover:text-[#1C1B19] dark:hover:text-[#F2EFE9] cursor-pointer"
                            >
                              Replace
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${photo.name}`}
                              onClick={() => handleRemovePhoto(photo.id)}
                              className="text-[#9A3A31] hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="space-y-5 lg:col-span-5">
            <div className="border border-[#E0DAD0] bg-white p-6 dark:border-[#322F29] dark:bg-[#1B1A17]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  <Ruler className="h-4 w-4 text-[#8A7152]" />
                  Optional room dimensions
                </h2>
                <label className="flex items-center gap-1.5 text-xs text-[#5F5B53] dark:text-[#A6A096] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useKnownDims}
                    onChange={(e) => setUseKnownDims(e.target.checked)}
                    className="accent-[#565A42]"
                  />
                  I know them
                </label>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                A single photograph cannot guarantee exact measurements. Entering width, length, and height produces much better furniture proportions.
              </p>

              {useKnownDims && (
                <div className="mt-4 grid grid-cols-3 gap-3 text-xs">
                  <label>
                    <span className="text-[#5F5B53] dark:text-[#A6A096]">Width (m)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="3"
                      max="14"
                      value={knownWidth}
                      onChange={(e) => setKnownWidth(e.target.value)}
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2.5 py-2 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    />
                  </label>
                  <label>
                    <span className="text-[#5F5B53] dark:text-[#A6A096]">Length (m)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="3"
                      max="14"
                      value={knownLength}
                      onChange={(e) => setKnownLength(e.target.value)}
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2.5 py-2 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    />
                  </label>
                  <label>
                    <span className="text-[#5F5B53] dark:text-[#A6A096]">Height (m)</span>
                    <input
                      type="number"
                      step="0.05"
                      min="2.4"
                      max="4.8"
                      value={knownHeight}
                      onChange={(e) => setKnownHeight(e.target.value)}
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2.5 py-2 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    />
                  </label>
                </div>
              )}

              <label className="mt-5 block text-xs">
                <span className="font-medium text-[#5F5B53] dark:text-[#A6A096]">
                  Additional context notes (optional)
                </span>
                <textarea
                  rows={3}
                  value={contextNotes}
                  onChange={(e) => setContextNotes(e.target.value)}
                  placeholder="e.g. Door on the right leads to the hallway; large window faces west."
                  className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-3 py-2 text-xs text-[#1C1B19] placeholder:text-[#8E887E] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                />
              </label>

              {photos.length > 0 && allOriginalPreserved && (
                <p className="mt-3 text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                  Original quality preserved: <span className="font-mono tabular-nums">{formatKb(totalUploadCompressedBytes)}</span>{' '}
                  across {photos.length} photo{photos.length === 1 ? '' : 's'}
                </p>
              )}

              {photos.length > 0 && !allOriginalPreserved && totalUploadOriginalBytes > totalUploadCompressedBytes && (
                <p className="mt-3 text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                  Resized oversized upload: <span className="font-mono tabular-nums">{formatKb(totalUploadCompressedBytes)}</span>{' '}
                  (from <span className="font-mono tabular-nums">{formatKb(totalUploadOriginalBytes)}</span>, aspect ratio preserved · {formatMs(totalCompressionMs)})
                </p>
              )}

              {connectionNotice && analyzing && (
                <div className="mt-4 flex items-center gap-2 rounded-sm border border-[#E2C2A3] bg-[#FDF5EC] p-3 text-xs text-[#7F4418] dark:border-[#5C3D24] dark:bg-[#2A1D13] dark:text-[#E5B386]">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  <span>{connectionNotice}</span>
                </div>
              )}

              {analysisError && (
                <div className="mt-4 space-y-2 rounded-sm border border-[#E0C8C5] bg-[#FBECEB] p-3 text-xs leading-relaxed text-[#7D2B24] dark:border-[#513230] dark:bg-[#2C1E1C] dark:text-[#E59890]">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      {analysisError}
                      {analysisJob?.error?.upstreamStatus ? ` (HTTP ${analysisJob.error.upstreamStatus})` : ''}
                    </span>
                  </div>
                  {(analysisJob?.canRetry || (activeJobRef.current?.kind === 'analyze' && !analyzing)) && (
                    <button
                      type="button"
                      onClick={() => void handleRetryOrResume('analyze')}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-[#7D2B24]/30 bg-white px-2.5 py-1 text-[11px] font-medium text-[#7D2B24] hover:bg-[#F5E1DF] dark:bg-[#1B1A17] dark:text-[#E59890] cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      {analysisJob?.status === 'running' ? 'Resume Job' : 'Retry Analysis'}
                    </button>
                  )}
                </div>
              )}

              {analyzing && (
                <div className="mt-4 space-y-2 rounded-sm border border-[#E0DAD0] bg-[#F9F7F3] p-3 text-xs dark:border-[#322F29] dark:bg-[#131311]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                      {analysisJob?.stageLabel ?? 'Preparing image'}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#8A7152] dark:text-[#B59C7A]">
                      {elapsedSec}s
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] tabular-nums text-[#5F5B53] dark:text-[#A6A096]">
                    <span>
                      {analysisJob?.completedStages?.includes('analyzing_vision') ? '2/2' : '1/2'} analysis stages
                    </span>
                    {analysisJob?.timings?.ttftMs !== undefined && (
                      <span>TTFT {formatMs(analysisJob.timings.ttftMs)}</span>
                    )}
                    {(analysisJob?.timings?.streamChunks ?? 0) > 0 && (
                      <span>
                        {analysisJob!.timings.streamChunks} chunks ({((analysisJob!.timings.outputChars ?? 0) / 1024).toFixed(1)} KB)
                      </span>
                    )}
                    {(analysisJob?.timings?.attemptCount ?? 0) > 1 && (
                      <span>Attempt {analysisJob!.timings.attemptCount}</span>
                    )}
                  </div>
                </div>
              )}

              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  disabled={photos.length === 0 || analyzing}
                  onClick={() => void runAnalysis()}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-sm bg-[#1C1B19] px-5 py-3 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] disabled:opacity-45 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Analysing in background…
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Analyse Room & Continue
                    </>
                  )}
                </button>
                {analyzing && (
                  <button
                    type="button"
                    onClick={() => void handleCancelActiveJob('analyze')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-[#D8D1C6] bg-white px-3.5 py-3 text-xs font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:bg-[#1B1A17] dark:text-[#F2EFE9] cursor-pointer"
                  >
                    <Square className="h-3 w-3" />
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* STEP 2 — VERIFY AI ROOM ANALYSIS */}
      {step === 2 && analysis && (
        <div className="mt-8 space-y-6">
          {/* Summary & Uncertainty Banner */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              {primaryPhoto && (
                <div className="overflow-hidden rounded-sm border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#1B1A17]">
                  <img
                    src={primaryPhoto.dataUrl}
                    alt="Uploaded room reference"
                    className="aspect-[4/3] w-full object-cover"
                  />
                  {photos.length > 1 && (
                    <div className="flex gap-1.5 overflow-x-auto border-t border-[#EFECE6] p-2 dark:border-[#2A2823]">
                      {photos.map((p, idx) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setActivePhotoIdx(idx)}
                          className={`h-12 w-16 shrink-0 overflow-hidden rounded-sm border cursor-pointer ${
                            idx === activePhotoIdx
                              ? 'border-[#1C1B19] ring-1 ring-[#1C1B19] dark:border-[#F2EFE9]'
                              : 'border-transparent opacity-70 hover:opacity-100'
                          }`}
                        >
                          <img src={p.dataUrl} alt={p.name} className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="border border-[#E0DAD0] bg-white p-5 text-xs leading-relaxed dark:border-[#322F29] dark:bg-[#1B1A17]">
                <h2 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  Vision analysis summary
                </h2>
                <p className="mt-2 text-[#5F5B53] dark:text-[#A6A096]">{analysis.summary}</p>
                <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded-sm bg-[#EFECE6] px-2 py-0.5 text-[#1C1B19] dark:bg-[#24221E] dark:text-[#F2EFE9]">
                    Corners visible: {analysis.cornersVisible}
                  </span>
                  <span className="rounded-sm bg-[#EFECE6] px-2 py-0.5 text-[#1C1B19] dark:bg-[#24221E] dark:text-[#F2EFE9]">
                    {analysis.lighting.sources.length} lighting cue{analysis.lighting.sources.length === 1 ? '' : 's'}
                  </span>
                </div>
                {analysis.architecturalFeatures.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {analysis.architecturalFeatures.map((feat, idx) => (
                      <span
                        key={idx}
                        className="rounded-sm border border-[#E0DAD0] px-2 py-0.5 text-[10px] text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]"
                      >
                        {feat}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {analysis.uncertaintyWarnings.length > 0 && (
                <div className="space-y-1.5 rounded-sm border border-[#E2C2A3] bg-[#FDF5EC] p-4 text-xs leading-relaxed text-[#7F4418] dark:border-[#5C3D24] dark:bg-[#2A1D13] dark:text-[#E5B386]">
                  {analysis.uncertaintyWarnings.map((w, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-5 lg:col-span-7">
              {/* Dimensions & Confirmation */}
              <div className="border border-[#E0DAD0] bg-white p-5 dark:border-[#322F29] dark:bg-[#1B1A17]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                    Room dimensions & shell
                  </h3>
                  <span
                    className={`rounded-sm px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                      analysis.dimensions.source === 'user'
                        ? 'bg-[#E6EFE2] text-[#3E5233] dark:bg-[#1F2B1B] dark:text-[#B8D4AA]'
                        : 'bg-[#F5E9DA] text-[#804E1D] dark:bg-[#2E2115] dark:text-[#E6B88A]'
                    }`}
                  >
                    {analysis.dimensions.source === 'user' ? 'User-provided' : `Estimated (${analysis.dimensions.confidence})`}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#5F5B53] dark:text-[#A6A096]">
                  {analysis.dimensions.note}
                </p>

                <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <label>
                    <span className="text-[#5F5B53] dark:text-[#A6A096]">Room type</span>
                    <select
                      value={analysis.roomType}
                      onChange={(e) =>
                        setAnalysis((prev) =>
                          prev ? { ...prev, roomType: e.target.value as RoomCategory, roomTypeConfidence: 'detected' } : prev
                        )
                      }
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2 py-2 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    >
                      {ROOM_TYPE_OPTIONS.map((rt) => (
                        <option key={rt.id} value={rt.id}>
                          {rt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="text-[#5F5B53] dark:text-[#A6A096]">Width (m)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="3"
                      max="14"
                      value={analysis.dimensions.width}
                      onChange={(e) =>
                        setAnalysis((prev) =>
                          prev
                            ? {
                                ...prev,
                                dimensions: { ...prev.dimensions, width: Number(e.target.value) || 3, source: 'user', confidence: 'high' },
                              }
                            : prev
                        )
                      }
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2 py-2 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    />
                  </label>
                  <label>
                    <span className="text-[#5F5B53] dark:text-[#A6A096]">Length (m)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="3"
                      max="14"
                      value={analysis.dimensions.length}
                      onChange={(e) =>
                        setAnalysis((prev) =>
                          prev
                            ? {
                                ...prev,
                                dimensions: { ...prev.dimensions, length: Number(e.target.value) || 3, source: 'user', confidence: 'high' },
                              }
                            : prev
                        )
                      }
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2 py-2 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    />
                  </label>
                  <label>
                    <span className="text-[#5F5B53] dark:text-[#A6A096]">Height (m)</span>
                    <input
                      type="number"
                      step="0.05"
                      min="2.4"
                      max="4.8"
                      value={analysis.dimensions.height}
                      onChange={(e) =>
                        setAnalysis((prev) =>
                          prev
                            ? {
                                ...prev,
                                dimensions: { ...prev.dimensions, height: Number(e.target.value) || 2.8, source: 'user', confidence: 'high' },
                              }
                            : prev
                        )
                      }
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2 py-2 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    />
                  </label>
                </div>

                {/* Detected surfaces */}
                <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                  <label>
                    <span className="text-[#5F5B53] dark:text-[#A6A096]">Detected wall surface</span>
                    <select
                      value={analysis.walls.surfaceType}
                      onChange={(e) =>
                        setAnalysis((prev) =>
                          prev ? { ...prev, walls: { ...prev.walls, surfaceType: e.target.value as WallSurfaceType } } : prev
                        )
                      }
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2 py-2 text-xs capitalize text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    >
                      {WALL_SURFACE_OPTIONS.map((ws) => (
                        <option key={ws} value={ws}>
                          {ws}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="text-[#5F5B53] dark:text-[#A6A096]">Detected floor</span>
                    <select
                      value={analysis.floor.material}
                      onChange={(e) =>
                        setAnalysis((prev) =>
                          prev ? { ...prev, floor: { ...prev.floor, material: e.target.value as FlooringMaterialId } } : prev
                        )
                      }
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2 py-2 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    >
                      {FLOOR_MATERIALS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="text-[#5F5B53] dark:text-[#A6A096]">Detected lighting</span>
                    <select
                      value={analysis.lighting.preset}
                      onChange={(e) =>
                        setAnalysis((prev) =>
                          prev ? { ...prev, lighting: { ...prev.lighting, preset: e.target.value as LightingPreset } } : prev
                        )
                      }
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2 py-2 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    >
                      {LIGHTING_PRESETS.map((lp) => (
                        <option key={lp.id} value={lp.id}>
                          {lp.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="mt-4 flex items-center gap-2 text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dimsConfirmed}
                    onChange={(e) => setDimsConfirmed(e.target.checked)}
                    className="accent-[#565A42]"
                  />
                  I confirm these room dimensions ({formatDimension(analysis.dimensions.width, unit)} × {formatDimension(analysis.dimensions.length, unit)}, {formatArea(analysis.dimensions.width * analysis.dimensions.length, unit)})
                </label>
              </div>

              {/* Doors & Windows editor */}
              <div className="border border-[#E0DAD0] bg-white p-5 dark:border-[#322F29] dark:bg-[#1B1A17]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                    <DoorOpen className="h-4 w-4 text-[#8A7152]" />
                    Detected doors & windows ({analysis.openings.length})
                  </h3>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => addOpening('window')}
                      className="inline-flex items-center gap-1 rounded-sm border border-[#D8D1C6] px-2 py-1 text-[11px] font-medium hover:bg-[#EFECE6] dark:border-[#3B3730] dark:hover:bg-[#24221E] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Window
                    </button>
                    <button
                      type="button"
                      onClick={() => addOpening('door')}
                      className="inline-flex items-center gap-1 rounded-sm border border-[#D8D1C6] px-2 py-1 text-[11px] font-medium hover:bg-[#EFECE6] dark:border-[#3B3730] dark:hover:bg-[#24221E] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Door
                    </button>
                  </div>
                </div>
                {analysis.openings.length === 0 ? (
                  <p className="mt-3 text-xs text-[#5F5B53] dark:text-[#A6A096]">
                    No openings detected. Add windows or doors above if they are outside the camera frame.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {analysis.openings.map((op) => (
                      <div
                        key={op.id}
                        className="grid grid-cols-2 items-center gap-2 rounded-sm border border-[#EFECE6] bg-[#F9F7F3] p-2.5 text-[11px] sm:grid-cols-6 dark:border-[#2A2823] dark:bg-[#131311]"
                      >
                        <select
                          value={op.type}
                          onChange={(e) => updateOpening(op.id, { type: e.target.value as 'window' | 'door' })}
                          className="rounded-sm border border-[#D8D1C6] bg-white px-1.5 py-1 dark:border-[#3B3730] dark:bg-[#1B1A17]"
                        >
                          <option value="window">Window</option>
                          <option value="door">Door</option>
                        </select>
                        <select
                          value={op.wall}
                          onChange={(e) => updateOpening(op.id, { wall: e.target.value as WallSide })}
                          className="rounded-sm border border-[#D8D1C6] bg-white px-1.5 py-1 capitalize dark:border-[#3B3730] dark:bg-[#1B1A17]"
                        >
                          <option value="north">North (-Z)</option>
                          <option value="south">South (+Z)</option>
                          <option value="west">West (-X)</option>
                          <option value="east">East (+X)</option>
                        </select>
                        <label className="flex items-center gap-1">
                          <span className="text-[#8E887E]">W</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0.6"
                            max="5"
                            value={op.width}
                            onChange={(e) => updateOpening(op.id, { width: Number(e.target.value) || 0.9 })}
                            className="w-full rounded-sm border border-[#D8D1C6] bg-white px-1.5 py-1 font-mono tabular-nums dark:border-[#3B3730] dark:bg-[#1B1A17]"
                          />
                        </label>
                        <label className="flex items-center gap-1">
                          <span className="text-[#8E887E]">H</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0.7"
                            max="4"
                            value={op.height}
                            onChange={(e) => updateOpening(op.id, { height: Number(e.target.value) || 1.5 })}
                            className="w-full rounded-sm border border-[#D8D1C6] bg-white px-1.5 py-1 font-mono tabular-nums dark:border-[#3B3730] dark:bg-[#1B1A17]"
                          />
                        </label>
                        <span className="text-[10px] uppercase tracking-wider text-[#8A7152] dark:text-[#B59C7A]">
                          {op.confidence}
                        </span>
                        <button
                          type="button"
                          aria-label="Remove opening"
                          onClick={() =>
                            setAnalysis((prev) =>
                              prev ? { ...prev, openings: prev.openings.filter((item) => item.id !== op.id) } : prev
                            )
                          }
                          className="justify-self-end text-[#9A3A31] hover:underline cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Detected furniture items */}
              {analysis.detectedItems.length > 0 && (
                <div className="border border-[#E0DAD0] bg-white p-5 dark:border-[#322F29] dark:bg-[#1B1A17]">
                  <h3 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                    Existing furniture & items ({analysis.detectedItems.length})
                  </h3>
                  <div className="mt-3 divide-y divide-[#EFECE6] dark:divide-[#2A2823]">
                    {analysis.detectedItems.map((item) => (
                      <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-4 w-4 rounded-sm border border-black/15"
                            style={{ backgroundColor: item.approximateColor || '#D7CFC2' }}
                          />
                          <div>
                            <p className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                              {item.label}{' '}
                              <span className="text-[10px] font-normal uppercase text-[#8A7152]">
                                ({item.confidence})
                              </span>
                            </p>
                            <p className="text-[11px] capitalize text-[#5F5B53] dark:text-[#A6A096]">
                              {item.category}
                              {item.approximateMaterial ? ` · ${item.approximateMaterial}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-1">
                          {(['preserve', 'replace', 'remove'] as const).map((act) => (
                            <button
                              key={act}
                              type="button"
                              onClick={() =>
                                setAnalysis((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        detectedItems: prev.detectedItems.map((d) =>
                                          d.id === item.id ? { ...d, action: act } : d
                                        ),
                                      }
                                    : prev
                                )
                              }
                              className={`rounded-sm border px-2 py-1 text-[10px] font-medium capitalize cursor-pointer ${
                                item.action === act
                                  ? 'border-[#1C1B19] bg-[#1C1B19] text-[#F6F4F0] dark:border-[#F2EFE9] dark:bg-[#F2EFE9] dark:text-[#131311]'
                                  : 'border-[#D8D1C6] text-[#5F5B53] dark:border-[#3B3730] dark:text-[#A6A096]'
                              }`}
                            >
                              {act}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to photos
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-2 rounded-sm bg-[#1C1B19] px-5 py-2.5 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                >
                  Continue to design brief
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3 — USER DESIGN REQUIREMENTS */}
      {step === 3 && analysis && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <section className="space-y-5 border border-[#E0DAD0] bg-white p-6 sm:p-8 lg:col-span-8 dark:border-[#322F29] dark:bg-[#1B1A17]">
            <div>
              <h2 className="font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                Describe your redesigned 3D room
              </h2>
              <p className="mt-1 text-xs text-[#5F5B53] dark:text-[#A6A096]">
                Gemini will select real 3D furniture assets from the GRUHABUDDY library, configure finishes and lighting, and preserve your verified doors and windows.
              </p>
            </div>

            <label className="block text-xs">
              <span className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                Design instructions
              </span>
              <textarea
                rows={4}
                value={requirements.instructions}
                onChange={(e) => setRequirements((prev) => ({ ...prev, instructions: e.target.value }))}
                placeholder='e.g. "Transform this room into a luxury modern living room with a beige L-shaped sofa, travertine flooring, warm lighting, and wooden furniture."'
                className="mt-1.5 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-3 py-2.5 text-sm text-[#1C1B19] placeholder:text-[#8E887E] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
              />
            </label>

            <div className="flex flex-wrap gap-1.5">
              {PHOTO_STARTER_PROMPTS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => setRequirements((prev) => ({ ...prev, instructions: starter }))}
                  className="rounded-sm border border-[#E0DAD0] bg-[#F9F7F3] px-2.5 py-1.5 text-left text-[11px] text-[#5F5B53] hover:border-[#8A7152] hover:text-[#1C1B19] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#A6A096] dark:hover:text-[#F2EFE9] cursor-pointer"
                >
                  {starter}
                </button>
              ))}
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                Design style
              </p>
              <div className="flex flex-wrap gap-2">
                {PHOTO_DESIGN_STYLES.map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setRequirements((prev) => ({ ...prev, style }))}
                    className={`rounded-sm border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      requirements.style === style
                        ? 'border-[#1C1B19] bg-[#1C1B19] text-[#F6F4F0] dark:border-[#F2EFE9] dark:bg-[#F2EFE9] dark:text-[#131311]'
                        : 'border-[#D8D1C6] text-[#5F5B53] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#A6A096]'
                    }`}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
              <label>
                <span className="font-medium text-[#5F5B53] dark:text-[#A6A096]">Room purpose</span>
                <select
                  value={requirements.roomType}
                  onChange={(e) =>
                    setRequirements((prev) => ({ ...prev, roomType: e.target.value as RoomCategory | 'auto' }))
                  }
                  className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2.5 py-2 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                >
                  <option value="auto">Match analysed room ({analysis.roomType})</option>
                  {ROOM_TYPE_OPTIONS.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="font-medium text-[#5F5B53] dark:text-[#A6A096]">Maximum budget (₹ INR, optional)</span>
                <input
                  type="number"
                  min="1000"
                  step="5000"
                  placeholder="e.g. 250000"
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value)}
                  className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2.5 py-2 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                />
              </label>
              <label>
                <span className="font-medium text-[#5F5B53] dark:text-[#A6A096]">Preferred colours</span>
                <input
                  type="text"
                  placeholder="Warm ivory, beige, muted olive, bronze"
                  value={requirements.preferredColors}
                  onChange={(e) => setRequirements((prev) => ({ ...prev, preferredColors: e.target.value }))}
                  className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2.5 py-2 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                />
              </label>
              <label>
                <span className="font-medium text-[#5F5B53] dark:text-[#A6A096]">Material preferences</span>
                <input
                  type="text"
                  placeholder="Travertine, European oak, bouclé, brass"
                  value={requirements.materialPreferences}
                  onChange={(e) => setRequirements((prev) => ({ ...prev, materialPreferences: e.target.value }))}
                  className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2.5 py-2 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                />
              </label>
              <label>
                <span className="font-medium text-[#5F5B53] dark:text-[#A6A096]">Furniture preferences</span>
                <input
                  type="text"
                  placeholder="L-shaped sofa, woven rug, floor lamp"
                  value={requirements.furniturePreferences}
                  onChange={(e) => setRequirements((prev) => ({ ...prev, furniturePreferences: e.target.value }))}
                  className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2.5 py-2 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                />
              </label>
              <label>
                <span className="font-medium text-[#5F5B53] dark:text-[#A6A096]">Preserve / remove notes</span>
                <input
                  type="text"
                  placeholder="Keep windows; remove bulky cabinet"
                  value={requirements.preserveItems}
                  onChange={(e) => setRequirements((prev) => ({ ...prev, preserveItems: e.target.value }))}
                  className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#F6F4F0] px-2.5 py-2 text-xs text-[#1C1B19] dark:border-[#3B3730] dark:bg-[#131311] dark:text-[#F2EFE9]"
                />
              </label>
            </div>

            {generateError && (
              <div className="space-y-2 rounded-sm border border-[#E0C8C5] bg-[#FBECEB] p-3 text-xs text-[#7D2B24] dark:border-[#513230] dark:bg-[#2C1E1C] dark:text-[#E59890]">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{generateError}</span>
                </div>
                {generateJob?.canRetry && (
                  <button
                    type="button"
                    onClick={() => void handleRetryOrResume('generate')}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-[#7D2B24]/30 bg-white px-2.5 py-1 text-[11px] font-medium text-[#7D2B24] dark:bg-[#1B1A17] dark:text-[#E59890] cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry Generation
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[#EFECE6] pt-5 dark:border-[#2A2823]">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to analysis
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => void runGenerate3D()}
                className="inline-flex items-center gap-2 rounded-sm bg-[#1C1B19] px-6 py-3 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] disabled:opacity-45 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Opening 3D shell…
                  </>
                ) : (
                  <>
                    <Box className="h-4 w-4" />
                    Generate Editable 3D Room
                  </>
                )}
              </button>
            </div>
          </section>

          <aside className="space-y-4 lg:col-span-4">
            <div className="border border-[#E0DAD0] bg-white p-5 text-xs dark:border-[#322F29] dark:bg-[#1B1A17]">
              <h3 className="font-display text-xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                Verified blueprint
              </h3>
              <dl className="mt-3 space-y-2 border-t border-[#EFECE6] pt-3 dark:border-[#2A2823]">
                <div className="flex justify-between">
                  <dt className="text-[#5F5B53] dark:text-[#A6A096]">Room size</dt>
                  <dd className="font-mono tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                    {analysis.dimensions.width} × {analysis.dimensions.length} × {analysis.dimensions.height} m
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5F5B53] dark:text-[#A6A096]">Floor area</dt>
                  <dd className="font-mono tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                    {formatArea(analysis.dimensions.width * analysis.dimensions.length, unit)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5F5B53] dark:text-[#A6A096]">Openings preserved</dt>
                  <dd className="font-mono tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                    {analysis.openings.length}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5F5B53] dark:text-[#A6A096]">Dimension source</dt>
                  <dd className="capitalize text-[#8A7152] dark:text-[#B59C7A]">
                    {analysis.dimensions.source}
                    {!dimsConfirmed && analysis.dimensions.source === 'estimated' ? ' (unconfirmed)' : ''}
                  </dd>
                </div>
                {analysisJob?.timings?.geminiMs !== undefined && (
                  <div className="flex justify-between">
                    <dt className="text-[#5F5B53] dark:text-[#A6A096]">Analysis time</dt>
                    <dd className="font-mono tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                      {analysisJob.timings.cacheHit ? 'Cached' : formatMs(analysisJob.timings.geminiMs)}
                    </dd>
                  </div>
                )}
              </dl>
              {primaryPhoto && (
                <img
                  src={primaryPhoto.dataUrl}
                  alt="Original room"
                  className="mt-4 aspect-[4/3] w-full rounded-sm border border-[#E0DAD0] object-cover dark:border-[#322F29]"
                />
              )}
            </div>
          </aside>
        </div>
      )}

      {/* STEP 4 — BEFORE-AND-AFTER & EDITABLE 3D RESULT */}
      {step === 4 && result && (
        <div className="mt-8 space-y-6">
          {/* Progressive 6-Stage Generation Tracker (Real Stages & Live Metrics) */}
          {(generating || generateError || connectionNotice || generateJob?.status === 'completed') && (
            <div className="border border-[#E0DAD0] bg-white p-4 text-xs dark:border-[#322F29] dark:bg-[#1B1A17]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  {generating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#565A42] dark:text-[#B59C7A]" />
                  ) : generateError ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-[#9A3A31]" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#565A42] dark:text-[#B59C7A]" />
                  )}
                  <span>
                    {connectionNotice
                      ? connectionNotice
                      : generating
                        ? `${generateJob?.stageLabel ?? 'Constructing 3D scene'}… (${elapsedSec}s)`
                        : generateError
                          ? `Generation paused — ${PIPELINE_STAGES.filter((st) => computePipelineStageDone(st.id, { hasPhotos: photos.length > 0, hasAnalysis: Boolean(analysis), analysisJob, generateJob })).length} of ${PIPELINE_STAGES.length} stages completed`
                          : `All ${PIPELINE_STAGES.length} stages completed${generateJob?.timings?.cacheHit ? ' (cached)' : ''}`}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {generateJob?.timings && (
                    <span className="hidden font-mono text-[10px] tabular-nums text-[#5F5B53] dark:text-[#A6A096] sm:inline">
                      Shell {formatMs(generateJob.timings.shellMs)} · AI {generateJob.timings.cacheHit ? 'cached' : formatMs(generateJob.timings.geminiMs)}
                      {generateJob.timings.ttftMs !== undefined ? ` · TTFT ${formatMs(generateJob.timings.ttftMs)}` : ''}
                      {(generateJob.timings.streamChunks ?? 0) > 0
                        ? ` · ${generateJob.timings.streamChunks} chunks (${((generateJob.timings.outputChars ?? 0) / 1024).toFixed(1)} KB)`
                        : ''}
                      {viewportLoadMs !== null ? ` · 3D ${formatMs(viewportLoadMs)}` : ''}
                      {(generateJob.timings.attemptCount ?? 0) > 1 ? ` · Attempt ${generateJob.timings.attemptCount}` : ''}
                    </span>
                  )}
                  {generating && (
                    <button
                      type="button"
                      onClick={() => void handleCancelActiveJob('generate')}
                      className="inline-flex items-center gap-1 rounded-sm border border-[#D8D1C6] px-2.5 py-1 text-[11px] font-medium hover:bg-[#EFECE6] dark:border-[#3B3730] cursor-pointer"
                    >
                      <Square className="h-2.5 w-2.5" />
                      Cancel
                    </button>
                  )}
                  {!generating && generateError && (generateJob?.canRetry || activeJobRef.current?.kind === 'generate') && (
                    <button
                      type="button"
                      onClick={() => void handleRetryOrResume('generate')}
                      className="inline-flex items-center gap-1 rounded-sm bg-[#1C1B19] px-2.5 py-1 text-[11px] font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      {generateJob?.status === 'running' ? 'Resume' : 'Retry Stage'}
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {PIPELINE_STAGES.map((st, idx) => {
                  const done = computePipelineStageDone(st.id, {
                    hasPhotos: photos.length > 0,
                    hasAnalysis: Boolean(analysis),
                    analysisJob,
                    generateJob,
                  });
                  const active =
                    !done &&
                    ((generating && generateJob?.stage === st.id) ||
                      (analyzing && analysisJob?.stage === st.id));
                  return (
                    <div
                      key={st.id}
                      className={`flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-[11px] ${
                        done
                          ? 'border-[#C9D2C0] bg-[#EEF2EA] text-[#3D4A34] dark:border-[#3F4A36] dark:bg-[#1E231A] dark:text-[#C8D4BC]'
                          : active
                            ? 'border-[#8A7152] bg-[#FDF5EC] text-[#7F4418] dark:border-[#B59C7A] dark:bg-[#2A1D13] dark:text-[#E5B386]'
                            : 'border-[#E0DAD0] bg-[#F9F7F3] text-[#5F5B53] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#A6A096]'
                      }`}
                    >
                      {done ? (
                        <Check className="h-3 w-3 shrink-0" />
                      ) : active ? (
                        <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                      ) : (
                        <span className="font-mono text-[10px]">{idx + 1}</span>
                      )}
                      <span className="truncate">{st.label}</span>
                    </div>
                  );
                })}
              </div>

              {generateError && (
                <p className="mt-2.5 text-xs text-[#7D2B24] dark:text-[#E59890]">
                  {generateError}
                  {generateJob?.error?.upstreamStatus ? ` (HTTP ${generateJob.error.upstreamStatus})` : ''}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 border border-[#E0DAD0] bg-white p-5 dark:border-[#322F29] dark:bg-[#1B1A17]">
            <div>
              <p className="text-[11px] font-medium text-[#565A42] dark:text-[#B59C7A]">
                Real-Time Editable 3D Room · {result.placedAssetCount} catalog assets · {result.preservedOpeningsCount} openings preserved
              </p>
              <h2 className="mt-0.5 font-display text-3xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                {result.scene.name}
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                {result.rationale}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[#D8D1C6] px-3.5 py-2 text-xs font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#F2EFE9] cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refine
              </button>
              <button
                type="button"
                onClick={() => {
                  const thumb = viewportRef.current?.renderSnapshot('draft') ?? undefined;
                  onSaveProject(result.scene, thumb);
                  setSavedNotice(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[#D8D1C6] px-3.5 py-2 text-xs font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3B3730] dark:text-[#F2EFE9] cursor-pointer"
              >
                {savedNotice ? <CheckCircle2 className="h-3.5 w-3.5 text-[#565A42]" /> : <Save className="h-3.5 w-3.5" />}
                {savedNotice ? 'Saved' : 'Save Project'}
              </button>
              <button
                type="button"
                onClick={() => onOpenInStudio(result.scene, primaryPhoto?.dataUrl)}
                className="inline-flex items-center gap-1.5 rounded-sm bg-[#1C1B19] px-5 py-2 text-xs font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
              >
                <Box className="h-3.5 w-3.5" />
                Open in Full 3D Studio
              </button>
            </div>
          </div>

          {/* Side-by-side Before (Uploaded Photo) vs After (Live Editable 3D Room) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="flex flex-col border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#1B1A17] lg:col-span-4">
              <div className="border-b border-[#EFECE6] px-4 py-2.5 text-xs font-medium text-[#1C1B19] dark:border-[#2A2823] dark:text-[#F2EFE9]">
                Before — Original uploaded photograph
              </div>
              {primaryPhoto ? (
                <div className="flex-1 bg-[#EFECE6] dark:bg-[#131311]">
                  <img
                    src={primaryPhoto.dataUrl}
                    alt="Original room photograph"
                    className="h-full max-h-[420px] w-full object-contain"
                  />
                </div>
              ) : (
                <div className="flex h-64 items-center justify-center text-xs text-[#5F5B53]">No photo</div>
              )}
              {photos.length > 1 && (
                <div className="flex gap-1.5 overflow-x-auto border-t border-[#EFECE6] p-2 dark:border-[#2A2823]">
                  {photos.map((p, idx) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setActivePhotoIdx(idx)}
                      className={`h-11 w-14 shrink-0 overflow-hidden rounded-sm border cursor-pointer ${
                        idx === activePhotoIdx
                          ? 'border-[#1C1B19] dark:border-[#F2EFE9]'
                          : 'border-transparent opacity-70'
                      }`}
                    >
                      <img src={p.dataUrl} alt={p.name} className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#1B1A17] lg:col-span-8">
              <div className="flex items-center justify-between gap-2 border-b border-[#EFECE6] px-4 py-2.5 dark:border-[#2A2823]">
                <span className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  After — Interactive editable 3D room (WebGL PBR)
                </span>
                <span className="text-[11px] text-[#5F5B53] dark:text-[#A6A096]">
                  Drag to orbit · Click any piece to move
                </span>
              </div>
              <div className="relative h-[420px] w-full bg-[#EAE6DE] dark:bg-[#131311]">
                <RoomViewport
                  ref={viewportRef}
                  sceneDoc={result.scene}
                  selectedItemId={selectedItemId}
                  transformMode="translate"
                  viewMode="perspective"
                  showGrid={false}
                  snapToGrid={true}
                  darkTheme={darkTheme}
                  onSelectItem={setSelectedItemId}
                  onUpdateItemTransform={handleInlineTransform}
                />
              </div>
              <div className="border-t border-[#EFECE6] bg-[#F9F7F3] px-4 py-2 text-[11px] text-[#5F5B53] dark:border-[#2A2823] dark:bg-[#131311] dark:text-[#A6A096]">
                This is live, editable 3D geometry built from GRUHABUDDY catalog assets—not a flat AI-generated image. Open in Full 3D Studio to recolor walls/furniture, swap assets, adjust lighting, walk through, or export high-resolution renders.
              </div>
            </div>
          </div>

          {/* Placed Assets Schedule */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="border border-[#E0DAD0] bg-white p-5 lg:col-span-8 dark:border-[#322F29] dark:bg-[#1B1A17]">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  Generated 3D furniture & decor ({result.scene.items.length})
                </h3>
                <span className="font-mono text-xs font-medium text-[#1C1B19] tabular-nums dark:text-[#F2EFE9]">
                  Est. {formatInr(result.scene.items.reduce((sum, item) => sum + usdToInr(item.priceUsd), 0))}
                </span>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E0DAD0] text-[10px] uppercase tracking-wider text-[#5F5B53] dark:border-[#322F29] dark:text-[#A6A096]">
                      <th className="py-2 pr-3">Asset</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3">Size (W×D×H)</th>
                      <th className="py-2 pr-3">Finish</th>
                      <th className="py-2 text-right">Est. INR (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6] dark:divide-[#2A2823]">
                    {result.scene.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 pr-3 font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                          {item.name}
                        </td>
                        <td className="py-2 pr-3 capitalize text-[#5F5B53] dark:text-[#A6A096]">
                          {item.category}
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums text-[#5F5B53] dark:text-[#A6A096]">
                          {item.dimensions.width.toFixed(2)}×{item.dimensions.depth.toFixed(2)}×{item.dimensions.height.toFixed(2)} m
                        </td>
                        <td className="py-2 pr-3">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                            <span
                              className="h-3 w-3 rounded-sm border border-black/15"
                              style={{ backgroundColor: item.color }}
                            />
                            {item.materialOverride?.materialType ?? item.color}
                          </span>
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                          {formatInr(usdToInr(item.priceUsd))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-4 lg:col-span-4">
              {result.budgetNote && (
                <div className="border border-[#C9D2C0] bg-[#EEF2EA] p-4 text-xs text-[#3D4A34] dark:border-[#3F4A36] dark:bg-[#1E231A] dark:text-[#C8D4BC]">
                  <p className="flex items-center gap-1.5 font-medium">
                    <Check className="h-3.5 w-3.5" />
                    Budget note
                  </p>
                  <p className="mt-1 leading-relaxed">{result.budgetNote}</p>
                </div>
              )}
              {result.warnings.length > 0 && (
                <div className="space-y-1.5 border border-[#E2C2A3] bg-[#FDF5EC] p-4 text-xs text-[#7F4418] dark:border-[#5C3D24] dark:bg-[#2A1D13] dark:text-[#E5B386]">
                  <p className="font-medium">Accuracy notes</p>
                  {result.warnings.map((w, idx) => (
                    <p key={idx} className="leading-relaxed">• {w}</p>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
