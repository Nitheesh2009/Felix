import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  resolveAllowedApp,
  resolveConfinedWorkspacePath,
  selectAutomationAdapter,
  validateSafeWebsiteUrl,
  WindowsAutomationService,
  WindowsProcessRunner,
} from './windowsAutomation';

test('resolveAllowedApp allows all 8 predefined Windows apps and rejects arbitrary executables', () => {
  assert.equal(resolveAllowedApp('VS Code')?.id, 'vscode');
  assert.equal(resolveAllowedApp('Android Studio')?.id, 'android_studio');
  assert.equal(resolveAllowedApp('Chrome')?.id, 'chrome');
  assert.equal(resolveAllowedApp('Microsoft Edge')?.id, 'edge');
  assert.equal(resolveAllowedApp('File Explorer')?.id, 'explorer');
  assert.equal(resolveAllowedApp('Notepad')?.id, 'notepad');
  assert.equal(resolveAllowedApp('Calculator')?.id, 'calculator');
  assert.equal(resolveAllowedApp('Windows Terminal')?.id, 'terminal');
  assert.equal(resolveAllowedApp('powershell.exe'), null);
  assert.equal(resolveAllowedApp('cmd /c del *'), null);
});

test('validateSafeWebsiteUrl allows HTTPS public domains and blocks SSRF/private/javascript URLs', () => {
  const ok = validateSafeWebsiteUrl('github.com/google');
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.url, 'https://github.com/google');

  assert.equal(validateSafeWebsiteUrl('http://example.com').ok, false);
  assert.equal(validateSafeWebsiteUrl('https://127.0.0.1:3000').ok, false);
  assert.equal(validateSafeWebsiteUrl('https://localhost/admin').ok, false);
  assert.equal(validateSafeWebsiteUrl('https://169.254.169.254/latest').ok, false);
  assert.equal(validateSafeWebsiteUrl('javascript:alert(1)').ok, false);
});

test('resolveConfinedWorkspacePath prevents traversal and normalizes Documents workspace references', () => {
  const root = path.resolve(os.tmpdir(), 'jarvis-confined-test', 'Documents');
  const valid = resolveConfinedWorkspacePath(root, 'AI Projects/Notes');
  assert.equal(valid.ok, true);

  const docsRoot = resolveConfinedWorkspacePath(root, 'Documents');
  assert.equal(docsRoot.ok, true);
  if (docsRoot.ok) {
    assert.equal(docsRoot.resolvedPath, root);
    assert.equal(docsRoot.relativePath, '');
  }

  const docsSub = resolveConfinedWorkspacePath(root, 'My Documents/ResearchPaperAI');
  assert.equal(docsSub.ok, true);
  if (docsSub.ok) {
    assert.equal(docsSub.resolvedPath, path.join(root, 'ResearchPaperAI'));
    assert.equal(docsSub.relativePath, 'ResearchPaperAI');
  }

  const traversal = resolveConfinedWorkspacePath(root, '../../etc/passwd');
  assert.equal(traversal.ok, false);

  const siblingPrefix = resolveConfinedWorkspacePath(root, '../Documents-evil/file.txt');
  assert.equal(siblingPrefix.ok, false);
});

test('selectAutomationAdapter picks WindowsNativeAdapter on win32 and SandboxedWorkspaceAdapter on linux', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-select-'));
  try {
    const winAdapter = selectAutomationAdapter({ platform: 'win32', workspaceRoot: workspace });
    assert.equal(winAdapter.mode, 'windows-native');
    assert.equal(winAdapter.getPlatformCapabilities().isWindowsNative, true);
    assert.equal(winAdapter.getPlatformCapabilities().capabilities.nativeAppLaunch, true);

    const linuxAdapter = selectAutomationAdapter({ platform: 'linux', workspaceRoot: workspace });
    assert.equal(linuxAdapter.mode, 'sandboxed-workspace');
    assert.equal(linuxAdapter.getPlatformCapabilities().isWindowsNative, false);
    assert.equal(linuxAdapter.getPlatformCapabilities().capabilities.nativeAppLaunch, false);
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});

