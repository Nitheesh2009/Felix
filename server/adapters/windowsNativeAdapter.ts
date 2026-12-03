import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { PlatformCapabilities } from '../../shared/protocol.ts';
import { ALLOWED_APPS } from './automationAdapter.ts';
import type {
  AdapterExecutionResult,
  AllowedAppDefinition,
  HostAutomationAdapter,
} from './automationAdapter.ts';

export interface SpawnedProcessResult {
  pid: number;
}

export interface WindowsProcessRunner {
  fileExists: (filePath: string) => boolean;
  spawnDetached: (executable: string, args: string[]) => Promise<SpawnedProcessResult>;
  execFileCapture: (
    executable: string,
    args: string[],
    extraEnv?: Record<string, string>
  ) => Promise<string>;
}

function createDefaultWindowsProcessRunner(): WindowsProcessRunner {
  return {
    fileExists: (filePath: string) => Boolean(filePath) && fs.existsSync(filePath),
    spawnDetached: (executable: string, args: string[]) =>
      new Promise<SpawnedProcessResult>((resolve, reject) => {
        let settled = false;
        const child = spawn(executable, args, {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
          shell: false,
        });

        let spawned = false;
        let finishTimer: NodeJS.Timeout | null = null;

        const finishSuccess = () => {
          if (settled) return;
          if (typeof child.pid !== 'number' || child.pid <= 0) {
            settled = true;
            reject(new Error(`Failed to verify process creation for ${executable}.`));
            return;
          }
          settled = true;
          if (finishTimer) clearTimeout(finishTimer);
          child.unref();
          resolve({ pid: child.pid });
        };

        child.once('error', (err) => {
          if (settled) return;
          settled = true;
          if (finishTimer) clearTimeout(finishTimer);
          reject(err);
        });

        child.once('exit', (code) => {
          if (settled) return;
          if (typeof code === 'number' && code !== 0) {
            settled = true;
            if (finishTimer) clearTimeout(finishTimer);
            reject(new Error(`Process "${path.basename(executable)}" exited immediately with code ${code}.`));
          } else if (spawned) {
            finishSuccess();
          }
        });

        child.once('spawn', () => {
          spawned = true;
          // Brief grace window to catch immediate non-zero exits from .cmd/.bat shims while still returning fast
          finishTimer = setTimeout(finishSuccess, 220);
        });
      }),
    execFileCapture: (
      executable: string,
      args: string[],
      extraEnv?: Record<string, string>
    ) =>
      new Promise<string>((resolve, reject) => {
        execFile(
          executable,
          args,
          {
            timeout: 12000,
            windowsHide: true,
            env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
          },
          (error, stdout, stderr) => {
            if (error) {
              reject(new Error(stderr?.trim() || error.message));
              return;
            }
            resolve(stdout ?? '');
          }
        );
      }),
  };
}

function findJetBrainsAndroidStudioExecutables(fileExists: (p: string) => boolean): string[] {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return [];

  const toolboxBase = path.join(localAppData, 'JetBrains', 'Toolbox', 'apps', 'AndroidStudio', 'ch-0');
  try {
    if (!fs.existsSync(toolboxBase)) return [];
    const versions = fs.readdirSync(toolboxBase, { withFileTypes: true });
    const found: string[] = [];
    for (const entry of versions) {
      if (!entry.isDirectory()) continue;
      const exe = path.join(toolboxBase, entry.name, 'bin', 'studio64.exe');
      if (fileExists(exe)) {
        found.push(exe);
      }
    }
    return found;
  } catch {
    return [];
  }
}

/**
 * Genuine Windows 10/11 desktop automation adapter.
 * Activated automatically ONLY when JARVIS runs on a Windows host (`process.platform === 'win32'`).
 * Never uses shell: true or arbitrary AI-generated shell commands; all apps are strictly allowlisted.
 */
export class WindowsNativeAdapter implements HostAutomationAdapter {
  readonly mode = 'windows-native' as const;
  readonly adapterName = 'Windows 10/11 Native Adapter';
  readonly platform: NodeJS.Platform = 'win32';
  readonly workspaceRoot: string;
  private readonly runner: WindowsProcessRunner;

  constructor(workspaceRoot: string, runner?: WindowsProcessRunner) {
    this.workspaceRoot = workspaceRoot;
    this.runner = runner ?? createDefaultWindowsProcessRunner();
  }

  private getCandidatesForApp(app: AllowedAppDefinition): string[] {
    const base = app.windowsCandidates();
    if (app.id === 'android_studio') {
      return [...base, ...findJetBrainsAndroidStudioExecutables(this.runner.fileExists)];
    }
    return base;
  }

  private detectInstalledApps(): string[] {
    const installed: string[] = [];
    for (const app of ALLOWED_APPS) {
      const found = this.getCandidatesForApp(app).some((candidate) =>
        this.runner.fileExists(candidate)
      );
      if (found) {
        installed.push(app.displayName);
      }
    }
    return installed;
  }

  getPlatformCapabilities(): PlatformCapabilities {
    const release = os.release();
    const hostOsLabel = `Windows (${release})`;
    return {
      platform: this.platform,
      hostOsLabel,
      adapterName: this.adapterName,
      isWindowsNative: true,
      automationMode: this.mode,
      workspaceRoot: this.workspaceRoot,
      supportedApps: ALLOWED_APPS.map((a) => a.displayName),
      detectedNativeApps: this.detectInstalledApps(),
      capabilities: {
        nativeAppLaunch: true,
        fileExplorerLaunch: true,
        windowControl: true,
        workspaceFileOps: true,
      },
    };
  }

