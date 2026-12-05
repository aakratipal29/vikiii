import { useEffect, useState } from 'react';
import { BookOpen, FileUp, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import type { SourceItem } from '@vikiii/shared';
import { EmptyState } from '../components/common/EmptyState';
import { StatusBadge } from '../components/common/StatusBadge';
import { extractApiErrorMessage, workspaceApi } from '../services/workspaceApi';

export function KnowledgePage() {
  const [items, setItems] = useState<SourceItem[]>([]);
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [uploading, setUploading] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(q?: string) {
    try {
      setItems(await workspaceApi.listDocuments({ search: q?.trim() || undefined }));
      setError(null);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load knowledge items.'));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setInfoMsg(null);
    try {
      const res = await workspaceApi.uploadDocument(file);
      if (res.deduplicated) {
        setItems((prev) => [res.item, ...prev.filter((item) => item.id !== res.item.id)]);
        setInfoMsg(res.queuedAnalysis
          ? `"${res.item.title}" was already uploaded. Vikiii queued it for analysis.`
          : `"${res.item.title}" was already uploaded and analyzed.`);
      } else {
        setItems((prev) => [res.item, ...prev]);
        setInfoMsg(`Uploaded "${res.item.title}". Vikiii queued source analysis in the background.`);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, 'File upload failed.'));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleCreateNote(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setInfoMsg(null);
    try {
      const created = await workspaceApi.createNote({
        title: title.trim(),
        content: content.trim(),
      });
      setItems((prev) => [created, ...prev]);
      setTitle('');
      setContent('');
      setInfoMsg(`Saved "${created.title}". Vikiii queued it for background analysis.`);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to save note.'));
    }
  }

  async function handleDelete(id: string) {
    try {
      await workspaceApi.deleteSourceItem(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to delete item.'));
    }
  }

  async function handleAnalyze(id: string) {
    setAnalyzingId(id);
    setError(null);
    setInfoMsg(null);
    try {
      const result = await workspaceApi.analyzeSourceItem(id);
      setItems((prev) => prev.map((item) => (item.id === id ? result.item : item)));
      setInfoMsg(
        `Analysis complete using ${result.analysisMethod === 'gemini' ? 'Gemini' : 'local rules'}: ${result.discoveriesCreated} new item(s) found; ${result.duplicatesSkipped} duplicate(s) skipped.`
      );
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to analyze this source.'));
    } finally {
      setAnalyzingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Knowledge</h1>
        <p className="text-sm text-slate-500">
          Upload PDF, TXT, Markdown, or DOCX documents to private storage, add personal notes, and
          inspect synced emails or calendar items.
        </p>
      </div>

      {infoMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          {infoMsg}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Upload Document</h2>
          <p className="text-xs text-slate-500">
            Accepted formats: PDF, TXT, Markdown (.md), DOCX (max 10 MB). Stored in your private
            user-scoped Supabase bucket.
          </p>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-sm font-medium text-slate-700 hover:border-indigo-400 hover:bg-indigo-50/40">
            <FileUp className="h-5 w-5 text-indigo-600" />
            <span>{uploading ? 'Uploading...' : 'Choose a document to upload'}</span>
            <input
              type="file"
              accept=".pdf,.txt,.md,.docx"
              disabled={uploading}
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        <form
          onSubmit={handleCreateNote}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
        >
          <h2 className="text-sm font-semibold text-slate-900">Add a Note</h2>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Note title (e.g., Travel Checklist or Visa Deadlines)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <textarea
            rows={2}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write commitments, deadlines, or reminders..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" /> Save Note
            </button>
          </div>
        </form>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void load(search);
          }}
          placeholder="Search documents, notes, emails, or calendar items (press Enter)..."
          className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm"
        />
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title="No knowledge items stored yet"
          description="Upload a document or save a note above to give Vikiii personal context."
        />
      ) : (
        <div className="grid gap-4">
          {items.map((item) => {
            const isTestFixture = Boolean(item.metadata?.isTestFixture);
            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-slate-900">{item.title}</h3>
                    <StatusBadge value={item.itemType} />
                    <StatusBadge value={item.processingStatus} />
                    {isTestFixture && (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                        Local Test Fixture
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleAnalyze(item.id)}
                      disabled={analyzingId !== null}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {analyzingId === item.id ? 'Analyzing…' : 'Analyze'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label="Delete knowledge item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {item.summary && <p className="text-sm text-slate-700">{item.summary}</p>}
                {item.extractedText && (
                  <p className="line-clamp-3 text-xs text-slate-600 whitespace-pre-line">
                    {item.extractedText}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
