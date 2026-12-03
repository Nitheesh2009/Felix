import {
  ClientLiveMessage,
  HealthStatusResponse,
  ServerLiveMessage,
  SessionConfigPayload,
} from '../../shared/protocol';

export interface JarvisLiveClientCallbacks {
  onMessage: (message: ServerLiveMessage) => void;
  onSocketOpen?: () => void;
  onSocketClose?: (wasUnexpected: boolean, reason: string) => void;
  onReconnecting?: (attempt: number) => void;
}

const MAX_RECONNECT_ATTEMPTS = 3;

export function buildLiveWebSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/api/live`;
}

export async function fetchServerHealth(): Promise<HealthStatusResponse> {
  const res = await fetch('/api/health', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return (await res.json()) as HealthStatusResponse;
}

export class JarvisLiveClient {
  private ws: WebSocket | null = null;
  private keepaliveTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private manualClose = false;
  private reconnectAttempts = 0;
  private lastConfig: SessionConfigPayload | null = null;
  private readonly callbacks: JarvisLiveClientCallbacks;

  constructor(callbacks: JarvisLiveClientCallbacks) {
    this.callbacks = callbacks;
  }

  connect(config: SessionConfigPayload): void {
    this.manualClose = false;
    this.lastConfig = config;
    this.reconnectAttempts = 0;
    this.clearTimers();
    this.openSocket(config);
  }

  private openSocket(config: SessionConfigPayload): void {
    this.cleanupSocketOnly();

    const ws = new WebSocket(buildLiveWebSocketUrl());
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectAttempts = 0;
      this.callbacks.onSocketOpen?.();
      this.send({ type: 'start', config });
      this.startKeepalive();
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(String(event.data)) as ServerLiveMessage;
        this.callbacks.onMessage(msg);
      } catch {
        // Ignore malformed server frames
      }
    };

    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      this.clearKeepalive();
      this.ws = null;

      if (this.manualClose) {
        this.callbacks.onSocketClose?.(false, 'Disconnected');
        return;
      }

      if (this.lastConfig && this.reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
        this.reconnectAttempts += 1;
        this.callbacks.onReconnecting?.(this.reconnectAttempts);
        const delayMs = Math.min(4000, 650 * Math.pow(2, this.reconnectAttempts - 1));
        this.reconnectTimer = window.setTimeout(() => {
          if (!this.manualClose && this.lastConfig) {
            this.openSocket(this.lastConfig);
          }
        }, delayMs);
        return;
      }

      this.callbacks.onSocketClose?.(true, event.reason || 'Connection closed unexpectedly');
    };

    ws.onerror = () => {
      // Close event handles reconnect / error notification cleanly
    };
  }

  sendAudio(base64Pcm16k: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'audio', data: base64Pcm16k } satisfies ClientLiveMessage));
    }
  }

  sendText(text: string): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type: 'text', text } satisfies ClientLiveMessage));
    return true;
  }

  sendScreenFrameResponse(payload: {
    requestId: string;
    imageBase64?: string;
    mimeType?: string;
    error?: string;
  }): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(
      JSON.stringify({
        type: 'screen_frame_response',
        ...payload,
      } satisfies ClientLiveMessage)
    );
    return true;
  }

  sendActionDecision(actionId: string, approved: boolean): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(
      JSON.stringify({
        type: 'action_decision',
        actionId,
        approved,
      } satisfies ClientLiveMessage)
    );
    return true;
  }

  sendEmergencyStop(): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type: 'emergency_stop' } satisfies ClientLiveMessage));
    return true;
  }

  private send(payload: ClientLiveMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  disconnect(): void {
    this.manualClose = true;
    this.lastConfig = null;
    this.clearTimers();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.send({ type: 'stop' });
      } catch {
        // ignore
      }
    }
    this.cleanupSocketOnly();
  }

  isOpen(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  private startKeepalive(): void {
    this.clearKeepalive();
    this.keepaliveTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.send({ type: 'ping' });
      }
    }, 25000);
  }

  private clearKeepalive(): void {
    if (this.keepaliveTimer !== null) {
      window.clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearKeepalive();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private cleanupSocketOnly(): void {
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
