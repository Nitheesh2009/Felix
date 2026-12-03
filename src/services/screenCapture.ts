export interface CapturedFrame {
  imageBase64: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  label: string;
}

export type ScreenCaptureErrorCode =
  | 'permissions_policy_blocked'
  | 'permission_denied'
  | 'unsupported_browser'
  | 'insecure_context'
  | 'no_capture_devices'
  | 'stopped_by_user'
  | 'unexpected_error';

export interface ScreenCaptureErrorInfo {
  code: ScreenCaptureErrorCode;
  title: string;
  message: string;
  guidance?: string;
  canRetry: boolean;
}

export class ScreenCaptureError extends Error {
  readonly code: ScreenCaptureErrorCode;
  readonly title: string;
  readonly guidance?: string;
  readonly canRetry: boolean;

  constructor(info: ScreenCaptureErrorInfo) {
    super(info.message);
    this.name = 'ScreenCaptureError';
    this.code = info.code;
    this.title = info.title;
    this.guidance = info.guidance;
    this.canRetry = info.canRetry;
  }

  toInfo(): ScreenCaptureErrorInfo {
    return {
      code: this.code,
      title: this.title,
      message: this.message,
      guidance: this.guidance,
      canRetry: this.canRetry,
    };
  }
}

export interface ScreenCaptureEnvironmentCheck {
  supported: boolean;
  isSecureContext: boolean;
  isEmbeddedIframe: boolean;
  policyAllowsDisplayCapture: boolean | null;
  hasElectronBridge: boolean;
  blockedError?: ScreenCaptureErrorInfo;
}

import type { FelixDesktopBridge } from './desktopBridge';

export interface JarvisDesktopScreenBridge {
  captureScreen?: () => Promise<{
    imageBase64: string;
    mimeType?: 'image/jpeg' | 'image/png';
    width?: number;
    height?: number;
    label?: string;
  }>;
}

declare global {
  interface Window {
    felixDesktop?: FelixDesktopBridge;
    jarvisDesktop?: JarvisDesktopScreenBridge;
  }
}

export interface ScreenCaptureCallbacks {
  onStateChange?: (active: boolean, surfaceLabel: string | null) => void;
  onStoppedByUser?: () => void;
}

interface PolicyDocumentLike {
  permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
  featurePolicy?: { allowsFeature?: (feature: string) => boolean };
}

export function classifyScreenCaptureError(
  err: unknown,
  context?: { isEmbeddedIframe?: boolean; isSecureContext?: boolean }
): ScreenCaptureError {
  if (err instanceof ScreenCaptureError) {
    return err;
  }

  const name = err instanceof Error ? err.name : '';
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const lower = rawMessage.toLowerCase();

  // 1. Permissions Policy / Feature Policy block (e.g., AI Studio preview iframe)
  if (
    lower.includes('permissions policy') ||
    lower.includes('feature policy') ||
    lower.includes('disallowed by permissions policy') ||
    (lower.includes('display-capture') && lower.includes('disallowed'))
  ) {
    return new ScreenCaptureError({
      code: 'permissions_policy_blocked',
      title: 'Screen sharing blocked by preview Permissions Policy',
      message: context?.isEmbeddedIframe
        ? 'This embedded preview iframe blocks browser screen capture (display-capture), which FELIX cannot override from inside the frame.'
        : 'Browser Permissions Policy is blocking screen capture (display-capture) in this window.',
      guidance:
        'Open FELIX directly in Chrome or Edge at http://localhost:3000 (or run the local Windows/Electron desktop app) to use Screen Vision.',
      canRetry: false,
    });
  }

  // 2. Insecure HTTP context
  if (
    context?.isSecureContext === false ||
    name === 'SecurityError' ||
    lower.includes('secure context')
  ) {
    return new ScreenCaptureError({
      code: 'insecure_context',
      title: 'Secure context required for Screen Vision',
      message: 'Browser screen sharing requires HTTPS or http://localhost.',
      guidance:
        'Open FELIX via http://localhost:3000 or an HTTPS URL in Chrome or Edge.',
      canRetry: false,
    });
  }

  // 3. Unsupported browser / missing DisplayMedia API
  if (
    lower.includes('getdisplaymedia') &&
    (lower.includes('not a function') || lower.includes('undefined') || lower.includes('unavailable'))
  ) {
    return new ScreenCaptureError({
      code: 'unsupported_browser',
      title: 'Screen sharing not supported in this browser',
      message: 'This browser does not expose navigator.mediaDevices.getDisplayMedia().',
      guidance:
        'Use a modern desktop Chrome or Microsoft Edge browser on http://localhost:3000, or run FELIX in Electron.',
      canRetry: false,
    });
  }

  // 4. User cancelled or denied screen permission picker
  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'AbortError' ||
    lower.includes('permission denied') ||
    lower.includes('cancelled') ||
    lower.includes('canceled')
  ) {
    return new ScreenCaptureError({
      code: 'permission_denied',
      title: 'Screen sharing permission not granted',
      message: 'You cancelled or denied the screen-sharing prompt. FELIX never captures your screen without explicit permission.',
      guidance: 'Click Share Screen again whenever you are ready to select a window or display.',
      canRetry: true,
    });
  }

  // 5. No capture devices / hardware / OS capture failure
  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'NotReadableError' ||
    name === 'OverconstrainedError'
  ) {
    return new ScreenCaptureError({
      code: 'no_capture_devices',
      title: 'No screen-capture source available',
      message:
        'No capturable display or window was accessible by the browser, or your OS blocked screen recording for this browser.',
      guidance:
        'Verify your display is active and that Chrome/Edge has OS screen-capture permission, then try again.',
      canRetry: true,
    });
  }

  // 6. Unexpected failure
  return new ScreenCaptureError({
    code: 'unexpected_error',
    title: 'Screen capture failed',
    message: rawMessage || 'An unexpected error occurred while starting screen sharing.',
    guidance: 'Try clicking Share Screen again, or test directly on http://localhost:3000 in Chrome or Edge.',
    canRetry: true,
  });
}