test('SandboxedWorkspaceAdapter never falsely reports Windows desktop actions or substitutes URLs', async () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-sandbox-'));
  try {
    fs.writeFileSync(path.join(workspace, 'notes.txt'), 'hello');
    const svc = new WindowsAutomationService({ platform: 'linux', workspaceRoot: workspace });

    const appProp = svc.createProposal({ actionType: 'open_app', params: { appName: 'VS Code' } });
    assert.equal(appProp.requiresConfirmation, false);
    const appRes = await svc.executeApprovedProposal(appProp);
    assert.equal(appRes.status, 'failed');
    assert.equal(appRes.openUrlInBrowser, undefined);
    assert.match(appRes.resultMessage ?? '', /sandboxed mode/i);

    const expProp = svc.createProposal({ actionType: 'open_explorer', params: {} });
    assert.equal(expProp.requiresConfirmation, false);
    const expRes = await svc.executeApprovedProposal(expProp);
    assert.equal(expRes.status, 'failed');
    assert.match(expRes.resultMessage ?? '', /File Explorer/i);

    const fileProp = svc.createProposal({ actionType: 'open_file', params: { filePath: 'notes.txt' } });
    assert.equal(fileProp.requiresConfirmation, true);
    const fileRes = await svc.resolveDecision(fileProp.id, true);
    assert.equal(fileRes.status, 'failed');

    const winProp = svc.createProposal({ actionType: 'switch_window', params: { appName: 'Chrome' } });
    const winRes = await svc.resolveDecision(winProp.id, true);
    assert.equal(winRes.status, 'failed');
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});

test('WindowsNativeAdapter launches allowlisted Windows apps with PID verification and handles missing apps/folders honestly', async () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-win-'));
  const researchDir = path.join(workspace, 'ResearchPaperAI');
  const aiProjectsDir = path.join(workspace, 'AI Projects');
  fs.mkdirSync(researchDir, { recursive: true });
  fs.mkdirSync(aiProjectsDir, { recursive: true });

  const spawned: Array<{ exe: string; args: string[] }> = [];
  const execCalls: Array<{ exe: string; args: string[]; env?: Record<string, string> }> = [];
  let nextPid = 4100;

  const installedExeEndings = [
    'Code.exe',
    'chrome.exe',
    'msedge.exe',
    'explorer.exe',
    'notepad.exe',
    'calc.exe',
    'wt.exe',
  ];

  const mockRunner: WindowsProcessRunner = {
    fileExists: (p) =>
      p === researchDir ||
      p === aiProjectsDir ||
      p === workspace ||
      installedExeEndings.some((ending) => p.endsWith(ending)),
    spawnDetached: async (exe, args) => {
      spawned.push({ exe, args });
      nextPid += 1;
      return { pid: nextPid };
    },
    execFileCapture: async (exe, args, env) => {
      execCalls.push({ exe, args, env });
      if (exe === 'where.exe') {
        throw new Error('INFO: Could not find files for the given pattern(s).');
      }
      return 'Visual Studio Code';
    },
  };

  try {
    const svc = new WindowsAutomationService({
      platform: 'win32',
      workspaceRoot: workspace,
      windowsRunner: mockRunner,
    });

    const caps = svc.getPlatformCapabilities();
    assert.equal(caps.automationMode, 'windows-native');
    assert.ok(caps.detectedNativeApps.includes('Visual Studio Code'));
    assert.ok(caps.detectedNativeApps.includes('Google Chrome'));
    assert.ok(caps.detectedNativeApps.includes('Calculator'));

    // Launch detected VS Code with an existing project folder
    const vsProp = svc.createProposal({
      actionType: 'open_app',
      params: { appName: 'VS Code', projectPath: 'ResearchPaperAI' },
    });
    assert.equal(vsProp.requiresConfirmation, false);
    const vsRes = await svc.executeApprovedProposal(vsProp);
    assert.equal(vsRes.status, 'executed');
    assert.equal(vsRes.resultMessage, 'Visual Studio Code is now open with "ResearchPaperAI".');
    assert.equal(vsRes.details?.pid, 4101);
    assert.match(spawned[0].exe, /Code\.exe$/);
    assert.equal(spawned[0].args[0], researchDir);

    // Missing project folder reports failure honestly without launching VS Code
    const missingProjProp = svc.createProposal({
      actionType: 'open_app',
      params: { appName: 'VS Code', projectPath: 'NonExistentRepo' },
    });
    const missingProjRes = await svc.executeApprovedProposal(missingProjProp);
    assert.equal(missingProjRes.status, 'failed');
    assert.match(missingProjRes.resultMessage ?? '', /was not found/i);
    assert.equal(spawned.length, 1);

    // Launch Chrome, Edge, Notepad, Calculator, Windows Terminal
    for (const [appName, expectedDisplay, exePattern] of [
      ['Chrome', 'Google Chrome', /chrome\.exe$/],
      ['Edge', 'Microsoft Edge', /msedge\.exe$/],
      ['Notepad', 'Notepad', /notepad\.exe$/],
      ['Calculator', 'Calculator', /calc\.exe$/],
      ['Windows Terminal', 'Windows Terminal', /wt\.exe$/],
    ] as const) {
      const prop = svc.createProposal({ actionType: 'open_app', params: { appName } });
      const res = await svc.executeApprovedProposal(prop);
      assert.equal(res.status, 'executed');
      assert.equal(res.resultMessage, `${expectedDisplay} is now open.`);
      assert.match(spawned[spawned.length - 1].exe, exePattern);
    }

    // Open File Explorer at AI Projects folder
    const explorerProp = svc.createProposal({
      actionType: 'open_explorer',
      params: { folderPath: 'AI Projects' },
    });
    assert.equal(explorerProp.requiresConfirmation, false);
    const explorerRes = await svc.executeApprovedProposal(explorerProp);
    assert.equal(explorerRes.status, 'executed');
    assert.equal(explorerRes.resultMessage, 'File Explorer is now open at "AI Projects".');
    assert.equal(spawned[spawned.length - 1].exe, 'explorer.exe');
    assert.equal(spawned[spawned.length - 1].args[0], aiProjectsDir);

    // Missing app (Android Studio not mocked as installed) reports failure honestly
    const asProp = svc.createProposal({
      actionType: 'open_app',
      params: { appName: 'Android Studio' },
    });
    const asRes = await svc.executeApprovedProposal(asProp);
    assert.equal(asRes.status, 'failed');
    assert.match(asRes.resultMessage ?? '', /not installed/i);

    // Website uses rundll32 url.dll,FileProtocolHandler (requires confirmation)
    const webProp = svc.createProposal({
      actionType: 'open_website',
      params: { url: 'https://developer.android.com' },
    });
    assert.equal(webProp.requiresConfirmation, true);
    const webRes = await svc.resolveDecision(webProp.id, true);
    assert.equal(webRes.status, 'executed');
    assert.equal(spawned[spawned.length - 1].exe, 'rundll32.exe');
    assert.deepEqual(spawned[spawned.length - 1].args, [
      'url.dll,FileProtocolHandler',
      'https://developer.android.com/',
    ]);

    // Window focus uses PowerShell with env vars (no shell interpolation)
    const focusProp = svc.createProposal({
      actionType: 'switch_window',
      params: { appName: 'Code' },
    });
    const focusRes = await svc.resolveDecision(focusProp.id, true);
    assert.equal(focusRes.status, 'executed');
    const psCall = execCalls.find((c) => c.exe === 'powershell.exe');
    assert.ok(psCall);
    assert.equal(psCall.env?.JARVIS_WIN_TARGET, 'Code');
    assert.equal(psCall.env?.JARVIS_WIN_OP, 'focus');
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});

