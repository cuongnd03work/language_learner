import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Layers,
  Brain,
  Headphones,
  Mic2,
  Volume2,
  Plus,
  Trash2,
  Loader2,
  Sparkles,
  DownloadCloud,
  CheckCircle2,
} from "lucide-react";
import { api } from "../api";
import type { StudySetDetail } from "../types";
import { playWordAudio } from "../audioHelper";

export default function SetDetailPage() {
  const { setId } = useParams();
  const navigate = useNavigate();
  const id = Number(setId);

  const [setData, setSetData] = useState<StudySetDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [korean, setKorean] = useState("");
  const [english, setEnglish] = useState("");
  const [romanization, setRomanization] = useState("");
  const [example, setExample] = useState("");
  const [adding, setAdding] = useState(false);

  const [pregenerating, setPregenerating] = useState(false);
  const [pregenResult, setPregenResult] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      const data = await api.getSet(id);
      setSetData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load study set");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, [id]);

  async function handleAddCard(e: React.FormEvent) {
    e.preventDefault();
    if (!korean.trim() || !english.trim()) return;
    setAdding(true);
    try {
      await api.addCard(id, {
        korean: korean.trim(),
        english: english.trim(),
        romanization: romanization.trim(),
        example: example.trim(),
      });
      setKorean("");
      setEnglish("");
      setRomanization("");
      setExample("");
      await refresh();
    } finally {
      setAdding(false);
    }
  }

  async function handleDeleteCard(cardId: number) {
    await api.deleteCard(cardId);
    setSetData((prev) =>
      prev
        ? {
            ...prev,
            card_count: Math.max(0, prev.card_count - 1),
            cards: prev.cards.filter((c) => c.id !== cardId),
          }
        : prev
    );
  }

  async function handlePregenerate() {
    setPregenerating(true);
    setPregenResult(null);
    try {
      const res = await api.pregenerateAudio(id);
      setPregenResult(
        `Audio ready: ${res.generated} newly synthesized, ${res.cached} already cached` +
          (res.errors.length ? ` (${res.errors.length} failed)` : "")
      );
    } catch (err) {
      setPregenResult(err instanceof Error ? err.message : "Audio pre-generation failed");
    } finally {
      setPregenerating(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-zinc-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-mint" />
        Loading study set...
      </div>
    );
  }

  if (error || !setData) {
    return (
      <div className="space-y-4 py-12 text-center">
        <p className="text-red-300">{error || "Set not found."}</p>
        <Link to="/" className="text-mint hover:underline text-sm">
          Back to Study Sets
        </Link>
      </div>
    );
  }

  const canQuiz = setData.cards.length >= 2;

  return (
    <div className="space-y-8">
      {/* Breadcrumb + header */}
      <div className="space-y-3">
        <button
          onClick={() => navigate("/")}
          className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Study Sets
        </button>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-3xl font-bold text-white tracking-tight">{setData.title}</h1>
              <span className="rounded-full bg-surface2 px-2.5 py-0.5 text-xs text-zinc-400 border border-line">
                {setData.cards.length} terms
              </span>
            </div>
            {setData.description && (
              <p className="text-sm text-zinc-400 mt-1">{setData.description}</p>
            )}
          </div>

          <button
            onClick={handlePregenerate}
            disabled={pregenerating || setData.cards.length === 0}
            className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-xs font-medium text-zinc-200 hover:border-mint/50 hover:text-white disabled:opacity-50 transition"
          >
            {pregenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-mint" />
            ) : (
              <DownloadCloud className="w-3.5 h-3.5 text-mint" />
            )}
            {pregenerating ? "Caching audio..." : "Pre-generate Audio"}
          </button>
        </div>

        {pregenResult && (
          <div className="inline-flex items-center gap-2 rounded-lg border border-mint/30 bg-mint/10 px-3.5 py-2 text-xs text-mint">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {pregenResult}
          </div>
        )}
      </div>

      {/* Study Mode Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          onClick={() => navigate(`/sets/${id}/flashcards`)}
          disabled={setData.cards.length === 0}
          className="text-left rounded-2xl border border-line bg-surface p-5 hover:border-mint/50 hover:bg-surface2/60 disabled:opacity-40 transition space-y-3"
        >
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold text-white">Flashcards</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Flip cards with instant Korean pronunciation & mastery tracking
            </p>
          </div>
        </button>

        <button
          onClick={() => navigate(`/sets/${id}/learn`)}
          disabled={!canQuiz}
          className="text-left rounded-2xl border border-line bg-surface p-5 hover:border-mint/50 hover:bg-surface2/60 disabled:opacity-40 transition space-y-3"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
            <Brain className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold text-white">Learn</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Quizlet-style adaptive multiple choice & typing rounds
            </p>
          </div>
        </button>

        <button
          onClick={() => navigate(`/sets/${id}/listening`)}
          disabled={!canQuiz}
          className="relative text-left rounded-2xl border border-mint/40 bg-mint/5 p-5 hover:border-mint hover:bg-mint/10 disabled:opacity-40 transition space-y-3"
        >
          <span className="absolute top-4 right-4 inline-flex items-center gap-1 rounded-full bg-mint/20 px-2 py-0.5 text-[10px] font-semibold text-mint">
            <Sparkles className="w-3 h-3" />
            NEW
          </span>
          <div className="w-10 h-10 rounded-xl bg-mint/20 text-mint flex items-center justify-center">
            <Headphones className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold text-white">Listening Quiz</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Audio-only prompt — hear Korean and pick the English meaning
            </p>
          </div>
        </button>

        <button
          onClick={() => navigate(`/sets/${id}/podcasts`)}
          disabled={setData.cards.length === 0}
          className="text-left rounded-2xl border border-line bg-surface p-5 hover:border-indigo-400/60 hover:bg-surface2/60 disabled:opacity-40 transition space-y-3"
        >
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
            <Mic2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold text-white">Podcast Studio</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Generate 2-speaker dialogues using this set’s words ({setData.podcast_count})
            </p>
          </div>
        </button>
      </div>

      {/* Add Card Form */}
      <form
        onSubmit={handleAddCard}
        className="rounded-2xl border border-line bg-surface p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Add a new word</h3>
          <span className="text-xs text-zinc-500">Saved immediately to SQLite</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            value={korean}
            onChange={(e) => setKorean(e.target.value)}
            placeholder="Korean (e.g., 도서관)"
            className="md:col-span-3 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
            required
          />
          <input
            value={english}
            onChange={(e) => setEnglish(e.target.value)}
            placeholder="English meaning (e.g., Library)"
            className="md:col-span-3 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
            required
          />
          <input
            value={romanization}
            onChange={(e) => setRomanization(e.target.value)}
            placeholder="Romanization (optional)"
            className="md:col-span-2 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
          />
          <input
            value={example}
            onChange={(e) => setExample(e.target.value)}
            placeholder="Example sentence (optional)"
            className="md:col-span-3 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
          />
          <button
            type="submit"
            disabled={adding || !korean.trim() || !english.trim()}
            className="md:col-span-1 inline-flex items-center justify-center gap-1 rounded-lg bg-mint px-3 py-2 text-sm font-semibold text-zinc-950 hover:bg-mint-bright disabled:opacity-40 transition"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>
      </form>

      {/* Cards list */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-zinc-300">Terms in this set ({setData.cards.length})</h3>
        <div className="divide-y divide-line rounded-2xl border border-line bg-surface overflow-hidden">
          {setData.cards.map((card) => (
            <div
              key={card.id}
              className="flex flex-wrap sm:flex-nowrap items-center gap-4 px-5 py-4 hover:bg-surface2/40 transition"
            >
              <button
                onClick={() => playWordAudio({ text: card.korean, cardId: card.id })}
                className="shrink-0 w-9 h-9 rounded-full bg-surface2 border border-line text-mint hover:border-mint flex items-center justify-center transition"
                title={`Listen to ${card.korean}`}
                aria-label={`Play audio for ${card.korean}`}
              >
                <Volume2 className="w-4 h-4" />
              </button>

              <div className="w-full sm:w-52 shrink-0">
                <div className="text-lg font-semibold text-white">{card.korean}</div>
                {card.romanization && (
                  <div className="text-xs text-zinc-500">{card.romanization}</div>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="text-sm text-zinc-200">{card.english}</div>
                {card.example && <div className="text-xs text-zinc-500 mt-0.5">{card.example}</div>}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                    card.mastery_status === "mastered"
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      : card.mastery_status === "learning"
                      ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                      : "bg-surface2 text-zinc-400 border-line"
                  }`}
                >
                  {card.mastery_status}
                </span>
                <button
                  onClick={() => handleDeleteCard(card.id)}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/15 hover:text-red-400 transition"
                  aria-label={`Delete ${card.korean}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
