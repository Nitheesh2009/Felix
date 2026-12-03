import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  ActionRiskLevel,
  AutomationActionType,
  PendingActionProposal,
  PlatformCapabilities,
} from '../shared/protocol.ts';
import { ALLOWED_APPS, resolveAllowedApp } from './adapters/automationAdapter.ts';
import type { AllowedAppDefinition, HostAutomationAdapter } from './adapters/automationAdapter.ts';
import { SandboxedWorkspaceAdapter } from './adapters/sandboxedWorkspaceAdapter.ts';
import { WindowsNativeAdapter } from './adapters/windowsNativeAdapter.ts';
import type { WindowsProcessRunner } from './adapters/windowsNativeAdapter.ts';

export { ALLOWED_APPS, resolveAllowedApp };
export type { AllowedAppDefinition, HostAutomationAdapter, WindowsProcessRunner };

const VALID_WINDOW_OPS = new Set(['minimize', 'maximize', 'restore', 'focus']);

export function validateSafeWebsiteUrl(
  rawUrl: string
): { ok: true; url: string } | { ok: false; message: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, message: 'Website URL is required.' };
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, message: 'Invalid website URL format.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, message: 'Only HTTPS websites are permitted for security.' };
  }

  const host = parsed.hostname.toLowerCase();
  const blockedHosts = new Set(['localhost', '0.0.0.0', '::1', '[::1]']);
  if (
    blockedHosts.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return { ok: false, message: 'Loopback and private network URLs are blocked.' };
  }

  return { ok: true, url: parsed.toString() };
}

/**
 * Resolves a user-supplied relative path strictly inside workspaceRoot using path.resolve + trailing path.sep boundary check.
 */
