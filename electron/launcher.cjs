'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const MAIN_ENTRY = path.join(__dirname, 'main.cjs');
const extraArgs = process.argv.slice(2);

function resolveElectronBinary() {
  try {
    const electronPath = require('electron');
    if (typeof electronPath === 'string' && electronPath.length > 0) {
      return { command: electronPath, args: [MAIN_ENTRY, ...extraArgs], shell: false };
    }
  } catch {
    // Fall back to npx electron when Electron isn't pre-installed in node_modules
  }
  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  return {
    command: npxCmd,
    args: ['--yes', 'electron', MAIN_ENTRY, ...extraArgs],
    shell: process.platform === 'win32',
  };
}

const launch = resolveElectronBinary();
console.log('[FELIX Desktop] Starting FELIX Windows Desktop Companion & Mini Orb...');

const child = spawn(launch.command, launch.args, {
  cwd: PROJECT_ROOT,
  stdio: 'inherit',
  env: { ...process.env },
  shell: launch.shell,
});

child.on('error', (err) => {
  console.error(
    '[FELIX Desktop] Unable to start Electron. Install Electron once with: npm install -D electron'
  );
  console.error(err.message);
  process.exit(1);
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