export function detectScreenCaptureSupport(): ScreenCaptureEnvironmentCheck {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      isSecureContext: false,
      isEmbeddedIframe: false,
      policyAllowsDisplayCapture: null,
      hasElectronBridge: false,
    };
  }

  const hasElectronBridge =
    typeof window.felixDesktop?.captureScreen === 'function' ||
    typeof window.jarvisDesktop?.captureScreen === 'function';
  let isEmbeddedIframe = false;
  try {
    isEmbeddedIframe = window.self !== window.top;
  } catch {
    isEmbeddedIframe = true;
  }

  const isSecureContext = Boolean(window.isSecureContext);

  if (hasElectronBridge) {
    return {
      supported: true,
      isSecureContext: true,
      isEmbeddedIframe,
      policyAllowsDisplayCapture: true,
      hasElectronBridge: true,
    };
  }

  if (!isSecureContext) {
    const err = classifyScreenCaptureError(new Error('secure context required'), {
      isEmbeddedIframe,
      isSecureContext: false,
    });
    return {
      supported: false,
      isSecureContext: false,
      isEmbeddedIframe,
      policyAllowsDisplayCapture: null,
      hasElectronBridge: false,
      blockedError: err.toInfo(),
    };
  }

  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
    const err = new ScreenCaptureError({
      code: 'unsupported_browser',
      title: 'Screen sharing not supported in this browser',
      message: 'Your current browser does not support desktop screen sharing (getDisplayMedia).',
      guidance: 'Open FELIX at http://localhost:3000 in desktop Chrome or Edge, or run it in Electron.',
      canRetry: false,
    });
    return {
      supported: false,
      isSecureContext,
      isEmbeddedIframe,
      policyAllowsDisplayCapture: null,
      hasElectronBridge: false,
      blockedError: err.toInfo(),
    };
  }

  let policyAllowsDisplayCapture: boolean | null = null;
  try {
    const doc = document as unknown as PolicyDocumentLike;
    if (typeof doc.permissionsPolicy?.allowsFeature === 'function') {
      policyAllowsDisplayCapture = doc.permissionsPolicy.allowsFeature('display-capture');
    } else if (typeof doc.featurePolicy?.allowsFeature === 'function') {
      policyAllowsDisplayCapture = doc.featurePolicy.allowsFeature('display-capture');
    }
  } catch {
    policyAllowsDisplayCapture = null;
  }

  if (policyAllowsDisplayCapture === false) {
    const err = classifyScreenCaptureError(
      new Error("Access to the feature 'display-capture' is disallowed by permissions policy."),
      { isEmbeddedIframe, isSecureContext }
    );
    return {
      supported: false,
      isSecureContext,
      isEmbeddedIframe,
      policyAllowsDisplayCapture: false,
      hasElectronBridge: false,
      blockedError: err.toInfo(),
    };
  }

  return {
    supported: true,
    isSecureContext,
    isEmbeddedIframe,
    policyAllowsDisplayCapture,
    hasElectronBridge: false,
  };
}

/**
 * Explicit-permission, on-demand screen capture manager using browser DisplayMedia API
 * (or future Electron desktopCapturer bridge when packaged as a desktop app).
 * Never captures secretly and never uploads frames continuously — frames are grabbed
 * strictly when requested by the user or an explicit voice command.
 */