test('WindowsAutomationService enforces confirmation before creating folders and supports Emergency Stop', async () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-auto-'));
  try {
    const svc = new WindowsAutomationService({ platform: 'linux', workspaceRoot: workspace });

    // Create folder proposal requires confirmation
    const proposal = svc.createProposal({
      actionType: 'create_folder',
      params: { folderName: 'AI Projects' },
    });
    assert.equal(proposal.requiresConfirmation, true);
    assert.equal(proposal.status, 'pending');
    assert.equal(fs.existsSync(path.join(workspace, 'AI Projects')), false);

    // Approving executes the folder creation
    const executed = await svc.resolveDecision(proposal.id, true);
    assert.equal(executed.status, 'executed');
    assert.equal(fs.existsSync(path.join(workspace, 'AI Projects')), true);

    // Read-only list_directory executes cleanly and sees the new folder
    const listProp = svc.createProposal({ actionType: 'list_directory', params: {} });
    assert.equal(listProp.requiresConfirmation, false);
    const listed = await svc.executeApprovedProposal(listProp);
    assert.equal(listed.status, 'executed');
    assert.match(listed.resultMessage ?? '', /AI Projects/);

    // Emergency Stop halts pending proposals and blocks new proposals until reset
    svc.createProposal({
      actionType: 'create_folder',
      params: { folderName: 'Blocked Folder' },
    });
    const stopped = svc.emergencyStopAll();
    assert.equal(stopped.length, 1);
    assert.equal(stopped[0].status, 'stopped');
    assert.equal(fs.existsSync(path.join(workspace, 'Blocked Folder')), false);

    assert.throws(
      () => svc.createProposal({ actionType: 'list_directory', params: {} }),
      /Emergency Stop/
    );

    svc.resetEmergencyStop();
    const afterReset = svc.createProposal({ actionType: 'list_directory', params: {} });
    assert.equal(afterReset.status, 'pending');
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});
