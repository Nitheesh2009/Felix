import path from 'node:path';
import type { PlatformCapabilities } from '../../shared/protocol.ts';

export interface AllowedAppDefinition {
  id: string;
  displayName: string;
  aliases: readonly string[];
  windowsCandidates: () => string[];
  windowsFallbackCommand: string;
}

export const ALLOWED_APPS: readonly AllowedAppDefinition[] = [
  {
    id: 'vscode',
    displayName: 'Visual Studio Code',
    aliases: ['vscode', 'vs code', 'code', 'visual studio code'],
    windowsCandidates: () => [
      path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Microsoft VS Code', 'Code.exe'),
      path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Microsoft VS Code', 'Code.exe'),
      path.join(
        process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
        'Microsoft VS Code',
        'Code.exe'
      ),
    ],
    windowsFallbackCommand: 'code.cmd',
  },
  {
    id: 'android_studio',
    displayName: 'Android Studio',
    aliases: ['android studio', 'android_studio', 'studio', 'studio64'],
    windowsCandidates: () => [
      path.join(
        process.env.ProgramFiles ?? 'C:\\Program Files',
        'Android',
        'Android Studio',
        'bin',
        'studio64.exe'
      ),
      path.join(
        process.env.LOCALAPPDATA ?? '',
        'Programs',
        'Android Studio',
        'bin',
        'studio64.exe'
      ),
      path.join(
        process.env.LOCALAPPDATA ?? '',
        'JetBrains',
        'Toolbox',
        'scripts',
        'studio.cmd'
      ),
    ],
    windowsFallbackCommand: 'studio64.exe',
  },
  {
    id: 'chrome',
    displayName: 'Google Chrome',
    aliases: ['chrome', 'google chrome'],
    windowsCandidates: () => [
      path.join(
        process.env.ProgramFiles ?? 'C:\\Program Files',
        'Google',
        'Chrome',
        'Application',
        'chrome.exe'
      ),
      path.join(
        process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
        'Google',
        'Chrome',
        'Application',
        'chrome.exe'
      ),
      path.join(
        process.env.LOCALAPPDATA ?? '',
        'Google',
        'Chrome',
        'Application',
        'chrome.exe'
      ),
    ],
    windowsFallbackCommand: 'chrome.exe',
  },
  {
    id: 'edge',
    displayName: 'Microsoft Edge',
    aliases: ['edge', 'microsoft edge', 'msedge'],
    windowsCandidates: () => [
      path.join(
        process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
        'Microsoft',
        'Edge',
        'Application',
        'msedge.exe'
      ),
      path.join(
        process.env.ProgramFiles ?? 'C:\\Program Files',
        'Microsoft',
        'Edge',
        'Application',
        'msedge.exe'
      ),
    ],
    windowsFallbackCommand: 'msedge.exe',
  },
  {
    id: 'explorer',
    displayName: 'File Explorer',
    aliases: ['explorer', 'file explorer', 'files'],
    windowsCandidates: () => [path.join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe')],
    windowsFallbackCommand: 'explorer.exe',
  },
  {
    id: 'notepad',
    displayName: 'Notepad',
    aliases: ['notepad', 'text editor'],
    windowsCandidates: () => [
      path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'notepad.exe'),
    ],
    windowsFallbackCommand: 'notepad.exe',
  },
  {
    id: 'calculator',
    displayName: 'Calculator',
    aliases: ['calculator', 'calc'],
    windowsCandidates: () => [
      path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'calc.exe'),
    ],
    windowsFallbackCommand: 'calc.exe',
  },
  {
    id: 'terminal',
    displayName: 'Windows Terminal',
    aliases: ['terminal', 'windows terminal', 'wt'],
    windowsCandidates: () => [
      path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WindowsApps', 'wt.exe'),
    ],
    windowsFallbackCommand: 'wt.exe',
  },
];

export function resolveAllowedApp(rawName: string): AllowedAppDefinition | null {
  const normalized = rawName.trim().toLowerCase();
  if (!normalized) return null;
  for (const app of ALLOWED_APPS) {
    if (app.id === normalized || app.aliases.includes(normalized)) {
      return app;
    }
  }
  return null;
}

export interface AdapterExecutionResult {
  status: 'executed' | 'failed';
  message: string;
  openUrlInBrowser?: string;
  details?: Record<string, unknown>;
}

export interface HostAutomationAdapter {
  readonly mode: 'windows-native' | 'sandboxed-workspace';
  readonly adapterName: string;
  readonly platform: NodeJS.Platform;
  readonly workspaceRoot: string;
  getPlatformCapabilities(): PlatformCapabilities;
  openApp(app: AllowedAppDefinition, targetPath?: string, relativeTarget?: string): Promise<AdapterExecutionResult>;
  openWebsite(url: string): Promise<AdapterExecutionResult>;
  openExplorer(resolvedPath: string, relativePath: string): Promise<AdapterExecutionResult>;
  openFile(resolvedPath: string, relativePath: string, sizeBytes: number): Promise<AdapterExecutionResult>;
  manageWindow(target: string, operation: string): Promise<AdapterExecutionResult>;
}
