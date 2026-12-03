# FELIX — Real-Time Voice, Vision & Desktop AI Companion

FELIX is a modular personal AI computer companion built with React, TypeScript, Node.js (Express + WebSockets + SQLite), and the official `@google/genai` SDK.

FELIX unifies real-time bidirectional voice, **Screen Vision**, **Validated Windows Computer Control**, and **Persistent SQLite Memory** inside a single orb-centered interface.

---

## Capabilities

### Voice & Conversation
- **Real-time bidirectional voice** via Gemini Live API (`gemini-3.8-live`, 16 kHz PCM microphone input, 24 kHz gapless PCM playback).
- **Natural interruptions (barge-in)** while FELIX is speaking (`Esc`, clicking the orb, or speaking directly).
- **Bilingual English & Tamil (தமிழ்)** conversation and live transcription.
- **Animated FELIX Glass Energy Orb** with audio-reactive frequency visualization synchronized to real microphone input and assistant audio output.
- **Voice persona settings**, error recovery, and WebSocket auto-reconnect.

### Screen Vision (`gemini-4-hydrogen`)
- Explicit user-permission screen/window selection (`navigator.mediaDevices.getDisplayMedia`).
- Strictly on-demand single-frame capture—never secretly captures, never streams screenshots continuously, and does not save screenshots to disk by default.
- Visual active status panel showing selected capture surface, **Inspect Now**, and immediate **Stop Sharing** controls.
- Voice-integrated via `inspect_screen` tool ("FELIX, what is on my screen?", "Explain this error").

### Controlled Windows Computer Control
- Predefined, allowlisted operations only—never runs arbitrary AI-generated shell strings (`execFile` / `spawn` with `shell: false`).
- Supported allowlisted apps on Windows: Visual Studio Code, Android Studio, Google Chrome, Microsoft Edge, File Explorer, Notepad, Calculator, Windows Terminal.
- Safe HTTPS-only website launcher (blocks `http:`, loopback, and private network ranges).
- Confined workspace folder/file operations (`list_directory`, `create_folder`, `open_file`, `open_explorer`) with strict path-traversal confinement.
- Transparent **Action Approval** banner explaining consequential filesystem operations before execution, plus a one-click **Stop Control** emergency brake.

### Persistent SQLite Memory & Activity History
- Local SQLite database storing personal preferences, active projects, and conversation context across restarts.
- Sensitive-data guard automatically blocks storing API keys, passwords, private keys, and payment card numbers.
- Automatic recovery if a local database file is missing or corrupted.
- Full **Memory** management interface (view, search, filter, add, edit, delete, clear all, category toggles, and master enable/disable switch).
- Chronological **Activity** timeline logging Screen Vision, Computer Control, Memory, and Session events.

---

## Setup & Running Locally

### Prerequisites
- **Node.js 22.x+** (required for built-in `node:sqlite`)
- A **Gemini API Key** configured in server environment variables (`GEMINI_API_KEY`)

### Run Locally (Web or Windows Host)
1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env` (copy from `.env.example`):
   ```bash
   GEMINI_API_KEY="your_gemini_api_key"
   ```
3. Start the full-stack server on port `3000`:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000` in Chrome or Edge and allow microphone access when starting a voice session.

### Running Tests & Production Build
```bash
npm test
npm run lint
npm run build
```

---

## Windows Native Execution & FELIX Mini Orb Desktop Companion

- **Cloud / Linux browser preview mode**: When hosted in a Linux container or browser sandbox, workspace folder operations (`list_directory`, `create_folder`, `open_file` inspection), Screen Vision (`getDisplayMedia`), Persistent SQLite Memory, and Gemini Live voice run directly. Native Windows desktop actions and OS-level transparent floating overlays are honestly reported as unavailable in browser/cloud previews.
- **Windows desktop host (`win32`)**: Running `npm run dev` directly on a Windows 10/11 machine activates the native Windows adapter automatically, confining file operations to `%USERPROFILE%\Documents` (or `JARVIS_WORKSPACE_ROOT`) and launching allowlisted installed Windows apps via verified native executables.
- **FELIX Mini Orb (Genuine Windows Electron Floating Companion)**:
  1. Install Electron once on your Windows 10/11 laptop:
     ```powershell
     npm install -D electron
     ```
  2. Launch the FELIX desktop shell (starts the local Node.js backend, main FELIX window, system tray, and transparent always-on-top 78px draggable Mini Orb):
     ```powershell
     npm run desktop
     ```
  - **Floating Mini Orb**: Transparent, frameless, always-on-top (`screen-saver` level), defaults to the right side of your desktop, draggable anywhere across single or multi-monitor setups, and persists its last position in `%APPDATA%`.
  - **Interactions**: Left-click opens/focuses FELIX; hover displays live status; right-click opens a native Windows menu (**Open FELIX**, **Start/End voice conversation**, **Pause/Resume assistant**, **Settings**, **Reset Mini Orb Position**, **Exit FELIX**).
  - **Background Operation & Proper Exit**: Minimizing or closing the main window keeps FELIX running in the background (`backgroundThrottling: false`) with visible mic/screen-sharing indicators whenever active. Selecting **Exit FELIX** (from the Mini Orb menu, tray icon, or Settings) cleanly stops all sessions, closes all windows, and terminates the managed backend server.