export class ScreenCaptureManager {
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private surfaceLabel: string | null = null;
  private electronActive = false;
  private readonly callbacks: ScreenCaptureCallbacks;

  constructor(callbacks: ScreenCaptureCallbacks = {}) {
    this.callbacks = callbacks;
  }

  isActive(): boolean {
    if (this.electronActive) return true;
    if (!this.stream) return false;
    const track = this.stream.getVideoTracks()[0];
    return Boolean(track && track.readyState === 'live');
  }

  getSurfaceLabel(): string | null {
    return this.isActive() ? this.surfaceLabel : null;
  }

  checkEnvironment(): ScreenCaptureEnvironmentCheck {
    return detectScreenCaptureSupport();
  }

  async requestPermission(): Promise<{ active: boolean; label: string }> {
    if (this.isActive()) {
      return { active: true, label: this.surfaceLabel ?? 'Shared screen' };
    }

    const envCheck = detectScreenCaptureSupport();
    if (!envCheck.supported && envCheck.blockedError) {
      throw new ScreenCaptureError(envCheck.blockedError);
    }

    // Future Electron desktop bridge path (on-demand desktopCapturer)
    if (envCheck.hasElectronBridge) {
      this.electronActive = true;
      this.surfaceLabel = 'Desktop Screen (Electron)';
      this.callbacks.onStateChange?.(true, this.surfaceLabel);
      return { active: true, label: this.surfaceLabel };
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 2, max: 5 },
        },
        audio: false,
      });
    } catch (err) {
      throw classifyScreenCaptureError(err, {
        isEmbeddedIframe: envCheck.isEmbeddedIframe,
        isSecureContext: envCheck.isSecureContext,
      });
    }

    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) {
      stream.getTracks().forEach((t) => t.stop());
      throw new ScreenCaptureError({
        code: 'no_capture_devices',
        title: 'No screen video track returned',
        message: 'No video track was selected during screen sharing.',
        guidance: 'Click Share Screen again and choose a screen, window, or browser tab.',
        canRetry: true,
      });
    }

    const label = videoTrack.label || 'Shared window / screen';
    this.stream = stream;
    this.surfaceLabel = label;

    videoTrack.onended = () => {
      this.stop(true);
    };

    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    this.video = video;

    this.callbacks.onStateChange?.(true, label);
    return { active: true, label };
  }

  /**
   * Captures a single on-demand JPEG frame (scaled to max 1600px width for crisp text legibility).
   */
  async captureSingleFrame(): Promise<CapturedFrame> {
    const desktopBridge =
      typeof window !== 'undefined' ? window.felixDesktop ?? window.jarvisDesktop : undefined;
    if (this.electronActive && typeof desktopBridge?.captureScreen === 'function') {
      const captured = await desktopBridge.captureScreen();
      return {
        imageBase64: captured.imageBase64,
        mimeType: 'image/jpeg',
        width: captured.width ?? 1280,
        height: captured.height ?? 720,
        label: captured.label ?? 'Desktop Screen (Electron)',
      };
    }

    if (!this.isActive() || !this.video) {
      throw new ScreenCaptureError({
        code: 'stopped_by_user',
        title: 'Screen sharing is not active',
        message: 'Screen sharing was stopped. Click Share Screen when you want FELIX to look at your screen again.',
        canRetry: true,
      });
    }

    const video = this.video;
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      await new Promise<void>((resolve) => {
        const onReady = () => {
          video.removeEventListener('loadeddata', onReady);
          resolve();
        };
        video.addEventListener('loadeddata', onReady, { once: true });
        setTimeout(resolve, 600);
      });
    }

    const srcW = video.videoWidth || 1280;
    const srcH = video.videoHeight || 720;
    const maxW = 1600;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new ScreenCaptureError({
        code: 'unexpected_error',
        title: 'Canvas unavailable',
        message: 'Could not initialize a 2D canvas to grab the on-demand frame.',
        canRetry: true,
      });
    }

    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);

    return {
      imageBase64: base64,
      mimeType: 'image/jpeg',
      width,
      height,
      label: this.surfaceLabel ?? 'Shared screen',
    };
  }

  stop(endedExternally = false): void {
    const wasActive = this.stream !== null || this.electronActive;
    this.electronActive = false;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
      this.video = null;
    }
    this.surfaceLabel = null;
    if (wasActive) {
      this.callbacks.onStateChange?.(false, null);
      if (endedExternally) {
        this.callbacks.onStoppedByUser?.();
      }
    }
  }
}
