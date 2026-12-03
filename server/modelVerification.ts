import { GoogleGenAI } from '@google/genai';
import type { ModelVerificationEntry, ModelVerificationReport } from '../shared/protocol.ts';
import { GEMINI_LIVE_MODEL, GEMINI_VISION_MODEL } from './config.ts';

const LIVE_FALLBACK_CANDIDATES = [
  'gemini-3.8-live',
  'gemini-3.8-live-extended-thinking',
  'gemini-2.5-flash-native-audio-preview-12-2025',
  'gemini-2.5-flash-native-audio-preview-09-2025',
  'gemini-live-2.5-flash-preview',
] as const;

const VISION_FALLBACK_CANDIDATES = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

let activeLiveModel = GEMINI_LIVE_MODEL;
let activeVisionModel = GEMINI_VISION_MODEL;
let latestReport: ModelVerificationReport | null = null;

export function isPlaceholderApiKey(key?: string | null): boolean {
  const trimmed = key?.trim() ?? '';
  if (!trimmed) return true;
  return /^(MY_GEMINI_API_KEY|YOUR_GEMINI_API_KEY(_HERE)?|YOUR_ACTUAL_GEMINI_API_KEY|REPLACE_ME)$/i.test(
    trimmed
  );
}

export function getActiveLiveModel(): string {
  return activeLiveModel;
}

export function getActiveVisionModel(): string {
  return activeVisionModel;
}

export function getModelVerificationReport(): ModelVerificationReport | null {
  return latestReport;
}