export function resolveConfinedWorkspacePath(
  workspaceRoot: string,
  relativeInput = ''
): { ok: true; resolvedPath: string; relativePath: string } | { ok: false; message: string } {
  const baseDir = path.resolve(workspaceRoot);
  const cleaned = relativeInput.trim().replace(/^[/\\]+/, '');

  if (!cleaned || cleaned === '.') {
    return { ok: true, resolvedPath: baseDir, relativePath: '' };
  }

  // If workspaceRoot already points at the user's Documents folder (default on Windows),
  // map "Documents" / "My Documents" directly to workspaceRoot instead of Documents/Documents.
  const baseLeaf = path.basename(baseDir).toLowerCase();
  const normalizedLower = cleaned.replace(/\\/g, '/').toLowerCase();
  if (
    baseLeaf === 'documents' &&
    (normalizedLower === 'documents' || normalizedLower === 'my documents')
  ) {
    return { ok: true, resolvedPath: baseDir, relativePath: '' };
  }
  const strippedDocsPrefix =
    baseLeaf === 'documents' && /^(?:my )?documents\//i.test(cleaned.replace(/\\/g, '/'))
      ? cleaned.replace(/\\/g, '/').replace(/^(?:my )?documents\//i, '')
      : cleaned;

  if (/[\0<>:"|?*]/.test(strippedDocsPrefix)) {
    return { ok: false, message: 'Path contains invalid characters.' };
  }

  const resolved = path.resolve(baseDir, strippedDocsPrefix);
  if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) {
    return {
      ok: false,
      message: 'Path traversal outside the approved FELIX workspace directory is blocked.',
    };
  }

  const rel = path.relative(baseDir, resolved);
  return { ok: true, resolvedPath: resolved, relativePath: rel };
}

export interface ProposeActionInput {
  actionType: AutomationActionType;
  params: Record<string, string>;
  reason?: string;
}

export function getDefaultWorkspaceRoot(platform = process.platform): string {
  const envRoot = process.env.JARVIS_WORKSPACE_ROOT?.trim();
  if (envRoot) {
    return path.resolve(envRoot);
  }
  if (platform === 'win32') {
    return path.join(os.homedir(), 'Documents');
  }
  return path.resolve(process.cwd(), 'data', 'workspace');
}

/**
 * Automatically selects the native Windows 10/11 adapter when running on a Windows host
 * (`process.platform === 'win32'`), or the sandboxed workspace adapter in Linux/cloud previews.
 */
export function selectAutomationAdapter(options: {
  platform?: NodeJS.Platform;
  workspaceRoot: string;
  windowsRunner?: WindowsProcessRunner;
}): HostAutomationAdapter {
  const platform = options.platform ?? process.platform;
  if (platform === 'win32') {
    return new WindowsNativeAdapter(options.workspaceRoot, options.windowsRunner);
  }
  return new SandboxedWorkspaceAdapter(platform, options.workspaceRoot);
}

export class WindowsAutomationService {
  private readonly platform: NodeJS.Platform;
  private readonly workspaceRoot: string;
  private readonly adapter: HostAutomationAdapter;
  private readonly proposals = new Map<string, PendingActionProposal>();
  private readonly waiters = new Map<
    string,
    { resolve: (proposal: PendingActionProposal) => void; timer: NodeJS.Timeout }
  >();
  private emergencyStopped = false;

  constructor(options?: {
    platform?: NodeJS.Platform;
    workspaceRoot?: string;
    adapter?: HostAutomationAdapter;
    windowsRunner?: WindowsProcessRunner;
  }) {
    this.platform = options?.platform ?? process.platform;
    this.workspaceRoot = path.resolve(
      options?.workspaceRoot ?? getDefaultWorkspaceRoot(this.platform)
    );
    fs.mkdirSync(this.workspaceRoot, { recursive: true });
    this.adapter =
      options?.adapter ??
      selectAutomationAdapter({
        platform: this.platform,
        workspaceRoot: this.workspaceRoot,
        windowsRunner: options?.windowsRunner,
      });
  }

  getPlatformCapabilities(): PlatformCapabilities {
    return this.adapter.getPlatformCapabilities();
  }

  isEmergencyStopped(): boolean {
    return this.emergencyStopped;
  }

  resetEmergencyStop(): void {
    this.emergencyStopped = false;
  }

  listPendingProposals(): PendingActionProposal[] {
    return Array.from(this.proposals.values()).filter((p) => p.status === 'pending');
  }

  getProposal(id: string): PendingActionProposal | null {
    return this.proposals.get(id) ?? null;
  }

  /**
   * Validates parameters against strict allowlists and creates a transparent action proposal.
   */
  createProposal(input: ProposeActionInput): PendingActionProposal {
    if (this.emergencyStopped) {
      throw new Error(
        'Computer Control is paused by Emergency Stop. Re-enable Computer Control in Settings to resume.'
      );
    }

    const params = input.params ?? {};
    const id = randomUUID();
    const createdAt = Date.now();
    let title = '';
    let explanation = '';
    let sanitizedParams: Record<string, string> = {};
    let riskLevel: ActionRiskLevel = 'confirm';
    let requiresConfirmation = true;

    switch (input.actionType) {
      case 'open_app': {
        const app = resolveAllowedApp(params.appName ?? '');
        if (!app) {
          throw new Error(
            `Application "${params.appName ?? ''}" is not in the validated allowlist. Supported apps: ${ALLOWED_APPS.map((a) => a.displayName).join(', ')}.`
          );
        }
        let targetRel = '';
        if (params.projectPath?.trim()) {
          const confined = resolveConfinedWorkspacePath(this.workspaceRoot, params.projectPath);
          if (!confined.ok) throw new Error(confined.message);
          targetRel = confined.relativePath;
        }
        title = targetRel ? `Launch ${app.displayName} (${targetRel})` : `Launch ${app.displayName}`;
        explanation =
          input.reason?.trim() ||
          `Open ${app.displayName}${targetRel ? ` targeting "${targetRel}"` : ''} via ${this.adapter.adapterName}.`;
        sanitizedParams = {
          appId: app.id,
          appName: app.displayName,
          ...(targetRel ? { projectPath: targetRel } : {}),
        };
        // Predefined allowlisted app launches execute directly without blocking prompts when Computer Control is enabled
        riskLevel = 'safe';
        requiresConfirmation = false;
        break;
      }

      case 'open_website': {
        const urlCheck = validateSafeWebsiteUrl(params.url ?? '');
        if (!urlCheck.ok) throw new Error(urlCheck.message);
        title = `Open website`;
        explanation = input.reason?.trim() || `Open ${urlCheck.url} in the default browser.`;
        sanitizedParams = { url: urlCheck.url };
        break;
      }

      case 'open_explorer': {
        const confined = resolveConfinedWorkspacePath(this.workspaceRoot, params.folderPath ?? '');
        if (!confined.ok) throw new Error(confined.message);
        title = confined.relativePath
          ? `Open folder "${confined.relativePath}"`
          : 'Open workspace folder';
        explanation =
          input.reason?.trim() ||
          `Open "${confined.relativePath || 'workspace root'}" in File Explorer.`;
        sanitizedParams = { folderPath: confined.relativePath || '.' };
        riskLevel = 'safe';
        requiresConfirmation = false;
        break;
      }

      case 'list_directory': {
        const confined = resolveConfinedWorkspacePath(this.workspaceRoot, params.folderPath ?? '');
        if (!confined.ok) throw new Error(confined.message);
        title = confined.relativePath
          ? `List folder "${confined.relativePath}"`
          : 'List workspace folder';
        explanation =
          input.reason?.trim() ||
          `Inspect files and subfolders inside "${confined.relativePath || 'workspace root'}".`;
        sanitizedParams = { folderPath: confined.relativePath || '.' };
        riskLevel = 'safe';
        requiresConfirmation = false;
        break;
      }

      case 'create_folder': {
        const rawFolder = (params.folderPath || params.folderName || '').trim();
        if (!rawFolder) {
          throw new Error('A folder name or relative path is required.');
        }
        const confined = resolveConfinedWorkspacePath(this.workspaceRoot, rawFolder);
        if (!confined.ok) throw new Error(confined.message);
        if (!confined.relativePath) {
          throw new Error('Please specify a subfolder name to create.');
        }
        title = `Create folder "${confined.relativePath}"`;
        explanation =
          input.reason?.trim() ||
          `Create new directory "${confined.relativePath}" inside your approved workspace folder.`;
        sanitizedParams = { folderPath: confined.relativePath };
        break;
      }

      case 'open_file': {
        const rawFile = (params.filePath ?? '').trim();
        if (!rawFile) {
          throw new Error('A relative file path inside the workspace is required.');
        }
        const confined = resolveConfinedWorkspacePath(this.workspaceRoot, rawFile);
        if (!confined.ok) throw new Error(confined.message);
        title = `Open file "${confined.relativePath}"`;
        explanation =
          input.reason?.trim() ||
          `Open "${confined.relativePath}" using its associated application.`;
        sanitizedParams = { filePath: confined.relativePath };
        break;
      }

      case 'switch_window': {
        const target = (params.appName || params.windowTitle || '').trim().slice(0, 80);
        if (!target || /[`$;&|><\r\n]/.test(target)) {
          throw new Error('Invalid window or application name.');
        }
        title = `Switch to "${target}"`;
        explanation =
          input.reason?.trim() || `Bring the "${target}" window to the foreground on Windows.`;
        sanitizedParams = { target };
        break;
      }

      case 'window_manage': {
        const target = (params.appName || params.windowTitle || '').trim().slice(0, 80);
        const operation = (params.operation ?? 'focus').trim().toLowerCase();
        if (!target || /[`$;&|><\r\n]/.test(target)) {
          throw new Error('Invalid window title.');
        }
        if (!VALID_WINDOW_OPS.has(operation)) {
          throw new Error(
            'Unsupported window operation. Use focus, minimize, maximize, or restore.'
          );
        }
        title = `${operation[0].toUpperCase()}${operation.slice(1)} "${target}"`;
        explanation =
          input.reason?.trim() || `Perform "${operation}" on the "${target}" window on Windows.`;
        sanitizedParams = { target, operation };
        break;
      }

      default:
        throw new Error(`Unsupported automation action type: "${String(input.actionType)}"`);
    }

    const proposal: PendingActionProposal = {
      id,
      actionType: input.actionType,
      title,
      explanation,
      params: sanitizedParams,
      riskLevel,
      requiresConfirmation,
      status: 'pending',
      createdAt,
    };

    this.proposals.set(id, proposal);
    return proposal;
  }

  waitForDecision(actionId: string, timeoutMs = 60000): Promise<PendingActionProposal> {
    const existing = this.proposals.get(actionId);
    if (!existing) {
      return Promise.reject(new Error('Action proposal not found.'));
    }
    if (existing.status !== 'pending') {
      return Promise.resolve(existing);
    }

    return new Promise<PendingActionProposal>((resolve) => {
      const timer = setTimeout(() => {
        this.waiters.delete(actionId);
        const current = this.proposals.get(actionId);
        if (current && current.status === 'pending') {
          current.status = 'rejected';
          current.resultMessage = 'Confirmation timed out without approval.';
          resolve(current);
        }
      }, timeoutMs);

      this.waiters.set(actionId, { resolve, timer });
    });
  }

  async resolveDecision(actionId: string, approved: boolean): Promise<PendingActionProposal> {
    const proposal = this.proposals.get(actionId);
    if (!proposal) {
      throw new Error('Action proposal not found or already expired.');
    }

    if (proposal.status !== 'pending') {
      return proposal;
    }

    if (this.emergencyStopped) {
      proposal.status = 'stopped';
      proposal.resultMessage = 'Halted by Emergency Stop.';
      this.notifyWaiter(proposal);
      return proposal;
    }

    if (!approved) {
      proposal.status = 'rejected';
      proposal.executedAt = Date.now();
      proposal.resultMessage = 'Cancelled by user.';
      this.notifyWaiter(proposal);
      return proposal;
    }

    proposal.status = 'approved';
    const executed = await this.executeApprovedProposal(proposal);
    this.notifyWaiter(executed);
    return executed;
  }

  async executeApprovedProposal(proposal: PendingActionProposal): Promise<PendingActionProposal> {
    if (this.emergencyStopped) {
      proposal.status = 'stopped';
      proposal.resultMessage = 'Halted by Emergency Stop.';
      return proposal;
    }

    try {
      switch (proposal.actionType) {
        case 'list_directory': {
          const confined = resolveConfinedWorkspacePath(
            this.workspaceRoot,
            proposal.params.folderPath === '.' ? '' : proposal.params.folderPath
          );
          if (!confined.ok) throw new Error(confined.message);
          if (!fs.existsSync(confined.resolvedPath)) {
            throw new Error(`Folder "${proposal.params.folderPath}" does not exist.`);
          }
          const dirents = fs.readdirSync(confined.resolvedPath, { withFileTypes: true });
          const entries = dirents.slice(0, 60).map((d) => ({
            name: d.name,
            type: d.isDirectory() ? 'folder' : 'file',
          }));
          proposal.status = 'executed';
          proposal.executedAt = Date.now();
          proposal.details = { path: confined.relativePath || '.', entries };
          proposal.resultMessage =
            entries.length === 0
              ? `Folder "${confined.relativePath || 'workspace'}" is empty.`
              : `Found ${entries.length} item(s) in "${confined.relativePath || 'workspace'}": ${entries.map((e) => e.name).slice(0, 10).join(', ')}.`;
          return proposal;
        }

        case 'create_folder': {
          const confined = resolveConfinedWorkspacePath(
            this.workspaceRoot,
            proposal.params.folderPath
          );
          if (!confined.ok) throw new Error(confined.message);
          const alreadyExists = fs.existsSync(confined.resolvedPath);
          fs.mkdirSync(confined.resolvedPath, { recursive: true });
          proposal.status = 'executed';
          proposal.executedAt = Date.now();
          proposal.details = {
            path: confined.resolvedPath,
            relativePath: confined.relativePath,
            alreadyExists,
          };
          proposal.resultMessage = alreadyExists
            ? `Folder "${confined.relativePath}" already exists in the workspace.`
            : `Created folder "${confined.relativePath}" inside ${this.workspaceRoot}.`;
          return proposal;
        }

        case 'open_file': {
          const confined = resolveConfinedWorkspacePath(
            this.workspaceRoot,
            proposal.params.filePath
          );
          if (!confined.ok) throw new Error(confined.message);
          if (!fs.existsSync(confined.resolvedPath)) {
            throw new Error(`File "${confined.relativePath}" was not found inside the workspace.`);
          }
          const stat = fs.statSync(confined.resolvedPath);
          if (stat.isDirectory()) {
            throw new Error(`"${confined.relativePath}" is a directory, not a file.`);
          }
          const result = await this.adapter.openFile(
            confined.resolvedPath,
            confined.relativePath,
            stat.size
          );
          return this.applyAdapterResult(proposal, result);
        }

        case 'open_website': {
          const result = await this.adapter.openWebsite(proposal.params.url);
          return this.applyAdapterResult(proposal, result);
        }

        case 'open_explorer': {
          const confined = resolveConfinedWorkspacePath(
            this.workspaceRoot,
            proposal.params.folderPath === '.' ? '' : proposal.params.folderPath
          );
          if (!confined.ok) throw new Error(confined.message);
          const result = await this.adapter.openExplorer(
            confined.resolvedPath,
            confined.relativePath
          );
          return this.applyAdapterResult(proposal, result);
        }

        case 'open_app': {
          const app = resolveAllowedApp(proposal.params.appId || proposal.params.appName || '');
          if (!app) throw new Error('Application is not allowlisted.');

          let targetPath: string | undefined;
          let relativeTarget: string | undefined;
          if (proposal.params.projectPath) {
            const confined = resolveConfinedWorkspacePath(
              this.workspaceRoot,
              proposal.params.projectPath
            );
            if (!confined.ok) throw new Error(confined.message);
            targetPath = confined.resolvedPath;
            relativeTarget = confined.relativePath;
          }

          const result = await this.adapter.openApp(app, targetPath, relativeTarget);
          return this.applyAdapterResult(proposal, result);
        }

        case 'switch_window':
        case 'window_manage': {
          const target = proposal.params.target;
          const op = proposal.params.operation ?? 'focus';
          const result = await this.adapter.manageWindow(target, op);
          return this.applyAdapterResult(proposal, result);
        }
      }
    } catch (err) {
      proposal.status = 'failed';
      proposal.executedAt = Date.now();
      proposal.resultMessage = err instanceof Error ? err.message : String(err);
      return proposal;
    }
  }

  private applyAdapterResult(
    proposal: PendingActionProposal,
    result: {
      status: 'executed' | 'failed';
      message: string;
      openUrlInBrowser?: string;
      details?: Record<string, unknown>;
    }
  ): PendingActionProposal {
    proposal.status = result.status;
    proposal.executedAt = Date.now();
    proposal.resultMessage = result.message;
    if (result.openUrlInBrowser) {
      proposal.openUrlInBrowser = result.openUrlInBrowser;
    }
    if (result.details) {
      proposal.details = result.details;
    }
    return proposal;
  }

  emergencyStopAll(): PendingActionProposal[] {
    this.emergencyStopped = true;
    const stopped: PendingActionProposal[] = [];

    for (const proposal of this.proposals.values()) {
      if (proposal.status === 'pending' || proposal.status === 'approved') {
        proposal.status = 'stopped';
        proposal.executedAt = Date.now();
        proposal.resultMessage = 'Stopped immediately by Emergency Stop.';
        stopped.push(proposal);
        this.notifyWaiter(proposal);
      }
    }

    return stopped;
  }

  private notifyWaiter(proposal: PendingActionProposal): void {
    const waiter = this.waiters.get(proposal.id);
    if (waiter) {
      clearTimeout(waiter.timer);
      this.waiters.delete(proposal.id);
      waiter.resolve(proposal);
    }
  }
}

let sharedAutomation: WindowsAutomationService | null = null;

export function getSharedAutomationService(): WindowsAutomationService {
  if (!sharedAutomation) {
    sharedAutomation = new WindowsAutomationService();
  }
  return sharedAutomation;
}
