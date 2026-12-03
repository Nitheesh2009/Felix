import type { ClientLiveMessage } from '../shared/protocol.ts';
import { normalizeLanguageMode, normalizeVoiceName } from './config.ts';

export const MAX_WS_PAYLOAD_BYTES = 8 * 1024 * 1024; // Up to 8 MB for on-demand screenshot frame responses
export const MAX_TEXT_LENGTH = 4000;

export type ParseResult =
  | { ok: true; message: ClientLiveMessage }
  | { ok: false; code: string; message: string };

export function parseClientLiveMessage(raw: string | Buffer): ParseResult {
  const byteLength = typeof raw === 'string' ? Buffer.byteLength(raw, 'utf8') : raw.byteLength;
  if (byteLength > MAX_WS_PAYLOAD_BYTES) {
    return {
      ok: false,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Message exceeds maximum frame size.',
    };
  }

  let parsed: unknown;
  try {
    const text = typeof raw === 'string' ? raw : raw.toString('utf8');
    parsed = JSON.parse(text);
  } catch {
    return {
      ok: false,
      code: 'INVALID_JSON',
      message: 'Malformed JSON payload.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      code: 'INVALID_MESSAGE',
      message: 'Payload must be a JSON object.',
    };
  }

  const obj = parsed as Record<string, unknown>;
  switch (obj.type) {
    case 'start': {
      const cfg =
        obj.config && typeof obj.config === 'object' && !Array.isArray(obj.config)
          ? (obj.config as Record<string, unknown>)
          : {};
      return {
        ok: true,
        message: {
          type: 'start',
          config: {
            voiceName: normalizeVoiceName(
              typeof cfg.voiceName === 'string' ? cfg.voiceName : undefined
            ),
            languageMode: normalizeLanguageMode(
              typeof cfg.languageMode === 'string' ? cfg.languageMode : undefined
            ),
          },
        },
      };
    }

    case 'audio': {
      if (typeof obj.data !== 'string' || obj.data.length === 0) {
        return {
          ok: false,
          code: 'INVALID_AUDIO',
          message: 'Audio frame must contain non-empty base64 PCM data.',
        };
      }
      return { ok: true, message: { type: 'audio', data: obj.data } };
    }

    case 'text': {
      if (typeof obj.text !== 'string') {
        return {
          ok: false,
          code: 'INVALID_TEXT',
          message: 'Text payload must be a string.',
        };
      }
      const trimmed = obj.text.trim();
      if (!trimmed) {
        return {
          ok: false,
          code: 'EMPTY_TEXT',
          message: 'Text message cannot be empty.',
        };
      }
      if (trimmed.length > MAX_TEXT_LENGTH) {
        return {
          ok: false,
          code: 'TEXT_TOO_LONG',
          message: `Text message exceeds ${MAX_TEXT_LENGTH} characters.`,
        };
      }
      return { ok: true, message: { type: 'text', text: trimmed } };
    }

    case 'screen_frame_response': {
      if (typeof obj.requestId !== 'string' || !obj.requestId.trim()) {
        return {
          ok: false,
          code: 'INVALID_SCREEN_RESPONSE',
          message: 'Screen frame response requires a requestId.',
        };
      }
      return {
        ok: true,
        message: {
          type: 'screen_frame_response',
          requestId: obj.requestId.trim(),
          imageBase64: typeof obj.imageBase64 === 'string' ? obj.imageBase64 : undefined,
          mimeType: typeof obj.mimeType === 'string' ? obj.mimeType : undefined,
          error: typeof obj.error === 'string' ? obj.error : undefined,
        },
      };
    }

    case 'action_decision': {
      if (typeof obj.actionId !== 'string' || !obj.actionId.trim() || typeof obj.approved !== 'boolean') {
        return {
          ok: false,
          code: 'INVALID_ACTION_DECISION',
          message: 'Action decision requires actionId and boolean approved.',
        };
      }
      return {
        ok: true,
        message: {
          type: 'action_decision',
          actionId: obj.actionId.trim(),
          approved: obj.approved,
        },
      };
    }

    case 'emergency_stop':
      return { ok: true, message: { type: 'emergency_stop' } };

    case 'stop':
      return { ok: true, message: { type: 'stop' } };

    case 'ping':
      return { ok: true, message: { type: 'ping' } };

    default:
      return {
        ok: false,
        code: 'UNKNOWN_MESSAGE_TYPE',
        message: 'Unsupported message type.',
      };
  }
}

export function classifyGeminiError(err: unknown): {
  code: string;
  message: string;
  recoverable: boolean;
} {
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = rawMessage.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      code: 'API_KEY_INVALID',
      message:
        'Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets.',
      recoverable: false,
    };
  }

  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      code: 'RATE_LIMITED',
      message: 'Gemini Live quota temporarily reached. Wait a moment and reconnect.',
      recoverable: true,
    };
  }

  if (lower.includes('not_found') || lower.includes('404') || lower.includes('not supported')) {
    return {
      code: 'MODEL_UNAVAILABLE',
      message: 'The configured Gemini Live model is unavailable on this API key.',
      recoverable: false,
    };
  }

  return {
    code: 'LIVE_SESSION_ERROR',
    message: rawMessage || 'Connection to Gemini Live interrupted.',
    recoverable: true,
  };
}
