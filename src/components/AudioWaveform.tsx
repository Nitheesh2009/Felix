import { useEffect, useRef } from 'react';
import { VisualizerFeed } from '../hooks/useJarvisSession';
import { OrbVisualState } from './JarvisOrbVisualizer';

interface AudioWaveformProps {
  visualState: OrbVisualState;
  visualizerFeed: VisualizerFeed;
}

const BAR_COUNT = 32;

/**
 * Minimal, real audio-reactive frequency bar strip synchronized to microphone input
 * and FELIX spoken output via VisualizerFeed. Uses calm flat baseline when no live audio
 * stream is active rather than fake random jitter.
 */
export function AudioWaveform({ visualState, visualizerFeed }: AudioWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<OrbVisualState>(visualState);
  const feedRef = useRef<VisualizerFeed>(visualizerFeed);

  stateRef.current = visualState;
  feedRef.current = visualizerFeed;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const smoothed = new Float32Array(BAR_COUNT);
    let rafId = 0;
    const startTime = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = (now: number) => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      if (w === 0 || h === 0) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      const t = (now - startTime) / 1000;
      const currentState = stateRef.current;
      const liveBars = feedRef.current.getSpectrumBars(BAR_COUNT);
      const hasLiveAudio = currentState === 'listening' || currentState === 'speaking';

      ctx.clearRect(0, 0, w, h);

      const gap = 3.5;
      const barW = Math.max(2, (w - gap * (BAR_COUNT - 1)) / BAR_COUNT);
      const midY = h / 2;

      for (let i = 0; i < BAR_COUNT; i++) {
        // Mirror around center so frequency distribution stays balanced and calm
        const distFromCenter = Math.abs(i - (BAR_COUNT - 1) / 2) / ((BAR_COUNT - 1) / 2);
        const envelope = 1 - distFromCenter * 0.55;
        const mirroredIdx = Math.min(
          BAR_COUNT - 1,
          Math.round(distFromCenter * (BAR_COUNT - 1))
        );

        let target = 0.06;
        if (hasLiveAudio) {
          const liveAmp = liveBars[mirroredIdx] ?? 0;
          target = Math.max(0.08, liveAmp * 0.95 * envelope);
        } else if (currentState === 'processing' && !prefersReducedMotion) {
          target = (0.14 + 0.22 * Math.max(0, Math.sin(t * 4.2 - i * 0.32))) * envelope;
        } else if (currentState === 'idle') {
          target = 0.06 * envelope;
        } else {
          target = 0.05 * envelope;
        }

        const rate = target > smoothed[i] ? 0.36 : 0.16;
        smoothed[i] += (target - smoothed[i]) * rate;

        const barH = Math.max(2.5, smoothed[i] * (h - 4));
        const x = i * (barW + gap);
        const y = midY - barH / 2;

        if (currentState === 'error') {
          ctx.fillStyle = 'rgba(251, 113, 133, 0.58)';
        } else if (currentState === 'muted') {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.32)';
        } else if (currentState === 'processing') {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(129, 140, 248, 0.72)' : 'rgba(56, 189, 248, 0.68)';
        } else if (currentState === 'speaking') {
          ctx.fillStyle = `rgba(103, 232, 249, ${0.38 + smoothed[i] * 0.6})`;
        } else if (currentState === 'listening') {
          ctx.fillStyle = `rgba(56, 189, 248, ${0.32 + smoothed[i] * 0.62})`;
        } else {
          ctx.fillStyle = 'rgba(96, 165, 250, 0.24)';
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, barW / 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <div
      data-testid="felix-audio-waveform"
      data-state={visualState}
      aria-hidden="true"
      className="w-48 sm:w-56 h-7 flex items-center justify-center"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}