function stripModelsPrefix(name: string): string {
  return name.replace(/^models\//, '');
}

function extractSupportedActions(model: unknown): string[] {
  if (!model || typeof model !== 'object') return [];
  const rec = model as Record<string, unknown>;
  if (Array.isArray(rec.supportedActions)) {
    return rec.supportedActions.filter((x): x is string => typeof x === 'string');
  }
  if (Array.isArray(rec.supportedGenerationMethods)) {
    return rec.supportedGenerationMethods.filter((x): x is string => typeof x === 'string');
  }
  return [];
}

function createVerificationClient(apiVersion: 'v1beta' | 'v1'): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || isPlaceholderApiKey(apiKey)) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function probeModelDirect(
  ai: GoogleGenAI,
  modelId: string
): Promise<{ ok: true; supportedActions: string[] } | { ok: false; error: string }> {
  try {
    const info = await ai.models.get({ model: modelId });
    return {
      ok: true,
      supportedActions: extractSupportedActions(info),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function listAvailableModels(
  ai: GoogleGenAI
): Promise<Array<{ id: string; supportedActions: string[] }>> {
  const items: Array<{ id: string; supportedActions: string[] }> = [];
  try {
    for await (const model of await ai.models.list()) {
      if (model.name) {
        items.push({
          id: stripModelsPrefix(model.name),
          supportedActions: extractSupportedActions(model),
        });
      }
    }
  } catch {
    // Non-fatal if list endpoint is restricted; direct get still works
  }
  return items;
}

async function verifySingleModel(options: {
  ai: GoogleGenAI;
  configuredModel: string;
  requiredAction: 'bidiGenerateContent' | 'generateContent';
  fallbacks: readonly string[];
  listedModels: Array<{ id: string; supportedActions: string[] }>;
}): Promise<ModelVerificationEntry> {
  const { ai, configuredModel, requiredAction, fallbacks, listedModels } = options;

  // 1. Verify configured model directly
  const direct = await probeModelDirect(ai, configuredModel);
  if (direct.ok) {
    const hasAction =
      direct.supportedActions.length === 0 || direct.supportedActions.includes(requiredAction);
    if (hasAction) {
      return {
        configuredModel,
        activeModel: configuredModel,
        verified: true,
        supported: true,
        replacedFallback: false,
        supportedActions: direct.supportedActions,
        note: `Verified active via official Gemini API (${requiredAction}).`,
      };
    }
  }

  // 2. Try curated officially supported fallback candidates (AI Studio + public Gemini API keys)
  for (const candidate of fallbacks) {
    if (candidate === configuredModel) continue;
    const probe = await probeModelDirect(ai, candidate);
    if (
      probe.ok &&
      (probe.supportedActions.length === 0 || probe.supportedActions.includes(requiredAction))
    ) {
      return {
        configuredModel,
        activeModel: candidate,
        verified: true,
        supported: true,
        replacedFallback: true,
        supportedActions: probe.supportedActions,
        note: `"${configuredModel}" unavailable on this key; switched automatically to verified "${candidate}".`,
      };
    }
  }

  // 3. Inspect models.list() for any active compatible model on the user's API key
  const compatible =
    listedModels.find(
      (m) =>
        m.supportedActions.includes(requiredAction) &&
        /^gemini-/i.test(m.id) &&
        !/^(gemini-1\.|gemini-pro)/i.test(m.id) &&
        (requiredAction === 'bidiGenerateContent'
          ? /live|native-audio/i.test(m.id)
          : !/tts|transcribe|embedding|image|live|native-audio/i.test(m.id))
    ) ??
    listedModels.find(
      (m) =>
        m.supportedActions.includes(requiredAction) &&
        /^gemini-/i.test(m.id) &&
        !/^(gemini-1\.|gemini-pro)/i.test(m.id)
    );

  if (compatible) {
    return {
      configuredModel,
      activeModel: compatible.id,
      verified: true,
      supported: true,
      replacedFallback: compatible.id !== configuredModel,
      supportedActions: compatible.supportedActions,
      note: `"${configuredModel}" unavailable on this key; auto-selected verified API model "${compatible.id}".`,
    };
  }

  return {
    configuredModel,
    activeModel: configuredModel,
    verified: false,
    supported: false,
    replacedFallback: false,
    note: direct.ok
      ? `Model found but did not advertise ${requiredAction}.`
      : `Could not verify "${configuredModel}" (${direct.error.slice(0, 120)}).`,
  };
}

/**
 * Verifies configured Gemini Live & Vision model IDs directly against the official Gemini API.
 * Replaces unavailable IDs automatically with verified supported models when running on another API key.
 */
export async function verifyConfiguredModels(): Promise<ModelVerificationReport> {
  const ai = createVerificationClient('v1beta');
  const checkedAt = Date.now();

  if (!ai) {
    const rawKey = process.env.GEMINI_API_KEY?.trim();
    const keyNote =
      rawKey && isPlaceholderApiKey(rawKey)
        ? 'Placeholder GEMINI_API_KEY detected in .env — replace it with your real key from aistudio.google.com/apikey.'
        : 'GEMINI_API_KEY not configured on server; unable to verify model.';
    latestReport = {
      checkedAt,
      live: {
        configuredModel: GEMINI_LIVE_MODEL,
        activeModel: GEMINI_LIVE_MODEL,
        verified: false,
        supported: false,
        replacedFallback: false,
        note: keyNote,
      },
      vision: {
        configuredModel: GEMINI_VISION_MODEL,
        activeModel: GEMINI_VISION_MODEL,
        verified: false,
        supported: false,
        replacedFallback: false,
        note: keyNote,
      },
    };
    return latestReport;
  }

  const listedModels = await listAvailableModels(ai);

  const [live, vision] = await Promise.all([
    verifySingleModel({
      ai,
      configuredModel: GEMINI_LIVE_MODEL,
      requiredAction: 'bidiGenerateContent',
      fallbacks: LIVE_FALLBACK_CANDIDATES,
      listedModels,
    }),
    verifySingleModel({
      ai,
      configuredModel: GEMINI_VISION_MODEL,
      requiredAction: 'generateContent',
      fallbacks: VISION_FALLBACK_CANDIDATES,
      listedModels,
    }),
  ]);

  activeLiveModel = live.activeModel;
  activeVisionModel = vision.activeModel;

  latestReport = {
    checkedAt,
    live,
    vision,
  };

  return latestReport;
}
