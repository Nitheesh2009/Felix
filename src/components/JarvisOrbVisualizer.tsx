import { useEffect, useRef } from 'react';
import { VisualizerFeed } from '../hooks/useJarvisSession';
import { AssistantPhase } from '../state/jarvisReducer';

export type OrbVisualState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'background_working'
  | 'disconnected'
  | 'muted'
  | 'error';

export type AmbientGlowIntensity = 'subtle' | 'balanced' | 'vivid';

interface JarvisOrbVisualizerProps {
  phase: AssistantPhase;
  isProcessing?: boolean;
  ambientGlow?: AmbientGlowIntensity;
  visualizerFeed: VisualizerFeed;
  onOrbClick: () => void;
}

interface OrbPalette {
  haloInner: string;
  haloMid: string;
  sphereTop: string;
  sphereMid: string;
  sphereEdge: string;
  rimBright: string;
  rimOuter: string;
  ribbonPrimary: string;
  ribbonHighlight: string;
  ribbonViolet: string;
  reflectionIndigo: string;
  reflectionViolet: string;
  alphaScale: number;
  speedMultiplier: number;
}

export function deriveOrbVisualState(
  phase: AssistantPhase,
  isProcessing = false
): OrbVisualState {
  if (phase === 'error') return 'error';
  if (phase === 'connecting' || isProcessing) return 'processing';
  if (phase === 'speaking') return 'speaking';
  if (phase === 'listening') return 'listening';
  if (phase === 'muted') return 'muted';
  return 'idle';
}

