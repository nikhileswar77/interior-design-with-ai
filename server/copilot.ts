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
import {
  CEILING_FINISHES,
  FLOOR_MATERIALS,
  LIGHTING_PRESETS,
  WALL_PALETTE,
} from '../src/lib/catalog.ts';
import { buildCompactCatalogForPrompt } from '../src/lib/photoTo3d.ts';
import {
  computeCopilotPlanBudget,
  mergeCopilotPreferences,
  sanitizeCopilotDesignPlan,
  sanitizeCopilotSuggestions,
} from '../src/lib/copilot.ts';
import type { BudgetSummaryJson } from '../src/lib/currency.ts';
import type {
  CopilotDesignPlan,
  CopilotPreferences,
  CopilotStage,
  CopilotSuggestion,
} from '../src/types/scene.ts';

const VALID_WALLS = WALL_PALETTE.map((w) => `${w.id}=${w.color} (${w.name})`).join(', ');
const VALID_FLOORS = FLOOR_MATERIALS.map((f) => `${f.id} (${f.name})`).join(', ');
const VALID_CEILINGS = CEILING_FINISHES.map((c) => `${c.id} (${c.name})`).join(', ');
const VALID_LIGHTS = LIGHTING_PRESETS.map((l) => `${l.id} (${l.name})`).join(', ');
const COMPACT_CATALOG = buildCompactCatalogForPrompt();

const COPILOT_CHAT_TIMEOUT_MS = 45_000;
const COPILOT_PLAN_TIMEOUT_MS = 50_000;

const COPILOT_CHAT_INSTRUCTION = `You are the **AI Interior Design Copilot** inside GRUHABUDDY — a warm, concise, senior architectural interior designer.
Respond ONLY with JSON matching the schema.

Your conversational behavior:
- Guide the user naturally like a real interior designer: understand room type, approximate dimensions (width x length x height in meters), style, budget in **Indian Rupees (₹ / INR)** with Indian number formatting (e.g. ₹50,000, ₹1,50,000, ₹5,00,000), preferred colours/materials, furniture needs, and lighting mood.
- Always refer to prices as **Estimated Prices** (never verified market prices).
- If the user mentions a budget, record it in \`extractedPreferences.budgetInr\` (numeric INR, e.g. 150000 for ₹1.5 lakh).
- Ask **ONE** clear, relevant follow-up question at a time in "reply" until you have enough details (at least roomType + style, plus ideally dimensions or budget or colour/lighting cues).
- Maintain context from conversation history, preferences, and accepted/rejected/modified suggestions. Handle corrections naturally without restarting.
- When helpful (especially after learning roomType and style), provide 2 to 3 concrete "suggestions" cards spanning themes, wall colours/textures, flooring, ceiling, furniture, lighting, or decor. Give a brief practical "rationale" explaining why each fits. Never repeat rejected suggestions.
- Whenever enough info is gathered (or user explicitly asks to plan now), set "planReady": true and include a complete grounded "designPlan" using ONLY real catalog asset IDs below.
- Never invent assetId strings. Never claim a 3D scene has already been generated or modified — approval is required before 3D generation.
- Keep "reply" friendly, crisp, and practical (2 to 4 sentences max). Provide 2 to 4 short "quickReplies" chips directly answering your follow-up question.

Valid walls (wallFinishId): ${VALID_WALLS}
Valid wall surfaces (wallSurfaceType): plaster, wallpaper, marble, stone, wood, tiles, concrete
Valid floors (floorMaterialId): ${VALID_FLOORS}
Valid ceilings (ceilingFinishId): ${VALID_CEILINGS}
Valid lighting presets (lightingPreset / preset): ${VALID_LIGHTS}
Valid 3D catalog assets (assetId|category|WxDxH|est.INR):
${COMPACT_CATALOG}`;

