import {
  DEFAULT_LANGUAGE,
  DEFAULT_VOICE,
  LanguageMode,
  VoiceName,
} from '../../shared/protocol';

export type ConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type AssistantPhase =
  | 'standby'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'muted'
  | 'error';

export type MicStatus = 'idle' | 'active' | 'muted' | 'denied' | 'unavailable';

export interface TranscriptMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  isStreaming: boolean;
  interrupted?: boolean;
}

export interface JarvisError {
  code: string;
  message: string;
  recoverable: boolean;
}

export interface JarvisState {
  connectionState: ConnectionState;
  micStatus: MicStatus;
  isMuted: boolean;
  isAssistantSpeaking: boolean;
  voiceName: VoiceName;
  languageMode: LanguageMode;
  sessionId: string | null;
  model: string;
  messages: TranscriptMessage[];
  error: JarvisError | null;
  reconnectAttempt: number;
}

export type JarvisAction =
  | { type: 'CONNECT_START' }
  | { type: 'RECONNECTING'; attempt: number }
  | {
      type: 'SESSION_READY';
      sessionId: string;
      model: string;
      voiceName: VoiceName;
      languageMode: LanguageMode;
    }
  | { type: 'MIC_STATUS'; status: MicStatus }
  | { type: 'TOGGLE_MUTE'; muted: boolean }
  | { type: 'ASSISTANT_SPEAKING'; speaking: boolean }
  | { type: 'INPUT_TRANSCRIPT'; text: string; finished?: boolean; now?: number }
  | { type: 'OUTPUT_TRANSCRIPT'; text: string; finished?: boolean; now?: number }
  | { type: 'USER_TEXT_SENT'; text: string; now?: number }
  | { type: 'ASSISTANT_MESSAGE'; text: string; now?: number }
  | { type: 'INTERRUPTED' }
  | { type: 'TURN_COMPLETE' }
  | { type: 'SET_VOICE'; voiceName: VoiceName }
  | { type: 'SET_LANGUAGE'; languageMode: LanguageMode }
  | { type: 'ERROR'; error: JarvisError }
  | { type: 'CLEAR_ERROR' }
  | { type: 'DISCONNECTED'; reason?: string }
  | { type: 'CLEAR_TRANSCRIPT' };

export function createInitialJarvisState(): JarvisState {
  return {
    connectionState: 'disconnected',
    micStatus: 'idle',
    isMuted: false,
    isAssistantSpeaking: false,
    voiceName: DEFAULT_VOICE,
    languageMode: DEFAULT_LANGUAGE,
    sessionId: null,
    model: 'gemini-3.8-live',
    messages: [],
    error: null,
    reconnectAttempt: 0,
  };
}

export function deriveAssistantPhase(state: JarvisState): AssistantPhase {
  if (state.connectionState === 'error') return 'error';
  if (state.connectionState === 'connecting' || state.connectionState === 'reconnecting') {
    return 'connecting';
  }
  if (state.connectionState !== 'connected') return 'standby';
  if (state.isAssistantSpeaking) return 'speaking';
  if (state.isMuted || state.micStatus === 'muted' || state.micStatus === 'denied') {
    return 'muted';
  }
  return 'listening';
}

/**
 * Merges streaming transcript fragments cleanly across English and Tamil script.
 */
export function mergeTranscriptChunk(existing: string, incoming: string): string {
  if (!incoming) return existing;
  if (!existing) return incoming.trimStart();

  // If the upstream sends cumulative text that starts with the existing text, replace cleanly
  if (incoming.startsWith(existing)) {
    return incoming;
  }

  return existing + incoming;
}

function finalizeStreamingMessages(
  messages: TranscriptMessage[],
  roleFilter?: 'user' | 'assistant',
  markInterrupted = false
): TranscriptMessage[] {
  let changed = false;
  const next = messages.map((msg) => {
    if (!msg.isStreaming) return msg;
    if (roleFilter && msg.role !== roleFilter) return msg;
    changed = true;
    return {
      ...msg,
      text: msg.text.trim(),
      isStreaming: false,
      interrupted: markInterrupted ? true : msg.interrupted,
    };
  });
  return changed ? next : messages;
}

function appendTranscript(
  messages: TranscriptMessage[],
  role: 'user' | 'assistant',
  chunk: string,
  finished: boolean | undefined,
  now: number
): TranscriptMessage[] {
  if (!chunk) return messages;

  // Finalize any streaming message from the opposite speaker first
  const otherRole = role === 'user' ? 'assistant' : 'user';
  const cleaned = finalizeStreamingMessages(messages, otherRole, false);

  const last = cleaned[cleaned.length - 1];
  if (last && last.role === role && last.isStreaming) {
    const mergedText = mergeTranscriptChunk(last.text, chunk);
    const updated: TranscriptMessage = {
      ...last,
      text: finished ? mergedText.trim() : mergedText,
      isStreaming: !finished,
    };
    return [...cleaned.slice(0, -1), updated];
  }

  const trimmedStart = chunk.trimStart();
  if (!trimmedStart) return cleaned;

  const created: TranscriptMessage = {
    id: `${role}-${now}-${cleaned.length + 1}`,
    role,
    text: finished ? trimmedStart.trim() : trimmedStart,
    timestamp: now,
    isStreaming: !finished,
  };
  return [...cleaned, created];
}