function getPaletteForVisualState(state: OrbVisualState): OrbPalette {
  switch (state) {
    case 'speaking':
      return {
        haloInner: 'rgba(56, 189, 248, 0.34)',
        haloMid: 'rgba(59, 130, 246, 0.14)',
        sphereTop: 'rgba(28, 72, 168, 0.56)',
        sphereMid: 'rgba(10, 24, 66, 0.84)',
        sphereEdge: 'rgba(4, 10, 28, 0.96)',
        rimBright: '#67E8F9',
        rimOuter: '#3B82F6',
        ribbonPrimary: '#38BDF8',
        ribbonHighlight: '#E0F7FF',
        ribbonViolet: '#818CF8',
        reflectionIndigo: 'rgba(99, 102, 241, 0.34)',
        reflectionViolet: 'rgba(167, 139, 250, 0.24)',
        alphaScale: 1,
        speedMultiplier: 1.55,
      };
    case 'listening':
      return {
        haloInner: 'rgba(34, 211, 238, 0.28)',
        haloMid: 'rgba(37, 99, 235, 0.12)',
        sphereTop: 'rgba(22, 66, 152, 0.52)',
        sphereMid: 'rgba(9, 22, 58, 0.84)',
        sphereEdge: 'rgba(4, 9, 24, 0.96)',
        rimBright: '#38BDF8',
        rimOuter: '#2563EB',
        ribbonPrimary: '#22D3EE',
        ribbonHighlight: '#CFFAFE',
        ribbonViolet: '#818CF8',
        reflectionIndigo: 'rgba(99, 102, 241, 0.28)',
        reflectionViolet: 'rgba(139, 92, 246, 0.2)',
        alphaScale: 0.96,
        speedMultiplier: 1.15,
      };
    case 'processing':
      return {
        haloInner: 'rgba(99, 102, 241, 0.30)',
        haloMid: 'rgba(56, 189, 248, 0.14)',
        sphereTop: 'rgba(42, 68, 174, 0.55)',
        sphereMid: 'rgba(14, 22, 66, 0.86)',
        sphereEdge: 'rgba(5, 9, 26, 0.96)',
        rimBright: '#7DD3FC',
        rimOuter: '#6366F1',
        ribbonPrimary: '#60A5FA',
        ribbonHighlight: '#E0F2FE',
        ribbonViolet: '#A78BFA',
        reflectionIndigo: 'rgba(129, 140, 248, 0.38)',
        reflectionViolet: 'rgba(167, 139, 250, 0.30)',
        alphaScale: 0.98,
        speedMultiplier: 2.35,
      };
    case 'muted':
      return {
        haloInner: 'rgba(96, 165, 250, 0.14)',
        haloMid: 'rgba(30, 58, 138, 0.06)',
        sphereTop: 'rgba(20, 36, 82, 0.48)',
        sphereMid: 'rgba(9, 16, 40, 0.86)',
        sphereEdge: 'rgba(4, 8, 20, 0.97)',
        rimBright: '#7DD3FC',
        rimOuter: '#475569',
        ribbonPrimary: '#60A5FA',
        ribbonHighlight: '#BAE6FD',
        ribbonViolet: '#818CF8',
        reflectionIndigo: 'rgba(99, 102, 241, 0.18)',
        reflectionViolet: 'rgba(129, 140, 248, 0.12)',
        alphaScale: 0.58,
        speedMultiplier: 0.55,
      };
    case 'background_working':
      return {
        haloInner: 'rgba(56, 189, 248, 0.24)',
        haloMid: 'rgba(99, 102, 241, 0.14)',
        sphereTop: 'rgba(26, 62, 156, 0.52)',
        sphereMid: 'rgba(10, 22, 62, 0.85)',
        sphereEdge: 'rgba(4, 9, 25, 0.96)',
        rimBright: '#67E8F9',
        rimOuter: '#4F46E5',
        ribbonPrimary: '#38BDF8',
        ribbonHighlight: '#E0F7FF',
        ribbonViolet: '#818CF8',
        reflectionIndigo: 'rgba(99, 102, 241, 0.32)',
        reflectionViolet: 'rgba(139, 92, 246, 0.22)',
        alphaScale: 0.92,
        speedMultiplier: 1.45,
      };
    case 'disconnected':
      return {
        haloInner: 'rgba(71, 85, 105, 0.12)',
        haloMid: 'rgba(30, 58, 138, 0.05)',
        sphereTop: 'rgba(18, 32, 68, 0.44)',
        sphereMid: 'rgba(8, 14, 34, 0.86)',
        sphereEdge: 'rgba(4, 7, 18, 0.97)',
        rimBright: '#64748B',
        rimOuter: '#334155',
        ribbonPrimary: '#475569',
        ribbonHighlight: '#94A3B8',
        ribbonViolet: '#6366F1',
        reflectionIndigo: 'rgba(71, 85, 105, 0.14)',
        reflectionViolet: 'rgba(99, 102, 241, 0.10)',
        alphaScale: 0.48,
        speedMultiplier: 0.32,
      };
    case 'error':
      return {
        haloInner: 'rgba(244, 63, 94, 0.22)',
        haloMid: 'rgba(251, 146, 60, 0.08)',
        sphereTop: 'rgba(72, 26, 54, 0.52)',
        sphereMid: 'rgba(24, 14, 34, 0.88)',
        sphereEdge: 'rgba(10, 7, 18, 0.97)',
        rimBright: '#FDA4AF',
        rimOuter: '#F43F5E',
        ribbonPrimary: '#FB7185',
        ribbonHighlight: '#FFE4E6',
        ribbonViolet: '#F59E0B',
        reflectionIndigo: 'rgba(244, 63, 94, 0.24)',
        reflectionViolet: 'rgba(251, 146, 60, 0.18)',
        alphaScale: 0.84,
        speedMultiplier: 0.6,
      };
    case 'idle':
    default:
      return {
        haloInner: 'rgba(37, 99, 235, 0.22)',
        haloMid: 'rgba(56, 189, 248, 0.08)',
        sphereTop: 'rgba(20, 52, 132, 0.48)',
        sphereMid: 'rgba(8, 18, 52, 0.86)',
        sphereEdge: 'rgba(4, 8, 22, 0.97)',
        rimBright: '#38BDF8',
        rimOuter: '#1D4ED8',
        ribbonPrimary: '#38BDF8',
        ribbonHighlight: '#BAE6FD',
        ribbonViolet: '#818CF8',
        reflectionIndigo: 'rgba(99, 102, 241, 0.22)',
        reflectionViolet: 'rgba(139, 92, 246, 0.16)',
        alphaScale: 0.78,
        speedMultiplier: 0.72,
      };
  }
}

