import {
  ASSET_CATALOG,
  CEILING_FINISHES,
  FLOOR_MATERIALS,
  LIGHTING_PRESETS,
  WALL_PALETTE,
  getAssetById,
} from './catalog';
import {
  buildBudgetSummaryJson,
  inrToUsd,
  usdToInr,
  type BudgetSummaryJson,
} from './currency';
import { clamp, isValidHexColor } from './sceneLogic';
import type {
  AssetCategory,
  CeilingFinishId,
  CopilotChatMessage,
  CopilotDesignPlan,
  CopilotPlanFurnitureItem,
  CopilotPreferences,
  CopilotSessionState,
  CopilotStage,
  CopilotSuggestion,
  CopilotSuggestionCategory,
  FlooringMaterialId,
  LightingPreset,
  PhotoDesignRequirements,
  PhotoRoomAnalysis,
  RoomCategory,
  WallFinishId,
  WallSurfaceType,
} from '../types/scene';

const COPILOT_STORAGE_KEY = 'gruhabuddy_copilot_session_v1';

const VALID_ROOM_TYPES = new Set<RoomCategory>([
  'living',
  'bedroom',
  'kitchen',
  'dining',
  'bathroom',
  'office',
  'study',
  'studio',
]);
const VALID_SUGGESTION_CATEGORIES = new Set<CopilotSuggestionCategory>([
  'style',
  'wall',
  'flooring',
  'ceiling',
  'furniture',
  'lighting',
  'decor',
  'material',
]);
const VALID_WALL_IDS = new Set<WallFinishId>(WALL_PALETTE.map((w) => w.id));
const VALID_WALL_SURFACES = new Set<WallSurfaceType>([
  'plaster',
  'wallpaper',
  'marble',
  'stone',
  'wood',
  'tiles',
  'concrete',
]);
const VALID_FLOOR_IDS = new Set<FlooringMaterialId>(FLOOR_MATERIALS.map((f) => f.id));
const VALID_CEILING_IDS = new Set<CeilingFinishId>(CEILING_FINISHES.map((c) => c.id));
const VALID_LIGHTING_IDS = new Set<LightingPreset>(LIGHTING_PRESETS.map((l) => l.id));
const VALID_STAGES = new Set<CopilotStage>(['discovery', 'refining', 'plan_ready', 'editing']);

export const COPILOT_STYLES = [
  'Modern Luxury',
  'Minimalist',
  'Contemporary',
  'Scandinavian',
  'Japandi',
  'Modern Classic',
  'Industrial',
  'Traditional Indian',
];

export const COPILOT_ROOM_OPTIONS: { id: RoomCategory; label: string }[] = [
  { id: 'living', label: 'Living Room' },
  { id: 'bedroom', label: 'Bedroom' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'dining', label: 'Dining Room' },
  { id: 'office', label: 'Home Office' },
  { id: 'study', label: 'Study' },
  { id: 'bathroom', label: 'Bathroom' },
  { id: 'studio', label: 'Studio' },
];

export function createInitialCopilotSession(): CopilotSessionState {
  const welcome: CopilotChatMessage = {
    id: `cop_welcome_${Date.now()}`,
    role: 'assistant',
    content:
      "Welcome to GRUHABUDDY Copilot. I'll help you plan, refine, and generate a real editable 3D room step by step. Let's start simple: which room would you like to design today?",
    stage: 'discovery',
    quickReplies: ['Living Room', 'Bedroom', 'Kitchen', 'Home Office'],
    timestamp: new Date().toISOString(),
  };
  return {
    messages: [welcome],
    stage: 'discovery',
    preferences: {
      preferredColors: [],
      furniturePreferences: [],
      materialPreferences: [],
    },
    suggestions: [],
    plan: null,
    updatedAt: new Date().toISOString(),
  };
}

