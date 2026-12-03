import { randomUUID } from 'node:crypto';
import { GoogleGenAI, Modality, Type } from '@google/genai';
import type { FunctionCall, FunctionDeclaration, LiveServerMessage, Session } from '@google/genai';
import { WebSocket } from 'ws';
import type {
  AutomationActionType,
  CapabilitySettings,
  LanguageMode,
  MemoryCategory,
  ServerLiveMessage,
  VoiceName,
} from '../shared/protocol.ts';
import {
  buildJarvisSystemInstruction,
  INPUT_SAMPLE_RATE,
  normalizeLanguageMode,
  normalizeVoiceName,
} from './config.ts';
import { getSharedMemoryStore } from './memoryStore.ts';
import { getActiveLiveModel, isPlaceholderApiKey } from './modelVerification.ts';
import { classifyGeminiError, parseClientLiveMessage } from './protocol.ts';
import { analyzeScreenImage } from './visionService.ts';
import { getSharedAutomationService } from './windowsAutomation.ts';

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || isPlaceholderApiKey(apiKey)) {
    throw new Error(
      'GEMINI_API_KEY is missing or still set to a placeholder. Add your real Gemini API key from aistudio.google.com/apikey to .env (or Settings > Secrets) and restart FELIX.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sendJson(ws: WebSocket, payload: ServerLiveMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function buildLiveTools(capabilities: CapabilitySettings): FunctionDeclaration[] {
  const declarations: FunctionDeclaration[] = [];

  if (capabilities.screenVisionEnabled) {
    declarations.push({
      name: 'inspect_screen',
      description:
        'Captures a single on-demand screenshot (only with explicit user permission) and analyzes what is visible on the user screen, including applications, code editors, error messages, webpages, and UI controls.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          question: {
            type: Type.STRING,
            description:
              'Specific question to answer about the user screen, e.g. "Explain the compiler error visible in Android Studio".',
          },
        },
        required: ['question'],
      },
    });
  }

  if (capabilities.computerControlEnabled) {
    declarations.push({
      name: 'launch_application',
      description:
        'Launches a predefined, allowlisted installed Windows application (Visual Studio Code, Android Studio, Google Chrome, Microsoft Edge, File Explorer, Notepad, Calculator, or Windows Terminal) directly on the host Windows computer, optionally opening a confined workspace project or folder. Never use open_website as a substitute for launching installed applications.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          appName: {
            type: Type.STRING,
            description:
              'Allowlisted Windows application name: "VS Code", "Android Studio", "Chrome", "Edge", "File Explorer", "Notepad", "Calculator", or "Windows Terminal".',
          },
          projectPath: {
            type: Type.STRING,
            description:
              'Optional relative project or folder path inside the approved workspace / Documents folder (e.g., "ResearchPaperAI", "AI Projects", or "Documents").',
          },
          reason: {
            type: Type.STRING,
            description: 'Brief plain-language description of what is being launched for Activity History.',
          },
        },
        required: ['appName'],
      },
    });

    declarations.push({
      name: 'propose_computer_action',
      description:
        'Proposes and executes other validated computer operations (create_folder, list_directory, open_file, open_explorer, open_website for explicit URLs, switch_window, window_manage). Consequential filesystem operations require explicit user confirmation before executing.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          actionType: {
            type: Type.STRING,
            description:
              'One of: open_app, open_website, open_explorer, list_directory, create_folder, open_file, switch_window, window_manage.',
          },
          appName: {
            type: Type.STRING,
            description:
              'Allowlisted application name (for open_app/switch_window/window_manage), e.g. "VS Code", "Android Studio", "Chrome", "Edge", "File Explorer", "Notepad", "Calculator", "Terminal".',
          },
          projectPath: {
            type: Type.STRING,
            description: 'Optional relative project folder inside the approved workspace to open in an editor.',
          },
          url: {
            type: Type.STRING,
            description: 'HTTPS website URL for open_website (only when the user asks to open a website, never for local apps).',
          },
          folderPath: {
            type: Type.STRING,
            description: 'Relative folder path inside workspace for create_folder, list_directory, or open_explorer.',
          },
          filePath: {
            type: Type.STRING,
            description: 'Relative file path inside workspace for open_file.',
          },
          operation: {
            type: Type.STRING,
            description: 'Window operation for window_manage: focus, minimize, maximize, or restore.',
          },
          reason: {
            type: Type.STRING,
            description: 'Clear plain-language explanation to show the user before confirmation.',
          },
        },
        required: ['actionType', 'reason'],
      },
    });
  }

  if (capabilities.memoryEnabled) {
    declarations.push({
      name: 'remember_info',
      description:
        'Saves useful persistent information to FELIX SQLite memory across restarts (preferences, active projects, tech stack, decisions, or ongoing tasks). Never store passwords, tokens, or API keys.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          category: {
            type: Type.STRING,
            description: 'Memory category: "preference", "project", or "context".',
          },
          title: {
            type: Type.STRING,
            description: 'Short descriptive title, e.g. "ResearchPaperAI Project" or "Language Preference".',
          },
          content: {
            type: Type.STRING,
            description: 'Concise factual note to remember.',
          },
          tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Optional short keywords.',
          },
        },
        required: ['category', 'title', 'content'],
      },
    });

    declarations.push({
      name: 'recall_memories',
      description:
        'Searches persistent FELIX memory for saved user preferences, projects, technologies, or previous tasks.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: {
            type: Type.STRING,
            description: 'Keyword or project name to search for (leave empty for most recent memories).',
          },
          category: {
            type: Type.STRING,
            description: 'Optional filter: "preference", "project", or "context".',
          },
        },
      },
    });
  }

  return declarations;
}

