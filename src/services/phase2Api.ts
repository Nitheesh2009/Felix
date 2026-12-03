import {
  ActivityLogEntry,
  AutomationActionType,
  CapabilitySettings,
  LanguageMode,
  MemoryCategory,
  MemoryEntry,
  PendingActionProposal,
  PlatformCapabilities,
  ScreenAnalysisResult,
} from '../../shared/protocol';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchCapabilities(): Promise<{
  capabilities: CapabilitySettings;
  emergencyStopped: boolean;
  platform: PlatformCapabilities;
}> {
  return apiJson('/api/capabilities');
}

export async function updateCapabilities(
  patch: Partial<CapabilitySettings>
): Promise<{ capabilities: CapabilitySettings; emergencyStopped: boolean }> {
  return apiJson('/api/capabilities', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function fetchMemories(params?: {
  q?: string;
  category?: MemoryCategory;
}): Promise<MemoryEntry[]> {
  const sp = new URLSearchParams();
  if (params?.q?.trim()) sp.set('q', params.q.trim());
  if (params?.category) sp.set('category', params.category);
  const qs = sp.toString();
  const data = await apiJson<{ memories: MemoryEntry[] }>(`/api/memories${qs ? `?${qs}` : ''}`);
  return data.memories;
}

export async function createMemoryApi(input: {
  category: MemoryCategory;
  title: string;
  content: string;
  tags?: string[];
}): Promise<MemoryEntry> {
  const data = await apiJson<{ memory: MemoryEntry }>('/api/memories', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.memory;
}

export async function updateMemoryApi(
  id: string,
  input: {
    category?: MemoryCategory;
    title?: string;
    content?: string;
    tags?: string[];
  }
): Promise<MemoryEntry> {
  const data = await apiJson<{ memory: MemoryEntry }>(`/api/memories/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return data.memory;
}

export async function deleteMemoryApi(id: string): Promise<void> {
  await apiJson(`/api/memories/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function clearAllMemoriesApi(): Promise<number> {
  const data = await apiJson<{ cleared: number }>('/api/memories', { method: 'DELETE' });
  return data.cleared;
}

export async function analyzeScreenApi(payload: {
  imageBase64: string;
  mimeType: string;
  question: string;
  languageMode: LanguageMode;
  conversationContext?: string;
}): Promise<{ result: ScreenAnalysisResult; activity: ActivityLogEntry }> {
  return apiJson('/api/vision/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function proposeComputerActionApi(payload: {
  actionType: AutomationActionType;
  params: Record<string, string>;
  reason?: string;
}): Promise<{ proposal: PendingActionProposal; activity: ActivityLogEntry }> {
  return apiJson('/api/control/propose', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function decideComputerActionApi(
  actionId: string,
  approved: boolean
): Promise<{ proposal: PendingActionProposal; activity: ActivityLogEntry }> {
  return apiJson(`/api/control/actions/${encodeURIComponent(actionId)}/decision`, {
    method: 'POST',
    body: JSON.stringify({ approved }),
  });
}

export async function triggerEmergencyStopApi(): Promise<{
  stoppedCount: number;
  stoppedProposals: PendingActionProposal[];
  capabilities: CapabilitySettings;
  activity: ActivityLogEntry;
}> {
  return apiJson('/api/control/emergency-stop', { method: 'POST' });
}

export async function fetchActivityLogs(limit = 60): Promise<ActivityLogEntry[]> {
  const data = await apiJson<{ entries: ActivityLogEntry[] }>(`/api/activity?limit=${limit}`);
  return data.entries;
}

export async function clearActivityLogsApi(): Promise<void> {
  await apiJson('/api/activity', { method: 'DELETE' });
}