export function loadCopilotSession(): CopilotSessionState {
  try {
    const raw = window.localStorage.getItem(COPILOT_STORAGE_KEY);
    if (!raw) return createInitialCopilotSession();
    const parsed = JSON.parse(raw) as Partial<CopilotSessionState>;
    if (!Array.isArray(parsed.messages) || parsed.messages.length === 0) {
      return createInitialCopilotSession();
    }
    return {
      messages: parsed.messages.slice(-60),
      stage: VALID_STAGES.has(parsed.stage as CopilotStage) ? (parsed.stage as CopilotStage) : 'discovery',
      preferences: {
        preferredColors: Array.isArray(parsed.preferences?.preferredColors)
          ? parsed.preferences!.preferredColors
          : [],
        furniturePreferences: Array.isArray(parsed.preferences?.furniturePreferences)
          ? parsed.preferences!.furniturePreferences
          : [],
        materialPreferences: Array.isArray(parsed.preferences?.materialPreferences)
          ? parsed.preferences!.materialPreferences
          : [],
        ...(parsed.preferences ?? {}),
      },
      suggestions: Array.isArray(parsed.suggestions)
        ? parsed.suggestions.map((s) => ({
            ...s,
            estimatedPriceInr:
              typeof s.estimatedPriceInr === 'number' && Number.isFinite(s.estimatedPriceInr)
                ? s.estimatedPriceInr
                : typeof s.estimatedPriceUsd === 'number' && s.estimatedPriceUsd > 0
                  ? usdToInr(s.estimatedPriceUsd)
                  : undefined,
          }))
        : [],
      plan: (() => {
        if (!parsed.plan || typeof parsed.plan !== 'object') return null;
        const rawPlan = parsed.plan as CopilotDesignPlan;
        const furniture = Array.isArray(rawPlan.furniture)
          ? rawPlan.furniture.map((f) => ({
              ...f,
              estimatedPriceInr:
                typeof f.estimatedPriceInr === 'number' && Number.isFinite(f.estimatedPriceInr)
                  ? f.estimatedPriceInr
                  : usdToInr(f.estimatedPriceUsd || 0),
            }))
          : [];
        const targetBudgetInr =
          typeof rawPlan.targetBudgetInr === 'number' && rawPlan.targetBudgetInr > 0
            ? rawPlan.targetBudgetInr
            : typeof rawPlan.targetBudgetUsd === 'number' && rawPlan.targetBudgetUsd > 0
              ? usdToInr(rawPlan.targetBudgetUsd)
              : undefined;
        const budget = computeCopilotPlanBudget(furniture, targetBudgetInr);
        return {
          ...rawPlan,
          furniture,
          targetBudgetInr,
          estimatedTotalInr: budget.estimatedTotalInr,
          remainingBudgetInr: budget.remainingBudgetInr,
          budgetStatus: budget.budgetStatus,
          pricingAvailable: budget.pricingAvailable,
        };
      })(),
      generatedSceneId: typeof parsed.generatedSceneId === 'string' ? parsed.generatedSceneId : undefined,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createInitialCopilotSession();
  }
}

export function saveCopilotSession(state: CopilotSessionState): void {
  try {
    window.localStorage.setItem(
      COPILOT_STORAGE_KEY,
      JSON.stringify({
        ...state,
        messages: state.messages.slice(-60),
        updatedAt: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

export function clearCopilotSession(): CopilotSessionState {
  try {
    window.localStorage.removeItem(COPILOT_STORAGE_KEY);
  } catch {
    // Ignore
  }
  return createInitialCopilotSession();
}

export function computeCopilotPlanBudget(
  furniture: CopilotPlanFurnitureItem[],
  targetBudgetInr?: number | null
): {
  estimatedTotalUsd: number;
  estimatedTotalInr: number;
  remainingBudgetInr?: number;
  budgetStatus: 'within_budget' | 'budget_exceeded' | 'no_budget_set';
  pricingAvailable: boolean;
  budgetJson: BudgetSummaryJson;
} {
  let totalUsd = 0;
  let count = 0;
  const jsonItems: { item: string; quantity: number; price_inr: number }[] = [];

  for (const item of furniture) {
    const qty = Math.max(1, Math.round(item.quantity || 1));
    const unitInr =
      Number.isFinite(item.estimatedPriceInr) && item.estimatedPriceInr > 0
        ? Math.round(item.estimatedPriceInr)
        : usdToInr(item.estimatedPriceUsd || 0);
    if (unitInr > 0) {
      count += 1;
    }
    totalUsd += (item.estimatedPriceUsd || 0) * qty;
    jsonItems.push({ item: item.name, quantity: qty, price_inr: unitInr });
  }

  const budgetJson = buildBudgetSummaryJson(jsonItems, targetBudgetInr ?? null);
  return {
    estimatedTotalUsd: Math.round(totalUsd),
    estimatedTotalInr: budgetJson.total_cost_inr,
    remainingBudgetInr:
      budgetJson.remaining_budget_inr === null ? undefined : budgetJson.remaining_budget_inr,
    budgetStatus: budgetJson.budget_status,
    pricingAvailable: count > 0,
    budgetJson,
  };
}

export function getAffordableAlternativesForPlanItem(item: CopilotPlanFurnitureItem) {
  const unitInr =
    item.estimatedPriceInr > 0 ? item.estimatedPriceInr : usdToInr(item.estimatedPriceUsd);
  return ASSET_CATALOG.filter(
    (a) =>
      Boolean(a.modelId) &&
      a.category === item.category &&
      a.id !== item.assetId &&
      usdToInr(a.priceUsd) < unitInr
  )
    .map((a) => ({
      assetId: a.id,
      name: a.name,
      priceUsd: a.priceUsd,
      priceInr: usdToInr(a.priceUsd),
      savingsInr: unitInr - usdToInr(a.priceUsd),
    }))
    .sort((a, b) => b.savingsInr - a.savingsInr)
    .slice(0, 2);
}

export function mergeCopilotPreferences(
  base: CopilotPreferences,
  patch: unknown
): CopilotPreferences {
  if (!patch || typeof patch !== 'object') return base;
  const p = patch as Record<string, unknown>;
  const next: CopilotPreferences = {
    ...base,
    preferredColors: [...base.preferredColors],
    furniturePreferences: [...base.furniturePreferences],
    materialPreferences: [...base.materialPreferences],
  };

  if (typeof p.roomType === 'string' && VALID_ROOM_TYPES.has(p.roomType as RoomCategory)) {
    next.roomType = p.roomType as RoomCategory;
  }
  if (typeof p.width === 'number' && Number.isFinite(p.width) && p.width >= 2.5 && p.width <= 14) {
    next.width = Number(clamp(p.width, 3.0, 14.0).toFixed(2));
  }
  if (typeof p.length === 'number' && Number.isFinite(p.length) && p.length >= 2.5 && p.length <= 14) {
    next.length = Number(clamp(p.length, 3.0, 14.0).toFixed(2));
  }
  if (typeof p.height === 'number' && Number.isFinite(p.height) && p.height >= 2.2 && p.height <= 4.8) {
    next.height = Number(clamp(p.height, 2.4, 4.8).toFixed(2));
  }
  if (typeof p.style === 'string' && p.style.trim()) {
    next.style = p.style.trim().slice(0, 48);
  }
  if (typeof p.budgetInr === 'number' && Number.isFinite(p.budgetInr) && p.budgetInr > 0) {
    next.budgetInr = Math.min(50_000_000, Math.round(p.budgetInr));
    next.budgetUsd = inrToUsd(next.budgetInr);
  } else if (typeof p.budgetUsd === 'number' && Number.isFinite(p.budgetUsd) && p.budgetUsd > 0) {
    next.budgetUsd = Math.min(500000, Math.round(p.budgetUsd));
    next.budgetInr = usdToInr(next.budgetUsd);
  }
  if (Array.isArray(p.preferredColors)) {
    const incoming = p.preferredColors
      .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
      .map((c) => c.trim().slice(0, 32));
    if (incoming.length > 0) {
      next.preferredColors = Array.from(new Set([...next.preferredColors, ...incoming])).slice(0, 8);
    }
  }
  if (typeof p.colorDescription === 'string' && p.colorDescription.trim()) {
    next.colorDescription = p.colorDescription.trim().slice(0, 160);
  }
  if (Array.isArray(p.furniturePreferences)) {
    const incoming = p.furniturePreferences
      .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
      .map((f) => f.trim().slice(0, 48));
    if (incoming.length > 0) {
      next.furniturePreferences = Array.from(
        new Set([...next.furniturePreferences, ...incoming])
      ).slice(0, 12);
    }
  }
  if (
    typeof p.lightingPreference === 'string' &&
    VALID_LIGHTING_IDS.has(p.lightingPreference as LightingPreset)
  ) {
    next.lightingPreference = p.lightingPreference as LightingPreset;
  }
  if (typeof p.lightingNotes === 'string' && p.lightingNotes.trim()) {
    next.lightingNotes = p.lightingNotes.trim().slice(0, 160);
  }
  if (Array.isArray(p.materialPreferences)) {
    const incoming = p.materialPreferences
      .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
      .map((m) => m.trim().slice(0, 40));
    if (incoming.length > 0) {
      next.materialPreferences = Array.from(
        new Set([...next.materialPreferences, ...incoming])
      ).slice(0, 10);
    }
  }
  if (typeof p.notes === 'string' && p.notes.trim()) {
    next.notes = p.notes.trim().slice(0, 300);
  }

  return next;
}

export function sanitizeCopilotSuggestions(raw: unknown): CopilotSuggestion[] {
  if (!Array.isArray(raw)) return [];
  const out: CopilotSuggestion[] = [];
  raw.slice(0, 4).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const s = entry as Record<string, unknown>;
    const title = typeof s.title === 'string' ? s.title.trim().slice(0, 72) : '';
    const value = typeof s.value === 'string' ? s.value.trim().slice(0, 96) : '';
    const rationale = typeof s.rationale === 'string' ? s.rationale.trim().slice(0, 220) : '';
    if (!title || !value) return;

    const category: CopilotSuggestionCategory =
      typeof s.category === 'string' && VALID_SUGGESTION_CATEGORIES.has(s.category as CopilotSuggestionCategory)
        ? (s.category as CopilotSuggestionCategory)
        : 'material';

    const asset = typeof s.assetId === 'string' ? getAssetById(s.assetId) : undefined;
    const validAssetId = asset?.modelId ? asset.id : undefined;

    out.push({
      id: `sug_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      category,
      title,
      value,
      rationale: rationale || 'Curated to complement your room proportions and style direction.',
      ...(isValidHexColor(s.colorHex) ? { colorHex: s.colorHex.toUpperCase() } : {}),
      ...(validAssetId
        ? {
            assetId: validAssetId,
            estimatedPriceUsd: asset!.priceUsd,
            estimatedPriceInr: usdToInr(asset!.priceUsd),
          }
        : {}),
      ...(typeof s.floorMaterialId === 'string' &&
      VALID_FLOOR_IDS.has(s.floorMaterialId as FlooringMaterialId)
        ? { floorMaterialId: s.floorMaterialId as FlooringMaterialId }
        : {}),
      ...(typeof s.wallFinishId === 'string' && VALID_WALL_IDS.has(s.wallFinishId as WallFinishId)
        ? { wallFinishId: s.wallFinishId as WallFinishId }
        : {}),
      ...(typeof s.wallSurfaceType === 'string' &&
      VALID_WALL_SURFACES.has(s.wallSurfaceType as WallSurfaceType)
        ? { wallSurfaceType: s.wallSurfaceType as WallSurfaceType }
        : {}),
      ...(typeof s.ceilingFinishId === 'string' &&
      VALID_CEILING_IDS.has(s.ceilingFinishId as CeilingFinishId)
        ? { ceilingFinishId: s.ceilingFinishId as CeilingFinishId }
        : {}),
      ...(typeof s.lightingPreset === 'string' &&
      VALID_LIGHTING_IDS.has(s.lightingPreset as LightingPreset)
        ? { lightingPreset: s.lightingPreset as LightingPreset }
        : {}),
      status: 'pending',
    });
  });
  return out;
}

export function sanitizeCopilotDesignPlan(
  raw: unknown,
  fallbackPrefs: CopilotPreferences
): CopilotDesignPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const roomType: RoomCategory =
    typeof obj.roomType === 'string' && VALID_ROOM_TYPES.has(obj.roomType as RoomCategory)
      ? (obj.roomType as RoomCategory)
      : fallbackPrefs.roomType ?? 'living';

  const rawDims = (obj.dimensions && typeof obj.dimensions === 'object'
    ? obj.dimensions
    : {}) as Record<string, unknown>;
  const width = clamp(Number(rawDims.width) || fallbackPrefs.width || 5.2, 3.0, 14.0);
  const length = clamp(Number(rawDims.length) || fallbackPrefs.length || 4.4, 3.0, 14.0);
  const height = clamp(Number(rawDims.height) || fallbackPrefs.height || 2.9, 2.4, 4.8);

  const rawMat = (obj.materials && typeof obj.materials === 'object'
    ? obj.materials
    : {}) as Record<string, unknown>;
  const wallFinishId: WallFinishId =
    typeof rawMat.wallFinishId === 'string' && VALID_WALL_IDS.has(rawMat.wallFinishId as WallFinishId)
      ? (rawMat.wallFinishId as WallFinishId)
      : 'limewash_ivory';
  const wallPreset = WALL_PALETTE.find((w) => w.id === wallFinishId) ?? WALL_PALETTE[0];
  const wallColor = isValidHexColor(rawMat.wallColor)
    ? rawMat.wallColor.toUpperCase()
    : wallPreset.color;
  const wallSurfaceType: WallSurfaceType =
    typeof rawMat.wallSurfaceType === 'string' &&
    VALID_WALL_SURFACES.has(rawMat.wallSurfaceType as WallSurfaceType)
      ? (rawMat.wallSurfaceType as WallSurfaceType)
      : 'plaster';
  const floorMaterialId: FlooringMaterialId =
    typeof rawMat.floorMaterialId === 'string' &&
    VALID_FLOOR_IDS.has(rawMat.floorMaterialId as FlooringMaterialId)
      ? (rawMat.floorMaterialId as FlooringMaterialId)
      : 'european_oak';
  const ceilingFinishId: CeilingFinishId =
    typeof rawMat.ceilingFinishId === 'string' &&
    VALID_CEILING_IDS.has(rawMat.ceilingFinishId as CeilingFinishId)
      ? (rawMat.ceilingFinishId as CeilingFinishId)
      : 'matte_white';
  const ceilingPreset = CEILING_FINISHES.find((c) => c.id === ceilingFinishId) ?? CEILING_FINISHES[0];

  const rawLight = (obj.lighting && typeof obj.lighting === 'object'
    ? obj.lighting
    : {}) as Record<string, unknown>;
  const lightingPreset: LightingPreset =
    typeof rawLight.preset === 'string' && VALID_LIGHTING_IDS.has(rawLight.preset as LightingPreset)
      ? (rawLight.preset as LightingPreset)
      : fallbackPrefs.lightingPreference ?? 'golden_hour';

  const rawPalette = Array.isArray(obj.colorPalette) ? obj.colorPalette : [];
  const colorPalette: CopilotDesignPlan['colorPalette'] = rawPalette
    .slice(0, 6)
    .map((entry, idx) => {
      const c = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      return {
        role: typeof c.role === 'string' && c.role.trim() ? c.role.trim().slice(0, 28) : idx === 0 ? 'Primary' : 'Accent',
        name: typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 32) : 'Tone',
        hex: isValidHexColor(c.hex) ? c.hex.toUpperCase() : wallColor,
      };
    });
  if (colorPalette.length === 0) {
    colorPalette.push(
      { role: 'Walls', name: wallPreset.name, hex: wallColor },
      {
        role: 'Floor',
        name: FLOOR_MATERIALS.find((f) => f.id === floorMaterialId)?.name ?? 'Oak',
        hex: FLOOR_MATERIALS.find((f) => f.id === floorMaterialId)?.swatchHex ?? '#B89B75',
      },
      { role: 'Ceiling', name: ceilingPreset.name, hex: ceilingPreset.color }
    );
  }

  const rawFurniture = Array.isArray(obj.furniture) ? obj.furniture : [];
  const furniture: CopilotPlanFurnitureItem[] = [];
  rawFurniture.slice(0, 16).forEach((entry, idx) => {
    const f = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const asset = typeof f.assetId === 'string' ? getAssetById(f.assetId.trim()) : undefined;
    if (!asset || !asset.modelId) return;
    const qty = clamp(Math.round(Number(f.quantity) || 1), 1, 6);
    furniture.push({
      id: `pf_${idx + 1}_${asset.id}`,
      assetId: asset.id,
      name: asset.name,
      category: asset.category as AssetCategory,
      placementNote:
        typeof f.placementNote === 'string' && f.placementNote.trim()
          ? f.placementNote.trim().slice(0, 140)
          : 'Balanced against architectural focal wall with clear walkway',
      finishNote:
        typeof f.finishNote === 'string' && f.finishNote.trim()
          ? f.finishNote.trim().slice(0, 80)
          : undefined,
      colorHex: isValidHexColor(f.colorHex) ? f.colorHex.toUpperCase() : asset.variants[0]?.color,
      estimatedPriceUsd: asset.priceUsd,
      estimatedPriceInr: usdToInr(asset.priceUsd),
      quantity: qty,
    });
  });

  if (furniture.length === 0) return null;

  const targetBudgetInr =
    fallbackPrefs.budgetInr ??
    (fallbackPrefs.budgetUsd ? usdToInr(fallbackPrefs.budgetUsd) : undefined);
  const {
    estimatedTotalUsd,
    estimatedTotalInr,
    remainingBudgetInr,
    budgetStatus,
    pricingAvailable,
  } = computeCopilotPlanBudget(furniture, targetBudgetInr);

  const defaultOpenings: CopilotDesignPlan['openings'] = [
    {
      id: 'op_window_1',
      type: 'window',
      wall: 'west',
      offset: 0,
      width: Number(Math.min(2.0, length * 0.4).toFixed(2)),
      height: Number(Math.min(1.85, height - 0.85).toFixed(2)),
      sillHeight: 0.65,
      confidence: 'estimated',
      notes: 'Natural daylight window',
    },
    {
      id: 'op_door_1',
      type: 'door',
      wall: 'east',
      offset: Number((length * 0.2).toFixed(2)),
      width: 0.95,
      height: Number(Math.min(2.1, height - 0.4).toFixed(2)),
      sillHeight: 0,
      confidence: 'estimated',
      notes: 'Main entry door',
    },
  ];

  const roomLabel = `${roomType[0].toUpperCase()}${roomType.slice(1)}`;
  return {
    id: `plan_${Date.now()}`,
    title:
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim().slice(0, 64)
        : `${fallbackPrefs.style ?? 'Modern'} ${roomLabel}`,
    roomType,
    dimensions: {
      width: Number(width.toFixed(2)),
      length: Number(length.toFixed(2)),
      height: Number(height.toFixed(2)),
    },
    style:
      typeof obj.style === 'string' && obj.style.trim()
        ? obj.style.trim().slice(0, 48)
        : fallbackPrefs.style ?? 'Modern Luxury',
    summary:
      typeof obj.summary === 'string' && obj.summary.trim()
        ? obj.summary.trim().slice(0, 320)
        : 'Tailored interior layout with coordinated finishes, lighting, and real GRUHABUDDY 3D catalog furnishings.',
    colorPalette,
    materials: {
      wallColor,
      wallFinishId,
      wallSurfaceType,
      floorMaterialId,
      floorNote: typeof rawMat.floorNote === 'string' ? rawMat.floorNote.slice(0, 100) : undefined,
      ceilingFinishId,
      ceilingColor: isValidHexColor(rawMat.ceilingColor)
        ? rawMat.ceilingColor.toUpperCase()
        : ceilingPreset.color,
    },
    lighting: {
      preset: lightingPreset,
      warmthNote:
        typeof rawLight.warmthNote === 'string' && rawLight.warmthNote.trim()
          ? rawLight.warmthNote.trim().slice(0, 140)
          : LIGHTING_PRESETS.find((l) => l.id === lightingPreset)?.description ?? 'Balanced layered lighting',
      fixturesNote:
        typeof rawLight.fixturesNote === 'string' && rawLight.fixturesNote.trim()
          ? rawLight.fixturesNote.trim().slice(0, 140)
          : undefined,
    },
    openings: defaultOpenings,
    furniture,
    decorNotes: Array.isArray(obj.decorNotes)
      ? obj.decorNotes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0).slice(0, 6)
      : [],
    targetBudgetUsd: fallbackPrefs.budgetUsd ?? (targetBudgetInr ? inrToUsd(targetBudgetInr) : undefined),
    targetBudgetInr,
    estimatedTotalUsd,
    estimatedTotalInr,
    remainingBudgetInr,
    budgetStatus,
    pricingAvailable,
    approved: false,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Converts an approved CopilotDesignPlan directly into the existing Photo-to-3D
 * scene-generation input contract so the exact same Gemini + Three.js pipeline
 * constructs real editable 3D geometry, materials, and lighting.
 */
export function copilotPlanToGenerateInput(
  plan: CopilotDesignPlan,
  preferences: CopilotPreferences
): { analysis: PhotoRoomAnalysis; requirements: PhotoDesignRequirements } {
  const analysis: PhotoRoomAnalysis = {
    roomType: plan.roomType,
    roomTypeConfidence: 'detected',
    dimensions: {
      width: plan.dimensions.width,
      length: plan.dimensions.length,
      height: plan.dimensions.height,
      source: 'user',
      confidence: 'high',
      note: 'Approved in AI Interior Design Copilot plan.',
    },
    walls: {
      primaryColor: plan.materials.wallColor,
      surfaceType: plan.materials.wallSurfaceType,
      notes: `Wall finish: ${plan.materials.wallFinishId}`,
    },
    floor: {
      material: plan.materials.floorMaterialId,
      notes: plan.materials.floorNote,
    },
    ceiling: {
      finish: plan.materials.ceilingFinishId,
      color: plan.materials.ceilingColor,
    },
    lighting: {
      preset: plan.lighting.preset,
      sources: [plan.lighting.warmthNote, ...(plan.lighting.fixturesNote ? [plan.lighting.fixturesNote] : [])],
    },
    openings: plan.openings,
    detectedItems: plan.furniture.map((f) => ({
      id: f.id,
      label: `${f.name} (${f.placementNote})`,
      category: f.category,
      approximateColor: f.colorHex,
      approximateMaterial: f.finishNote,
      action: 'preserve' as const,
      matchedAssetId: f.assetId,
      confidence: 'detected' as const,
    })),
    architecturalFeatures: plan.decorNotes,
    cornersVisible: 4,
    summary: plan.summary,
    uncertaintyWarnings: [],
    dimensionConfirmationNeeded: false,
  };

  const furnitureSummary = plan.furniture
    .map((f) => `${f.quantity > 1 ? `${f.quantity}x ` : ''}${f.assetId} (${f.placementNote})`)
    .join('; ');

  const requirements: PhotoDesignRequirements = {
    instructions: [
      `Design "${plan.title}" in ${plan.style} style.`,
      plan.summary,
      `Use wall ${plan.materials.wallColor} (${plan.materials.wallSurfaceType}), floor ${plan.materials.floorMaterialId}, ceiling ${plan.materials.ceilingFinishId}, lighting ${plan.lighting.preset}.`,
      `Include and place these approved catalog assets thoughtfully: ${furnitureSummary}.`,
      preferences.notes ? `User notes: ${preferences.notes}` : '',
    ]
      .filter(Boolean)
      .join(' '),
    roomType: plan.roomType,
    style: plan.style,
    preferredColors: plan.colorPalette.map((c) => `${c.name} (${c.hex})`).join(', '),
    furniturePreferences: plan.furniture.map((f) => f.assetId).join(', '),
    materialPreferences: [
      plan.materials.wallSurfaceType,
      plan.materials.floorMaterialId,
      plan.materials.ceilingFinishId,
      ...preferences.materialPreferences,
    ].join(', '),
    budgetUsd: plan.targetBudgetUsd,
    preserveItems: 'Keep approved openings and furniture selections from the design plan.',
    removeItems: '',
  };

  return { analysis, requirements };
}

export function listPlaceableCatalogAssets() {
  return ASSET_CATALOG.filter((a) => Boolean(a.modelId));
}