const COPILOT_PLAN_INSTRUCTION = `You are the senior architectural interior planner inside GRUHABUDDY.
Generate ONLY JSON matching the schema for a complete, cohesive, buildable **designPlan** grounded in real GRUHABUDDY catalog assets.
Rules:
- Default currency is **Indian Rupees (₹ / INR)**. Respect the user's target budget in INR (\`budgetInr\`) when choosing pieces — prefer affordable catalog items if the budget is tight.
- Honor every provided user preference and accepted suggestion; avoid rejected suggestions.
- Pick 6 to 12 complementary REAL assetId items from the catalog below appropriate for the roomType and target budget. Never invent assetId strings.
- Provide practical placementNote guidance for every furniture item (respect walkways and focal walls).
- Include coordinated colorPalette (4-5 swatches with role, name, hex), materials, lighting plan, and brief decorNotes.
- Keep summary concise (2 sentences) and mention that prices are estimated in INR (₹).

Valid walls (wallFinishId): ${VALID_WALLS}
Valid wall surfaces (wallSurfaceType): plaster, wallpaper, marble, stone, wood, tiles, concrete
Valid floors (floorMaterialId): ${VALID_FLOORS}
Valid ceilings (ceilingFinishId): ${VALID_CEILINGS}
Valid lighting presets: ${VALID_LIGHTS}
Valid 3D catalog assets (assetId|category|WxDxH|est.INR):
${COMPACT_CATALOG}`;

const DESIGN_PLAN_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    roomType: {
      type: 'string',
      enum: ['living', 'bedroom', 'kitchen', 'dining', 'bathroom', 'office', 'study', 'studio'],
    },
    dimensions: {
      type: 'object',
      properties: {
        width: { type: 'number' },
        length: { type: 'number' },
        height: { type: 'number' },
      },
      required: ['width', 'length', 'height'],
    },
    style: { type: 'string' },
    summary: { type: 'string' },
    colorPalette: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          role: { type: 'string' },
          name: { type: 'string' },
          hex: { type: 'string' },
        },
        required: ['role', 'name', 'hex'],
      },
    },
    materials: {
      type: 'object',
      properties: {
        wallColor: { type: 'string' },
        wallFinishId: { type: 'string' },
        wallSurfaceType: {
          type: 'string',
          enum: ['plaster', 'wallpaper', 'marble', 'stone', 'wood', 'tiles', 'concrete'],
        },
        floorMaterialId: { type: 'string' },
        floorNote: { type: 'string' },
        ceilingFinishId: { type: 'string' },
        ceilingColor: { type: 'string' },
      },
      required: ['wallColor', 'wallFinishId', 'wallSurfaceType', 'floorMaterialId', 'ceilingFinishId'],
    },
    lighting: {
      type: 'object',
      properties: {
        preset: { type: 'string' },
        warmthNote: { type: 'string' },
        fixturesNote: { type: 'string' },
      },
      required: ['preset', 'warmthNote'],
    },
    furniture: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          assetId: { type: 'string' },
          placementNote: { type: 'string' },
          finishNote: { type: 'string' },
          colorHex: { type: 'string' },
          quantity: { type: 'integer' },
        },
        required: ['assetId', 'placementNote'],
      },
    },
    decorNotes: { type: 'array', items: { type: 'string' } },
  },
  required: ['title', 'roomType', 'dimensions', 'style', 'summary', 'colorPalette', 'materials', 'lighting', 'furniture'],
};