interface PendingScreenWaiter {
  resolve: (result: { imageBase64?: string; mimeType?: string; error?: string }) => void;
  timer: NodeJS.Timeout;
}

export function attachGeminiLiveBridge(clientWs: WebSocket): void {
  const memoryStore = getSharedMemoryStore();
  const automation = getSharedAutomationService();

  let activeSession: Session | null = null;
  let sessionPromise: Promise<Session> | null = null;
  let closing = false;
  let currentSessionId: string | null = null;
  let currentLanguageMode: LanguageMode = 'auto';
  const pendingScreenRequests = new Map<string, PendingScreenWaiter>();
  const recentTranscriptWindow: string[] = [];

  const pushRecentContext = (line: string) => {
    const cleaned = line.trim();
    if (!cleaned) return;
    recentTranscriptWindow.push(cleaned);
    if (recentTranscriptWindow.length > 8) {
      recentTranscriptWindow.shift();
    }
  };

  const clearPendingScreenRequests = (reason: string) => {
    for (const [reqId, waiter] of pendingScreenRequests.entries()) {
      clearTimeout(waiter.timer);
      waiter.resolve({ error: reason });
      pendingScreenRequests.delete(reqId);
    }
  };

  const teardownSession = () => {
    clearPendingScreenRequests('Session ended');
    const s = activeSession;
    activeSession = null;
    sessionPromise = null;
    currentSessionId = null;
    if (s) {
      try {
        s.close();
      } catch {
        // Ignore double-close errors during teardown
      }
    }
  };

  const requestClientScreenFrame = (
    question: string,
    timeoutMs = 30000
  ): Promise<{ imageBase64?: string; mimeType?: string; error?: string }> => {
    const requestId = randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingScreenRequests.delete(requestId);
        resolve({
          error:
            'Timed out waiting for screen capture permission. Ask the user to click Share Screen to grant permission.',
        });
      }, timeoutMs);

      pendingScreenRequests.set(requestId, { resolve, timer });
      sendJson(clientWs, {
        type: 'screen_capture_request',
        requestId,
        question,
      });
    });
  };

  const handleFunctionCall = async (
    call: FunctionCall,
    sessionId: string
  ): Promise<{ id: string; name: string; response: Record<string, unknown> }> => {
    const id = call.id ?? randomUUID();
    const name = call.name ?? 'unknown';
    const args = (call.args ?? {}) as Record<string, unknown>;
    const capabilities = memoryStore.getCapabilities();

    try {
      if (name === 'inspect_screen') {
        if (!capabilities.screenVisionEnabled) {
          return {
            id,
            name,
            response: {
              ok: false,
              message: 'Screen Vision is disabled in settings. Ask the user to enable Screen Vision first.',
            },
          };
        }

        const question =
          typeof args.question === 'string' && args.question.trim()
            ? args.question.trim()
            : 'Describe what is visible on my screen.';

        const capture = await requestClientScreenFrame(question);
        if (closing || currentSessionId !== sessionId) {
          return { id, name, response: { ok: false, message: 'Session closed.' } };
        }

        if (capture.error || !capture.imageBase64) {
          const entry = memoryStore.logActivity({
            category: 'vision',
            title: 'Screen capture not granted',
            detail: capture.error || 'User did not share their screen.',
            status: 'blocked',
          });
          sendJson(clientWs, { type: 'activity_logged', entry });
          return {
            id,
            name,
            response: {
              ok: false,
              message:
                capture.error ||
                'Screen sharing is not active. Ask the user to click Share Screen to grant permission.',
            },
          };
        }

        const result = await analyzeScreenImage({
          imageBase64: capture.imageBase64,
          mimeType: capture.mimeType || 'image/jpeg',
          question,
          languageMode: currentLanguageMode,
          conversationContext: recentTranscriptWindow.join('\n'),
        });

        const entry = memoryStore.logActivity({
          category: 'vision',
          title: 'Analyzed shared screen',
          detail: question,
          status: 'success',
        });
        sendJson(clientWs, { type: 'activity_logged', entry });

        return {
          id,
          name,
          response: {
            ok: true,
            model: result.model,
            analysis: result.analysis,
          },
        };
      }

      if (name === 'launch_application') {
        if (!capabilities.computerControlEnabled || automation.isEmergencyStopped()) {
          const entry = memoryStore.logActivity({
            category: 'control',
            title: 'Application launch blocked',
            detail: 'Computer Control is disabled or paused by Emergency Stop.',
            status: 'blocked',
          });
          sendJson(clientWs, { type: 'activity_logged', entry });
          return {
            id,
            name,
            response: {
              ok: false,
              message:
                'Computer Control is currently disabled or paused by Emergency Stop. Ask the user to enable Computer Control in Settings.',
            },
          };
        }

        const appName = typeof args.appName === 'string' ? args.appName.trim() : '';
        const projectPath = typeof args.projectPath === 'string' ? args.projectPath.trim() : '';
        const reason = typeof args.reason === 'string' ? args.reason.trim() : undefined;

        const isExplorer = /^(explorer|file explorer|files)$/i.test(appName);
        const proposal = isExplorer
          ? automation.createProposal({
              actionType: 'open_explorer',
              params: projectPath ? { folderPath: projectPath } : {},
              reason: reason || `Open File Explorer${projectPath ? ` at ${projectPath}` : ''}`,
            })
          : automation.createProposal({
              actionType: 'open_app',
              params: { appName, ...(projectPath ? { projectPath } : {}) },
              reason: reason || `Launch ${appName}${projectPath ? ` with ${projectPath}` : ''}`,
            });

        const executed = await automation.executeApprovedProposal(proposal);
        const entry = memoryStore.logActivity({
          category: 'control',
          title: executed.title,
          detail: executed.resultMessage || executed.explanation,
          status: executed.status === 'executed' ? 'success' : 'error',
        });
        sendJson(clientWs, { type: 'action_result', proposal: executed });
        sendJson(clientWs, { type: 'activity_logged', entry });

        const caps = automation.getPlatformCapabilities();
        return {
          id,
          name,
          response: {
            ok: executed.status === 'executed',
            status: executed.status,
            mode: caps.automationMode,
            isWindowsNative: caps.isWindowsNative,
            message: executed.resultMessage,
            details: executed.details,
          },
        };
      }

      if (name === 'propose_computer_action') {
        if (!capabilities.computerControlEnabled || automation.isEmergencyStopped()) {
          const entry = memoryStore.logActivity({
            category: 'control',
            title: 'Computer action blocked',
            detail: 'Computer Control is disabled or paused by Emergency Stop.',
            status: 'blocked',
          });
          sendJson(clientWs, { type: 'activity_logged', entry });
          return {
            id,
            name,
            response: {
              ok: false,
              message:
                'Computer Control is currently disabled or stopped. Ask the user to enable Computer Control in Settings.',
            },
          };
        }

        const actionType = String(args.actionType ?? '') as AutomationActionType;
        const params: Record<string, string> = {};
        for (const key of ['appName', 'projectPath', 'url', 'folderPath', 'filePath', 'operation']) {
          if (typeof args[key] === 'string' && args[key].trim()) {
            params[key] = args[key].trim();
          }
        }
        const reason = typeof args.reason === 'string' ? args.reason.trim() : undefined;

        const proposal = automation.createProposal({ actionType, params, reason });

        if (!proposal.requiresConfirmation) {
          const executed = await automation.executeApprovedProposal(proposal);
          const entry = memoryStore.logActivity({
            category: 'control',
            title: executed.title,
            detail: executed.resultMessage || executed.explanation,
            status: executed.status === 'executed' ? 'success' : 'error',
          });
          sendJson(clientWs, { type: 'action_result', proposal: executed });
          sendJson(clientWs, { type: 'activity_logged', entry });
          return {
            id,
            name,
            response: {
              ok: executed.status === 'executed',
              status: executed.status,
              message: executed.resultMessage,
              details: executed.details,
            },
          };
        }

        // Send proposal to frontend for explicit user approval
        sendJson(clientWs, { type: 'action_proposal', proposal });
        const pendingLog = memoryStore.logActivity({
          category: 'control',
          title: `Requested approval: ${proposal.title}`,
          detail: proposal.explanation,
          status: 'pending',
        });
        sendJson(clientWs, { type: 'activity_logged', entry: pendingLog });

        const finalProposal = await automation.waitForDecision(proposal.id, 45000);
        sendJson(clientWs, { type: 'action_result', proposal: finalProposal });

        const finalLog = memoryStore.logActivity({
          category: 'control',
          title: finalProposal.title,
          detail: finalProposal.resultMessage || finalProposal.status,
          status:
            finalProposal.status === 'executed'
              ? 'success'
              : finalProposal.status === 'rejected' || finalProposal.status === 'stopped'
                ? 'blocked'
                : 'error',
        });
        sendJson(clientWs, { type: 'activity_logged', entry: finalLog });

        return {
          id,
          name,
          response: {
            ok: finalProposal.status === 'executed',
            status: finalProposal.status,
            message: finalProposal.resultMessage,
            details: finalProposal.details,
          },
        };
      }

      if (name === 'remember_info') {
        if (!capabilities.memoryEnabled) {
          return {
            id,
            name,
            response: { ok: false, message: 'Persistent memory is disabled by user settings.' },
          };
        }
        const category = (
          typeof args.category === 'string' &&
          ['preference', 'project', 'context'].includes(args.category)
            ? args.category
            : 'context'
        ) as MemoryCategory;

        if (!capabilities.memoryCategories[category]) {
          return {
            id,
            name,
            response: {
              ok: false,
              message: `Saving "${category}" memories is disabled in user memory settings.`,
            },
          };
        }

        const title = typeof args.title === 'string' ? args.title : 'Note';
        const content = typeof args.content === 'string' ? args.content : '';
        const tags = Array.isArray(args.tags) ? args.tags.map(String) : [];

        const created = memoryStore.createMemory({
          category,
          title,
          content,
          tags,
          source: 'assistant',
        });
        sendJson(clientWs, { type: 'memory_updated', memory: created });
        const entry = memoryStore.logActivity({
          category: 'memory',
          title: `Remembered: ${created.title}`,
          detail: `${created.category} · ${created.content.slice(0, 120)}`,
          status: 'success',
        });
        sendJson(clientWs, { type: 'activity_logged', entry });

        return {
          id,
          name,
          response: {
            ok: true,
            memoryId: created.id,
            message: `Saved to ${created.category} memory: "${created.title}".`,
          },
        };
      }

      if (name === 'recall_memories') {
        if (!capabilities.memoryEnabled) {
          return {
            id,
            name,
            response: { ok: false, memories: [], message: 'Persistent memory is disabled.' },
          };
        }
        const query = typeof args.query === 'string' ? args.query : undefined;
        const category =
          typeof args.category === 'string' &&
          ['preference', 'project', 'context'].includes(args.category)
            ? (args.category as MemoryCategory)
            : undefined;

        const memories = memoryStore
          .listMemories({ query, category, limit: 10 })
          .filter((m) => capabilities.memoryCategories[m.category]);

        return {
          id,
          name,
          response: {
            ok: true,
            count: memories.length,
            memories: memories.map((m) => ({
              category: m.category,
              title: m.title,
              content: m.content,
              tags: m.tags,
            })),
          },
        };
      }

      return {
        id,
        name,
        response: { ok: false, message: `Unknown tool: ${name}` },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        id,
        name,
        response: { ok: false, message: msg },
      };
    }
  };

  const startSession = async (voiceName: VoiceName, languageMode: LanguageMode) => {
    teardownSession();
    currentLanguageMode = languageMode;

    let ai: GoogleGenAI;
    try {
      ai = createGeminiClient();
    } catch (err) {
      sendJson(clientWs, {
        type: 'error',
        code: 'MISSING_API_KEY',
        message:
          err instanceof Error
            ? err.message
            : 'Server GEMINI_API_KEY is not configured. Add your real key to .env (or Settings > Secrets) and restart FELIX.',
        recoverable: false,
      });
      return;
    }

    const capabilities = memoryStore.getCapabilities();
    const promptMemories = memoryStore.getPromptMemories(capabilities, 12);
    const platformCaps = automation.getPlatformCapabilities();
    const toolDeclarations = buildLiveTools(capabilities);

    const sessionId = randomUUID();
    currentSessionId = sessionId;
    const liveModel = getActiveLiveModel();

    const connectPromise = ai.live.connect({
      model: liveModel,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName,
            },
          },
        },
        systemInstruction: buildJarvisSystemInstruction({
          languageMode,
          capabilities,
          memories: promptMemories,
          isWindowsNative: platformCaps.isWindowsNative,
        }),
        ...(toolDeclarations.length > 0
          ? { tools: [{ functionDeclarations: toolDeclarations }] }
          : {}),
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
      callbacks: {
        onopen: () => {
          if (closing || currentSessionId !== sessionId) return;
          sendJson(clientWs, {
            type: 'ready',
            sessionId,
            model: liveModel,
            voiceName,
            languageMode,
          });
        },
        onmessage: (message: LiveServerMessage) => {
          if (closing || currentSessionId !== sessionId) return;

          // Handle Phase 2 unified tool calls from Gemini Live
          const calls = message.toolCall?.functionCalls;
          if (calls && calls.length > 0) {
            void (async () => {
              const responses = await Promise.all(
                calls.map((c) => handleFunctionCall(c, sessionId))
              );
              if (closing || currentSessionId !== sessionId || !sessionPromise) return;
              try {
                const session = await sessionPromise;
                if (closing || currentSessionId !== sessionId) return;
                session.sendToolResponse({ functionResponses: responses });
              } catch {
                // Ignore sendToolResponse errors if session closed mid-tool
              }
            })();
          }

          const content = message.serverContent;
          if (!content) return;

          if (content.interrupted) {
            sendJson(clientWs, { type: 'interrupted' });
          }

          if (content.inputTranscription?.text) {
            if (content.inputTranscription.finished) {
              pushRecentContext(`User: ${content.inputTranscription.text}`);
            }
            sendJson(clientWs, {
              type: 'input_transcript',
              text: content.inputTranscription.text,
              finished: content.inputTranscription.finished,
            });
          }

          if (content.outputTranscription?.text) {
            if (content.outputTranscription.finished) {
              pushRecentContext(`FELIX: ${content.outputTranscription.text}`);
            }
            sendJson(clientWs, {
              type: 'output_transcript',
              text: content.outputTranscription.text,
              finished: content.outputTranscription.finished,
            });
          }

          const parts = content.modelTurn?.parts ?? [];
          for (const part of parts) {
            if (part.inlineData?.data) {
              sendJson(clientWs, {
                type: 'audio',
                data: part.inlineData.data,
              });
            }
          }

          if (content.turnComplete) {
            sendJson(clientWs, { type: 'turn_complete' });
          }
        },
        onerror: (event: ErrorEvent) => {
          if (closing || currentSessionId !== sessionId) return;
          const classified = classifyGeminiError(event.error ?? event.message);
          sendJson(clientWs, {
            type: 'error',
            ...classified,
          });
        },
        onclose: (event: CloseEvent) => {
          if (closing || currentSessionId !== sessionId) return;
          activeSession = null;
          sessionPromise = null;
          currentSessionId = null;

          const reasonText = event.reason || (event.code ? `Closed (${event.code})` : 'Session ended');
          const isAbnormalClose =
            (typeof event.code === 'number' && event.code !== 1000 && event.code !== 1001) ||
            Boolean(
              event.reason &&
                /(not found|not supported|invalid|unauthorized|permission|quota|api key|policy|error)/i.test(
                  event.reason
                )
            );

          if (isAbnormalClose) {
            const classified = classifyGeminiError(
              event.reason || `Gemini Live session closed unexpectedly (code ${event.code})`
            );
            sendJson(clientWs, {
              type: 'error',
              code: classified.code,
              message: event.reason
                ? `${classified.message} [${liveModel}: ${event.reason}]`
                : `${classified.message} [${liveModel}]`,
              recoverable: classified.recoverable,
            });
          }

          sendJson(clientWs, {
            type: 'session_closed',
            reason: reasonText,
          });
        },
      },
    });

    sessionPromise = connectPromise;

    try {
      const session = await connectPromise;
      if (closing || currentSessionId !== sessionId) {
        try {
          session.close();
        } catch {
          // Ignore close errors
        }
        return;
      }
      activeSession = session;
    } catch (err) {
      if (closing || currentSessionId !== sessionId) return;
      sessionPromise = null;
      currentSessionId = null;
      const classified = classifyGeminiError(err);
      sendJson(clientWs, {
        type: 'error',
        ...classified,
      });
    }
  };

  clientWs.on('message', (rawData) => {
    const raw =
      typeof rawData === 'string'
        ? rawData
        : Buffer.isBuffer(rawData)
          ? rawData
          : Buffer.concat(Array.isArray(rawData) ? rawData : [Buffer.from(rawData)]);

    const parsed = parseClientLiveMessage(raw);
    if (!parsed.ok) {
      sendJson(clientWs, {
        type: 'error',
        code: parsed.code,
        message: parsed.message,
        recoverable: true,
      });
      return;
    }

    const msg = parsed.message;

    switch (msg.type) {
      case 'ping':
        sendJson(clientWs, { type: 'pong' });
        break;

      case 'start': {
        const voice = normalizeVoiceName(msg.config?.voiceName);
        const language = normalizeLanguageMode(msg.config?.languageMode);
        void startSession(voice, language);
        break;
      }

      case 'audio': {
        if (!sessionPromise) return;
        const targetSessionId = currentSessionId;
        void sessionPromise
          .then((session) => {
            if (closing || currentSessionId !== targetSessionId) return;
            session.sendRealtimeInput({
              audio: {
                data: msg.data,
                mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}`,
              },
            });
          })
          .catch(() => {
            // Connection error already reported in startSession
          });
        break;
      }

      case 'text': {
        if (!sessionPromise) {
          sendJson(clientWs, {
            type: 'error',
            code: 'NO_ACTIVE_SESSION',
            message: 'Start a FELIX voice session before sending a message.',
            recoverable: true,
          });
          return;
        }
        pushRecentContext(`User: ${msg.text}`);
        const targetSessionId = currentSessionId;
        void sessionPromise
          .then((session) => {
            if (closing || currentSessionId !== targetSessionId) return;
            session.sendRealtimeInput({
              text: msg.text,
            });
          })
          .catch(() => {
            // Connection error already reported
          });
        break;
      }

      case 'screen_frame_response': {
        const waiter = pendingScreenRequests.get(msg.requestId);
        if (waiter) {
          clearTimeout(waiter.timer);
          pendingScreenRequests.delete(msg.requestId);
          waiter.resolve({
            imageBase64: msg.imageBase64,
            mimeType: msg.mimeType,
            error: msg.error,
          });
        }
        break;
      }

      case 'action_decision': {
        void automation
          .resolveDecision(msg.actionId, msg.approved)
          .then((resolved) => {
            sendJson(clientWs, { type: 'action_result', proposal: resolved });
          })
          .catch((err) => {
            sendJson(clientWs, {
              type: 'error',
              code: 'ACTION_DECISION_ERROR',
              message: err instanceof Error ? err.message : 'Unable to process action decision.',
              recoverable: true,
            });
          });
        break;
      }

      case 'emergency_stop': {
        const stopped = automation.emergencyStopAll();
        memoryStore.saveCapabilities({ computerControlEnabled: false });
        for (const item of stopped) {
          sendJson(clientWs, { type: 'action_result', proposal: item });
        }
        const entry = memoryStore.logActivity({
          category: 'control',
          title: 'Emergency Stop activated',
          detail: `Halted ${stopped.length} pending action(s) and disabled Computer Control.`,
          status: 'blocked',
        });
        sendJson(clientWs, { type: 'activity_logged', entry });
        sendJson(clientWs, { type: 'emergency_stopped', timestamp: Date.now() });
        break;
      }

      case 'stop':
        teardownSession();
        sendJson(clientWs, { type: 'session_closed', reason: 'Ended by user' });
        break;
    }
  });

  clientWs.on('close', () => {
    closing = true;
    teardownSession();
  });

  clientWs.on('error', () => {
    closing = true;
    teardownSession();
  });
}
