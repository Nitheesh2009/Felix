import { Router } from 'express';
import type {
  AutomationActionType,
  CapabilitySettings,
  LanguageMode,
  MemoryCategory,
} from '../shared/protocol.ts';
import { getSharedMemoryStore } from './memoryStore.ts';
import { analyzeScreenImage } from './visionService.ts';
import { getSharedAutomationService } from './windowsAutomation.ts';

export function createPhase2Router(): Router {
  const router = Router();
  const memoryStore = getSharedMemoryStore();
  const automation = getSharedAutomationService();

  // ---------------- Capabilities ----------------
  router.get('/capabilities', (_req, res) => {
    res.json({
      capabilities: memoryStore.getCapabilities(),
      emergencyStopped: automation.isEmergencyStopped(),
      platform: automation.getPlatformCapabilities(),
    });
  });

  router.put('/capabilities', (req, res) => {
    try {
      const body = (req.body ?? {}) as Partial<CapabilitySettings>;
      if (body.computerControlEnabled === true && automation.isEmergencyStopped()) {
        automation.resetEmergencyStop();
      }
      const updated = memoryStore.saveCapabilities(body);
      memoryStore.logActivity({
        category: 'session',
        title: 'Updated capability permissions',
        detail: `Vision: ${updated.screenVisionEnabled ? 'On' : 'Off'} · Control: ${updated.computerControlEnabled ? 'On' : 'Off'} · Memory: ${updated.memoryEnabled ? 'On' : 'Off'}`,
        status: 'success',
      });
      res.json({
        capabilities: updated,
        emergencyStopped: automation.isEmergencyStopped(),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid capabilities' });
    }
  });

  // ---------------- Persistent Memory CRUD ----------------
  router.get('/memories', (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q : undefined;
    const rawCat = typeof req.query.category === 'string' ? req.query.category : undefined;
    const category =
      rawCat && ['preference', 'project', 'context'].includes(rawCat)
        ? (rawCat as MemoryCategory)
        : undefined;
    const memories = memoryStore.listMemories({ query, category, limit: 150 });
    res.json({ memories });
  });

  router.post('/memories', (req, res) => {
    try {
      const { category, title, content, tags } = (req.body ?? {}) as {
        category?: MemoryCategory;
        title?: string;
        content?: string;
        tags?: string[];
      };
      if (typeof title !== 'string' || typeof content !== 'string') {
        res.status(400).json({ error: 'Memory title and content are required.' });
        return;
      }
      const memory = memoryStore.createMemory({
        category: category ?? 'context',
        title,
        content,
        tags: Array.isArray(tags) ? tags : [],
        source: 'user',
      });
      memoryStore.logActivity({
        category: 'memory',
        title: `Saved memory: ${memory.title}`,
        detail: `${memory.category} · ${memory.content.slice(0, 120)}`,
        status: 'success',
      });
      res.status(201).json({ memory });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create memory' });
    }
  });

  router.put('/memories/:id', (req, res) => {
    try {
      const id = String(req.params.id ?? '').trim();
      if (!id) {
        res.status(400).json({ error: 'Memory ID is required.' });
        return;
      }
      const { category, title, content, tags } = (req.body ?? {}) as {
        category?: MemoryCategory;
        title?: string;
        content?: string;
        tags?: string[];
      };
      const updated = memoryStore.updateMemory(id, { category, title, content, tags });
      if (!updated) {
        res.status(404).json({ error: 'Memory not found.' });
        return;
      }
      memoryStore.logActivity({
        category: 'memory',
        title: `Updated memory: ${updated.title}`,
        detail: `${updated.category} memory edited.`,
        status: 'success',
      });
      res.json({ memory: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update memory' });
    }
  });

  router.delete('/memories/:id', (req, res) => {
    const id = String(req.params.id ?? '').trim();
    const deleted = memoryStore.deleteMemory(id);
    if (!deleted) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }
    memoryStore.logActivity({
      category: 'memory',
      title: 'Deleted memory entry',
      detail: `Removed memory ${id.slice(0, 8)}`,
      status: 'success',
    });
    res.json({ deleted: true });
  });

  router.delete('/memories', (_req, res) => {
    const count = memoryStore.clearMemories();
    memoryStore.logActivity({
      category: 'memory',
      title: 'Cleared all memories',
      detail: `Removed ${count} stored memory item(s).`,
      status: 'success',
    });
    res.json({ cleared: count });
  });

  // ---------------- Screen Vision (On-Demand Analysis) ----------------
  router.post('/vision/analyze', async (req, res) => {
    const capabilities = memoryStore.getCapabilities();
    if (!capabilities.screenVisionEnabled) {
      res.status(403).json({ error: 'Screen Vision is disabled in settings.' });
      return;
    }

    try {
      const { imageBase64, mimeType, question, languageMode, conversationContext } = (req.body ??
        {}) as {
        imageBase64?: string;
        mimeType?: string;
        question?: string;
        languageMode?: LanguageMode;
        conversationContext?: string;
      };

      if (typeof imageBase64 !== 'string' || typeof mimeType !== 'string') {
        res.status(400).json({ error: 'imageBase64 and mimeType are required.' });
        return;
      }

      const result = await analyzeScreenImage({
        imageBase64,
        mimeType,
        question,
        languageMode,
        conversationContext,
      });

      const activity = memoryStore.logActivity({
        category: 'vision',
        title: 'Screen analyzed on demand',
        detail: result.question,
        status: 'success',
      });

      res.json({ result, activity });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Vision analysis failed.';
      memoryStore.logActivity({
        category: 'vision',
        title: 'Screen analysis failed',
        detail: message,
        status: 'error',
      });
      res.status(400).json({ error: message });
    }
  });

  // ---------------- Windows Computer Control ----------------
  router.get('/control/status', (_req, res) => {
    res.json({
      enabled: memoryStore.getCapabilities().computerControlEnabled,
      emergencyStopped: automation.isEmergencyStopped(),
      platform: automation.getPlatformCapabilities(),
      pendingProposals: automation.listPendingProposals(),
    });
  });

  router.post('/control/propose', async (req, res) => {
    const capabilities = memoryStore.getCapabilities();
    if (!capabilities.computerControlEnabled || automation.isEmergencyStopped()) {
      res.status(403).json({
        error: 'Computer Control is disabled or paused by Emergency Stop.',
      });
      return;
    }

    try {
      const { actionType, params, reason } = (req.body ?? {}) as {
        actionType?: AutomationActionType;
        params?: Record<string, string>;
        reason?: string;
      };
      if (!actionType) {
        res.status(400).json({ error: 'actionType is required.' });
        return;
      }

      const proposal = automation.createProposal({
        actionType,
        params: params ?? {},
        reason,
      });

      if (!proposal.requiresConfirmation) {
        const executed = await automation.executeApprovedProposal(proposal);
        const activity = memoryStore.logActivity({
          category: 'control',
          title: executed.title,
          detail: executed.resultMessage || executed.explanation,
          status: executed.status === 'executed' ? 'success' : 'error',
        });
        res.json({ proposal: executed, activity });
        return;
      }

      const activity = memoryStore.logActivity({
        category: 'control',
        title: `Awaiting confirmation: ${proposal.title}`,
        detail: proposal.explanation,
        status: 'pending',
      });
      res.status(201).json({ proposal, activity });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid computer control request.',
      });
    }
  });

  router.post('/control/actions/:id/decision', async (req, res) => {
    try {
      const actionId = String(req.params.id ?? '').trim();
      const { approved } = (req.body ?? {}) as { approved?: boolean };
      if (!actionId || typeof approved !== 'boolean') {
        res.status(400).json({ error: 'actionId and boolean approved are required.' });
        return;
      }
      const proposal = await automation.resolveDecision(actionId, approved);
      const activity = memoryStore.logActivity({
        category: 'control',
        title: proposal.title,
        detail: proposal.resultMessage || proposal.status,
        status:
          proposal.status === 'executed'
            ? 'success'
            : proposal.status === 'rejected' || proposal.status === 'stopped'
              ? 'blocked'
              : 'error',
      });
      res.json({ proposal, activity });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to process decision.',
      });
    }
  });

  router.post('/control/emergency-stop', (_req, res) => {
    const stopped = automation.emergencyStopAll();
    const capabilities = memoryStore.saveCapabilities({ computerControlEnabled: false });
    const activity = memoryStore.logActivity({
      category: 'control',
      title: 'Emergency Stop activated',
      detail: `Halted ${stopped.length} pending operation(s) and paused Computer Control.`,
      status: 'blocked',
    });
    res.json({
      stoppedCount: stopped.length,
      stoppedProposals: stopped,
      capabilities,
      activity,
    });
  });

  // ---------------- Activity History ----------------
  router.get('/activity', (req, res) => {
    const limit = Number(req.query.limit ?? 60);
    const entries = memoryStore.listActivities(Number.isFinite(limit) ? limit : 60);
    res.json({ entries });
  });

  router.delete('/activity', (_req, res) => {
    const cleared = memoryStore.clearActivities();
    res.json({ cleared });
  });

  return router;
}