function getOrbAriaLabel(visualState: OrbVisualState): string {
  switch (visualState) {
    case 'idle':
    case 'disconnected':
      return 'Start FELIX voice session';
    case 'processing':
      return 'FELIX is connecting or thinking';
    case 'background_working':
      return 'FELIX is working in the background';
    case 'listening':
      return 'FELIX is listening — click to mute microphone';
    case 'speaking':
      return 'FELIX is speaking — click to interrupt';
    case 'muted':
      return 'Microphone is muted — click to unmute';
    case 'error':
      return 'Retry FELIX voice connection';
  }
}

interface RibbonPoint {
  x: number;
  y: number;
  z: number;
}

/**
 * Generates 3D-projected points along an inclined flowing energy ribbon wrapping around a sphere.
 */
function sampleSphericalRibbon(
  cx: number,
  cy: number,
  radius: number,
  phaseAngle: number,
  tiltX: number,
  tiltZ: number,
  waveAmp: number,
  waveFreq: number,
  steps = 96
): RibbonPoint[] {
  const pts: RibbonPoint[] = [];
  const cosX = Math.cos(tiltX);
  const sinX = Math.sin(tiltX);
  const cosZ = Math.cos(tiltZ);
  const sinZ = Math.sin(tiltZ);

  for (let i = 0; i <= steps; i++) {
    const u = (i / steps) * Math.PI * 2;
    const lat = Math.sin(u * waveFreq + phaseAngle) * waveAmp;
    const r = radius * (1.035 + 0.03 * Math.cos(u * 2 - phaseAngle));

    const sx = Math.cos(u) * Math.cos(lat) * r;
    const sy = Math.sin(lat) * r;
    const sz = Math.sin(u) * Math.cos(lat) * r;

    // Rotate around X
    const y1 = sy * cosX - sz * sinX;
    const z1 = sy * sinX + sz * cosX;

    // Rotate around Z
    const x2 = sx * cosZ - y1 * sinZ;
    const y2 = sx * sinZ + y1 * cosZ;

    pts.push({ x: cx + x2, y: cy + y2, z: z1 });
  }
  return pts;
}

