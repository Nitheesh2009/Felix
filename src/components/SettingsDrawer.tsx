import { useState } from 'react';
import {
  Activity,
  Check,
  Cpu,
  Eye,
  FolderOpen,
  FolderPlus,
  Globe,
  Languages,
  Minimize2,
  Monitor,
  MonitorOff,
  MonitorUp,
  OctagonX,
  Palette,
  Power,
  RotateCcw,
  Sparkles,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { DesktopRuntimeMode, MiniOrbDesktopPreferences } from '../../shared/miniOrb';
import {
  ActivityLogEntry,
  AutomationActionType,
  CapabilitySettings,
  HealthStatusResponse,
  LANGUAGE_OPTIONS,
  LanguageMode,
  MemoryCategory,
  MemoryEntry,
  VOICE_OPTIONS,
  VoiceName,
} from '../../shared/protocol';
import { ActivityHistoryView } from './ActivityHistoryView';
import { AmbientGlowIntensity } from './JarvisOrbVisualizer';
import { MemoryManager } from './MemoryManager';

export type SettingsTab = 'controls' | 'memory' | 'activity';

interface SettingsDrawerProps {
  isOpen: boolean;
  initialTab?: SettingsTab;
  voiceName: VoiceName;
  languageMode: LanguageMode;
  ambientGlow: AmbientGlowIntensity;
  serverHealth: HealthStatusResponse | null;
  capabilities: CapabilitySettings;
  isScreenSharing: boolean;
  screenSurfaceLabel: string | null;
  emergencyStopped: boolean;
  memories: MemoryEntry[];
  activityLogs: ActivityLogEntry[];
  desktopRuntimeMode: DesktopRuntimeMode;
  desktopPrefs: MiniOrbDesktopPreferences;
  onSelectVoice: (voice: VoiceName) => void;
  onSelectLanguage: (mode: LanguageMode) => void;
  onSelectAmbientGlow: (glow: AmbientGlowIntensity) => void;
  onSaveCapabilities: (patch: Partial<CapabilitySettings>) => void;
  onUpdateDesktopPrefs: (patch: Partial<MiniOrbDesktopPreferences>) => void;
  onMinimizeToMiniOrb: () => void;
  onResetMiniOrbPosition: () => void;
  onExitDesktopApp: () => void;
  onStartScreenShare: () => void;
  onStopScreenShare: () => void;
  onEmergencyStop: () => void;
  onProposeAction: (
    actionType: AutomationActionType,
    params: Record<string, string>,
    reason?: string
  ) => void;
  onSearchMemories: (q: string) => void;
  onCreateMemory: (input: {
    category: MemoryCategory;
    title: string;
    content: string;
    tags: string[];
  }) => Promise<void>;
  onUpdateMemory: (
    id: string,
    input: {
      category: MemoryCategory;
      title: string;
      content: string;
      tags: string[];
    }
  ) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onClearAllMemories: () => Promise<void>;
  onClearActivity: () => void;
  onClose: () => void;
}

const AMBIENT_GLOW_OPTIONS: { id: AmbientGlowIntensity; label: string; desc: string }[] = [
  { id: 'subtle', label: 'Subtle', desc: 'Restrained atmospheric halo' },
  { id: 'balanced', label: 'Balanced', desc: 'Default FELIX luminous glow' },
  { id: 'vivid', label: 'Vivid', desc: 'Richer midnight-blue aura' },
];

export function SettingsDrawer({
  isOpen,
  voiceName,
  languageMode,
  ambientGlow,
  serverHealth,
  capabilities,
  isScreenSharing,
  screenSurfaceLabel,
  emergencyStopped,
  memories,
  activityLogs,
  desktopRuntimeMode,
  desktopPrefs,
  onSelectVoice,
  onSelectLanguage,
  onSelectAmbientGlow,
  onSaveCapabilities,
  onUpdateDesktopPrefs,
  onMinimizeToMiniOrb,
  onResetMiniOrbPosition,
  onExitDesktopApp,
  onStartScreenShare,
  onStopScreenShare,
  onEmergencyStop,
  onProposeAction,
  onSearchMemories,
  onCreateMemory,
  onUpdateMemory,
  onDeleteMemory,
  onClearAllMemories,
  onClearActivity,
  onClose,
}: SettingsDrawerProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('controls');
  const [quickFolderName, setQuickFolderName] = useState('');

  if (!isOpen) return null;

  const platform = serverHealth?.platform;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="FELIX settings, memory, and activity"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close settings overlay"
        onClick={onClose}
        className="fixed inset-0 bg-[#02050E]/75 backdrop-blur-xs cursor-default"
      />

      {/* Drawer Panel */}
      <div className="felix-glass relative z-10 w-full max-w-lg border-l border-sky-400/16 h-full flex flex-col shadow-2xl shadow-black/70">
        {/* Header */}
        <div className="h-14 px-6 border-b border-sky-400/12 flex items-center justify-between shrink-0">
          <h2
            style={{ fontFamily: 'var(--font-display)' }}
            className="text-sm font-semibold tracking-wide text-slate-100"
          >
            FELIX Control Center
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-sky-500/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="px-6 py-2.5 border-b border-sky-400/10 flex items-center gap-1.5 shrink-0 bg-[#050A19]/75"
        >
          {(
            [
              { id: 'controls', label: 'Settings' },
              { id: 'memory', label: `Memory (${memories.length})` },
              { id: 'activity', label: `Activity (${activityLogs.length})` },
            ] as const
          ).map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                data-testid={`settings-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 h-8 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                  selected
                    ? 'bg-sky-500/16 text-sky-200 border border-sky-400/32'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {activeTab === 'controls' && (
            <div className="space-y-7">
              {/* 1. Voice & Audio */}
              <section className="space-y-3" data-testid="settings-section-voice">
                <div className="flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
                  <h3 className="text-xs font-semibold text-slate-100">Voice &amp; Audio</h3>
                </div>
                <p className="text-xs text-slate-400">
                  Choose FELIX&apos;s real-time Gemini Live voice profile. Switching reconnects
                  seamlessly.
                </p>

                <div className="space-y-1.5">
                  {VOICE_OPTIONS.map((voice) => {
                    const selected = voiceName === voice.id;
                    return (
                      <button
                        key={voice.id}
                        type="button"
                        onClick={() => onSelectVoice(voice.id)}
                        aria-pressed={selected}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                          selected
                            ? 'bg-sky-500/12 border-sky-400/38 text-sky-100'
                            : 'bg-[#0A1328]/72 border-sky-400/12 text-slate-200 hover:border-sky-400/26'
                        }`}
                      >
                        <div>
                          <span className="block text-sm font-medium">{voice.label}</span>
                          <span className="block text-xs text-slate-400 mt-0.5">
                            {voice.character}
                          </span>
                        </div>
                        {selected && <Check className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 2. Language */}
              <section
                className="space-y-3 pt-5 border-t border-sky-400/12"
                data-testid="settings-section-language"
              >
                <div className="flex items-center gap-2">
                  <Languages className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
                  <h3 className="text-xs font-semibold text-slate-100">Language</h3>
                </div>
                <p className="text-xs text-slate-400">
                  Natural English, Tamil (தமிழ்), and bilingual conversation switching.
                </p>

                <div className="space-y-1.5">
                  {LANGUAGE_OPTIONS.map((option) => {
                    const selected = languageMode === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => onSelectLanguage(option.id)}
                        aria-pressed={selected}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                          selected
                            ? 'bg-sky-500/12 border-sky-400/38 text-sky-100'
                            : 'bg-[#0A1328]/72 border-sky-400/12 text-slate-200 hover:border-sky-400/26'
                        }`}
                      >
                        <div>
                          <span className="block text-sm font-medium">
                            {option.label} · {option.nativeLabel}
                          </span>
                          <span className="block text-xs text-slate-400 mt-0.5">
                            {option.description}
                          </span>
                        </div>
                        {selected && <Check className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 3. Screen Vision */}
              <section
                className="space-y-3 pt-5 border-t border-sky-400/12"
                data-testid="settings-section-vision"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
                    <h3 className="text-xs font-semibold text-slate-100">Screen Vision</h3>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={capabilities.screenVisionEnabled}
                    aria-label="Toggle Screen Vision"
                    onClick={() =>
                      onSaveCapabilities({ screenVisionEnabled: !capabilities.screenVisionEnabled })
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      capabilities.screenVisionEnabled ? 'bg-sky-400' : 'bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-[#040B1A] transition-transform ${
                        capabilities.screenVisionEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="px-3.5 py-3 rounded-xl bg-[#0A1328]/72 border border-sky-400/12 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-400">Capture status</span>
                    <span className={isScreenSharing ? 'text-cyan-300 font-medium' : 'text-slate-300'}>
                      {isScreenSharing ? `Active · ${screenSurfaceLabel || 'Shared screen'}` : 'Inactive'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    FELIX only captures a single on-demand frame when you ask or click Inspect Now.
                  </p>
                  <div className="flex items-center gap-2 pt-0.5">
                    {isScreenSharing ? (
                      <button
                        type="button"
                        onClick={onStopScreenShare}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-400/30 text-xs font-medium cursor-pointer"
                      >
                        <MonitorOff className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Stop Sharing</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!capabilities.screenVisionEnabled}
                        onClick={() => {
                          onStartScreenShare();
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-400/30 text-xs font-medium disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <MonitorUp className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Share Screen</span>
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* 4. Computer Control */}
              <section
                className="space-y-3 pt-5 border-t border-sky-400/12"
                data-testid="settings-section-control"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
                    <h3 className="text-xs font-semibold text-slate-100">Computer Control</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onEmergencyStop}
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 text-rose-200 border border-rose-400/30 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <OctagonX className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Stop Control</span>
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={capabilities.computerControlEnabled}
                      aria-label="Toggle Windows Computer Control"
                      onClick={() =>
                        onSaveCapabilities({
                          computerControlEnabled: !capabilities.computerControlEnabled,
                        })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        capabilities.computerControlEnabled ? 'bg-sky-400' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-[#040B1A] transition-transform ${
                          capabilities.computerControlEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">
                  {emergencyStopped
                    ? 'Paused by Emergency Stop. Toggle on to re-arm validated actions.'
                    : platform?.isWindowsNative
                      ? 'Running on native Windows host — allowlisted apps launch directly; consequential workspace actions require confirmation.'
                      : 'Running in sandboxed cloud preview — workspace folder operations execute locally; native Windows desktop apps activate when running FELIX on Windows 10/11.'}
                </p>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!capabilities.computerControlEnabled}
                    onClick={() => {
                      onProposeAction(
                        'list_directory',
                        { folderPath: '.' },
                        'Inspect files in the approved workspace'
                      );
                      onClose();
                    }}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#0A1328]/75 hover:bg-[#0F1C3A] border border-sky-400/14 text-xs text-slate-200 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                    <span className="truncate">List Workspace</span>
                  </button>

                  <button
                    type="button"
                    disabled={!capabilities.computerControlEnabled}
                    onClick={() => {
                      onProposeAction('open_app', { appName: 'VS Code' }, 'Launch Visual Studio Code');
                      onClose();
                    }}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#0A1328]/75 hover:bg-[#0F1C3A] border border-sky-400/14 text-xs text-slate-200 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Monitor className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                    <span className="truncate">Launch VS Code</span>
                  </button>

                  <button
                    type="button"
                    disabled={!capabilities.computerControlEnabled}
                    onClick={() => {
                      onProposeAction(
                        'open_app',
                        { appName: 'Android Studio' },
                        'Launch Android Studio'
                      );
                      onClose();
                    }}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#0A1328]/75 hover:bg-[#0F1C3A] border border-sky-400/14 text-xs text-slate-200 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Monitor className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                    <span className="truncate">Android Studio</span>
                  </button>

                  <button
                    type="button"
                    disabled={!capabilities.computerControlEnabled}
                    onClick={() => {
                      onProposeAction(
                        'open_website',
                        { url: 'https://developer.android.com' },
                        'Open Android Developer documentation'
                      );
                      onClose();
                    }}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#0A1328]/75 hover:bg-[#0F1C3A] border border-sky-400/14 text-xs text-slate-200 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Globe className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                    <span className="truncate">Open Docs URL</span>
                  </button>
                </div>

                {/* Create Folder with Confirmation */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!quickFolderName.trim()) return;
                    onProposeAction(
                      'create_folder',
                      { folderName: quickFolderName.trim() },
                      `Create folder "${quickFolderName.trim()}" inside approved workspace`
                    );
                    setQuickFolderName('');
                    onClose();
                  }}
                  className="flex items-center gap-2 pt-1"
                >
                  <label htmlFor="quick-folder-input" className="sr-only">
                    New folder name
                  </label>
                  <input
                    id="quick-folder-input"
                    type="text"
                    value={quickFolderName}
                    onChange={(e) => setQuickFolderName(e.target.value)}
                    disabled={!capabilities.computerControlEnabled}
                    placeholder="Create folder (e.g. AI Projects)..."
                    className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-[#0A1328]/80 border border-sky-400/15 text-xs text-slate-100 placeholder:text-slate-500 disabled:opacity-45 focus:outline-none focus:border-sky-400/50"
                  />
                  <button
                    type="submit"
                    disabled={!capabilities.computerControlEnabled || !quickFolderName.trim()}
                    data-testid="propose-create-folder-btn"
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 text-xs font-medium border border-sky-400/25 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Create</span>
                  </button>
                </form>
              </section>

              {/* 5. Appearance */}
              <section
                className="space-y-3 pt-5 border-t border-sky-400/12"
                data-testid="settings-section-appearance"
              >
                <div className="flex items-center gap-2">
                  <Palette className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
                  <h3 className="text-xs font-semibold text-slate-100">Appearance</h3>
                </div>
                <p className="text-xs text-slate-400">
                  Adjust the ambient glow intensity around the FELIX energy orb.
                </p>

                <div className="grid grid-cols-3 gap-2">
                  {AMBIENT_GLOW_OPTIONS.map((opt) => {
                    const selected = ambientGlow === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSelectAmbientGlow(opt.id)}
                        aria-pressed={selected}
                        className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-sky-500/14 border-sky-400/40 text-sky-100'
                            : 'bg-[#0A1328]/72 border-sky-400/12 text-slate-300 hover:border-sky-400/26'
                        }`}
                      >
                        <span className="block text-xs font-medium">{opt.label}</span>
                        <span className="block text-[11px] text-slate-400 mt-0.5 leading-snug">
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 6. FELIX Mini Orb & Desktop Companion */}
              <section
                className="space-y-3 pt-5 border-t border-sky-400/12"
                data-testid="settings-section-mini-orb"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
                    <h3 className="text-xs font-semibold text-slate-100">
                      FELIX Mini Orb (Desktop Companion)
                    </h3>
                  </div>
                  <span
                    className={`text-[11px] font-medium ${
                      desktopRuntimeMode === 'electron-desktop'
                        ? 'text-cyan-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {desktopRuntimeMode === 'electron-desktop'
                      ? 'Windows Desktop Active'
                      : 'Browser Preview'}
                  </span>
                </div>

                {desktopRuntimeMode === 'electron-desktop' ? (
                  <div className="space-y-2.5">
                    <div className="rounded-xl border border-sky-400/14 bg-[#0A1328]/72 px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-200">Show floating Mini Orb</p>
                        <p className="text-[11px] text-slate-400">
                          Always-on-top 78px transparent orb over Windows apps.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={desktopPrefs.miniOrbVisible}
                        aria-label="Toggle floating Mini Orb"
                        onClick={() =>
                          onUpdateDesktopPrefs({ miniOrbVisible: !desktopPrefs.miniOrbVisible })
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                          desktopPrefs.miniOrbVisible ? 'bg-sky-500' : 'bg-slate-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                            desktopPrefs.miniOrbVisible ? 'translate-x-5.5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="rounded-xl border border-sky-400/14 bg-[#0A1328]/72 px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-200">
                          Keep running in background on close
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Minimizes to Mini Orb instead of closing FELIX until you select Exit.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={desktopPrefs.runInBackground}
                        aria-label="Toggle background operation on close"
                        onClick={() =>
                          onUpdateDesktopPrefs({ runInBackground: !desktopPrefs.runInBackground })
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                          desktopPrefs.runInBackground ? 'bg-sky-500' : 'bg-slate-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                            desktopPrefs.runInBackground ? 'translate-x-5.5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onMinimizeToMiniOrb();
                        }}
                        className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-sky-500/14 hover:bg-sky-500/22 text-sky-200 border border-sky-400/30 text-xs font-medium transition-colors cursor-pointer"
                      >
                        <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Minimize to Orb</span>
                      </button>
                      <button
                        type="button"
                        onClick={onResetMiniOrbPosition}
                        className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-[#0A1328]/80 hover:bg-[#111E3D] text-slate-200 border border-sky-400/16 text-xs font-medium transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                        <span>Reset Position</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={onExitDesktopApp}
                      className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-200 border border-rose-400/28 text-xs font-medium transition-colors cursor-pointer"
                    >
                      <Power className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Exit FELIX Completely</span>
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-sky-400/14 bg-[#0A1328]/72 p-3.5 space-y-2.5 text-xs">
                    <p className="text-slate-300 leading-relaxed">
                      Native transparent, always-on-top Windows floating overlays are not available inside a browser tab or AI Studio cloud preview. Run{' '}
                      <span className="font-mono text-sky-300">npm run desktop</span> locally on Windows 10/11 to launch the Electron shell with the real FELIX Mini Orb.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onMinimizeToMiniOrb();
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-sky-500/14 hover:bg-sky-500/22 text-sky-200 border border-sky-400/30 text-xs font-medium transition-colors cursor-pointer"
                    >
                      <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Preview Mini Orb &amp; Setup</span>
                    </button>
                  </div>
                )}
              </section>

              {/* 7. Connection & Diagnostics */}
              <section
                className="space-y-3 pt-5 border-t border-sky-400/12"
                data-testid="session-architecture"
              >
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
                  <h3 className="text-xs font-semibold text-slate-100">
                    Connection &amp; Diagnostics
                  </h3>
                </div>
                <dl className="space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-4">
                    <dt className="text-slate-400 shrink-0">Voice Live Model</dt>
                    <dd className="text-right">
                      <span className="font-mono text-slate-200 block">
                        {serverHealth?.model ?? 'Loading...'}
                      </span>
                      {serverHealth?.modelVerification?.live && (
                        <span
                          className={`text-[11px] ${
                            serverHealth.modelVerification.live.verified
                              ? 'text-sky-300'
                              : 'text-amber-300'
                          }`}
                        >
                          {serverHealth.modelVerification.live.replacedFallback
                            ? 'Verified API fallback'
                            : serverHealth.modelVerification.live.verified
                              ? 'Verified via Gemini API'
                              : 'Pending verification'}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <dt className="text-slate-400 shrink-0">Screen Vision Model</dt>
                    <dd className="text-right">
                      <span className="font-mono text-slate-200 block">
                        {serverHealth?.visionModel ?? 'Loading...'}
                      </span>
                      {serverHealth?.modelVerification?.vision && (
                        <span
                          className={`text-[11px] ${
                            serverHealth.modelVerification.vision.verified
                              ? 'text-sky-300'
                              : 'text-amber-300'
                          }`}
                        >
                          {serverHealth.modelVerification.vision.replacedFallback
                            ? 'Verified API fallback'
                            : serverHealth.modelVerification.vision.verified
                              ? 'Verified via Gemini API'
                              : 'Pending verification'}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <dt className="text-slate-400 shrink-0">Automation Adapter</dt>
                    <dd className="text-right">
                      <span className="font-mono text-slate-200 block">
                        {platform?.automationMode ?? 'Loading...'}
                      </span>
                      {platform?.adapterName && (
                        <span className="text-[11px] text-slate-400 block">
                          {platform.adapterName}
                        </span>
                      )}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-slate-400 shrink-0">Host Environment</dt>
                    <dd className="text-slate-200 text-right">
                      {platform?.hostOsLabel ?? platform?.platform ?? 'Detecting...'}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <dt className="text-slate-400 shrink-0">Native App Launch</dt>
                    <dd className="text-right text-slate-300">
                      {platform?.isWindowsNative
                        ? platform.detectedNativeApps.length > 0
                          ? `Active (${platform.detectedNativeApps.length} detected)`
                          : 'Active (Windows PATH lookup)'
                        : 'Inactive in sandbox (run locally on Windows 10/11)'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-slate-400 shrink-0">Desktop Companion</dt>
                    <dd className="text-slate-200 text-right">
                      {desktopRuntimeMode === 'electron-desktop'
                        ? 'Electron Shell (Mini Orb Active)'
                        : 'Browser Preview (Run npm run desktop on Windows)'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-slate-400 shrink-0">Credential Boundary</dt>
                    <dd className="text-slate-200">Server-side proxy only</dd>
                  </div>
                </dl>
              </section>

              {/* 8. Creators */}
              <section
                className="space-y-3 pt-5 border-t border-sky-400/12"
                data-testid="settings-section-creators"
              >
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
                  <h3 className="text-xs font-semibold text-slate-100">Creators</h3>
                </div>
                <div className="rounded-xl border border-sky-400/14 bg-[#0A1328]/72 px-3.5 py-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-400">Created by</span>
                    <span className="font-semibold tracking-wide text-sky-100">
                      NITHEESH KUMAR R
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-400">Built with</span>
                    <span className="font-medium text-slate-200">AI Studio</span>
                  </div>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'memory' && (
            <MemoryManager
              memories={memories}
              capabilities={capabilities}
              onToggleMemoryEnabled={(enabled) => onSaveCapabilities({ memoryEnabled: enabled })}
              onToggleCategoryPermission={(cat, enabled) =>
                onSaveCapabilities({
                  memoryCategories: { ...capabilities.memoryCategories, [cat]: enabled },
                })
              }
              onSearch={onSearchMemories}
              onCreate={onCreateMemory}
              onUpdate={onUpdateMemory}
              onDelete={onDeleteMemory}
              onClearAll={onClearAllMemories}
            />
          )}

          {activeTab === 'activity' && (
            <ActivityHistoryView entries={activityLogs} onClear={onClearActivity} />
          )}
        </div>
      </div>
    </div>
  );
}