export function jarvisReducer(state: JarvisState, action: JarvisAction): JarvisState {
  switch (action.type) {
    case 'CONNECT_START':
      return {
        ...state,
        connectionState: 'connecting',
        error: null,
        reconnectAttempt: 0,
      };

    case 'RECONNECTING':
      return {
        ...state,
        connectionState: 'reconnecting',
        isAssistantSpeaking: false,
        reconnectAttempt: action.attempt,
        messages: finalizeStreamingMessages(state.messages),
      };

    case 'SESSION_READY':
      return {
        ...state,
        connectionState: 'connected',
        sessionId: action.sessionId,
        model: action.model,
        voiceName: action.voiceName,
        languageMode: action.languageMode,
        error: null,
        reconnectAttempt: 0,
      };

    case 'MIC_STATUS':
      return {
        ...state,
        micStatus: action.status,
        isMuted: action.status === 'muted' ? true : action.status === 'active' ? false : state.isMuted,
      };

    case 'TOGGLE_MUTE':
      return {
        ...state,
        isMuted: action.muted,
        micStatus:
          state.micStatus === 'denied' || state.micStatus === 'unavailable'
            ? state.micStatus
            : action.muted
              ? 'muted'
              : 'active',
      };

    case 'ASSISTANT_SPEAKING':
      return {
        ...state,
        isAssistantSpeaking: action.speaking,
      };

    case 'INPUT_TRANSCRIPT':
      return {
        ...state,
        messages: appendTranscript(
          state.messages,
          'user',
          action.text,
          action.finished,
          action.now ?? Date.now()
        ),
      };

    case 'OUTPUT_TRANSCRIPT':
      return {
        ...state,
        messages: appendTranscript(
          state.messages,
          'assistant',
          action.text,
          action.finished,
          action.now ?? Date.now()
        ),
      };

    case 'USER_TEXT_SENT': {
      const text = action.text.trim();
      if (!text) return state;
      const now = action.now ?? Date.now();
      const cleaned = finalizeStreamingMessages(state.messages);
      return {
        ...state,
        messages: [
          ...cleaned,
          {
            id: `user-${now}-${cleaned.length + 1}`,
            role: 'user',
            text,
            timestamp: now,
            isStreaming: false,
          },
        ],
      };
    }

    case 'ASSISTANT_MESSAGE': {
      const text = action.text.trim();
      if (!text) return state;
      const now = action.now ?? Date.now();
      const cleaned = finalizeStreamingMessages(state.messages);
      return {
        ...state,
        messages: [
          ...cleaned,
          {
            id: `assistant-${now}-${cleaned.length + 1}`,
            role: 'assistant',
            text,
            timestamp: now,
            isStreaming: false,
          },
        ],
      };
    }

    case 'INTERRUPTED':
      return {
        ...state,
        isAssistantSpeaking: false,
        messages: finalizeStreamingMessages(state.messages, 'assistant', true),
      };

    case 'TURN_COMPLETE':
      return {
        ...state,
        messages: finalizeStreamingMessages(state.messages),
      };

    case 'SET_VOICE':
      return {
        ...state,
        voiceName: action.voiceName,
      };

    case 'SET_LANGUAGE':
      return {
        ...state,
        languageMode: action.languageMode,
      };

    case 'ERROR':
      return {
        ...state,
        connectionState: action.error.recoverable ? state.connectionState : 'error',
        isAssistantSpeaking: false,
        error: action.error,
        messages: finalizeStreamingMessages(state.messages),
      };

    case 'CLEAR_ERROR':
      return {
        ...state,
        error: null,
        connectionState: state.connectionState === 'error' ? 'disconnected' : state.connectionState,
      };

    case 'DISCONNECTED':
      return {
        ...state,
        connectionState: 'disconnected',
        micStatus: state.micStatus === 'denied' ? 'denied' : 'idle',
        isMuted: false,
        isAssistantSpeaking: false,
        sessionId: null,
        reconnectAttempt: 0,
        messages: finalizeStreamingMessages(state.messages),
      };

    case 'CLEAR_TRANSCRIPT':
      return {
        ...state,
        messages: [],
      };

    default:
      return state;
  }
}

export function getLatestLiveCaption(
  messages: TranscriptMessage[]
): { role: 'user' | 'assistant'; text: string; isStreaming: boolean } | null {
  if (messages.length === 0) return null;
  const last = messages[messages.length - 1];
  if (!last.text.trim()) return null;
  return {
    role: last.role,
    text: last.text,
    isStreaming: last.isStreaming,
  };
}