function drawRibbonHalf(
  ctx: CanvasRenderingContext2D,
  points: RibbonPoint[],
  frontPass: boolean,
  colorMain: string,
  colorHighlight: string,
  baseWidth: number,
  alpha: number
) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft outer luminous stroke + crisp inner filament
  const passes = frontPass
    ? [
        { width: baseWidth * 3.1, color: colorMain, alpha: alpha * 0.24 },
        { width: baseWidth * 1.45, color: colorMain, alpha: alpha * 0.72 },
        { width: Math.max(1, baseWidth * 0.52), color: colorHighlight, alpha: alpha * 0.92 },
      ]
    : [
        { width: baseWidth * 2.2, color: colorMain, alpha: alpha * 0.14 },
        { width: baseWidth * 1.0, color: colorMain, alpha: alpha * 0.34 },
      ];

  for (const pass of passes) {
    ctx.strokeStyle = pass.color;
    ctx.lineWidth = pass.width;
    ctx.globalAlpha = pass.alpha;

    let drawing = false;
    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const inHalf = frontPass ? p.z >= -4 : p.z <= 4;
      if (inHalf) {
        if (!drawing) {
          ctx.moveTo(p.x, p.y);
          drawing = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
      } else if (drawing) {
        ctx.stroke();
        ctx.beginPath();
        drawing = false;
      }
    }
    if (drawing) {
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function JarvisOrbVisualizer({
  phase,
  isProcessing = false,
  ambientGlow = 'balanced',
  visualizerFeed,
  onOrbClick,
}: JarvisOrbVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visualState = deriveOrbVisualState(phase, isProcessing);
  const stateRef = useRef<OrbVisualState>(visualState);
  const glowRef = useRef<AmbientGlowIntensity>(ambientGlow);
  const feedRef = useRef<VisualizerFeed>(visualizerFeed);

  stateRef.current = visualState;
  glowRef.current = ambientGlow;
  feedRef.current = visualizerFeed;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let smoothedEnergy = 0;
    let ribbonPhase = 0;
    let lastNow = performance.now();
    let rafId = 0;
    let canvasWidth = 0;
    let canvasHeight = 0;

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      canvasWidth = rect.width;
      canvasHeight = rect.height;
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();
    const resizeObserver = new ResizeObserver(resizeCanvas);
    resizeObserver.observe(canvas);

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      const width = canvasWidth;
      const height = canvasHeight;
      if (width === 0 || height === 0) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      const currentVisual = stateRef.current;
      const palette = getPaletteForVisualState(currentVisual);
      const glowStrength =
        glowRef.current === 'vivid' ? 1.25 : glowRef.current === 'subtle' ? 0.68 : 1.0;

      // Read real microphone / assistant audio energy
      const rawEnergy = feedRef.current.getEnergyLevel();
      const targetEnergy =
        currentVisual === 'listening' || currentVisual === 'speaking' ? rawEnergy : 0;
      smoothedEnergy += (targetEnergy - smoothedEnergy) * (targetEnergy > smoothedEnergy ? 0.24 : 0.12);

      if (!prefersReducedMotion) {
        const energyBoost = 1 + smoothedEnergy * 1.45;
        ribbonPhase += dt * 0.78 * palette.speedMultiplier * energyBoost;
      }

      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const minDim = Math.min(width, height);
      const breathe = prefersReducedMotion ? 0 : Math.sin(ribbonPhase * 1.1) * 1.8;
      const pulseScale = 1 + smoothedEnergy * (currentVisual === 'speaking' ? 0.085 : 0.055);
      const orbR = minDim * 0.305 * pulseScale + breathe;

      // 1. Soft atmospheric outer glow
      const haloR = orbR * (1.72 + smoothedEnergy * 0.22);
      const haloGrad = ctx.createRadialGradient(cx, cy, orbR * 0.45, cx, cy, haloR);
      haloGrad.addColorStop(0, palette.haloInner);
      haloGrad.addColorStop(0.52, palette.haloMid);
      haloGrad.addColorStop(1, 'rgba(4, 7, 18, 0)');
      ctx.save();
      ctx.globalAlpha = Math.min(1, palette.alphaScale * glowStrength);
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Pre-compute primary electric-blue/cyan flowing ribbon + secondary delicate violet ribbon
      const primaryRibbon = sampleSphericalRibbon(
        cx,
        cy,
        orbR * 1.03,
        ribbonPhase,
        0.58 + Math.sin(ribbonPhase * 0.4) * 0.09,
        -0.42 + Math.cos(ribbonPhase * 0.32) * 0.08,
        0.34 + smoothedEnergy * 0.22,
        2
      );

      const secondaryRibbon = sampleSphericalRibbon(
        cx,
        cy,
        orbR * 1.07,
        -ribbonPhase * 0.72 + 1.4,
        -0.78 + Math.cos(ribbonPhase * 0.36) * 0.08,
        0.52 + Math.sin(ribbonPhase * 0.28) * 0.07,
        0.26 + smoothedEnergy * 0.16,
        1
      );

      // 2. Back hemisphere of flowing ribbons (passes behind the glass sphere)
      drawRibbonHalf(
        ctx,
        secondaryRibbon,
        false,
        palette.ribbonViolet,
        palette.ribbonHighlight,
        2.0 + smoothedEnergy * 1.1,
        0.72 * palette.alphaScale
      );
      drawRibbonHalf(
        ctx,
        primaryRibbon,
        false,
        palette.ribbonPrimary,
        palette.ribbonHighlight,
        3.0 + smoothedEnergy * 1.8,
        0.88 * palette.alphaScale
      );

      // 3. Transparent glass-like sphere with deep midnight-blue interior
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.clip();

      // Deep midnight-blue glass body gradient
      const bodyGrad = ctx.createRadialGradient(
        cx - orbR * 0.26,
        cy - orbR * 0.28,
        orbR * 0.06,
        cx,
        cy,
        orbR * 1.05
      );
      bodyGrad.addColorStop(0, palette.sphereTop);
      bodyGrad.addColorStop(0.48, palette.sphereMid);
      bodyGrad.addColorStop(1, palette.sphereEdge);
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(cx - orbR - 2, cy - orbR - 2, orbR * 2 + 4, orbR * 2 + 4);

      // Subtle internal violet & indigo refractive clouds
      const indigoX = cx + Math.cos(ribbonPhase * 0.65) * orbR * 0.34;
      const indigoY = cy + Math.sin(ribbonPhase * 0.55) * orbR * 0.32;
      const indigoGlow = ctx.createRadialGradient(indigoX, indigoY, 0, indigoX, indigoY, orbR * 0.85);
      indigoGlow.addColorStop(0, palette.reflectionIndigo);
      indigoGlow.addColorStop(1, 'rgba(4, 7, 18, 0)');
      ctx.fillStyle = indigoGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.fill();

      const violetX = cx - Math.cos(ribbonPhase * 0.5 + 1.1) * orbR * 0.38;
      const violetY = cy + Math.sin(ribbonPhase * 0.62 + 0.7) * orbR * 0.36;
      const violetGlow = ctx.createRadialGradient(violetX, violetY, 0, violetX, violetY, orbR * 0.78);
      violetGlow.addColorStop(0, palette.reflectionViolet);
      violetGlow.addColorStop(1, 'rgba(4, 7, 18, 0)');
      ctx.fillStyle = violetGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.fill();

      // Internal flowing energy veil visible through the glass
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ribbonPhase * 0.28);
      ctx.beginPath();
      const waveY = Math.sin(ribbonPhase * 1.3) * orbR * 0.12;
      ctx.moveTo(-orbR * 1.1, waveY + orbR * 0.18);
      ctx.bezierCurveTo(
        -orbR * 0.38,
        -orbR * (0.42 + smoothedEnergy * 0.16),
        orbR * 0.36,
        orbR * (0.48 + smoothedEnergy * 0.16),
        orbR * 1.1,
        -waveY - orbR * 0.14
      );
      const veilGrad = ctx.createLinearGradient(-orbR, 0, orbR, 0);
      veilGrad.addColorStop(0, 'rgba(56, 189, 248, 0.04)');
      veilGrad.addColorStop(0.35, palette.ribbonPrimary);
      veilGrad.addColorStop(0.7, palette.ribbonViolet);
      veilGrad.addColorStop(1, 'rgba(56, 189, 248, 0.04)');
      ctx.strokeStyle = veilGrad;
      ctx.lineWidth = orbR * (0.14 + smoothedEnergy * 0.08);
      ctx.globalAlpha = 0.22 * palette.alphaScale;
      ctx.stroke();

      ctx.strokeStyle = palette.ribbonHighlight;
      ctx.lineWidth = Math.max(1.2, orbR * 0.025);
      ctx.globalAlpha = 0.42 * palette.alphaScale;
      ctx.stroke();
      ctx.restore();

      // Glass inner Fresnel rim sheen
      const fresnelGrad = ctx.createRadialGradient(cx, cy, orbR * 0.64, cx, cy, orbR);
      fresnelGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      fresnelGrad.addColorStop(0.82, 'rgba(56, 189, 248, 0.12)');
      fresnelGrad.addColorStop(1, 'rgba(186, 230, 253, 0.42)');
      ctx.fillStyle = fresnelGrad;
      ctx.globalAlpha = palette.alphaScale;
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.fill();

      // Subtle upper-left glass specular crescent
      const specGrad = ctx.createRadialGradient(
        cx - orbR * 0.34,
        cy - orbR * 0.38,
        orbR * 0.02,
        cx - orbR * 0.3,
        cy - orbR * 0.34,
        orbR * 0.56
      );
      specGrad.addColorStop(0, 'rgba(240, 249, 255, 0.42)');
      specGrad.addColorStop(0.45, 'rgba(186, 230, 253, 0.11)');
      specGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = specGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.fill();

      // Inner luminous soft core pulse
      const corePulseR = orbR * (0.34 + smoothedEnergy * 0.24);
      const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, corePulseR);
      coreGrad.addColorStop(0, 'rgba(224, 242, 254, 0.36)');
      coreGrad.addColorStop(0.5, palette.haloInner);
      coreGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = coreGrad;
      ctx.globalAlpha = (0.55 + smoothedEnergy * 0.45) * palette.alphaScale;
      ctx.beginPath();
      ctx.arc(cx, cy, corePulseR, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // 4. Crisp luminous electric-blue & cyan spherical rim outline
      ctx.save();
      const rimGrad = ctx.createLinearGradient(
        cx - orbR,
        cy - orbR,
        cx + orbR,
        cy + orbR
      );
      rimGrad.addColorStop(0, palette.rimBright);
      rimGrad.addColorStop(0.45, palette.rimOuter);
      rimGrad.addColorStop(0.75, palette.ribbonViolet);
      rimGrad.addColorStop(1, palette.rimBright);

      // Soft outer edge bloom
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 4.5 + smoothedEnergy * 2.5;
      ctx.globalAlpha = 0.24 * palette.alphaScale * glowStrength;
      ctx.stroke();

      // Razor-clean luminous sphere outline
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 1.65;
      ctx.globalAlpha = 0.92 * palette.alphaScale;
      ctx.stroke();
      ctx.restore();

      // 5. Front hemisphere of flowing curved energy ribbons wrapping in front of the sphere
      drawRibbonHalf(
        ctx,
        secondaryRibbon,
        true,
        palette.ribbonViolet,
        palette.ribbonHighlight,
        1.7 + smoothedEnergy * 1.1,
        0.65 * palette.alphaScale
      );
      drawRibbonHalf(
        ctx,
        primaryRibbon,
        true,
        palette.ribbonPrimary,
        palette.ribbonHighlight,
        2.8 + smoothedEnergy * 1.9,
        0.95 * palette.alphaScale
      );

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
    };
  }, []);

  return (
    <button
      type="button"
      onClick={onOrbClick}
      aria-label={getOrbAriaLabel(visualState)}
      data-testid="felix-orb"
      data-phase={phase}
      data-orb-state={visualState}
      className="group relative shrink-0 w-[min(240px,33vh)] h-[min(240px,33vh)] sm:w-[min(300px,37vh)] sm:h-[min(300px,37vh)] lg:w-[min(340px,40vh)] lg:h-[min(340px,40vh)] rounded-full flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 focus-visible:ring-offset-4 focus-visible:ring-offset-[#040712] transition-transform duration-200 hover:scale-[1.018] active:scale-[0.985]"
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block pointer-events-none"
        aria-hidden="true"
      />
    </button>
  );
}

