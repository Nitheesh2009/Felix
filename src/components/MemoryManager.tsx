import { FormEvent, useState } from 'react';
import { Check, Pencil, Plus, Search, ShieldCheck, Trash2, X } from 'lucide-react';
import { CapabilitySettings, MemoryCategory, MemoryEntry } from '../../shared/protocol';

interface MemoryManagerProps {
  memories: MemoryEntry[];
  capabilities: CapabilitySettings;
  onToggleMemoryEnabled: (enabled: boolean) => void;
  onToggleCategoryPermission: (category: MemoryCategory, enabled: boolean) => void;
  onSearch: (query: string) => void;
  onCreate: (input: {
    category: MemoryCategory;
    title: string;
    content: string;
    tags: string[];
  }) => Promise<void>;
  onUpdate: (
    id: string,
    input: { category: MemoryCategory; title: string; content: string; tags: string[] }
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClearAll: () => Promise<void>;
}

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  preference: 'Preference',
  project: 'Project',
  context: 'Context',
};

export function MemoryManager({
  memories,
  capabilities,
  onToggleMemoryEnabled,
  onToggleCategoryPermission,
  onSearch,
  onCreate,
  onUpdate,
  onDelete,
  onClearAll,
}: MemoryManagerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<MemoryCategory | 'all'>('all');
  const [isAdding, setIsAdding] = useState(false);
  const [newCategory, setNewCategory] = useState<MemoryCategory>('project');
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newTags, setNewTags] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState<MemoryCategory>('project');
  const [confirmClear, setConfirmClear] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const visibleMemories = memories.filter((m) => {
    if (filterCategory !== 'all' && m.category !== filterCategory) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      m.title.toLowerCase().includes(q) ||
      m.content.toLowerCase().includes(q) ||
      m.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newTitle.trim() || !newContent.trim()) {
      setFormError('Title and memory details are required.');
      return;
    }
    try {
      await onCreate({
        category: newCategory,
        title: newTitle.trim(),
        content: newContent.trim(),
        tags: newTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setNewTitle('');
      setNewContent('');
      setNewTags('');
      setIsAdding(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save memory.');
    }
  };

  const startEdit = (entry: MemoryEntry) => {
    setFormError(null);
    setEditingId(entry.id);
    setEditCategory(entry.category);
    setEditTitle(entry.title);
    setEditContent(entry.content);
  };

  const saveEdit = async (entry: MemoryEntry) => {
    setFormError(null);
    try {
      await onUpdate(entry.id, {
        category: editCategory,
        title: editTitle.trim(),
        content: editContent.trim(),
        tags: entry.tags,
      });
      setEditingId(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update memory.');
    }
  };

  return (
    <div className="space-y-5" data-testid="memory-manager">
      {/* Privacy & Persistent Memory Controls */}
      <section className="space-y-3 pb-4 border-b border-sky-400/12">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold text-slate-100">Persistent SQLite Memory</h3>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Remembers preferences, active projects, and context across restarts.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={capabilities.memoryEnabled}
            aria-label="Enable persistent memory"
            onClick={() => onToggleMemoryEnabled(!capabilities.memoryEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              capabilities.memoryEnabled ? 'bg-sky-400' : 'bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-[#040B1A] transition-transform ${
                capabilities.memoryEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
          <span>API keys, passwords, and payment credentials are automatically blocked.</span>
        </div>

        <div className="space-y-2 pt-1">
          <p className="text-[11px] font-medium text-slate-400">Allowed memory categories</p>
          <div className="grid grid-cols-3 gap-2">
            {(['preference', 'project', 'context'] as MemoryCategory[]).map((cat) => {
              const checked = capabilities.memoryCategories[cat];
              return (
                <label
                  key={cat}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                    checked
                      ? 'bg-sky-500/10 border-sky-400/30 text-sky-100'
                      : 'bg-[#0A1328]/70 border-sky-400/10 text-slate-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!capabilities.memoryEnabled}
                    onChange={(e) => onToggleCategoryPermission(cat, e.target.checked)}
                    className="accent-sky-400"
                  />
                  <span>{CATEGORY_LABELS[cat]}</span>
                </label>
              );
            })}
          </div>
        </div>
      </section>

      {/* Search, Filter & Add Toolbar */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="memory-search-input" className="sr-only">
              Search saved memories
            </label>
            <input
              id="memory-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                onSearch(e.target.value);
              }}
              placeholder="Search saved memories..."
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#0A1328]/80 border border-sky-400/15 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setIsAdding((v) => !v);
              setFormError(null);
            }}
            data-testid="add-memory-toggle"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-[#040B1A] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[#060B1A]/90 border border-sky-400/12">
            {(['all', 'preference', 'project', 'context'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  filterCategory === cat
                    ? 'bg-sky-500/18 text-sky-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat === 'all' ? 'All' : CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          {memories.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="text-[11px] text-slate-400 hover:text-rose-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              Clear all
            </button>
          )}
          {confirmClear && (
            <div className="flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={async () => {
                  await onClearAll();
                  setConfirmClear(false);
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-200 hover:bg-rose-500/30 font-medium cursor-pointer"
              >
                Confirm clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-1 rounded-lg text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-xl bg-rose-950/50 border border-rose-400/30 text-xs text-rose-200"
        >
          {formError}
        </div>
      )}

      {/* Add Memory Form */}
      {isAdding && (
        <form
          onSubmit={handleCreate}
          data-testid="add-memory-form"
          className="p-3.5 rounded-2xl bg-[#0A1328]/85 border border-sky-400/30 space-y-2.5 felix-message-enter"
        >
          <div className="flex items-center gap-2">
            <label htmlFor="new-memory-category" className="sr-only">
              Category
            </label>
            <select
              id="new-memory-category"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
              className="h-8 px-2.5 rounded-lg bg-[#050A19] border border-sky-400/15 text-xs text-slate-200"
            >
              <option value="project">Project</option>
              <option value="preference">Preference</option>
              <option value="context">Context</option>
            </select>
            <label htmlFor="new-memory-title" className="sr-only">
              Memory title
            </label>
            <input
              id="new-memory-title"
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Title (e.g. ResearchPaperAI)"
              className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#050A19] border border-sky-400/15 text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <label htmlFor="new-memory-content" className="sr-only">
            Memory content
          </label>
          <textarea
            id="new-memory-content"
            rows={2}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="What should FELIX remember?"
            className="w-full p-2.5 rounded-lg bg-[#050A19] border border-sky-400/15 text-xs text-slate-100 placeholder:text-slate-500 resize-none"
          />

          <label htmlFor="new-memory-tags" className="sr-only">
            Tags
          </label>
          <input
            id="new-memory-tags"
            type="text"
            value={newTags}
            onChange={(e) => setNewTags(e.target.value)}
            placeholder="Optional tags (comma-separated)"
            className="w-full h-8 px-2.5 rounded-lg bg-[#050A19] border border-sky-400/15 text-xs text-slate-100 placeholder:text-slate-500"
          />

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsAdding(false)}
              className="h-8 px-3 rounded-lg text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="save-memory-btn"
              className="h-8 px-3.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-[#040B1A] text-xs font-semibold cursor-pointer"
            >
              Save Memory
            </button>
          </div>
        </form>
      )}

      {/* Saved Memories Cards */}
      <div className="space-y-2.5">
        {visibleMemories.length === 0 ? (
          <div className="py-8 text-center space-y-1.5">
            <p className="text-xs font-medium text-slate-300">No memories stored yet</p>
            <p className="text-xs text-slate-500">
              Add your projects or preferences above, or tell FELIX to remember something in
              conversation.
            </p>
          </div>
        ) : (
          visibleMemories.map((entry) => {
            const isEditing = editingId === entry.id;
            return (
              <div
                key={entry.id}
                data-testid="memory-item"
                className="p-3.5 rounded-2xl bg-[#0A1328]/72 border border-sky-400/14 hover:border-sky-400/26 transition-colors space-y-2"
              >
                {isEditing ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Edit memory category"
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value as MemoryCategory)}
                        className="h-8 px-2 rounded-lg bg-[#050A19] border border-sky-400/15 text-xs text-slate-200"
                      >
                        <option value="project">Project</option>
                        <option value="preference">Preference</option>
                        <option value="context">Context</option>
                      </select>
                      <input
                        aria-label="Edit memory title"
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#050A19] border border-sky-400/15 text-xs text-slate-100"
                      />
                    </div>
                    <textarea
                      aria-label="Edit memory content"
                      rows={2}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full p-2 rounded-lg bg-[#050A19] border border-sky-400/15 text-xs text-slate-100 resize-none"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel edit"
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Cancel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void saveEdit(entry)}
                        aria-label={`Save changes to ${entry.title}`}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-sky-400 text-[#040B1A] text-xs font-semibold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-100 truncate">
                          {entry.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {CATEGORY_LABELS[entry.category]} ·{' '}
                          {entry.source === 'assistant' ? 'Learned by FELIX' : 'Added by you'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(entry)}
                          aria-label={`Edit memory ${entry.title}`}
                          className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-sky-200 hover:bg-sky-500/10 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDelete(entry.id)}
                          aria-label={`Delete memory ${entry.title}`}
                          className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                      {entry.content}
                    </p>
                    {entry.tags.length > 0 && (
                      <p className="text-[11px] text-slate-500 pt-0.5">
                        {entry.tags.join(' · ')}
                      </p>
                    )}
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
