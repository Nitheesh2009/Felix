import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import type { HealthStatusResponse } from './shared/protocol.ts';
import { createPhase2Router } from './server/apiRoutes.ts';
import { INPUT_SAMPLE_RATE, OUTPUT_SAMPLE_RATE } from './server/config.ts';
import { attachGeminiLiveBridge } from './server/geminiLiveBridge.ts';
import { getSharedMemoryStore } from './server/memoryStore.ts';
import {
  getActiveLiveModel,
  getActiveVisionModel,
  getModelVerificationReport,
  isPlaceholderApiKey,
  verifyConfiguredModels,
} from './server/modelVerification.ts';
import { MAX_WS_PAYLOAD_BYTES } from './server/protocol.ts';
import { getSharedAutomationService } from './server/windowsAutomation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  // Initialize SQLite memory store, host automation adapter, and verify Gemini model IDs
  getSharedMemoryStore();
  const automation = getSharedAutomationService();
  const modelReport = await verifyConfiguredModels();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers & explicit Permissions-Policy for microphone and screen capture
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'display-capture=(self), microphone=(self)');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Allow up to 10 MB strictly for on-demand base64 screenshot analysis payloads
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const payload: HealthStatusResponse = {
      ok: true,
      service: 'jarvis-voice-server',
      model: getActiveLiveModel(),
      visionModel: getActiveVisionModel(),
      configured: !isPlaceholderApiKey(process.env.GEMINI_API_KEY),
      audioSpec: {
        inputSampleRate: INPUT_SAMPLE_RATE,
        outputSampleRate: OUTPUT_SAMPLE_RATE,
        encoding: 'pcm_s16le',
      },
      platform: automation.getPlatformCapabilities(),
      modelVerification: getModelVerificationReport() ?? undefined,
    };
    res.json(payload);
  });

  app.use('/api', createPhase2Router());

  // Return clean JSON 404 for unknown API paths instead of falling through to index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'API endpoint not found.' });
  });

  const server = http.createServer(app);

  const wss = new WebSocketServer({
    server,
    path: '/api/live',
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  wss.on('connection', (ws) => {
    attachGeminiLiveBridge(ws);
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    const assetsDir = path.join(distDir, 'assets');
    app.use(
      '/assets',
      express.static(assetsDir, {
        immutable: true,
        maxAge: '1y',
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const platformCaps = automation.getPlatformCapabilities();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[FELIX] Server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'}) | adapter: ${platformCaps.automationMode} (${platformCaps.platform}) | live: ${modelReport.live.activeModel} (${modelReport.live.verified ? 'verified' : 'unverified'}) | vision: ${modelReport.vision.activeModel} (${modelReport.vision.verified ? 'verified' : 'unverified'})`
    );
  });

  // Graceful shutdown for Cloud Run container scale-down and redeployments
  let shuttingDown = false;
  const gracefulShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[FELIX] Received ${signal}, shutting down cleanly...`);
    for (const client of wss.clients) {
      try {
        client.close(1001, 'Server restarting');
      } catch {
        // Ignore close errors during shutdown
      }
    }
    wss.close(() => {
      server.close(() => {
        process.exit(0);
      });
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('[FELIX] Failed to start server:', err);
  process.exit(1);
});