export const FelixOrbVisualizer = JarvisOrbVisualizer;

export interface FelixMiniOrbCanvasProps {
  visualState: OrbVisualState;
  audioLevel?: number;
  ambientGlow?: AmbientGlowIntensity;
  sizePx?: number;
  className?: string;
}

/**
 * Compact 65-90px desktop Mini Orb renderer sharing the exact FELIX glass-sphere,
 * flowing ribbon, and violet/indigo refractive palette as the main FELIX orb.
 * Throttles frame rate cleanly when idle/disconnected to minimize desktop CPU usage.
 */
export function FelixMiniOrbCanvas({
  visualState,
  audioLevel = 0,
  ambientGlow = 'balanced',
  sizePx = 104,
  className = '',
}: FelixMiniOrbCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<OrbVisualState>(visualState);
  const energyRef = useRef<number>(audioLevel);
  const glowRef = useRef<AmbientGlowIntensity>(ambientGlow);

  stateRef.current = visualState;
  energyRef.current = audioLevel;
  glowRef.current = ambientGlow;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(sizePx * dpr);
    canvas.height = Math.round(sizePx * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let smoothedEnergy = 0;
    let ribbonPhase = 0;
    let lastDrawNow = performance.now();
    let rafId = 0;

    const draw = (now: number) => {
      const currentVisual = stateRef.current;
      const isLowPowerState =
        currentVisual === 'idle' || currentVisual === 'disconnected' || currentVisual === 'muted';
      const minFrameIntervalMs = isLowPowerState ? 33 : 16; // ~30fps idle, ~60fps active

      if (now - lastDrawNow < minFrameIntervalMs) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      const dt = Math.min(0.06, Math.max(0.001, (now - lastDrawNow) / 1000));
      lastDrawNow = now;

      const palette = getPaletteForVisualState(currentVisual);
      const glowStrength =
        glowRef.current === 'vivid' ? 1.22 : glowRef.current === 'subtle' ? 0.72 : 1.0;

      const rawEnergy = Math.max(0, Math.min(1, energyRef.current));
      const targetEnergy =
        currentVisual === 'listening' || currentVisual === 'speaking' ? rawEnergy : 0;
      smoothedEnergy += (targetEnergy - smoothedEnergy) * (targetEnergy > smoothedEnergy ? 0.28 : 0.14);

      if (!prefersReducedMotion) {
        const energyBoost = 1 + smoothedEnergy * 1.4;
        ribbonPhase += dt * 0.85 * palette.speedMultiplier * energyBoost;
      }

      ctx.clearRect(0, 0, sizePx, sizePx);

      const cx = sizePx / 2;
      const cy = sizePx / 2;
      const breathe = prefersReducedMotion ? 0 : Math.sin(ribbonPhase * 1.15) * 0.85;
      const pulseScale = 1 + smoothedEnergy * (currentVisual === 'speaking' ? 0.085 : 0.05);
      // 78px visible orb diameter inside a 104-112px transparent window leaves crisp glow room
      const orbR = Math.min(sizePx * 0.355 * pulseScale + breathe, sizePx * 0.42);

      // 1. Soft atmospheric outer glow (transparent edge — zero rectangular artifact)
      const haloR = Math.min(sizePx * 0.495, orbR * (1.36 + smoothedEnergy * 0.12));
      const haloGrad = ctx.createRadialGradient(cx, cy, orbR * 0.52, cx, cy, haloR);
      haloGrad.addColorStop(0, palette.haloInner);
      haloGrad.addColorStop(0.55, palette.haloMid);
      haloGrad.addColorStop(1, 'rgba(4, 7, 18, 0)');
      ctx.save();
      ctx.globalAlpha = Math.min(1, palette.alphaScale * glowStrength);
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const primaryRibbon = sampleSphericalRibbon(
        cx,
        cy,
        orbR * 1.03,
        ribbonPhase,
        0.58 + Math.sin(ribbonPhase * 0.4) * 0.09,
        -0.42 + Math.cos(ribbonPhase * 0.32) * 0.08,
        0.34 + smoothedEnergy * 0.2,
        2,
        56
      );

      const secondaryRibbon = sampleSphericalRibbon(
        cx,
        cy,
        orbR * 1.07,
        -ribbonPhase * (currentVisual === 'background_working' ? 1.15 : 0.72) + 1.4,
        -0.78 + Math.cos(ribbonPhase * 0.36) * 0.08,
        0.52 + Math.sin(ribbonPhase * 0.28) * 0.07,
        0.26 + smoothedEnergy * 0.14,
        1,
        56
      );

      // 2. Back hemisphere ribbons
      drawRibbonHalf(
        ctx,
        secondaryRibbon,
        false,
        palette.ribbonViolet,
        palette.ribbonHighlight,
        1.15 + smoothedEnergy * 0.55,
        0.72 * palette.alphaScale
      );
      drawRibbonHalf(
        ctx,
        primaryRibbon,
        false,
        palette.ribbonPrimary,
        palette.ribbonHighlight,
        1.65 + smoothedEnergy * 0.85,
        0.88 * palette.alphaScale
      );

      // 3. Midnight-blue transparent glass core
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.clip();

      const bodyGrad = ctx.createRadialGradient(
        cx - orbR * 0.26,
        cy - orbR * 0.28,
        orbR * 0.06,
        cx,
        cy,
        orbR * 1.05
      );
      bodyGrad.addColorStop(0, palette.sphereTop);
      bodyGrad.addColorStop(0.5, palette.sphereMid);
      bodyGrad.addColorStop(1, palette.sphereEdge);
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(cx - orbR - 2, cy - orbR - 2, orbR * 2 + 4, orbR * 2 + 4);

      const indigoX = cx + Math.cos(ribbonPhase * 0.65) * orbR * 0.34;
      const indigoY = cy + Math.sin(ribbonPhase * 0.55) * orbR * 0.32;
      const indigoGlow = ctx.createRadialGradient(indigoX, indigoY, 0, indigoX, indigoY, orbR * 0.85);
      indigoGlow.addColorStop(0, palette.reflectionIndigo);
      indigoGlow.addColorStop(1, 'rgba(4, 7, 18, 0)');
      ctx.fillStyle = indigoGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.fill();

      const violetX = cx - Math.cos(ribbonPhase * 0.5 + 1.1) * orbR * 0.38;
      const violetY = cy + Math.sin(ribbonPhase * 0.62 + 0.7) * orbR * 0.36;
      const violetGlow = ctx.createRadialGradient(violetX, violetY, 0, violetX, violetY, orbR * 0.78);
      violetGlow.addColorStop(0, palette.reflectionViolet);
      violetGlow.addColorStop(1, 'rgba(4, 7, 18, 0)');
      ctx.fillStyle = violetGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.fill();

      const specGrad = ctx.createRadialGradient(
        cx - orbR * 0.34,
        cy - orbR * 0.36,
        orbR * 0.02,
        cx - orbR * 0.28,
        cy - orbR * 0.3,
        orbR * 0.62
      );
      specGrad.addColorStop(0, 'rgba(224, 247, 255, 0.36)');
      specGrad.addColorStop(0.35, 'rgba(125, 211, 252, 0.14)');
      specGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = specGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 4. Electric-blue & cyan luminous outline
      ctx.save();
      const rimGrad = ctx.createLinearGradient(cx - orbR, cy - orbR, cx + orbR, cy + orbR);
      rimGrad.addColorStop(0, palette.rimBright);
      rimGrad.addColorStop(0.5, palette.rimOuter);
      rimGrad.addColorStop(1, palette.ribbonViolet);

      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 3.2;
      ctx.globalAlpha = 0.25 * palette.alphaScale;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 1.35;
      ctx.globalAlpha = 0.94 * palette.alphaScale;
      ctx.stroke();

      // Subtle rotating orbital arc during background_working state
      if (currentVisual === 'background_working') {
        const arcStart = ribbonPhase * 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, orbR + 3.2, arcStart, arcStart + Math.PI * 0.68);
        ctx.strokeStyle = palette.rimBright;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.82;
        ctx.stroke();
      }
      ctx.restore();

      // 5. Front hemisphere flowing ribbons
      drawRibbonHalf(
        ctx,
        secondaryRibbon,
        true,
        palette.ribbonViolet,
        palette.ribbonHighlight,
        1.05 + smoothedEnergy * 0.55,
        0.65 * palette.alphaScale
      );
      drawRibbonHalf(
        ctx,
        primaryRibbon,
        true,
        palette.ribbonPrimary,
        palette.ribbonHighlight,
        1.55 + smoothedEnergy * 0.9,
        0.95 * palette.alphaScale
      );

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [sizePx]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${sizePx}px`, height: `${sizePx}px` }}
      className={`block pointer-events-none select-none ${className}`}
      aria-hidden="true"
    />
  );
}
