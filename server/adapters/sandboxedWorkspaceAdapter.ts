import fs from 'node:fs';
import type { PlatformCapabilities } from '../../shared/protocol.ts';
import { ALLOWED_APPS } from './automationAdapter.ts';
import type {
  AdapterExecutionResult,
  AllowedAppDefinition,
  HostAutomationAdapter,
} from './automationAdapter.ts';

/**
 * Sandboxed Workspace Adapter for Linux/macOS/cloud browser preview environments.
 * Confines file operations strictly to the approved workspace and NEVER falsely reports
 * successful native Windows desktop operations.
 */
export class SandboxedWorkspaceAdapter implements HostAutomationAdapter {
  readonly mode = 'sandboxed-workspace' as const;
  readonly adapterName = 'Sandboxed Workspace Adapter (Cloud/Linux Preview)';
  readonly platform: NodeJS.Platform;
  readonly workspaceRoot: string;

  constructor(platform: NodeJS.Platform, workspaceRoot: string) {
    this.platform = platform;
    this.workspaceRoot = workspaceRoot;
  }

  getPlatformCapabilities(): PlatformCapabilities {
    const osLabel =
      this.platform === 'linux'
        ? 'Linux (Cloud Sandbox)'
        : this.platform === 'darwin'
          ? 'macOS (Sandboxed Mode)'
          : `${this.platform} (Sandboxed Mode)`;

    return {
      platform: this.platform,
      hostOsLabel: osLabel,
      adapterName: this.adapterName,
      isWindowsNative: false,
      automationMode: this.mode,
      workspaceRoot: this.workspaceRoot,
      supportedApps: ALLOWED_APPS.map((a) => a.displayName),
      detectedNativeApps: [],
      capabilities: {
        nativeAppLaunch: false,
        fileExplorerLaunch: false,
        windowControl: false,
        workspaceFileOps: true,
      },
    };
  }

  async openApp(
    app: AllowedAppDefinition,
    _targetPath?: string,
    relativeTarget?: string
  ): Promise<AdapterExecutionResult> {
    return {
      status: 'failed',
      message: `Cannot launch ${app.displayName}${relativeTarget ? ` (${relativeTarget})` : ''} in sandboxed mode (${this.platform}). Run FELIX locally on your Windows 10/11 laptop to activate the Windows Native Adapter.`,
      details: {
        adapter: this.mode,
        hostPlatform: this.platform,
        requestedApp: app.displayName,
        requiresWindowsHost: true,
      },
    };
  }

  async openWebsite(url: string): Promise<AdapterExecutionResult> {
    return {
      status: 'executed',
      openUrlInBrowser: url,
      message: `Verified safe HTTPS link ${url}. Click the link below to open it in your browser (launches automatically on a local Windows host).`,
    };
  }

  async openExplorer(resolvedPath: string, relativePath: string): Promise<AdapterExecutionResult> {
    const items = fs.existsSync(resolvedPath) ? fs.readdirSync(resolvedPath).slice(0, 20) : [];
    return {
      status: 'failed',
      message: `Cannot launch Windows File Explorer in sandboxed mode (${this.platform}). Inspected sandbox workspace "${relativePath || 'workspace'}" (${items.length} item(s)) instead. Run FELIX locally on Windows 10/11 to open File Explorer.`,
      details: {
        adapter: this.mode,
        path: relativePath || '.',
        items,
        requiresWindowsHost: true,
      },
    };
  }

  async openFile(
    _resolvedPath: string,
    relativePath: string,
    sizeBytes: number
  ): Promise<AdapterExecutionResult> {
    return {
      status: 'failed',
      message: `Cannot open "${relativePath}" (${sizeBytes} bytes) in a desktop application from sandboxed mode (${this.platform}). Run FELIX locally on Windows 10/11 to launch associated Windows apps.`,
      details: {
        adapter: this.mode,
        relativePath,
        sizeBytes,
        requiresWindowsHost: true,
      },
    };
  }

  async manageWindow(target: string, operation: string): Promise<AdapterExecutionResult> {
    return {
      status: 'failed',
      message: `Cannot ${operation} window "${target}" in sandboxed mode (${this.platform}). Window management activates automatically when FELIX runs locally on Windows 10/11.`,
      details: {
        adapter: this.mode,
        target,
        operation,
        requiresWindowsHost: true,
      },
    };
  }
}
