import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Edit3,
  ExternalLink,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  CEILING_FINISHES,
  FLOOR_MATERIALS,
  LIGHTING_PRESETS,
  WALL_PALETTE,
  getAssetById,
} from '../lib/catalog';
import {
  COPILOT_ROOM_OPTIONS,
  COPILOT_STYLES,
  clearCopilotSession,
  computeCopilotPlanBudget,
  copilotPlanToGenerateInput,
  getAffordableAlternativesForPlanItem,
  listPlaceableCatalogAssets,
  loadCopilotSession,
  saveCopilotSession,
} from '../lib/copilot';
import {
  formatInr,
  getBudgetStatusLabel,
  inrToUsd,
  usdToInr,
} from '../lib/currency';
import {
  PhotoJobRequestError,
  cancelPhotoJob,
  createClientRequestKey,
  pollPhotoJob,
  retryPhotoJob,
  startPhotoGenerateJob,
} from '../lib/photoJobClient';
import {
  applyCommands,
  computeBudgetBreakdownInr,
  formatDimension,
  validateDesignCommand,
} from '../lib/sceneLogic';
import { RoomViewport, type RoomViewportHandle } from '../three/RoomViewport';
import type {
  CeilingFinishId,
  CopilotChatMessage,
  CopilotDesignPlan,
  CopilotSessionState,
  CopilotStage,
  CopilotSuggestion,
  DesignCommand,
  FlooringMaterialId,
  LightingPreset,
  MeasurementUnit,
  PhotoJobSnapshot,
  PhotoJobStage,
  RoomCategory,
  SceneDocument,
  WallFinishId,
  WallSurfaceType,
} from '../types/scene';

interface CopilotViewProps {
  unit: MeasurementUnit;
  darkTheme: boolean;
  onOpenInStudio: (scene: SceneDocument) => void;
  onSaveProject: (scene: SceneDocument, thumbnailDataUrl?: string) => void;
}

const GENERATE_STAGES: { id: PhotoJobStage; label: string }[] = [
  { id: 'constructing_scene', label: 'Constructing 3D room shell & layout' },
  { id: 'refining_geometry', label: 'Placing catalog furniture & openings' },
  { id: 'applying_materials_lighting', label: 'Applying finishes & lighting mood' },
  { id: 'finalising_model', label: 'Validating collisions & final scene' },
];

const QUICK_3D_EDITS = [
  'Change the wall colour to beige',
  'Add a wardrobe beside the bed',
  'Replace the sofa with an L-shaped sofa',
  'Add warm ceiling lights',
  'Make the interior more luxurious',
];

const WALL_SURFACE_OPTIONS: { id: WallSurfaceType; label: string }[] = [
  { id: 'plaster', label: 'Plaster' },
  { id: 'wallpaper', label: 'Wallpaper' },
  { id: 'marble', label: 'Marble' },
  { id: 'stone', label: 'Stone' },
  { id: 'wood', label: 'Wood' },
  { id: 'tiles', label: 'Tiles' },
  { id: 'concrete', label: 'Concrete' },
];

const STAGE_LABELS: Record<CopilotStage, string> = {
  discovery: 'Discovery',
  refining: 'Refining',
  plan_ready: 'Plan ready',
  editing: '3D editing',
};

function makeSignature(plan: CopilotDesignPlan): string {
  const payload = {
    t: plan.title,
    r: plan.roomType,
    s: plan.style,
    d: plan.dimensions,
    m: plan.materials,
    l: plan.lighting.preset,
    f: plan.furniture.map((x) => `${x.assetId}x${x.quantity}:${x.colorHex ?? ''}`),
  };
  return JSON.stringify(payload);
}

