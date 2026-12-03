import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  ActivityLogEntry,
  AutomationActionType,
  CapabilitySettings,
  DEFAULT_CAPABILITY_SETTINGS,
  HealthStatusResponse,
  LanguageMode,
  MemoryCategory,
  MemoryEntry,
  PendingActionProposal,
  VoiceName,
} from '../../shared/protocol';
import { PcmAudioPlayer } from '../audio/audioPlayer';
import { classifyMicrophoneError, MicrophoneCapture } from '../audio/microphoneCapture';
import { fetchServerHealth, JarvisLiveClient } from '../services/jarvisClient';
import {
  analyzeScreenApi,
  clearActivityLogsApi,
  clearAllMemoriesApi,
  createMemoryApi,
  decideComputerActionApi,
  deleteMemoryApi,
  fetchActivityLogs,
  fetchCapabilities,
  fetchMemories,
  proposeComputerActionApi,
  triggerEmergencyStopApi,
  updateCapabilities,
  updateMemoryApi,
} from '../services/phase2Api';
import {
  classifyScreenCaptureError,
  detectScreenCaptureSupport,
  ScreenCaptureErrorInfo,
  ScreenCaptureManager,
} from '../services/screenCapture';
import {
  AssistantPhase,
  createInitialJarvisState,
  deriveAssistantPhase,
  getLatestLiveCaption,
  jarvisReducer,
} from '../state/jarvisReducer';

export interface VisualizerFeed {
  getSpectrumBars: (barCount: number) => number[];
  getEnergyLevel: () => number;
  getSource: () => 'assistant' | 'user' | 'idle';
}