const COPILOT_CHAT_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    stage: {
      type: 'string',
      enum: ['discovery', 'refining', 'plan_ready', 'editing'],
    },
    quickReplies: { type: 'array', items: { type: 'string' } },
    extractedPreferences: {
      type: 'object',
      properties: {
        roomType: {
          type: 'string',
          enum: ['living', 'bedroom', 'kitchen', 'dining', 'bathroom', 'office', 'study', 'studio'],
        },
        width: { type: 'number' },
        length: { type: 'number' },
        height: { type: 'number' },
        style: { type: 'string' },
        budgetInr: { type: 'number' },
        budgetUsd: { type: 'number' },
        preferredColors: { type: 'array', items: { type: 'string' } },
        colorDescription: { type: 'string' },
        furniturePreferences: { type: 'array', items: { type: 'string' } },
        lightingPreference: { type: 'string' },
        lightingNotes: { type: 'string' },
        materialPreferences: { type: 'array', items: { type: 'string' } },
        notes: { type: 'string' },
      },
    },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['style', 'wall', 'flooring', 'ceiling', 'furniture', 'lighting', 'decor', 'material'],
          },
          title: { type: 'string' },
          value: { type: 'string' },
          rationale: { type: 'string' },
          colorHex: { type: 'string' },
          assetId: { type: 'string' },
          floorMaterialId: { type: 'string' },
          wallFinishId: { type: 'string' },
          wallSurfaceType: { type: 'string' },
          ceilingFinishId: { type: 'string' },
          lightingPreset: { type: 'string' },
        },
        required: ['category', 'title', 'value', 'rationale'],
      },
    },
    planReady: { type: 'boolean' },
    designPlan: DESIGN_PLAN_SCHEMA,
  },
  required: ['reply', 'stage', 'quickReplies', 'planReady'],
};

function sanitizeHistory(raw: unknown): Array<{ role: 'user' | 'assistant'; content: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-12)
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const e = entry as { role?: unknown; content?: unknown };
      if (e.role !== 'user' && e.role !== 'assistant') return null;
      if (typeof e.content !== 'string' || !e.content.trim()) return null;
      return {
        role: e.role,
        content: e.content.trim().slice(0, 600),
      };
    })
    .filter((v): v is { role: 'user' | 'assistant'; content: string } => Boolean(v));
}

function sanitizeSuggestionSummaries(raw: unknown): Array<{
  category: string;
  title: string;
  value: string;
  status: string;
  userNote?: string;
}> {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 16)
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const s = entry as Partial<CopilotSuggestion>;
      if (typeof s.title !== 'string' || typeof s.value !== 'string') return null;
      return {
        category: typeof s.category === 'string' ? s.category : 'material',
        title: s.title.slice(0, 72),
        value: s.value.slice(0, 96),
        status:
          s.status === 'accepted' || s.status === 'rejected' || s.status === 'modified'
            ? s.status
            : 'pending',
        ...(typeof s.userNote === 'string' && s.userNote.trim()
          ? { userNote: s.userNote.trim().slice(0, 120) }
          : {}),
      };
    })
    .filter((v): v is NonNullable<typeof v> => Boolean(v));
}

/**
 * Shared Gemini structured JSON call for Copilot routes using the centralized client,
 * SDK-internal retries disabled, and verified fallback from FAST_SCENE_MODEL to
 * FAST_ANALYSIS_MODEL on per-model 429 rate_limited / 404 model_not_found.
 */