  private async resolveWindowsExecutable(app: AllowedAppDefinition): Promise<string | null> {
    const directCandidate = this.getCandidatesForApp(app).find((candidate) =>
      this.runner.fileExists(candidate)
    );
    if (directCandidate) {
      return directCandidate;
    }

    // Check PATH strictly for the allowlisted fallback binary name using where.exe
    try {
      const output = await this.runner.execFileCapture('where.exe', [app.windowsFallbackCommand]);
      const firstLine = output
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => Boolean(line));
      if (firstLine) {
        return firstLine;
      }
    } catch {
      // Binary not found in PATH
    }

    return null;
  }

  async openApp(
    app: AllowedAppDefinition,
    targetPath?: string,
    relativeTarget?: string
  ): Promise<AdapterExecutionResult> {
    if (targetPath && !this.runner.fileExists(targetPath)) {
      return {
        status: 'failed',
        message: `Project folder "${relativeTarget || targetPath}" was not found inside ${this.workspaceRoot}.`,
      };
    }

    const executable = await this.resolveWindowsExecutable(app);
    if (!executable) {
      return {
        status: 'failed',
        message: `${app.displayName} is not installed in standard Windows directories or PATH on this computer.`,
      };
    }

    const extraArgs = targetPath ? [targetPath] : [];
    const lower = executable.toLowerCase();

    // .cmd / .bat launchers (e.g. code.cmd or JetBrains Toolbox scripts) require cmd.exe /c with argument array (shell: false)
    const spawned =
      lower.endsWith('.cmd') || lower.endsWith('.bat')
        ? await this.runner.spawnDetached('cmd.exe', ['/c', executable, ...extraArgs])
        : await this.runner.spawnDetached(executable, extraArgs);

    return {
      status: 'executed',
      message: relativeTarget
        ? `${app.displayName} is now open with "${relativeTarget}".`
        : `${app.displayName} is now open.`,
      details: {
        pid: spawned.pid,
        executable,
        appId: app.id,
        ...(relativeTarget ? { projectPath: relativeTarget } : {}),
      },
    };
  }

  async openWebsite(url: string): Promise<AdapterExecutionResult> {
    // rundll32 url.dll,FileProtocolHandler opens validated HTTPS URLs directly in the default Windows browser without cmd shell parsing
    const spawned = await this.runner.spawnDetached('rundll32.exe', [
      'url.dll,FileProtocolHandler',
      url,
    ]);
    return {
      status: 'executed',
      openUrlInBrowser: url,
      message: `Opened ${url} in your default Windows browser.`,
      details: { pid: spawned.pid },
    };
  }

  async openExplorer(resolvedPath: string, relativePath: string): Promise<AdapterExecutionResult> {
    if (!this.runner.fileExists(resolvedPath)) {
      return {
        status: 'failed',
        message: `Folder "${relativePath || resolvedPath}" does not exist inside ${this.workspaceRoot}.`,
      };
    }
    const spawned = await this.runner.spawnDetached('explorer.exe', [resolvedPath]);
    return {
      status: 'executed',
      message: relativePath
        ? `File Explorer is now open at "${relativePath}".`
        : `File Explorer is now open at ${resolvedPath}.`,
      details: { pid: spawned.pid, path: relativePath || '.', resolvedPath },
    };
  }

  async openFile(
    resolvedPath: string,
    relativePath: string,
    sizeBytes: number
  ): Promise<AdapterExecutionResult> {
    // Passing a file path to explorer.exe invokes Windows ShellExecute safely without cmd.exe shell parsing
    const spawned = await this.runner.spawnDetached('explorer.exe', [resolvedPath]);
    return {
      status: 'executed',
      message: `Opened "${relativePath}" in its default Windows application.`,
      details: { pid: spawned.pid, relativePath, resolvedPath, sizeBytes },
    };
  }

  async manageWindow(target: string, operation: string): Promise<AdapterExecutionResult> {
    // Static PowerShell Win32 script; validated target/op passed strictly via environment variables (zero shell interpolation)
    const psScript = [
      '$target = $env:JARVIS_WIN_TARGET',
      '$op = $env:JARVIS_WIN_OP',
      '$proc = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.ProcessName -like "*$target*" -or $_.MainWindowTitle -like "*$target*") } | Select-Object -First 1',
      'if (-not $proc) { Write-Error "No open window matched target"; exit 2 }',
      '$sig = "[DllImport(\\"user32.dll\\")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow); [DllImport(\\"user32.dll\\")] public static extern bool SetForegroundWindow(IntPtr hWnd);"',
      '$win = Add-Type -MemberDefinition $sig -Name "JarvisWin32" -Namespace "Jarvis" -PassThru',
      '$cmd = switch ($op) { "minimize" { 6 } "maximize" { 3 } "restore" { 9 } default { 9 } }',
      '[void]$win::ShowWindowAsync($proc.MainWindowHandle, $cmd)',
      'if ($op -eq "focus" -or $op -eq "restore") { [void]$win::SetForegroundWindow($proc.MainWindowHandle) }',
      'Write-Output $proc.MainWindowTitle',
    ].join('; ');

    const output = await this.runner.execFileCapture(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { JARVIS_WIN_TARGET: target, JARVIS_WIN_OP: operation }
    );

    const matchedTitle = output.trim() || target;
    return {
      status: 'executed',
      message: `Applied "${operation}" to window "${matchedTitle}" on Windows.`,
      details: { target, operation, matchedTitle },
    };
  }
}