export function CopilotView({
  unit,
  darkTheme,
  onOpenInStudio,
  onSaveProject,
}: CopilotViewProps) {
  const [session, setSession] = useState<CopilotSessionState>(() => loadCopilotSession());
  const [mobileTab, setMobileTab] = useState<'chat' | 'plan'>('chat');

  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [modifyingId, setModifyingId] = useState<string | null>(null);
  const [modifyNote, setModifyNote] = useState('');

  const [planBusy, setPlanBusy] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [addAssetOpen, setAddAssetOpen] = useState(false);
  const [addAssetId, setAddAssetId] = useState('');
  const [showPlanBudgetJson, setShowPlanBudgetJson] = useState(false);
  const [planJsonCopied, setPlanJsonCopied] = useState(false);

  // Async real 3D generation state (reusing /api/photo-jobs/generate)
  const [job, setJob] = useState<PhotoJobSnapshot | null>(null);
  const [jobOwnerToken, setJobOwnerToken] = useState<string | null>(null);
  const [genBusy, setGenBusy] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [genConnectionNote, setGenConnectionNote] = useState<string | null>(null);
  const [generatedScene, setGeneratedScene] = useState<SceneDocument | null>(null);
  const [isPartialPreview, setIsPartialPreview] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  // Conversational 3D editing on generated scene
  const [editInput, setEditInput] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [pendingEdit, setPendingEdit] = useState<{
    scene: SceneDocument;
    message: string;
    summaries: string[];
    count: number;
  } | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<RoomViewportHandle | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);
  const lastGenKeyRef = useRef<{ sig: string; key: string } | null>(null);
  const chatInFlightRef = useRef(false);
  const planInFlightRef = useRef(false);
  const editInFlightRef = useRef(false);

  const catalogAssets = useMemo(() => listPlaceableCatalogAssets(), []);
  const activePreviewScene = pendingEdit?.scene ?? generatedScene;

  useEffect(() => {
    saveCopilotSession(session);
  }, [session]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [session.messages.length, chatBusy]);

  useEffect(() => {
    return () => {
      pollAbortRef.current?.abort();
    };
  }, []);

  const suggestionsById = useMemo(() => {
    const map = new Map<string, CopilotSuggestion>();
    for (const s of session.suggestions) {
      map.set(s.id, s);
    }
    return map;
  }, [session.suggestions]);

  const latestAssistantMessage = useMemo(() => {
    for (let i = session.messages.length - 1; i >= 0; i -= 1) {
      if (session.messages[i].role === 'assistant') return session.messages[i];
    }
    return null;
  }, [session.messages]);

  const updatePlan = useCallback((updater: (prev: CopilotDesignPlan) => CopilotDesignPlan) => {
    setSession((prev) => {
      if (!prev.plan) return prev;
      const updated = updater(prev.plan);
      const budget = computeCopilotPlanBudget(
        updated.furniture,
        updated.targetBudgetInr ?? prev.preferences.budgetInr ?? null
      );
      return {
        ...prev,
        plan: {
          ...updated,
          estimatedTotalUsd: budget.estimatedTotalUsd,
          estimatedTotalInr: budget.estimatedTotalInr,
          remainingBudgetInr: budget.remainingBudgetInr,
          budgetStatus: budget.budgetStatus,
          pricingAvailable: budget.pricingAvailable,
          approved: false,
          approvedAt: undefined,
          updatedAt: new Date().toISOString(),
        },
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const sendChatMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || chatInFlightRef.current) return;
      chatInFlightRef.current = true;
      setChatBusy(true);
      setLastFailedMessage(null);
      setChatInput('');

      const userMsg: CopilotChatMessage = {
        id: `cop_u_${Date.now()}`,
        role: 'user',
        content: text,
        timestamp: new Date().toISOString(),
      };

      const historyPayload = session.messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));

      setSession((prev) => ({
        ...prev,
        messages: [...prev.messages, userMsg],
        updatedAt: new Date().toISOString(),
      }));

      try {
        const res = await fetch('/api/copilot/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            history: historyPayload,
            preferences: session.preferences,
            suggestions: session.suggestions,
            currentPlan: session.plan,
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          reply?: string;
          stage?: CopilotStage;
          quickReplies?: string[];
          preferences?: CopilotSessionState['preferences'];
          suggestions?: CopilotSuggestion[];
          planReady?: boolean;
          designPlan?: CopilotDesignPlan | null;
        };

        if (!res.ok) {
          setLastFailedMessage(text);
          setSession((prev) => ({
            ...prev,
            messages: [
              ...prev.messages,
              {
                id: `cop_e_${Date.now()}`,
                role: 'error',
                content: data.error ?? 'Could not reach the AI Interior Design Copilot.',
                timestamp: new Date().toISOString(),
              },
            ],
            updatedAt: new Date().toISOString(),
          }));
          return;
        }

        const newSuggestions = Array.isArray(data.suggestions) ? data.suggestions : [];
        const assistantMsg: CopilotChatMessage = {
          id: `cop_a_${Date.now()}`,
          role: 'assistant',
          content:
            typeof data.reply === 'string' && data.reply.trim()
              ? data.reply.trim()
              : 'Got it. Let me know what you would like to refine next.',
          stage: data.stage,
          quickReplies: Array.isArray(data.quickReplies) ? data.quickReplies : [],
          suggestions: newSuggestions,
          timestamp: new Date().toISOString(),
        };

        setSession((prev) => {
          const mergedSuggestions = [...prev.suggestions];
          for (const ns of newSuggestions) {
            const exists = mergedSuggestions.some((s) => s.id === ns.id);
            if (!exists) mergedSuggestions.push(ns);
          }
          const nextPlan = data.designPlan ? { ...data.designPlan, approved: false } : prev.plan;
          return {
            ...prev,
            stage: data.stage ?? prev.stage,
            preferences: data.preferences ?? prev.preferences,
            suggestions: mergedSuggestions.slice(-24),
            plan: nextPlan,
            messages: [...prev.messages, assistantMsg],
            updatedAt: new Date().toISOString(),
          };
        });

        if (data.designPlan) {
          setPlanError(null);
        }
      } catch {
        setLastFailedMessage(text);
        setSession((prev) => ({
          ...prev,
          messages: [
            ...prev.messages,
            {
              id: `cop_e_${Date.now()}`,
              role: 'error',
              content: 'Network interruption while contacting the AI Interior Design Copilot. Your conversation is saved — please retry.',
              timestamp: new Date().toISOString(),
            },
          ],
          updatedAt: new Date().toISOString(),
        }));
      } finally {
        chatInFlightRef.current = false;
        setChatBusy(false);
      }
    },
    [session.messages, session.preferences, session.suggestions, session.plan]
  );

  const handleSetSuggestionStatus = useCallback(
    (id: string, status: CopilotSuggestion['status'], userNote?: string) => {
      setSession((prev) => ({
        ...prev,
        suggestions: prev.suggestions.map((s) =>
          s.id === id ? { ...s, status, userNote: userNote?.trim() || s.userNote } : s
        ),
        updatedAt: new Date().toISOString(),
      }));
      setModifyingId(null);
      setModifyNote('');
    },
    []
  );

  const handleGeneratePlan = useCallback(
    async (refinementNote?: string) => {
      if (planInFlightRef.current) return;
      planInFlightRef.current = true;
      setPlanBusy(true);
      setPlanError(null);

      try {
        const res = await fetch('/api/copilot/plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            preferences: session.preferences,
            suggestions: session.suggestions,
            history: session.messages
              .filter((m) => m.role === 'user' || m.role === 'assistant')
              .slice(-10)
              .map((m) => ({ role: m.role, content: m.content })),
            refinementNote,
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          designPlan?: CopilotDesignPlan;
        };
        if (!res.ok || !data.designPlan) {
          setPlanError(data.error ?? 'Could not create the design plan. Please try again.');
          return;
        }
        const createdPlan: CopilotDesignPlan = {
          ...data.designPlan,
          approved: false,
          approvedAt: undefined,
        };
        setSession((prev) => ({
          ...prev,
          stage: 'plan_ready',
          plan: createdPlan,
          messages: [
            ...prev.messages,
            {
              id: `cop_plan_${Date.now()}`,
              role: 'assistant',
              content: `I prepared the structured plan "${createdPlan.title}" with ${createdPlan.furniture.length} catalog pieces (Estimated Cost: ${formatInr(createdPlan.estimatedTotalInr)} — Estimated Prices in INR). Review or edit any detail, then approve it to generate your real 3D room.`,
              stage: 'plan_ready',
              timestamp: new Date().toISOString(),
            },
          ],
          updatedAt: new Date().toISOString(),
        }));
        setMobileTab('plan');
      } catch {
        setPlanError('Network error while generating your design plan. Please retry.');
      } finally {
        planInFlightRef.current = false;
        setPlanBusy(false);
      }
    },
    [session.preferences, session.suggestions, session.messages]
  );

  const runPollingLoop = useCallback(async (jobId: string, ownerToken: string) => {
    pollAbortRef.current?.abort();
    const controller = new AbortController();
    pollAbortRef.current = controller;
    setGenConnectionNote(null);

    try {
      const finalJob = await pollPhotoJob({
        jobId,
        ownerToken,
        signal: controller.signal,
        onConnectionIssue: (msg) => setGenConnectionNote(msg),
        onUpdate: (snap) => {
          setJob(snap);
          if (snap.partialResult?.scene && !snap.result?.scene) {
            setGeneratedScene(snap.partialResult.scene);
            setIsPartialPreview(true);
          }
          if (snap.result?.scene) {
            setGeneratedScene(snap.result.scene);
            setIsPartialPreview(false);
          }
        },
      });

      if (finalJob.status === 'completed' && finalJob.result?.scene) {
        setGeneratedScene(finalJob.result.scene);
        setIsPartialPreview(false);
        setPendingEdit(null);
        setSession((prev) => ({
          ...prev,
          stage: 'editing',
          generatedSceneId: finalJob.result!.scene.id,
          messages: [
            ...prev.messages,
            {
              id: `cop_gen_${Date.now()}`,
              role: 'assistant',
              content: `Your editable 3D room "${finalJob.result!.scene.name}" is ready with ${finalJob.result!.scene.items.length} real catalog pieces. Orbit it inline, request natural-language edits below, or open it in the Full 3D Studio.`,
              stage: 'editing',
              timestamp: new Date().toISOString(),
            },
          ],
          updatedAt: new Date().toISOString(),
        }));
      } else if (finalJob.status === 'failed') {
        setGenError(
          finalJob.error?.message ?? '3D room generation failed. Your approved plan is saved — you can retry.'
        );
      } else if (finalJob.status === 'canceled') {
        setGenError('Generation was cancelled. Your approved plan is still saved.');
      }
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      const msg =
        err instanceof PhotoJobRequestError
          ? err.message
          : 'Lost connection while generating the 3D scene. Your approved plan is preserved.';
      setGenError(msg);
    } finally {
      if (!controller.signal.aborted) {
        setGenBusy(false);
        setGenConnectionNote(null);
      }
    }
  }, []);

  const handleApproveAndGenerate = useCallback(async () => {
    if (!session.plan || genBusy) return;
    const approvedPlan: CopilotDesignPlan = {
      ...session.plan,
      approved: true,
      approvedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setSession((prev) => ({ ...prev, plan: approvedPlan, updatedAt: new Date().toISOString() }));
    setGenError(null);
    setGenBusy(true);
    setMobileTab('plan');
    setPendingEdit(null);

    const sig = makeSignature(approvedPlan);
    const clientRequestKey =
      lastGenKeyRef.current?.sig === sig ? lastGenKeyRef.current.key : createClientRequestKey();
    lastGenKeyRef.current = { sig, key: clientRequestKey };

    try {
      const { analysis, requirements } = copilotPlanToGenerateInput(
        approvedPlan,
        session.preferences
      );
      const created = await startPhotoGenerateJob({
        analysis,
        requirements,
        clientRequestKey,
      });
      setJob(created.job);
      setJobOwnerToken(created.ownerToken);
      if (created.job.partialResult?.scene) {
        setGeneratedScene(created.job.partialResult.scene);
        setIsPartialPreview(true);
      }
      void runPollingLoop(created.jobId, created.ownerToken);
    } catch (err: unknown) {
      setGenBusy(false);
      setGenError(
        err instanceof PhotoJobRequestError
          ? err.message
          : 'Unable to start 3D room generation. Your approved plan is saved — please retry.'
      );
    }
  }, [session.plan, session.preferences, genBusy, runPollingLoop]);

  const handleCancelJob = useCallback(async () => {
    pollAbortRef.current?.abort();
    setGenBusy(false);
    setGenConnectionNote(null);
    if (job && jobOwnerToken) {
      try {
        const snap = await cancelPhotoJob(job.jobId, jobOwnerToken);
        setJob(snap);
      } catch {
        // Already ended or unavailable
      }
    }
  }, [job, jobOwnerToken]);

  const handleRetryJob = useCallback(async () => {
    if (!job || !jobOwnerToken || genBusy) {
      void handleApproveAndGenerate();
      return;
    }
    setGenError(null);
    setGenBusy(true);
    try {
      const restarted = await retryPhotoJob(job.jobId, jobOwnerToken);
      setJob(restarted.job);
      void runPollingLoop(restarted.jobId, restarted.ownerToken);
    } catch {
      void handleApproveAndGenerate();
    }
  }, [job, jobOwnerToken, genBusy, handleApproveAndGenerate, runPollingLoop]);

  const handleSend3DEdit = useCallback(
    async (rawText: string) => {
      const prompt = rawText.trim();
      if (!prompt || !generatedScene || editInFlightRef.current) return;
      editInFlightRef.current = true;
      setEditBusy(true);
      setEditError(null);
      setEditInput('');

      try {
        const historyPayload = session.messages
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .slice(-8)
          .map((m) => ({ role: m.role, content: m.content }));

        const res = await fetch('/api/ai-design', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            scene: generatedScene,
            history: historyPayload,
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          message?: string;
          commands?: unknown[];
        };
        if (!res.ok) {
          setEditError(data.error ?? 'Could not prepare that 3D room edit.');
          return;
        }
        const validated: DesignCommand[] = [];
        if (Array.isArray(data.commands)) {
          for (const raw of data.commands) {
            const v = validateDesignCommand(raw);
            if (v) validated.push(v);
          }
        }
        if (validated.length === 0) {
          setEditError(
            data.message ??
              'No valid 3D scene changes were generated for that instruction. Please try phrasing it more specifically.'
          );
          return;
        }
        const applied = applyCommands(generatedScene, validated);
        setPendingEdit({
          scene: applied.scene,
          message: data.message ?? 'Proposed 3D edits ready to review.',
          summaries: applied.summaries,
          count: validated.length,
        });
      } catch {
        setEditError('Network error while preparing your 3D room edit.');
      } finally {
        editInFlightRef.current = false;
        setEditBusy(false);
      }
    },
    [generatedScene, session.messages]
  );

  const handleApplyPendingEdit = useCallback(() => {
    if (!pendingEdit) return;
    setGeneratedScene(pendingEdit.scene);
    setSession((prev) => ({
      ...prev,
      messages: [
        ...prev.messages,
        {
          id: `cop_edit_ok_${Date.now()}`,
          role: 'assistant',
          content: `Applied ${pendingEdit.count} validated edit${pendingEdit.count === 1 ? '' : 's'} to your live 3D room.`,
          commandsApplied: pendingEdit.count,
          commandSummaries: pendingEdit.summaries,
          stage: 'editing',
          timestamp: new Date().toISOString(),
        },
      ],
      updatedAt: new Date().toISOString(),
    }));
    setPendingEdit(null);
  }, [pendingEdit]);

  const handleInlineTransform = useCallback(
    (itemId: string, patch: { x: number; y: number; z: number; rotationY: number; scale: number }) => {
      setGeneratedScene((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  position: { x: patch.x, y: patch.y, z: patch.z },
                  rotationY: patch.rotationY,
                  scale: patch.scale,
                }
              : item
          ),
        };
      });
    },
    []
  );

  const handleResetSession = useCallback(() => {
    pollAbortRef.current?.abort();
    const fresh = clearCopilotSession();
    setSession(fresh);
    setJob(null);
    setJobOwnerToken(null);
    setGenBusy(false);
    setGenError(null);
    setPlanError(null);
    setGeneratedScene(null);
    setPendingEdit(null);
    setConfirmReset(false);
    setLastFailedMessage(null);
    lastGenKeyRef.current = null;
  }, []);

  const prefs = session.preferences;
  const prefChips: { label: string; value: string }[] = [];
  if (prefs.roomType) {
    const lbl = COPILOT_ROOM_OPTIONS.find((r) => r.id === prefs.roomType)?.label ?? prefs.roomType;
    prefChips.push({ label: 'Room', value: lbl });
  }
  if (prefs.width && prefs.length) {
    prefChips.push({
      label: 'Size',
      value: `${formatDimension(prefs.width, unit)} × ${formatDimension(prefs.length, unit)}`,
    });
  }
  if (prefs.style) prefChips.push({ label: 'Style', value: prefs.style });
  if (prefs.budgetInr) prefChips.push({ label: 'Budget', value: formatInr(prefs.budgetInr) });
  else if (prefs.budgetUsd) prefChips.push({ label: 'Budget', value: formatInr(usdToInr(prefs.budgetUsd)) });
  if (prefs.lightingPreference) {
    const l = LIGHTING_PRESETS.find((x) => x.id === prefs.lightingPreference)?.name ?? prefs.lightingPreference;
    prefChips.push({ label: 'Light', value: l });
  }

  const planBudgetCalc = session.plan
    ? computeCopilotPlanBudget(
        session.plan.furniture,
        session.plan.targetBudgetInr ?? prefs.budgetInr ?? null
      )
    : null;
  const liveSceneBudget = activePreviewScene
    ? computeBudgetBreakdownInr(
        activePreviewScene,
        session.plan?.targetBudgetInr ?? prefs.budgetInr ?? undefined,
        false
      )
    : null;

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-[1440px] flex-col px-4 py-6 sm:px-8 lg:py-8">
      {/* Header */}
      <header className="mb-6 flex flex-col gap-4 border-b border-[#E0DAD0] pb-5 dark:border-[#322F29] sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wide text-[#8A7152] dark:text-[#B59C7A]">
            GRUHABUDDY Conversational Studio
          </p>
          <h1 className="mt-1 font-display text-[clamp(2rem,3vw,2.75rem)] font-medium leading-[1.08] tracking-tight text-[#1C1B19] dark:text-[#F2EFE9]">
            AI Interior Design Copilot
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#5F5B53] dark:text-[#A6A096]">
            Chat through your room goals, approve tailored suggestions and an editable catalog plan, then generate and refine a real interactive 3D scene.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-end">
          <span className="border border-[#D8D1C6] bg-[#EFECE6] px-2.5 py-1 text-[11px] font-medium text-[#565A42] dark:border-[#3A362E] dark:bg-[#24221E] dark:text-[#B59C7A]">
            {STAGE_LABELS[session.stage]}
          </span>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-sm border border-[#D8D1C6] bg-white px-3 py-1.5 text-xs font-medium text-[#5F5B53] transition-colors hover:border-[#8A7152] hover:text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#1B1A17] dark:text-[#A6A096] dark:hover:text-[#F2EFE9] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              New session
            </button>
          ) : (
            <div className="flex items-center gap-1.5 border border-[#C69C96] bg-[#FBECEB] px-2.5 py-1 dark:border-[#633A35] dark:bg-[#2C1E1C]">
              <span className="text-[11px] text-[#7D2B24] dark:text-[#E59890]">Reset chat & plan?</span>
              <button
                type="button"
                onClick={handleResetSession}
                className="rounded-sm bg-[#7D2B24] px-2 py-0.5 text-[11px] font-medium text-white cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="text-[11px] text-[#5F5B53] underline dark:text-[#A6A096] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Mobile Tab Switcher */}
      <div className="mb-4 grid grid-cols-2 border border-[#E0DAD0] bg-[#EFECE6] p-1 dark:border-[#322F29] dark:bg-[#1B1A17] lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab('chat')}
          className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
            mobileTab === 'chat'
              ? 'bg-white text-[#1C1B19] dark:bg-[#131311] dark:text-[#F2EFE9]'
              : 'text-[#5F5B53] dark:text-[#A6A096]'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Copilot Chat
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('plan')}
          className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
            mobileTab === 'plan'
              ? 'bg-white text-[#1C1B19] dark:bg-[#131311] dark:text-[#F2EFE9]'
              : 'text-[#5F5B53] dark:text-[#A6A096]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Plan & 3D{session.plan ? ' •' : ''}
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Conversational Designer */}
        <section
          className={`${
            mobileTab === 'chat' ? 'flex' : 'hidden'
          } flex-col border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#1B1A17] lg:col-span-6 lg:flex lg:min-h-[680px]`}
        >
          {/* Live Preference Summary Strip */}
          {prefChips.length > 0 && (
            <div className="flex flex-wrap gap-2 border-b border-[#EFECE6] bg-[#F9F7F3] px-4 py-2.5 dark:border-[#2A2823] dark:bg-[#151412]">
              {prefChips.map((chip) => (
                <div
                  key={chip.label}
                  className="border border-[#E0DAD0] bg-white px-2 py-0.5 text-[11px] dark:border-[#322F29] dark:bg-[#1B1A17]"
                >
                  <span className="text-[#8A7152] dark:text-[#B59C7A]">{chip.label}: </span>
                  <span className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">{chip.value}</span>
                </div>
              ))}
            </div>
          )}

          {/* Message Thread */}
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-5 lg:max-h-[540px]">
            {session.messages.map((msg) => (
              <div key={msg.id} className="space-y-3">
                <div
                  className={`max-w-[92%] rounded-sm border px-3.5 py-2.5 text-[13px] leading-relaxed ${
                    msg.role === 'user'
                      ? 'ml-auto border-[#D8D1C6] bg-[#EFECE6] text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#24221E] dark:text-[#F2EFE9]'
                      : msg.role === 'error'
                        ? 'border-[#E0C8C5] bg-[#FBECEB] text-[#7D2B24] dark:border-[#513230] dark:bg-[#2C1E1C] dark:text-[#E59890]'
                        : 'border-[#E0DAD0] bg-[#FAF9F6] text-[#1C1B19] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#F2EFE9]'
                  }`}
                >
                  <p>{msg.content}</p>
                  {msg.commandSummaries && msg.commandSummaries.length > 0 && (
                    <ul className="mt-2 space-y-0.5 border-t border-[#E0DAD0] pt-2 text-[11px] text-[#565A42] dark:border-[#2A2823] dark:text-[#B59C7A]">
                      {msg.commandSummaries.map((s, idx) => (
                        <li key={`${msg.id}_cmd_${idx}`}>• {s}</li>
                      ))}
                    </ul>
                  )}
                  {msg.role === 'error' && lastFailedMessage && (
                    <button
                      type="button"
                      disabled={chatBusy}
                      onClick={() => void sendChatMessage(lastFailedMessage)}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium underline cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry message
                    </button>
                  )}
                </div>

                {/* Suggestion Cards attached to message */}
                {msg.suggestions && msg.suggestions.length > 0 && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {msg.suggestions.map((rawSug) => {
                      const sug = suggestionsById.get(rawSug.id) ?? rawSug;
                      const isModifying = modifyingId === sug.id;
                      return (
                        <article
                          key={sug.id}
                          className={`rounded-sm border p-3 transition-colors ${
                            sug.status === 'accepted'
                              ? 'border-[#565A42] bg-[#F4F5EE] dark:border-[#7B805F] dark:bg-[#1E2019]'
                              : sug.status === 'rejected'
                                ? 'border-[#E0DAD0] bg-[#F7F5F2] opacity-65 dark:border-[#2E2B26] dark:bg-[#151412]'
                                : sug.status === 'modified'
                                  ? 'border-[#8A7152] bg-[#FBF7F0] dark:border-[#B59C7A] dark:bg-[#221E18]'
                                  : 'border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#151412]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[10px] font-medium uppercase tracking-wider text-[#8A7152] dark:text-[#B59C7A]">
                                {sug.category}
                              </p>
                              <h3 className="mt-0.5 text-xs font-semibold text-[#1C1B19] dark:text-[#F2EFE9]">
                                {sug.title}
                              </h3>
                            </div>
                            {sug.colorHex && (
                              <span
                                className="h-5 w-5 shrink-0 border border-[#D8D1C6] dark:border-[#4A463E]"
                                style={{ backgroundColor: sug.colorHex }}
                                title={sug.colorHex}
                              />
                            )}
                          </div>
                          <p className="mt-1 text-xs text-[#1C1B19] dark:text-[#EAE6DE]">{sug.value}</p>
                          <p className="mt-1 text-[11px] leading-snug text-[#5F5B53] dark:text-[#A6A096]">
                            {sug.rationale}
                          </p>
                          {((typeof sug.estimatedPriceInr === 'number' && sug.estimatedPriceInr > 0) ||
                            (typeof sug.estimatedPriceUsd === 'number' && sug.estimatedPriceUsd > 0)) && (
                            <p className="mt-1.5 font-mono text-[11px] tabular-nums text-[#565A42] dark:text-[#B59C7A]">
                              Est. {formatInr(sug.estimatedPriceInr ?? usdToInr(sug.estimatedPriceUsd ?? 0))}
                            </p>
                          )}
                          {sug.userNote && (
                            <p className="mt-1.5 border-l-2 border-[#8A7152] pl-2 text-[11px] italic text-[#5F5B53] dark:border-[#B59C7A] dark:text-[#A6A096]">
                              Note: {sug.userNote}
                            </p>
                          )}

                          {isModifying ? (
                            <div className="mt-2.5 space-y-2">
                              <input
                                type="text"
                                value={modifyNote}
                                onChange={(e) => setModifyNote(e.target.value)}
                                placeholder="Describe your tweak…"
                                className="w-full rounded-sm border border-[#D8D1C6] bg-white px-2 py-1 text-xs text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
                              />
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSetSuggestionStatus(sug.id, 'modified', modifyNote)}
                                  className="rounded-sm bg-[#8A7152] px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer"
                                >
                                  Save tweak
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModifyingId(null);
                                    setModifyNote('');
                                  }}
                                  className="rounded-sm border border-[#D8D1C6] px-2 py-1 text-[11px] text-[#5F5B53] dark:border-[#3A362E] dark:text-[#A6A096] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSetSuggestionStatus(sug.id, 'accepted')}
                                className={`inline-flex items-center gap-1 rounded-sm border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                                  sug.status === 'accepted'
                                    ? 'border-[#565A42] bg-[#565A42] text-white'
                                    : 'border-[#D8D1C6] text-[#1C1B19] hover:border-[#565A42] dark:border-[#3A362E] dark:text-[#F2EFE9]'
                                }`}
                              >
                                <Check className="h-3 w-3" />
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setModifyingId(sug.id);
                                  setModifyNote(sug.userNote ?? '');
                                }}
                                className="inline-flex items-center gap-1 rounded-sm border border-[#D8D1C6] px-2 py-1 text-[11px] font-medium text-[#5F5B53] hover:border-[#8A7152] hover:text-[#1C1B19] dark:border-[#3A362E] dark:text-[#A6A096] dark:hover:text-[#F2EFE9] cursor-pointer"
                              >
                                <Edit3 className="h-3 w-3" />
                                Modify
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSetSuggestionStatus(sug.id, 'rejected')}
                                className={`inline-flex items-center gap-1 rounded-sm border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                                  sug.status === 'rejected'
                                    ? 'border-[#7D2B24] bg-[#7D2B24] text-white'
                                    : 'border-[#D8D1C6] text-[#5F5B53] hover:border-[#7D2B24] hover:text-[#7D2B24] dark:border-[#3A362E] dark:text-[#A6A096]'
                                }`}
                              >
                                <X className="h-3 w-3" />
                                Reject
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}

            {chatBusy && (
              <div className="inline-flex items-center gap-2 rounded-sm border border-[#E0DAD0] bg-[#FAF9F6] px-3 py-2 text-xs text-[#5F5B53] dark:border-[#322F29] dark:bg-[#131311] dark:text-[#A6A096]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#8A7152]" />
                Thinking through your room design…
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Quick-reply chips */}
          {latestAssistantMessage?.quickReplies && latestAssistantMessage.quickReplies.length > 0 && !chatBusy && (
            <div className="flex flex-wrap gap-1.5 border-t border-[#EFECE6] px-4 py-2.5 dark:border-[#2A2823]">
              {latestAssistantMessage.quickReplies.map((reply) => (
                <button
                  key={reply}
                  type="button"
                  onClick={() => void sendChatMessage(reply)}
                  className="rounded-sm border border-[#D8D1C6] bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-[#1C1B19] transition-colors hover:border-[#565A42] hover:bg-[#EFECE6] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9] dark:hover:border-[#B59C7A] cursor-pointer"
                >
                  {reply}
                </button>
              ))}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendChatMessage(chatInput);
            }}
            className="flex gap-2 border-t border-[#E0DAD0] bg-[#FAF9F6] p-3 dark:border-[#322F29] dark:bg-[#151412]"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              disabled={chatBusy}
              placeholder="Tell me about your room, style, colours, budget, or changes…"
              aria-label="Message AI Interior Design Copilot"
              className="min-w-0 flex-1 rounded-sm border border-[#D8D1C6] bg-white px-3 py-2 text-sm text-[#1C1B19] placeholder:text-[#8E887E] disabled:opacity-60 dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
            />
            <button
              type="submit"
              disabled={chatBusy || !chatInput.trim()}
              aria-label="Send message to Copilot"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-sm bg-[#1C1B19] px-4 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] disabled:opacity-40 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </section>

        {/* RIGHT COLUMN: Structured Design Plan & Real 3D Preview */}
        <section
          className={`${
            mobileTab === 'plan' ? 'flex' : 'hidden'
          } flex-col gap-5 lg:col-span-6 lg:flex`}
        >
          {/* Design Plan Card */}
          <div className="border border-[#E0DAD0] bg-white p-4 sm:p-5 dark:border-[#322F29] dark:bg-[#1B1A17]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE6] pb-3 dark:border-[#2A2823]">
              <div>
                <h2 className="font-display text-2xl font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  Structured Design Plan
                </h2>
                <p className="text-xs text-[#5F5B53] dark:text-[#A6A096]">
                  Edit any material, dimension, or catalog piece before approving 3D generation.
                </p>
              </div>
              <button
                type="button"
                disabled={planBusy}
                onClick={() => void handleGeneratePlan()}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[#1C1B19] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1B19] transition-colors hover:bg-[#EFECE6] disabled:opacity-50 dark:border-[#F2EFE9] dark:bg-[#131311] dark:text-[#F2EFE9] dark:hover:bg-[#24221E] cursor-pointer"
              >
                {planBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {session.plan ? 'Regenerate Plan' : 'Generate Design Plan'}
              </button>
            </div>

            {planError && (
              <div className="mt-3 flex items-start gap-2 rounded-sm border border-[#E0C8C5] bg-[#FBECEB] px-3 py-2 text-xs text-[#7D2B24] dark:border-[#513230] dark:bg-[#2C1E1C] dark:text-[#E59890]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div className="min-w-0 flex-1">{planError}</div>
              </div>
            )}

            {!session.plan ? (
              <div className="mt-4 border border-dashed border-[#D8D1C6] p-6 text-center dark:border-[#3A362E]">
                <p className="text-sm font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                  No structured plan drafted yet
                </p>
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#5F5B53] dark:text-[#A6A096]">
                  Answer a couple of questions in the Copilot chat (room type, style, size, or budget), or click <span className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">Generate Design Plan</span> whenever you are ready to draft a grounded catalog blueprint.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {/* Core Specs */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                    Plan title
                    <input
                      type="text"
                      value={session.plan.title}
                      onChange={(e) => updatePlan((p) => ({ ...p, title: e.target.value }))}
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    />
                  </label>
                  <label className="block text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                    Style direction
                    <select
                      value={session.plan.style}
                      onChange={(e) => updatePlan((p) => ({ ...p, style: e.target.value }))}
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    >
                      {COPILOT_STYLES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                    Room type
                    <select
                      value={session.plan.roomType}
                      onChange={(e) =>
                        updatePlan((p) => ({ ...p, roomType: e.target.value as RoomCategory }))
                      }
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    >
                      {COPILOT_ROOM_OPTIONS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['width', 'length', 'height'] as const).map((dim) => (
                      <label key={dim} className="block text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                        {dim[0].toUpperCase()} (m)
                        <input
                          type="number"
                          step="0.1"
                          min={dim === 'height' ? 2.2 : 2.5}
                          max={dim === 'height' ? 5.5 : 14}
                          value={session.plan!.dimensions[dim]}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (!Number.isFinite(val) || val <= 0) return;
                            updatePlan((p) => ({
                              ...p,
                              dimensions: { ...p.dimensions, [dim]: val },
                            }));
                          }}
                          className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF9F6] px-2 py-1.5 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Palette */}
                {session.plan.colorPalette.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                      Colour palette
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {session.plan.colorPalette.map((sw, idx) => (
                        <div
                          key={`${sw.hex}_${idx}`}
                          className="flex items-center gap-2 border border-[#EFECE6] bg-[#FAF9F6] p-1.5 dark:border-[#2A2823] dark:bg-[#131311]"
                        >
                          <span
                            className="h-6 w-6 shrink-0 border border-[#D8D1C6] dark:border-[#4A463E]"
                            style={{ backgroundColor: sw.hex }}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-[11px] font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                              {sw.name}
                            </p>
                            <p className="truncate text-[10px] text-[#8A7152] dark:text-[#B59C7A]">
                              {sw.role}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Materials & Lighting */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="block text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                    Wall finish
                    <select
                      value={session.plan.materials.wallFinishId}
                      onChange={(e) => {
                        const wf = WALL_PALETTE.find((w) => w.id === e.target.value);
                        updatePlan((p) => ({
                          ...p,
                          materials: {
                            ...p.materials,
                            wallFinishId: e.target.value as WallFinishId,
                            wallColor: wf?.color ?? p.materials.wallColor,
                          },
                        }));
                      }}
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF9F6] px-2 py-1.5 text-xs text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    >
                      {WALL_PALETTE.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                    Wall surface
                    <select
                      value={session.plan.materials.wallSurfaceType}
                      onChange={(e) =>
                        updatePlan((p) => ({
                          ...p,
                          materials: {
                            ...p.materials,
                            wallSurfaceType: e.target.value as WallSurfaceType,
                          },
                        }))
                      }
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF9F6] px-2 py-1.5 text-xs text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    >
                      {WALL_SURFACE_OPTIONS.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                    Flooring
                    <select
                      value={session.plan.materials.floorMaterialId}
                      onChange={(e) =>
                        updatePlan((p) => ({
                          ...p,
                          materials: {
                            ...p.materials,
                            floorMaterialId: e.target.value as FlooringMaterialId,
                          },
                        }))
                      }
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF9F6] px-2 py-1.5 text-xs text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    >
                      {FLOOR_MATERIALS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                    Ceiling finish
                    <select
                      value={session.plan.materials.ceilingFinishId}
                      onChange={(e) => {
                        const cf = CEILING_FINISHES.find((c) => c.id === e.target.value);
                        updatePlan((p) => ({
                          ...p,
                          materials: {
                            ...p.materials,
                            ceilingFinishId: e.target.value as CeilingFinishId,
                            ceilingColor: cf?.color ?? p.materials.ceilingColor,
                          },
                        }));
                      }}
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF9F6] px-2 py-1.5 text-xs text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    >
                      {CEILING_FINISHES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096] sm:col-span-2">
                    Lighting mood
                    <select
                      value={session.plan.lighting.preset}
                      onChange={(e) =>
                        updatePlan((p) => ({
                          ...p,
                          lighting: { ...p.lighting, preset: e.target.value as LightingPreset },
                        }))
                      }
                      className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF9F6] px-2 py-1.5 text-xs text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
                    >
                      {LIGHTING_PRESETS.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Catalog Furniture Schedule */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                      Catalog furniture & lighting ({session.plan.furniture.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => setAddAssetOpen((o) => !o)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      Add piece
                    </button>
                  </div>

                  {addAssetOpen && (
                    <div className="mb-2 flex gap-2 border border-[#E0DAD0] bg-[#FAF9F6] p-2 dark:border-[#322F29] dark:bg-[#131311]">
                      <select
                        value={addAssetId}
                        onChange={(e) => setAddAssetId(e.target.value)}
                        className="min-w-0 flex-1 rounded-sm border border-[#D8D1C6] bg-white px-2 py-1 text-xs text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#1B1A17] dark:text-[#F2EFE9]"
                      >
                        <option value="">Select catalog asset…</option>
                        {catalogAssets.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} (Est. {formatInr(usdToInr(a.priceUsd))})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!addAssetId}
                        onClick={() => {
                          const asset = getAssetById(addAssetId);
                          if (!asset) return;
                          updatePlan((p) => ({
                            ...p,
                            furniture: [
                              ...p.furniture,
                              {
                                id: `pf_${Date.now()}`,
                                assetId: asset.id,
                                name: asset.name,
                                category: asset.category,
                                placementNote: 'Thoughtful open spot matching room flow',
                                colorHex: asset.variants[0]?.color,
                                estimatedPriceUsd: asset.priceUsd,
                                estimatedPriceInr: usdToInr(asset.priceUsd),
                                quantity: 1,
                              },
                            ],
                          }));
                          setAddAssetId('');
                          setAddAssetOpen(false);
                        }}
                        className="rounded-sm bg-[#1C1B19] px-2.5 py-1 text-xs font-medium text-white disabled:opacity-40 dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  )}

                  {/* Itemised Breakdown Table with Quantity Steppers */}
                  <div className="max-h-64 overflow-y-auto border border-[#E0DAD0] bg-[#FAF9F6] dark:border-[#322F29] dark:bg-[#131311]">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-[#E0DAD0] text-[10px] uppercase tracking-wider text-[#5F5B53] dark:border-[#2A2823] dark:text-[#A6A096]">
                          <th className="px-2.5 py-1.5 font-medium">Item</th>
                          <th className="px-1.5 py-1.5 text-center font-medium">Qty</th>
                          <th className="px-1.5 py-1.5 text-right font-medium">Unit ₹</th>
                          <th className="px-2 py-1.5 text-right font-medium">Total ₹</th>
                          <th className="px-1.5 py-1.5" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE6] dark:divide-[#2A2823]">
                        {session.plan.furniture.map((item) => {
                          const unitInr =
                            item.estimatedPriceInr > 0
                              ? item.estimatedPriceInr
                              : usdToInr(item.estimatedPriceUsd);
                          const qty = Math.max(1, Math.round(item.quantity || 1));
                          return (
                            <tr key={item.id}>
                              <td className="px-2.5 py-2 align-top">
                                <p className="font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                                  {item.name}
                                </p>
                                <p className="text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                                  {item.placementNote}
                                </p>
                              </td>
                              <td className="px-1.5 py-2 text-center align-top">
                                <div className="inline-flex items-center gap-1 border border-[#D8D1C6] bg-white px-1 py-0.5 dark:border-[#3A362E] dark:bg-[#1B1A17]">
                                  <button
                                    type="button"
                                    aria-label={`Decrease quantity of ${item.name}`}
                                    onClick={() =>
                                      updatePlan((p) => ({
                                        ...p,
                                        furniture: p.furniture.map((x) =>
                                          x.id === item.id
                                            ? { ...x, quantity: Math.max(1, (x.quantity || 1) - 1) }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="px-1 text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] cursor-pointer"
                                  >
                                    −
                                  </button>
                                  <span className="min-w-[14px] font-mono tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Increase quantity of ${item.name}`}
                                    onClick={() =>
                                      updatePlan((p) => ({
                                        ...p,
                                        furniture: p.furniture.map((x) =>
                                          x.id === item.id
                                            ? { ...x, quantity: Math.min(8, (x.quantity || 1) + 1) }
                                            : x
                                        ),
                                      }))
                                    }
                                    className="px-1 text-[#5F5B53] hover:text-[#1C1B19] dark:text-[#A6A096] cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>
                              </td>
                              <td className="px-1.5 py-2 text-right align-top font-mono tabular-nums text-[#5F5B53] dark:text-[#A6A096]">
                                {formatInr(unitInr)}
                              </td>
                              <td className="px-2 py-2 text-right align-top font-mono font-medium tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                                {formatInr(unitInr * qty)}
                              </td>
                              <td className="px-1.5 py-2 align-top">
                                <button
                                  type="button"
                                  aria-label={`Remove ${item.name}`}
                                  onClick={() =>
                                    updatePlan((p) => ({
                                      ...p,
                                      furniture: p.furniture.filter((x) => x.id !== item.id),
                                    }))
                                  }
                                  className="text-[#8E887E] hover:text-[#7D2B24] cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Max Budget Input & Complete INR Summary */}
                {planBudgetCalc && (
                  <div className="space-y-3 border-t border-[#E0DAD0] pt-3 dark:border-[#322F29]">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <label className="block min-w-[180px] flex-1 text-[11px] font-medium text-[#5F5B53] dark:text-[#A6A096]">
                        Maximum budget (₹ INR)
                        <input
                          type="number"
                          min="1000"
                          step="5000"
                          value={session.plan.targetBudgetInr ?? ''}
                          placeholder="e.g. 150000"
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            const val = raw ? Number(raw) : undefined;
                            const cleanInr =
                              val !== undefined && Number.isFinite(val) && val > 0
                                ? Math.round(val)
                                : undefined;
                            updatePlan((p) => ({
                              ...p,
                              targetBudgetInr: cleanInr,
                              targetBudgetUsd: cleanInr ? inrToUsd(cleanInr) : undefined,
                            }));
                          }}
                          className="mt-1 w-full rounded-sm border border-[#D8D1C6] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
                        />
                      </label>
                      <span
                        className={`rounded-sm border px-2.5 py-1 text-[11px] font-medium ${
                          planBudgetCalc.budgetStatus === 'budget_exceeded'
                            ? 'border-[#D9A7A2] bg-[#FBECEB] text-[#9A3A31] dark:border-[#633A35] dark:bg-[#2C1E1C] dark:text-[#E59890]'
                            : planBudgetCalc.budgetStatus === 'within_budget'
                              ? 'border-[#B9C2A3] bg-[#F3F5EC] text-[#495136] dark:border-[#4C543A] dark:bg-[#1E2118] dark:text-[#C1CA9F]'
                              : 'border-[#D8D1C6] bg-[#EFECE6] text-[#5F5B53] dark:border-[#3A362E] dark:bg-[#24221E] dark:text-[#A6A096]'
                        }`}
                      >
                        {getBudgetStatusLabel(planBudgetCalc.budgetStatus)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 border border-[#EFECE6] bg-[#FAF9F6] p-3 text-xs sm:grid-cols-3 dark:border-[#2A2823] dark:bg-[#131311]">
                      <div>
                        <p className="text-[10px] text-[#5F5B53] dark:text-[#A6A096]">Max budget</p>
                        <p className="font-mono font-medium tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                          {session.plan.targetBudgetInr
                            ? formatInr(session.plan.targetBudgetInr)
                            : 'Not set'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                          Total estimated cost
                        </p>
                        <p className="font-mono font-semibold tabular-nums text-[#1C1B19] dark:text-[#F2EFE9]">
                          {formatInr(planBudgetCalc.estimatedTotalInr)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                          {planBudgetCalc.budgetStatus === 'budget_exceeded'
                            ? 'Exceeded by'
                            : 'Remaining budget'}
                        </p>
                        <p
                          className={`font-mono font-medium tabular-nums ${
                            planBudgetCalc.budgetStatus === 'budget_exceeded'
                              ? 'text-[#9A3A31] dark:text-[#E59890]'
                              : 'text-[#565A42] dark:text-[#A9B182]'
                          }`}
                        >
                          {planBudgetCalc.remainingBudgetInr !== undefined
                            ? formatInr(Math.abs(planBudgetCalc.remainingBudgetInr))
                            : '—'}
                        </p>
                      </div>
                    </div>

                    {/* Budget Exceeded Warning + Affordable Alternatives */}
                    {planBudgetCalc.budgetStatus === 'budget_exceeded' && (
                      <div className="space-y-2 rounded-sm border border-[#D9A7A2] bg-[#FBECEB] p-3 text-xs text-[#7D2B24] dark:border-[#633A35] dark:bg-[#2C1E1C] dark:text-[#E59890]">
                        <p className="font-medium">
                          Estimated cost exceeds your maximum budget by{' '}
                          <span className="font-mono tabular-nums">
                            {formatInr(Math.abs(planBudgetCalc.remainingBudgetInr ?? 0))}
                          </span>
                          . Consider swapping for these affordable catalog alternatives:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {session.plan.furniture.flatMap((item) =>
                            getAffordableAlternativesForPlanItem(item)
                              .slice(0, 1)
                              .map((alt) => (
                                <button
                                  key={`${item.id}_${alt.assetId}`}
                                  type="button"
                                  onClick={() =>
                                    updatePlan((p) => ({
                                      ...p,
                                      furniture: p.furniture.map((x) =>
                                        x.id === item.id
                                          ? {
                                              ...x,
                                              assetId: alt.assetId,
                                              name: alt.name,
                                              estimatedPriceUsd: alt.priceUsd,
                                              estimatedPriceInr: alt.priceInr,
                                            }
                                          : x
                                      ),
                                    }))
                                  }
                                  className="rounded-sm border border-[#C69C96] bg-white px-2 py-1 text-[10px] font-medium text-[#1C1B19] hover:border-[#7D2B24] dark:border-[#633A35] dark:bg-[#1B1A17] dark:text-[#F2EFE9] cursor-pointer"
                                >
                                  Swap {item.name} → {alt.name} (Save {formatInr(alt.savingsInr)})
                                </button>
                              ))
                          )}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#5F5B53] dark:text-[#A6A096]">
                      <span>All figures are <strong>Estimated Prices</strong> in INR (₹)—not verified market quotes.</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowPlanBudgetJson((v) => !v)}
                          className="font-medium text-[#8A7152] hover:underline dark:text-[#B59C7A] cursor-pointer"
                        >
                          {showPlanBudgetJson ? 'Hide JSON' : 'View Budget JSON'}
                        </button>
                        {showPlanBudgetJson && (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(
                                JSON.stringify(planBudgetCalc.budgetJson, null, 2)
                              );
                              setPlanJsonCopied(true);
                              window.setTimeout(() => setPlanJsonCopied(false), 1800);
                            }}
                            className="font-medium text-[#565A42] hover:underline dark:text-[#B59C7A] cursor-pointer"
                          >
                            {planJsonCopied ? 'Copied' : 'Copy JSON'}
                          </button>
                        )}
                      </div>
                    </div>

                    {showPlanBudgetJson && (
                      <pre className="max-h-44 overflow-auto border border-[#E0DAD0] bg-[#F6F4F0] p-2.5 font-mono text-[10px] text-[#1C1B19] dark:border-[#322F29] dark:bg-[#0F0F0E] dark:text-[#EAE6DE]">
                        {JSON.stringify(planBudgetCalc.budgetJson, null, 2)}
                      </pre>
                    )}
                  </div>
                )}

                {/* Approval Gate */}
                <div className="flex justify-end border-t border-[#E0DAD0] pt-3 dark:border-[#322F29]">
                  <button
                    type="button"
                    disabled={genBusy || session.plan.furniture.length === 0}
                    onClick={() => void handleApproveAndGenerate()}
                    className="inline-flex items-center gap-2 rounded-sm bg-[#1C1B19] px-5 py-2.5 text-xs font-medium text-[#F6F4F0] transition-colors hover:bg-[#565A42] disabled:opacity-45 dark:bg-[#F2EFE9] dark:text-[#131311] dark:hover:bg-[#B59C7A] cursor-pointer"
                  >
                    {genBusy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Generating 3D…
                      </>
                    ) : (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        {session.plan.approved ? 'Regenerate 3D Room' : 'Approve Plan & Generate 3D'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Async Real 3D Progress Panel */}
          {(genBusy || genError || (job && job.status !== 'completed')) && (
            <div className="border border-[#E0DAD0] bg-white p-4 dark:border-[#322F29] dark:bg-[#1B1A17]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#1C1B19] dark:text-[#F2EFE9]">
                  {genBusy ? 'Building your real 3D scene…' : '3D Generation Status'}
                </p>
                {genBusy && (
                  <button
                    type="button"
                    onClick={() => void handleCancelJob()}
                    className="text-[11px] font-medium text-[#7D2B24] hover:underline dark:text-[#E59890] cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
              </div>

              {genConnectionNote && (
                <p className="mt-1.5 text-[11px] text-[#8A7152] dark:text-[#B59C7A]">
                  {genConnectionNote}
                </p>
              )}

              {job && (
                <ul className="mt-3 space-y-1.5">
                  {GENERATE_STAGES.map((st) => {
                    const done = job.completedStages.includes(st.id) || job.status === 'completed';
                    const active = job.status === 'running' && job.stage === st.id;
                    return (
                      <li
                        key={st.id}
                        className={`flex items-center gap-2 text-xs ${
                          done
                            ? 'text-[#565A42] dark:text-[#A9B182]'
                            : active
                              ? 'font-medium text-[#1C1B19] dark:text-[#F2EFE9]'
                              : 'text-[#8E887E]'
                        }`}
                      >
                        {done ? (
                          <Check className="h-3.5 w-3.5 shrink-0" />
                        ) : active ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#8A7152]" />
                        ) : (
                          <span className="h-2 w-2 shrink-0 rounded-full border border-current mx-[3px]" />
                        )}
                        <span>{st.label}</span>
                      </li>
                    );
                  })}
                </ul>
              )}

              {genError && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[#E0C8C5] bg-[#FBECEB] px-3 py-2 text-xs text-[#7D2B24] dark:border-[#513230] dark:bg-[#2C1E1C] dark:text-[#E59890]">
                  <span>{genError}</span>
                  <button
                    type="button"
                    onClick={() => void handleRetryJob()}
                    className="inline-flex items-center gap-1 font-medium underline cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Live Interactive 3D Preview + Conversational 3D Editing */}
          {activePreviewScene && (
            <div className="border border-[#E0DAD0] bg-white dark:border-[#322F29] dark:bg-[#1B1A17]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] px-4 py-2.5 dark:border-[#2A2823]">
                <div>
                  <span className="text-xs font-medium text-[#1C1B19] dark:text-[#F2EFE9]">
                    {pendingEdit
                      ? `Previewing edit (${pendingEdit.count} proposed changes)`
                      : isPartialPreview
                        ? 'Live 3D room shell preview (placing assets…)'
                        : `Interactive 3D Room · ${activePreviewScene.items.length} pieces`}
                  </span>
                  {liveSceneBudget && (
                    <span className="ml-2 font-mono text-[11px] tabular-nums text-[#8A7152] dark:text-[#B59C7A]">
                      Est. {formatInr(liveSceneBudget.totalInr)}
                      {liveSceneBudget.targetBudgetInr
                        ? ` (${getBudgetStatusLabel(liveSceneBudget.budgetStatus)})`
                        : ''}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const thumb = viewportRef.current?.renderSnapshot('draft') ?? undefined;
                      onSaveProject(generatedScene ?? activePreviewScene, thumb);
                    }}
                    className="inline-flex items-center gap-1 rounded-sm border border-[#D8D1C6] px-2.5 py-1 text-[11px] font-medium text-[#1C1B19] hover:bg-[#EFECE6] dark:border-[#3A362E] dark:text-[#F2EFE9] cursor-pointer"
                  >
                    <Save className="h-3 w-3" />
                    Save Project
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInStudio(generatedScene ?? activePreviewScene)}
                    className="inline-flex items-center gap-1 rounded-sm bg-[#1C1B19] px-3 py-1 text-[11px] font-medium text-[#F6F4F0] hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Open in Full 3D Studio
                  </button>
                </div>
              </div>

              <div className="relative h-[340px] w-full bg-[#EAE6DE] dark:bg-[#131311]">
                <RoomViewport
                  ref={viewportRef}
                  sceneDoc={activePreviewScene}
                  selectedItemId={selectedItemId}
                  transformMode="translate"
                  viewMode="perspective"
                  showGrid={false}
                  snapToGrid={true}
                  darkTheme={darkTheme}
                  onSelectItem={setSelectedItemId}
                  onUpdateItemTransform={handleInlineTransform}
                />

                {pendingEdit && (
                  <div className="absolute left-3 right-3 top-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[#8A7152] bg-[#F6F4F0]/95 p-2.5 shadow-md dark:border-[#B59C7A] dark:bg-[#1B1A17]/95">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#8A7152] dark:text-[#B59C7A]">
                        Proposed 3D edit · {pendingEdit.count} commands
                      </p>
                      <p className="truncate text-xs text-[#1C1B19] dark:text-[#F2EFE9]">
                        {pendingEdit.message}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleApplyPendingEdit}
                        className="inline-flex items-center gap-1 rounded-sm bg-[#1C1B19] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#565A42] dark:bg-[#F2EFE9] dark:text-[#131311] cursor-pointer"
                      >
                        <Check className="h-3 w-3" />
                        Apply
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingEdit(null)}
                        className="rounded-sm border border-[#D8D1C6] px-2.5 py-1 text-[11px] text-[#5F5B53] dark:border-[#3A362E] dark:text-[#A6A096] cursor-pointer"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Conversational 3D Editing Bar */}
              <div className="space-y-2 border-t border-[#EFECE6] bg-[#FAF9F6] p-3 dark:border-[#2A2823] dark:bg-[#151412]">
                <div className="flex flex-wrap gap-1">
                  {QUICK_3D_EDITS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={editBusy || genBusy}
                      onClick={() => void handleSend3DEdit(prompt)}
                      className="rounded-sm border border-[#E0DAD0] bg-white px-2 py-1 text-[10px] text-[#5F5B53] transition-colors hover:border-[#8A7152] hover:text-[#1C1B19] disabled:opacity-45 dark:border-[#322F29] dark:bg-[#131311] dark:text-[#A6A096] dark:hover:text-[#F2EFE9] cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
                {editError && (
                  <p className="text-[11px] text-[#7D2B24] dark:text-[#E59890]">{editError}</p>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSend3DEdit(editInput);
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={editInput}
                    onChange={(e) => setEditInput(e.target.value)}
                    disabled={editBusy || genBusy}
                    placeholder="Ask Copilot to edit this 3D room…"
                    aria-label="Edit 3D room with natural language"
                    className="min-w-0 flex-1 rounded-sm border border-[#D8D1C6] bg-white px-2.5 py-1.5 text-xs text-[#1C1B19] dark:border-[#3A362E] dark:bg-[#131311] dark:text-[#F2EFE9]"
                  />
                  <button
                    type="submit"
                    disabled={editBusy || genBusy || !editInput.trim()}
                    className="inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-sm bg-[#565A42] px-3 text-[11px] font-medium text-white disabled:opacity-40 cursor-pointer"
                  >
                    {editBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                    Edit 3D
                  </button>
                </form>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
