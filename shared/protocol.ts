export type VoiceName = 'Charon' | 'Zephyr' | 'Fenrir' | 'Puck' | 'Kore';

export type LanguageMode = 'auto' | 'en' | 'ta';

export interface VoiceOption {
  id: VoiceName;
  label: string;
  character: string;
}

export interface LanguageOption {
  id: LanguageMode;
  label: string;
  nativeLabel: string;
  description: string;
}

export const VOICE_OPTIONS: readonly VoiceOption[] = [
  { id: 'Charon', label: 'Charon', character: 'Calm, composed, resonant' },
  { id: 'Fenrir', label: 'Fenrir', character: 'Warm, grounded, authoritative' },
  { id: 'Zephyr', label: 'Zephyr', character: 'Crisp, bright, conversational' },
  { id: 'Puck', label: 'Puck', character: 'Agile, expressive, upbeat' },
  { id: 'Kore', label: 'Kore', character: 'Clear, balanced, steady' },
] as const;

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  {
    id: 'auto',
    label: 'Auto',
    nativeLabel: 'EN / தமிழ்',
    description: 'Seamlessly understands and responds in English, Tamil, or mixed conversation.',
  },
  {
    id: 'en',
    label: 'English',
    nativeLabel: 'English',
    description: 'Responds primarily in English while still understanding Tamil input.',
  },
  {
    id: 'ta',
    label: 'Tamil',
    nativeLabel: 'தமிழ்',
    description: 'Responds primarily in natural conversational Tamil while understanding English.',
  },
] as const;

export const DEFAULT_VOICE: VoiceName = 'Charon';
export const DEFAULT_LANGUAGE: LanguageMode = 'auto';

// ---------------- Phase 2 Capabilities & Memory ----------------

export type MemoryCategory = 'preference' | 'project' | 'context';

export interface MemoryCategoryPermissions {
  preference: boolean;
  project: boolean;
  context: boolean;
}

export interface CapabilitySettings {
  screenVisionEnabled: boolean;
  computerControlEnabled: boolean;
  memoryEnabled: boolean;
  memoryCategories: MemoryCategoryPermissions;
}

export const DEFAULT_CAPABILITY_SETTINGS: CapabilitySettings = {
  screenVisionEnabled: true,
  computerControlEnabled: true,
  memoryEnabled: true,
  memoryCategories: {
    preference: true,
    project: true,
    context: true,
  },
};

export interface MemoryEntry {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  tags: string[];
  source: 'user' | 'assistant';
  createdAt: number;
  updatedAt: number;
}

// ---------------- Phase 2 Windows Computer Control ----------------

export type AutomationActionType =
  | 'open_app'
  | 'open_website'
  | 'open_explorer'
  | 'list_directory'
  | 'create_folder'
  | 'open_file'
  | 'switch_window'
  | 'window_manage';

export type ActionRiskLevel = 'safe' | 'confirm';

export type ActionProposalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'executed'
  | 'failed'
  | 'stopped';

export interface PendingActionProposal {
  id: string;
  actionType: AutomationActionType;
  title: string;
  explanation: string;
  params: Record<string, string>;
  riskLevel: ActionRiskLevel;
  requiresConfirmation: boolean;
  status: ActionProposalStatus;
  createdAt: number;
  executedAt?: number;
  resultMessage?: string;
  openUrlInBrowser?: string;
  details?: Record<string, unknown>;
}

export interface PlatformCapabilities {
  platform: string;
  hostOsLabel: string;
  adapterName: string;
  isWindowsNative: boolean;
  automationMode: 'windows-native' | 'sandboxed-workspace';
  workspaceRoot: string;
  supportedApps: readonly string[];
  detectedNativeApps: readonly string[];
  capabilities: {
    nativeAppLaunch: boolean;
    fileExplorerLaunch: boolean;
    windowControl: boolean;
    workspaceFileOps: boolean;
  };
}

// ---------------- Phase 2 Screen Vision & Activity ----------------

export interface ScreenAnalysisResult {
  analysis: string;
  question: string;
  model: string;
  timestamp: number;
}

export type ActivityCategory = 'vision' | 'control' | 'memory' | 'session';
export type ActivityStatus = 'success' | 'pending' | 'blocked' | 'error';

export interface ActivityLogEntry {
  id: string;
  category: ActivityCategory;
  title: string;
  detail: string;
  status: ActivityStatus;
  timestamp: number;
}

// ---------------- Live WebSocket Protocol ----------------

export interface SessionConfigPayload {
  voiceName: VoiceName;
  languageMode: LanguageMode;
}

export type ClientLiveMessage =
  | { type: 'start'; config?: Partial<SessionConfigPayload> }
  | { type: 'audio'; data: string }
  | { type: 'text'; text: string }
  | {
      type: 'screen_frame_response';
      requestId: string;
      imageBase64?: string;
      mimeType?: string;
      error?: string;
    }
  | { type: 'action_decision'; actionId: string; approved: boolean }
  | { type: 'emergency_stop' }
  | { type: 'stop' }
  | { type: 'ping' };

export type ServerLiveMessage =
  | {
      type: 'ready';
      sessionId: string;
      model: string;
      voiceName: VoiceName;
      languageMode: LanguageMode;
    }
  | { type: 'audio'; data: string }
  | { type: 'input_transcript'; text: string; finished?: boolean }
  | { type: 'output_transcript'; text: string; finished?: boolean }
  | { type: 'interrupted' }
  | { type: 'turn_complete' }
  | { type: 'screen_capture_request'; requestId: string; question: string }
  | { type: 'action_proposal'; proposal: PendingActionProposal }
  | { type: 'action_result'; proposal: PendingActionProposal }
  | { type: 'memory_updated'; memory?: MemoryEntry }
  | { type: 'activity_logged'; entry: ActivityLogEntry }
  | { type: 'emergency_stopped'; timestamp: number }
  | { type: 'session_closed'; reason?: string }
  | { type: 'error'; code: string; message: string; recoverable: boolean }
  | { type: 'pong' };

export interface ModelVerificationEntry {
  configuredModel: string;
  activeModel: string;
  verified: boolean;
  supported: boolean;
  replacedFallback: boolean;
  supportedActions?: string[];
  note: string;
}

export interface ModelVerificationReport {
  checkedAt: number;
  live: ModelVerificationEntry;
  vision: ModelVerificationEntry;
}

export interface HealthStatusResponse {
  ok: boolean;
  service: string;
  model: string;
  visionModel: string;
  configured: boolean;
  audioSpec: {
    inputSampleRate: number;
    outputSampleRate: number;
    encoding: string;
  };
  platform: PlatformCapabilities;
  modelVerification?: ModelVerificationReport;
}