async function callCopilotGeminiJson(
  systemInstruction: string,
  inputText: string,
  schema: Record<string, unknown>,
  timeoutMs: number
): Promise<{ parsed: unknown; modelUsed: string }> {
  const ctx = getGeminiContext();
  if (!ctx) {
    throw Object.assign(new Error(getMissingKeyMessage('AI Interior Design Copilot')), {
      status: 503,
      code: 'missing_key',
    });
  }

  const invoke = async (model: string, maxRetries: number, perModelTimeoutMs: number) =>
    runGeminiWithRetry(
      ({ signal }) =>
        ctx.ai.interactions.create(
          {
            model,
            system_instruction: systemInstruction,
            input: inputText,
            store: false,
            generation_config: { thinking_level: 'minimal' },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema,
            },
          },
          {
            timeout_ms: perModelTimeoutMs,
            retries: { strategy: 'none' },
            signal,
          }
        ),
      {
        modelName: model,
        maxRetries,
        baseDelayMs: 650,
        timeoutMs: perModelTimeoutMs,
      }
    );

  let rawText = '';
  let modelUsed = FAST_SCENE_MODEL;
  try {
    const res = await invoke(FAST_SCENE_MODEL, 0, Math.min(timeoutMs, 18_000));
    rawText = res.value.output_text?.trim() ?? '';
    recordGeminiSuccess(ctx.keyHash, ctx.keySource);
  } catch (err: unknown) {
    const classified = classifyGeminiError(err, FAST_SCENE_MODEL);
    if (
      String(FAST_ANALYSIS_MODEL) !== String(FAST_SCENE_MODEL) &&
      (classified.code === 'rate_limited' ||
        classified.code === 'model_not_found' ||
        classified.code === 'timeout' ||
        classified.code === 'upstream_error')
    ) {
      modelUsed = FAST_ANALYSIS_MODEL;
      const res = await invoke(FAST_ANALYSIS_MODEL, 1, Math.min(timeoutMs, 28_000));
      rawText = res.value.output_text?.trim() ?? '';
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);
    } else {
      throw err;
    }
  }

  if (!rawText) {
    throw Object.assign(new Error('Copilot returned an empty response. Please try again.'), {
      status: 502,
      code: 'invalid_response',
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw Object.assign(new Error('Copilot returned incomplete JSON. Please retry.'), {
      status: 502,
      code: 'invalid_response',
    });
  }

  return { parsed, modelUsed };
}

export async function runCopilotChatTurn(body: {
  message?: unknown;
  history?: unknown;
  preferences?: unknown;
  suggestions?: unknown;
  currentPlan?: unknown;
}): Promise<{
  reply: string;
  stage: CopilotStage;
  quickReplies: string[];
  preferences: CopilotPreferences;
  suggestions: CopilotSuggestion[];
  planReady: boolean;
  designPlan: CopilotDesignPlan | null;
  modelUsed: string;
}> {
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 1000) : '';
  if (!message) {
    throw Object.assign(new Error('Please enter a message for the AI Interior Design Copilot.'), {
      status: 400,
      code: 'bad_request',
    });
  }

  const history = sanitizeHistory(body.history);
  const currentPrefs = mergeCopilotPreferences(
    { preferredColors: [], furniturePreferences: [], materialPreferences: [] },
    body.preferences
  );
  const suggestionSummaries = sanitizeSuggestionSummaries(body.suggestions);

  const compactPlan =
    body.currentPlan && typeof body.currentPlan === 'object'
      ? {
          title: (body.currentPlan as CopilotDesignPlan).title,
          roomType: (body.currentPlan as CopilotDesignPlan).roomType,
          dimensions: (body.currentPlan as CopilotDesignPlan).dimensions,
          style: (body.currentPlan as CopilotDesignPlan).style,
          approved: Boolean((body.currentPlan as CopilotDesignPlan).approved),
        }
      : null;

  const inputPayload = [
    `KnownPreferences: ${JSON.stringify(currentPrefs)}`,
    suggestionSummaries.length > 0 ? `SuggestionsStatus: ${JSON.stringify(suggestionSummaries)}` : '',
    compactPlan ? `ExistingPlan: ${JSON.stringify(compactPlan)}` : '',
    history.length > 0
      ? `RecentConversation:\n${history.map((h) => `${h.role === 'user' ? 'User' : 'Copilot'}: ${h.content}`).join('\n')}`
      : '',
    `LatestUserMessage: ${message}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const { parsed, modelUsed } = await callCopilotGeminiJson(
    COPILOT_CHAT_INSTRUCTION,
    inputPayload,
    COPILOT_CHAT_SCHEMA,
    COPILOT_CHAT_TIMEOUT_MS
  );

  const obj = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  const updatedPrefs = mergeCopilotPreferences(currentPrefs, obj.extractedPreferences);
  const suggestions = sanitizeCopilotSuggestions(obj.suggestions);
  const designPlan = obj.designPlan
    ? sanitizeCopilotDesignPlan(obj.designPlan, updatedPrefs)
    : null;

  const rawStage = obj.stage;
  const stage: CopilotStage =
    designPlan || rawStage === 'plan_ready'
      ? 'plan_ready'
      : rawStage === 'editing'
        ? 'editing'
        : rawStage === 'refining'
          ? 'refining'
          : 'discovery';

  const quickReplies = Array.isArray(obj.quickReplies)
    ? obj.quickReplies
        .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
        .map((q) => q.trim().slice(0, 64))
        .slice(0, 4)
    : [];

  return {
    reply:
      typeof obj.reply === 'string' && obj.reply.trim()
        ? obj.reply.trim().slice(0, 900)
        : 'Got it. Could you share any colour, material, or lighting preferences next?',
    stage,
    quickReplies,
    preferences: updatedPrefs,
    suggestions,
    planReady: Boolean(obj.planReady && designPlan),
    designPlan,
    modelUsed,
  };
}

export async function runCopilotGeneratePlan(body: {
  preferences?: unknown;
  suggestions?: unknown;
  history?: unknown;
  refinementNote?: unknown;
}): Promise<{ designPlan: CopilotDesignPlan; budget_summary: BudgetSummaryJson; modelUsed: string }> {
  const preferences = mergeCopilotPreferences(
    { preferredColors: [], furniturePreferences: [], materialPreferences: [] },
    body.preferences
  );
  const suggestionSummaries = sanitizeSuggestionSummaries(body.suggestions);
  const history = sanitizeHistory(body.history);
  const refinementNote =
    typeof body.refinementNote === 'string' ? body.refinementNote.trim().slice(0, 400) : '';

  const inputPayload = [
    `Preferences: ${JSON.stringify(preferences)}`,
    suggestionSummaries.length > 0 ? `SuggestionsFeedback: ${JSON.stringify(suggestionSummaries)}` : '',
    refinementNote ? `RefinementRequest: ${refinementNote}` : '',
    history.length > 0
      ? `ConversationContext:\n${history.slice(-8).map((h) => `${h.role}: ${h.content}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const { parsed, modelUsed } = await callCopilotGeminiJson(
    COPILOT_PLAN_INSTRUCTION,
    inputPayload,
    DESIGN_PLAN_SCHEMA,
    COPILOT_PLAN_TIMEOUT_MS
  );

  const plan = sanitizeCopilotDesignPlan(parsed, preferences);
  if (!plan) {
    throw Object.assign(
      new Error('Could not build a grounded design plan from catalog assets. Please retry.'),
      { status: 502, code: 'invalid_response' }
    );
  }

  const { budgetJson } = computeCopilotPlanBudget(
    plan.furniture,
    plan.targetBudgetInr ?? preferences.budgetInr ?? null
  );

  return { designPlan: plan, budget_summary: budgetJson, modelUsed };
}

export function handleCopilotError(err: unknown, contextLabel: string) {
  const anyErr = err as { code?: string; status?: number; message?: string };
  if (anyErr?.code === 'bad_request' && anyErr.status === 400) {
    return {
      httpStatus: 400,
      code: 'bad_request',
      message: anyErr.message ?? 'Invalid Copilot request.',
    };
  }
  if (anyErr?.code === 'missing_key') {
    return {
      httpStatus: 503,
      code: 'missing_key',
      message: getMissingKeyMessage('AI Interior Design Copilot'),
    };
  }
  const classified = classifyGeminiError(err, FAST_SCENE_MODEL);
  const ctx = getGeminiContext();
  if (ctx) recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
  console.error(
    `[copilot] ${contextLabel} failed code=${classified.code} status=${classified.upstreamStatus ?? classified.httpStatus} detail=${scrubSecrets(anyErr?.message ?? classified.code).slice(0, 180)}`
  );
  return {
    httpStatus: classified.httpStatus,
    code: classified.code,
    upstreamStatus: classified.upstreamStatus,
    message: classified.message,
  };
}
