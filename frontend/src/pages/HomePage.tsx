import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Upload, BookOpen, Headphones, Mic2, Trash2, Loader2 } from "lucide-react";
import { api } from "../api";
import type { StudySet } from "../types";
import ImportModal from "../components/ImportModal";

export default function HomePage() {
  const navigate = useNavigate();
  const [sets, setSets] = useState<StudySet[]>([]);
  const [loading, setLoading] = useState(true);
  const [showImport, setShowImport] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creating, setCreating] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      const data = await api.listSets();
      setSets(data);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function handleCreateSet(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const created = await api.createSet(newTitle.trim(), newDesc.trim());
      setNewTitle("");
      setNewDesc("");
      setShowNew(false);
      navigate(`/sets/${created.id}`);
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(e: React.MouseEvent, id: number, title: string) {
    e.stopPropagation();
    if (!window.confirm(`Delete "${title}" and its generated podcasts?`)) return;
    await api.deleteSet(id);
    refresh();
  }

  return (
    <div className="space-y-8">
      {/* Hero header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white tracking-tight">Your Korean Study Sets</h1>
          <p className="text-zinc-400 mt-1.5 text-sm">
            Flashcards, Quizlet-style Learn, Audio-to-Meaning Listening drills, and AI Podcast dialogues — 100% local.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowImport(true)}
            className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-5 py-2.5 text-sm font-medium text-zinc-100 hover:border-mint/50 hover:bg-surface2 transition"
          >
            <Upload className="w-4 h-4 text-mint" />
            Import (.apkg / Text)
          </button>
          <button
            onClick={() => setShowNew(true)}
            className="inline-flex items-center gap-2 rounded-full bg-mint px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-mint-bright transition"
          >
            <Plus className="w-4 h-4" />
            New Set
          </button>
        </div>
      </div>

      {/* Inline create modal */}
      {showNew && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateSet}
            className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 space-y-4 shadow-2xl"
          >
            <h2 className="text-xl font-semibold text-white">Create a new study set</h2>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Title*</label>
              <input
                autoFocus
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., TOPIK 2 Daily Verbs"
                className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-sm text-white focus:border-mint focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Description</label>
              <textarea
                rows={3}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Optional notes about this deck"
                className="w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-sm text-white focus:border-mint focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="rounded-full border border-line px-5 py-2 text-sm text-zinc-300 hover:bg-surface2"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || !newTitle.trim()}
                className="rounded-full bg-mint px-6 py-2 text-sm font-semibold text-zinc-950 hover:bg-mint-bright disabled:opacity-50"
              >
                {creating ? "Creating..." : "Create"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Sets grid */}
      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-400 gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-mint" />
          Loading study sets...
        </div>
      ) : sets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface/50 p-12 text-center space-y-3">
          <BookOpen className="w-10 h-10 text-zinc-500 mx-auto" />
          <h3 className="text-lg font-medium text-white">No study sets yet</h3>
          <p className="text-sm text-zinc-400">
            Create a set manually or import an Anki `.apkg` deck or Quizlet word list.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {sets.map((s) => {
            const masteredPct =
              s.card_count > 0 ? Math.round((s.mastered_count / s.card_count) * 100) : 0;
            return (
              <div
                key={s.id}
                onClick={() => navigate(`/sets/${s.id}`)}
                className="group cursor-pointer rounded-2xl border border-line bg-surface p-6 hover:border-mint/50 hover:bg-surface2/60 transition flex flex-col justify-between gap-5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="rounded-full bg-surface2 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400 border border-line">
                      {s.source_type}
                    </span>
                    <button
                      onClick={(e) => handleDelete(e, s.id, s.title)}
                      className="rounded-lg p-1.5 text-zinc-500 opacity-0 group-hover:opacity-100 hover:bg-red-500/15 hover:text-red-400 transition"
                      aria-label={`Delete ${s.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <h2 className="text-lg font-semibold text-white group-hover:text-mint transition">
                    {s.title}
                  </h2>
                  {s.description && (
                    <p className="text-xs text-zinc-400 line-clamp-2">{s.description}</p>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>{s.card_count} terms</span>
                    <span>{masteredPct}% mastered</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-canvas overflow-hidden">
                    <div
                      className="h-full rounded-full bg-mint transition-all"
                      style={{ width: `${masteredPct}%` }}
                    />
                  </div>
                  <div className="flex items-center gap-4 text-xs text-zinc-400 pt-1">
                    <span className="inline-flex items-center gap-1">
                      <Headphones className="w-3.5 h-3.5 text-mint" />
                      {s.listening_accuracy !== null ? `${s.listening_accuracy}%` : "—"}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Mic2 className="w-3.5 h-3.5 text-indigo-400" />
                      {s.podcast_count} podcast{s.podcast_count === 1 ? "" : "s"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showImport && (
        <ImportModal
          onClose={() => setShowImport(false)}
          onImported={(setId) => {
            setShowImport(false);
            navigate(`/sets/${setId}`);
          }}
        />
      )}
    </div>
  );
}