export function useJarvisSession() {
  const [state, dispatch] = useReducer(jarvisReducer, undefined, createInitialJarvisState);
  const [serverHealth, setServerHealth] = useState<HealthStatusResponse | null>(null);
  const [micWarning, setMicWarning] = useState<string | null>(null);

  // Phase 2 state
  const [capabilities, setCapabilities] = useState<CapabilitySettings>(DEFAULT_CAPABILITY_SETTINGS);
  const [emergencyStopped, setEmergencyStopped] = useState(false);
  const [memories, setMemories] = useState<MemoryEntry[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>([]);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenSurfaceLabel, setScreenSurfaceLabel] = useState<string | null>(null);
  const [isAnalyzingScreen, setIsAnalyzingScreen] = useState(false);
  const [screenVisionNotice, setScreenVisionNotice] = useState<ScreenCaptureErrorInfo | null>(null);
  const [pendingScreenRequest, setPendingScreenRequest] = useState<{
    requestId: string;
    question: string;
  } | null>(null);
  const [pendingActionProposal, setPendingActionProposal] = useState<PendingActionProposal | null>(
    null
  );
  const [isDecidingAction, setIsDecidingAction] = useState(false);
  const [recentActionResult, setRecentActionResult] = useState<PendingActionProposal | null>(null);

  const clientRef = useRef<JarvisLiveClient | null>(null);
  const micRef = useRef<MicrophoneCapture | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);
  const screenRef = useRef<ScreenCaptureManager | null>(null);
  const pendingTextRef = useRef<string | null>(null);
  const sessionReadyRef = useRef(false);
  const lastServerErrorAtRef = useRef(0);
  const voiceRef = useRef<VoiceName>(state.voiceName);
  const languageRef = useRef<LanguageMode>(state.languageMode);
  const messagesRef = useRef(state.messages);

  voiceRef.current = state.voiceName;
  languageRef.current = state.languageMode;
  messagesRef.current = state.messages;

  const refreshMemories = useCallback(async (query?: string) => {
    try {
      const list = await fetchMemories(query ? { q: query } : undefined);
      setMemories(list);
    } catch {
      // Non-fatal background refresh
    }
  }, []);

  const refreshActivity = useCallback(async () => {
    try {
      const list = await fetchActivityLogs(60);
      setActivityLogs(list);
    } catch {
      // Non-fatal background refresh
    }
  }, []);

  // Load initial health, capabilities, persistent memories, and activity history
  useEffect(() => {
    let active = true;
    fetchServerHealth()
      .then((health) => {
        if (active) setServerHealth(health);
      })
      .catch(() => {});

    fetchCapabilities()
      .then((res) => {
        if (!active) return;
        setCapabilities(res.capabilities);
        setEmergencyStopped(res.emergencyStopped);
      })
      .catch(() => {});

    fetchMemories()
      .then((list) => {
        if (active) setMemories(list);
      })
      .catch(() => {});

    fetchActivityLogs(60)
      .then((entries) => {
        if (active) setActivityLogs(entries);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const ensureScreenManager = useCallback(() => {
    if (!screenRef.current) {
      screenRef.current = new ScreenCaptureManager({
        onStateChange: (active, label) => {
          setIsScreenSharing(active);
          setScreenSurfaceLabel(label);
          if (active) {
            setScreenVisionNotice(null);
          }
        },
        onStoppedByUser: () => {
          setScreenVisionNotice({
            code: 'stopped_by_user',
            title: 'Screen sharing stopped',
            message: 'You ended screen sharing. FELIX no longer has access to your display.',
            canRetry: true,
          });
        },
      });
    }
    return screenRef.current;
  }, []);

  const ensureEngines = useCallback(() => {
    ensureScreenManager();

    if (!playerRef.current) {
      playerRef.current = new PcmAudioPlayer({
        onPlaybackStateChange: (isPlaying) => {
          dispatch({ type: 'ASSISTANT_SPEAKING', speaking: isPlaying });
        },
      });
    }

    if (!micRef.current) {
      micRef.current = new MicrophoneCapture({
        onAudioFrame: (base64Pcm16k) => {
          if (sessionReadyRef.current) {
            clientRef.current?.sendAudio(base64Pcm16k);
          }
        },
      });
    }

    if (!clientRef.current) {
      clientRef.current = new JarvisLiveClient({
        onReconnecting: (attempt) => {
          sessionReadyRef.current = false;
          playerRef.current?.interrupt();
          dispatch({ type: 'RECONNECTING', attempt });
        },
        onSocketClose: (wasUnexpected, reason) => {
          sessionReadyRef.current = false;
          micRef.current?.stop();
          playerRef.current?.interrupt();
          setPendingScreenRequest(null);
          if (wasUnexpected) {
            dispatch({
              type: 'ERROR',
              error: {
                code: 'SOCKET_CLOSED',
                message: reason || 'Voice connection dropped. Click Start Voice to retry.',
                recoverable: true,
              },
            });
          }
          dispatch({ type: 'DISCONNECTED', reason });
        },
        onMessage: (msg) => {
          switch (msg.type) {
            case 'ready':
              sessionReadyRef.current = true;
              dispatch({
                type: 'SESSION_READY',
                sessionId: msg.sessionId,
                model: msg.model,
                voiceName: msg.voiceName,
                languageMode: msg.languageMode,
              });
              if (pendingTextRef.current) {
                const queued = pendingTextRef.current;
                pendingTextRef.current = null;
                if (clientRef.current?.sendText(queued)) {
                  dispatch({ type: 'USER_TEXT_SENT', text: queued });
                }
              }
              break;

            case 'audio':
              playerRef.current?.enqueueBase64Pcm(msg.data);
              break;

            case 'input_transcript':
              dispatch({
                type: 'INPUT_TRANSCRIPT',
                text: msg.text,
                finished: msg.finished,
              });
              break;

            case 'output_transcript':
              dispatch({
                type: 'OUTPUT_TRANSCRIPT',
                text: msg.text,
                finished: msg.finished,
              });
              break;

            case 'interrupted':
              playerRef.current?.interrupt();
              dispatch({ type: 'INTERRUPTED' });
              break;

            case 'turn_complete':
              dispatch({ type: 'TURN_COMPLETE' });
              break;

            case 'screen_capture_request': {
              const mgr = ensureScreenManager();
              if (mgr.isActive()) {
                setIsAnalyzingScreen(true);
                void mgr
                  .captureSingleFrame()
                  .then((frame) => {
                    clientRef.current?.sendScreenFrameResponse({
                      requestId: msg.requestId,
                      imageBase64: frame.imageBase64,
                      mimeType: frame.mimeType,
                    });
                  })
                  .catch((err) => {
                    const classified = classifyScreenCaptureError(err);
                    setScreenVisionNotice(classified.toInfo());
                    clientRef.current?.sendScreenFrameResponse({
                      requestId: msg.requestId,
                      error: classified.message,
                    });
                  })
                  .finally(() => {
                    setIsAnalyzingScreen(false);
                  });
              } else {
                const envCheck = detectScreenCaptureSupport();
                if (!envCheck.supported && envCheck.blockedError) {
                  setScreenVisionNotice(envCheck.blockedError);
                  clientRef.current?.sendScreenFrameResponse({
                    requestId: msg.requestId,
                    error: `${envCheck.blockedError.title}: ${envCheck.blockedError.message} ${envCheck.blockedError.guidance ?? ''}`.trim(),
                  });
                } else {
                  // Never capture secretly: prompt the user explicitly to grant screen access
                  setPendingScreenRequest({
                    requestId: msg.requestId,
                    question: msg.question,
                  });
                }
              }
              break;
            }

            case 'action_proposal':
              setRecentActionResult(null);
              setPendingActionProposal(msg.proposal);
              break;

            case 'action_result':
              setIsDecidingAction(false);
              setPendingActionProposal((curr) =>
                curr && curr.id === msg.proposal.id ? null : curr
              );
              setRecentActionResult(msg.proposal);
              break;

            case 'memory_updated':
              void refreshMemories();
              break;

            case 'activity_logged':
              setActivityLogs((prev) => [msg.entry, ...prev].slice(0, 80));
              break;

            case 'emergency_stopped':
              setIsDecidingAction(false);
              setEmergencyStopped(true);
              setPendingActionProposal(null);
              setCapabilities((prev) => ({ ...prev, computerControlEnabled: false }));
              break;

            case 'error':
              sessionReadyRef.current = false;
              lastServerErrorAtRef.current = Date.now();
              playerRef.current?.interrupt();
              if (!msg.recoverable) {
                micRef.current?.stop();
                clientRef.current?.disconnect();
              }
              dispatch({
                type: 'ERROR',
                error: {
                  code: msg.code,
                  message: msg.message,
                  recoverable: msg.recoverable,
                },
              });
              break;

            case 'session_closed': {
              sessionReadyRef.current = false;
              playerRef.current?.interrupt();
              micRef.current?.stop();
              setPendingScreenRequest(null);
              const reason = msg.reason?.trim() || '';
              const isNormalClose =
                !reason ||
                reason === 'Ended by user' ||
                reason === 'Session ended' ||
                reason === 'Closed (1000)' ||
                reason === 'Closed (1001)';
              const hadRecentServerError = Date.now() - lastServerErrorAtRef.current < 2000;
              if (!isNormalClose && !hadRecentServerError) {
                dispatch({
                  type: 'ERROR',
                  error: {
                    code: 'SESSION_CLOSED',
                    message: `Voice session closed unexpectedly: ${reason}`,
                    recoverable: true,
                  },
                });
              }
              dispatch({ type: 'DISCONNECTED', reason: msg.reason });
              break;
            }

            case 'pong':
              break;
          }
        },
      });
    }
  }, [ensureScreenManager, refreshMemories]);

  const connect = useCallback(
    async (overrideConfig?: { voiceName?: VoiceName; languageMode?: LanguageMode }) => {
      ensureEngines();
      setMicWarning(null);
      sessionReadyRef.current = false;
      dispatch({ type: 'CONNECT_START' });

      try {
        await playerRef.current?.unlock();
      } catch {
        // AudioContext unlock is best-effort if triggered programmatically
      }

      try {
        await micRef.current?.start();
        dispatch({ type: 'MIC_STATUS', status: 'active' });
      } catch (err) {
        const diagnosis = classifyMicrophoneError(err);
        dispatch({ type: 'MIC_STATUS', status: diagnosis.status });
        setMicWarning(diagnosis.message);
      }

      const voiceName = overrideConfig?.voiceName ?? voiceRef.current;
      const languageMode = overrideConfig?.languageMode ?? languageRef.current;

      clientRef.current?.connect({
        voiceName,
        languageMode,
      });
    },
    [ensureEngines]
  );

  const disconnect = useCallback(() => {
    pendingTextRef.current = null;
    sessionReadyRef.current = false;
    setMicWarning(null);
    setPendingScreenRequest(null);
    micRef.current?.stop();
    playerRef.current?.interrupt();
    clientRef.current?.disconnect();
    dispatch({ type: 'DISCONNECTED', reason: 'Ended by user' });
  }, []);

  const toggleMute = useCallback(async () => {
    if (state.connectionState !== 'connected') return;

    if (!micRef.current?.isActive()) {
      try {
        ensureEngines();
        await micRef.current?.start();
        setMicWarning(null);
        dispatch({ type: 'MIC_STATUS', status: 'active' });
        return;
      } catch (err) {
        const diagnosis = classifyMicrophoneError(err);
        dispatch({ type: 'MIC_STATUS', status: diagnosis.status });
        setMicWarning(diagnosis.message);
        return;
      }
    }

    const nextMuted = !state.isMuted;
    micRef.current?.setMuted(nextMuted);
    dispatch({ type: 'TOGGLE_MUTE', muted: nextMuted });
  }, [ensureEngines, state.connectionState, state.isMuted]);

  const interruptAssistant = useCallback(() => {
    playerRef.current?.interrupt();
    dispatch({ type: 'INTERRUPTED' });
  }, []);

  const sendTextMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      if (playerRef.current?.isPlaying()) {
        playerRef.current.interrupt();
        dispatch({ type: 'INTERRUPTED' });
      }

      if (state.connectionState === 'connected' && sessionReadyRef.current && clientRef.current?.isOpen()) {
        if (clientRef.current.sendText(trimmed)) {
          dispatch({ type: 'USER_TEXT_SENT', text: trimmed });
        }
        return;
      }

      pendingTextRef.current = trimmed;
      await connect();
    },
    [connect, state.connectionState]
  );

  const setVoice = useCallback(
    (voiceName: VoiceName) => {
      dispatch({ type: 'SET_VOICE', voiceName });
      if (state.connectionState === 'connected') {
        void connect({ voiceName, languageMode: languageRef.current });
      }
    },
    [connect, state.connectionState]
  );

  const setLanguage = useCallback(
    (languageMode: LanguageMode) => {
      dispatch({ type: 'SET_LANGUAGE', languageMode });
      if (state.connectionState === 'connected') {
        void connect({ voiceName: voiceRef.current, languageMode });
      }
    },
    [connect, state.connectionState]
  );

  // ---------------- Phase 2 Screen Vision Handlers ----------------

  const startScreenShare = useCallback(async (): Promise<{ ok: boolean; error?: ScreenCaptureErrorInfo }> => {
    if (!capabilities.screenVisionEnabled) {
      const info: ScreenCaptureErrorInfo = {
        code: 'permission_denied',
        title: 'Screen Vision is disabled',
        message: 'Screen Vision is turned off in FELIX Settings.',
        guidance: 'Open Settings -> Screen Vision and enable it first.',
        canRetry: false,
      };
      setScreenVisionNotice(info);
      return { ok: false, error: info };
    }

    const envCheck = detectScreenCaptureSupport();
    if (!envCheck.supported && envCheck.blockedError) {
      // Do not repeatedly attempt getDisplayMedia when Permissions Policy or browser blocks it
      setScreenVisionNotice(envCheck.blockedError);
      return { ok: false, error: envCheck.blockedError };
    }

    setScreenVisionNotice(null);
    try {
      const mgr = ensureScreenManager();
      await mgr.requestPermission();
      return { ok: true };
    } catch (err) {
      const classified = classifyScreenCaptureError(err, {
        isEmbeddedIframe: envCheck.isEmbeddedIframe,
        isSecureContext: envCheck.isSecureContext,
      });
      const info = classified.toInfo();
      setScreenVisionNotice(info);
      return { ok: false, error: info };
    }
  }, [capabilities.screenVisionEnabled, ensureScreenManager]);

  const stopScreenShare = useCallback(() => {
    const wasActive = screenRef.current?.isActive() ?? false;
    screenRef.current?.stop(false);
    if (wasActive) {
      setScreenVisionNotice({
        code: 'stopped_by_user',
        title: 'Screen sharing stopped',
        message: 'Screen capture tracks were stopped immediately. FELIX no longer sees your screen.',
        canRetry: true,
      });
    }
    if (pendingScreenRequest) {
      clientRef.current?.sendScreenFrameResponse({
        requestId: pendingScreenRequest.requestId,
        error: 'User stopped screen sharing.',
      });
      setPendingScreenRequest(null);
    }
  }, [pendingScreenRequest]);

  const dismissScreenVisionNotice = useCallback(() => {
    setScreenVisionNotice(null);
  }, []);

  const grantPendingScreenRequest = useCallback(async () => {
    if (!pendingScreenRequest) return;
    const req = pendingScreenRequest;
    const result = await startScreenShare();
    if (!result.ok) {
      clientRef.current?.sendScreenFrameResponse({
        requestId: req.requestId,
        error: result.error
          ? `${result.error.title}: ${result.error.message}`
          : 'User declined or cancelled screen sharing permission.',
      });
      setPendingScreenRequest(null);
      return;
    }

    setPendingScreenRequest(null);
    setIsAnalyzingScreen(true);
    try {
      const frame = await ensureScreenManager().captureSingleFrame();
      clientRef.current?.sendScreenFrameResponse({
        requestId: req.requestId,
        imageBase64: frame.imageBase64,
        mimeType: frame.mimeType,
      });
    } catch (err) {
      const classified = classifyScreenCaptureError(err);
      setScreenVisionNotice(classified.toInfo());
      clientRef.current?.sendScreenFrameResponse({
        requestId: req.requestId,
        error: classified.message,
      });
    } finally {
      setIsAnalyzingScreen(false);
    }
  }, [ensureScreenManager, pendingScreenRequest, startScreenShare]);

  const denyPendingScreenRequest = useCallback(() => {
    if (!pendingScreenRequest) return;
    clientRef.current?.sendScreenFrameResponse({
      requestId: pendingScreenRequest.requestId,
      error: 'User declined screen sharing permission.',
    });
    setPendingScreenRequest(null);
  }, [pendingScreenRequest]);

  const inspectCurrentScreen = useCallback(
    async (customQuestion?: string) => {
      if (!capabilities.screenVisionEnabled) {
        setScreenVisionNotice({
          code: 'permission_denied',
          title: 'Screen Vision is disabled',
          message: 'Enable Screen Vision in Settings before inspecting your screen.',
          canRetry: false,
        });
        return;
      }

      const mgr = ensureScreenManager();
      if (!mgr.isActive()) {
        const res = await startScreenShare();
        if (!res.ok) return;
      }

      const question =
        customQuestion?.trim() ||
        'What is currently displayed on my screen? Explain any visible errors or key UI elements.';

      setIsAnalyzingScreen(true);
      dispatch({ type: 'USER_TEXT_SENT', text: `[Screen Vision] ${question}` });

      try {
        const frame = await mgr.captureSingleFrame();
        const recentContext = messagesRef.current
          .slice(-6)
          .map((m) => `${m.role === 'user' ? 'User' : 'FELIX'}: ${m.text}`)
          .join('\n');

        const { result, activity } = await analyzeScreenApi({
          imageBase64: frame.imageBase64,
          mimeType: frame.mimeType,
          question,
          languageMode: languageRef.current,
          conversationContext: recentContext,
        });

        setActivityLogs((prev) => [activity, ...prev].slice(0, 80));
        dispatch({ type: 'ASSISTANT_MESSAGE', text: result.analysis });
      } catch (err) {
        const classified = classifyScreenCaptureError(err);
        setScreenVisionNotice(classified.toInfo());
      } finally {
        setIsAnalyzingScreen(false);
      }
    },
    [capabilities.screenVisionEnabled, ensureScreenManager, startScreenShare]
  );

  // ---------------- Phase 2 Computer Control Handlers ----------------

  const proposeComputerAction = useCallback(
    async (actionType: AutomationActionType, params: Record<string, string>, reason?: string) => {
      try {
        const { proposal, activity } = await proposeComputerActionApi({
          actionType,
          params,
          reason,
        });
        setActivityLogs((prev) => [activity, ...prev].slice(0, 80));
        if (proposal.status === 'pending') {
          setRecentActionResult(null);
          setPendingActionProposal(proposal);
        } else {
          setRecentActionResult(proposal);
          if (proposal.resultMessage) {
            dispatch({ type: 'ASSISTANT_MESSAGE', text: proposal.resultMessage });
          }
        }
        return proposal;
      } catch (err) {
        dispatch({
          type: 'ERROR',
          error: {
            code: 'CONTROL_ERROR',
            message: err instanceof Error ? err.message : 'Computer Control request failed.',
            recoverable: true,
          },
        });
        return null;
      }
    },
    []
  );

  const decideActionProposal = useCallback(async (actionId: string, approved: boolean) => {
    setIsDecidingAction(true);

    // If live WebSocket is open and ready, try resolving over WS first so any waiting voice tool resolves immediately;
    // otherwise (or if WS send fails), fall back to the REST decision endpoint.
    if (
      clientRef.current?.isOpen() &&
      sessionReadyRef.current &&
      clientRef.current.sendActionDecision(actionId, approved)
    ) {
      return;
    }

    try {
      const { proposal, activity } = await decideComputerActionApi(actionId, approved);
      setPendingActionProposal((curr) => (curr && curr.id === proposal.id ? null : curr));
      setRecentActionResult(proposal);
      setActivityLogs((prev) => [activity, ...prev].slice(0, 80));
      if (proposal.resultMessage) {
        dispatch({ type: 'ASSISTANT_MESSAGE', text: proposal.resultMessage });
      }
    } catch (err) {
      dispatch({
        type: 'ERROR',
        error: {
          code: 'ACTION_DECISION_ERROR',
          message: err instanceof Error ? err.message : 'Could not apply action decision.',
          recoverable: true,
        },
      });
    } finally {
      setIsDecidingAction(false);
    }
  }, []);

  const triggerEmergencyStop = useCallback(async () => {
    screenRef.current?.stop();
    setPendingScreenRequest(null);
    if (clientRef.current?.isOpen()) {
      clientRef.current.sendEmergencyStop();
    }
    try {
      const res = await triggerEmergencyStopApi();
      setEmergencyStopped(true);
      setPendingActionProposal(null);
      setCapabilities(res.capabilities);
      setActivityLogs((prev) => [res.activity, ...prev].slice(0, 80));
      setRecentActionResult({
        id: `estop-${Date.now()}`,
        actionType: 'window_manage',
        title: 'Emergency Stop Activated',
        explanation: 'All pending computer actions were halted and Computer Control has been paused.',
        params: {},
        riskLevel: 'confirm',
        requiresConfirmation: false,
        status: 'stopped',
        createdAt: Date.now(),
        resultMessage: `Stopped ${res.stoppedCount} pending operation(s). Re-enable Computer Control in Settings when ready.`,
      });
    } catch {
      setEmergencyStopped(true);
      setPendingActionProposal(null);
    }
  }, []);

  // ---------------- Phase 2 Capabilities & Memory CRUD ----------------

  const saveCapabilitySettings = useCallback(
    async (patch: Partial<CapabilitySettings>) => {
      try {
        const res = await updateCapabilities(patch);
        setCapabilities(res.capabilities);
        setEmergencyStopped(res.emergencyStopped);
        if (!res.capabilities.screenVisionEnabled) {
          screenRef.current?.stop();
          setPendingScreenRequest(null);
        }
        void refreshActivity();
        // If voice session is live, reconnect transparently so updated tool permissions take effect
        if (state.connectionState === 'connected') {
          void connect({ voiceName: voiceRef.current, languageMode: languageRef.current });
        }
      } catch (err) {
        dispatch({
          type: 'ERROR',
          error: {
            code: 'CAPABILITY_UPDATE_ERROR',
            message: err instanceof Error ? err.message : 'Failed to save capability settings.',
            recoverable: true,
          },
        });
      }
    },
    [connect, refreshActivity, state.connectionState]
  );

  const createMemory = useCallback(
    async (input: { category: MemoryCategory; title: string; content: string; tags: string[] }) => {
      const created = await createMemoryApi(input);
      setMemories((prev) => [created, ...prev]);
      void refreshActivity();
    },
    [refreshActivity]
  );

  const updateMemory = useCallback(
    async (
      id: string,
      input: { category: MemoryCategory; title: string; content: string; tags: string[] }
    ) => {
      const updated = await updateMemoryApi(id, input);
      setMemories((prev) => prev.map((m) => (m.id === id ? updated : m)));
      void refreshActivity();
    },
    [refreshActivity]
  );

  const deleteMemory = useCallback(
    async (id: string) => {
      await deleteMemoryApi(id);
      setMemories((prev) => prev.filter((m) => m.id !== id));
      void refreshActivity();
    },
    [refreshActivity]
  );

  const clearAllMemories = useCallback(async () => {
    await clearAllMemoriesApi();
    setMemories([]);
    void refreshActivity();
  }, [refreshActivity]);

  const clearActivityHistory = useCallback(async () => {
    await clearActivityLogsApi();
    setActivityLogs([]);
  }, []);

  const clearTranscript = useCallback(() => {
    dispatch({ type: 'CLEAR_TRANSCRIPT' });
  }, []);

  const clearError = useCallback(() => {
    dispatch({ type: 'CLEAR_ERROR' });
  }, []);

  const dismissMicWarning = useCallback(() => {
    setMicWarning(null);
  }, []);

  const dismissActionResult = useCallback(() => {
    setRecentActionResult(null);
  }, []);

  useEffect(() => {
    return () => {
      sessionReadyRef.current = false;
      micRef.current?.stop();
      playerRef.current?.dispose();
      screenRef.current?.stop();
      clientRef.current?.disconnect();
    };
  }, []);

  const visualizerFeedRef = useRef<VisualizerFeed>({
    getSpectrumBars: (barCount: number) => {
      if (playerRef.current?.isPlaying()) {
        return playerRef.current.getSpectrumBars(barCount);
      }
      if (micRef.current?.isActive() && !micRef.current.isMuted()) {
        return micRef.current.getSpectrumBars(barCount);
      }
      return new Array<number>(barCount).fill(0);
    },
    getEnergyLevel: () => {
      if (playerRef.current?.isPlaying()) {
        return playerRef.current.getLevel();
      }
      if (micRef.current?.isActive() && !micRef.current.isMuted()) {
        return micRef.current.getLevel();
      }
      return 0;
    },
    getSource: () => {
      if (playerRef.current?.isPlaying()) return 'assistant';
      if (micRef.current?.isActive() && !micRef.current.isMuted()) return 'user';
      return 'idle';
    },
  });

  const phase: AssistantPhase = deriveAssistantPhase(state);
  const liveCaption = getLatestLiveCaption(state.messages);

  return {
    state,
    phase,
    liveCaption,
    serverHealth,
    micWarning,
    visualizerFeed: visualizerFeedRef.current,
    // Phase 1 actions
    connect,
    disconnect,
    toggleMute,
    interruptAssistant,
    sendTextMessage,
    setVoice,
    setLanguage,
    clearTranscript,
    clearError,
    dismissMicWarning,
    // Phase 2 state & actions
    capabilities,
    emergencyStopped,
    memories,
    activityLogs,
    isScreenSharing,
    screenSurfaceLabel,
    isAnalyzingScreen,
    screenVisionNotice,
    pendingScreenRequest,
    pendingActionProposal,
    isDecidingAction,
    recentActionResult,
    startScreenShare,
    stopScreenShare,
    dismissScreenVisionNotice,
    grantPendingScreenRequest,
    denyPendingScreenRequest,
    inspectCurrentScreen,
    proposeComputerAction,
    decideActionProposal,
    triggerEmergencyStop,
    dismissActionResult,
    saveCapabilitySettings,
    refreshMemories,
    createMemory,
    updateMemory,
    deleteMemory,
    clearAllMemories,
    clearActivityHistory,
  };
}
