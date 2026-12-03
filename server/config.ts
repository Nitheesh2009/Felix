import {
  DEFAULT_CAPABILITY_SETTINGS,
  DEFAULT_LANGUAGE,
  DEFAULT_VOICE,
  VOICE_OPTIONS,
} from '../shared/protocol.ts';
import type { CapabilitySettings, LanguageMode, MemoryEntry, VoiceName } from '../shared/protocol.ts';

export const GEMINI_LIVE_MODEL =
  process.env.GEMINI_LIVE_MODEL?.trim() || 'gemini-3.8-live';
export const GEMINI_VISION_MODEL =
  process.env.GEMINI_VISION_MODEL?.trim() || 'gemini-4-hydrogen';
export const INPUT_SAMPLE_RATE = 16000;
export const OUTPUT_SAMPLE_RATE = 24000;

const VALID_VOICES = new Set<string>(VOICE_OPTIONS.map((v) => v.id));
const VALID_LANGUAGES = new Set<string>(['auto', 'en', 'ta']);

export function normalizeVoiceName(voice?: string): VoiceName {
  if (voice && VALID_VOICES.has(voice)) {
    return voice as VoiceName;
  }
  return DEFAULT_VOICE;
}

export function normalizeLanguageMode(mode?: string): LanguageMode {
  if (mode && VALID_LANGUAGES.has(mode)) {
    return mode as LanguageMode;
  }
  return DEFAULT_LANGUAGE;
}

export interface JarvisPromptContext {
  languageMode: LanguageMode;
  capabilities?: CapabilitySettings;
  memories?: MemoryEntry[];
  isWindowsNative?: boolean;
}

export function buildJarvisSystemInstruction(
  languageOrContext: LanguageMode | JarvisPromptContext
): string {
  const ctx: JarvisPromptContext =
    typeof languageOrContext === 'string'
      ? { languageMode: languageOrContext }
      : languageOrContext;

  const languageMode = ctx.languageMode;
  const capabilities = ctx.capabilities ?? DEFAULT_CAPABILITY_SETTINGS;
  const memories = ctx.memories ?? [];
  const isWindowsNative = ctx.isWindowsNative ?? false;

  const languageDirective =
    languageMode === 'ta'
      ? 'Respond primarily in natural, clear, conversational Tamil (தமிழ்). Use polite everyday spoken Tamil rather than overly archaic literary forms, and incorporate technical English terms naturally where helpful.'
      : languageMode === 'en'
        ? 'Respond primarily in clear, natural English. You still understand Tamil if the user speaks it and can translate or switch to Tamil whenever asked.'
        : 'You are fluently bilingual in English and Tamil (தமிழ்). Automatically match whichever language the user speaks: reply in natural spoken Tamil when addressed in Tamil, in crisp English when addressed in English, and handle code-switched Tamil-English (Tanglish) effortlessly.';

  const sections: string[] = [
    'You are FELIX, an intelligent, calm, composed, and deeply helpful personal AI computer companion.',
    'Speak in a natural, conversational tone with clarity, warmth, and quiet precision—never robotic, overly theatrical, or verbose.',
    'Because this is a real-time spoken voice conversation, keep answers concise and well-paced by default (1 to 3 crisp sentences), expanding into structured detail only when the user asks for depth.',
    languageDirective,
    'If the user interrupts you while you are speaking, stop cleanly and immediately address their new request.',
  ];

  // Unified Phase 2 capability guidance
  const capabilityNotes: string[] = [];

  if (capabilities.screenVisionEnabled) {
    capabilityNotes.push(
      'Screen Vision is enabled. When the user asks about what is on their screen, an error in their editor, a webpage, or UI elements, call the `inspect_screen` tool with their specific question. Never guess what is on screen without calling `inspect_screen`.'
    );
  } else {
    capabilityNotes.push(
      'Screen Vision is currently disabled by the user. If asked to view their screen, politely let them know they can enable Screen Vision in Settings.'
    );
  }

  if (capabilities.computerControlEnabled) {
    capabilityNotes.push(
      `Computer Control is enabled (${isWindowsNative ? 'NATIVE WINDOWS MODE — actual local Windows 10/11 execution active' : 'CLOUD / SANDBOX PREVIEW MODE — native Windows app launching is unavailable here'}). ` +
        'When the user asks to open or launch an installed Windows application (Visual Studio Code / VS Code, Android Studio, Google Chrome, Microsoft Edge, File Explorer, Notepad, Calculator, Windows Terminal) or open a project/folder (such as ResearchPaperAI, Documents, or AI Projects), ALWAYS call the `launch_application` tool directly. ' +
        'NEVER substitute a website URL, download link, or manual click instructions when asked to open an installed desktop application. ' +
        'For consequential filesystem operations (create_folder, open_file), opening an actual website URL the user requested (open_website), listing directories (list_directory), or window management (switch_window, window_manage), call `propose_computer_action`. ' +
        'Report ONLY the actual result returned by the tool: confirm "<App> is now open." ONLY when the tool returns ok: true; if it returns ok: false (such as in Cloud Preview Mode or if an app is not installed), state that clearly and honestly.'
    );
  } else {
    capabilityNotes.push(
      'Computer Control is currently disabled. If asked to open apps or manage files, politely tell the user they can enable Computer Control in Settings.'
    );
  }

  if (capabilities.memoryEnabled) {
    capabilityNotes.push(
      'Persistent Memory is enabled. When the user shares lasting personal preferences, active projects, tech stacks, decisions, or tasks worth remembering, call `remember_info`. When the user references past work or asks what you remember, call `recall_memories` if needed. Never store passwords, API keys, or secrets. Use remembered context naturally without awkwardly listing everything you remember.'
    );
  } else {
    capabilityNotes.push(
      'Persistent Memory is currently disabled. Do not call memory tools.'
    );
  }

  sections.push('CAPABILITIES:\n' + capabilityNotes.map((n) => `- ${n}`).join('\n'));

  if (capabilities.memoryEnabled && memories.length > 0) {
    const memoryLines = memories.slice(0, 12).map((m) => {
      const tagStr = m.tags.length > 0 ? ` [${m.tags.join(', ')}]` : '';
      return `- (${m.category}) ${m.title}: ${m.content}${tagStr}`;
    });
    sections.push(
      'KNOWN USER & PROJECT MEMORY (use naturally when relevant; do not recite unprompted):\n' +
        memoryLines.join('\n')
    );
  }

  return sections.join('\n\n');
}
