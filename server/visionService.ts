import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { LanguageMode, ScreenAnalysisResult } from '../shared/protocol.ts';
import { getActiveVisionModel } from './modelVerification.ts';

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BASE64_LENGTH = 8 * 1024 * 1024; // ~6MB binary ceiling

export interface AnalyzeScreenInput {
  imageBase64: string;
  mimeType: string;
  question?: string;
  languageMode?: LanguageMode;
  conversationContext?: string;
}

export function validateScreenImagePayload(
  imageBase64: string,
  mimeType: string
): { ok: true; cleanBase64: string; mimeType: string } | { ok: false; message: string } {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return {
      ok: false,
      message: `Unsupported image MIME type "${mimeType}". Use image/jpeg, image/png, or image/webp.`,
    };
  }

  const stripped = imageBase64.includes(',')
    ? imageBase64.slice(imageBase64.indexOf(',') + 1).trim()
    : imageBase64.trim();

  if (!stripped || stripped.length < 32) {
    return { ok: false, message: 'Captured screenshot image is empty.' };
  }

  if (stripped.length > MAX_IMAGE_BASE64_LENGTH) {
    return { ok: false, message: 'Captured screenshot exceeds maximum size limit (6 MB).' };
  }

  return { ok: true, cleanBase64: stripped, mimeType };
}

function createVisionClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function analyzeScreenImage(input: AnalyzeScreenInput): Promise<ScreenAnalysisResult> {
  const validated = validateScreenImagePayload(input.imageBase64, input.mimeType);
  if (!validated.ok) {
    throw new Error(validated.message);
  }

  const question =
    input.question?.trim() || 'Describe what is on this screen and highlight anything important or any visible errors.';

  const langHint =
    input.languageMode === 'ta'
      ? 'Respond in clear, natural conversational Tamil (தமிழ்), using technical English terms naturally where appropriate.'
      : input.languageMode === 'en'
        ? 'Respond in clear, concise English.'
        : 'Respond in the same language as the user question (English or Tamil).';

  const systemInstruction = [
    'You are FELIX analyzing an on-demand screenshot that the user explicitly shared.',
    'Carefully inspect visible applications, webpages, documents, code editors, error messages, stack traces, buttons, menus, and layout elements.',
    'Explain clearly what is visible, diagnose any code/UI errors accurately, and point out specific buttons or menus when relevant.',
    'Be concise, grounded strictly in what is actually visible in the image (never invent UI elements you cannot see), and keep formatting clean for both spoken narration and reading.',
    langHint,
  ].join('\n');

  const promptParts: string[] = [];
  if (input.conversationContext?.trim()) {
    promptParts.push(`Recent conversation context:\n${input.conversationContext.trim().slice(0, 1200)}`);
  }
  promptParts.push(`User request about this screen: ${question}`);

  const visionModel = getActiveVisionModel();
  const ai = createVisionClient();
  const callVision = () =>
    ai.models.generateContent({
      model: visionModel,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: validated.mimeType,
              data: validated.cleanBase64,
            },
          },
          {
            text: promptParts.join('\n\n'),
          },
        ],
      },
      config: {
        systemInstruction,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
      },
    });

  let response;
  try {
    response = await callVision();
  } catch (firstErr) {
    const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
    if (msg.includes('503') || msg.includes('UNAVAILABLE')) {
      await new Promise((r) => setTimeout(r, 800));
      try {
        response = await callVision();
      } catch {
        throw new Error(
          'Gemini Vision is temporarily busy (503). Click Inspect Now to try again in a moment.'
        );
      }
    } else {
      throw firstErr;
    }
  }

  const analysis = (response.text ?? '').trim();
  if (!analysis) {
    throw new Error('Gemini vision returned an empty analysis.');
  }

  return {
    analysis,
    question,
    model: visionModel,
    timestamp: Date.now(),
  };
}
