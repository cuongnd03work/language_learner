import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Volume2,
  Plus,
  Trash2,
  Loader2,
  DownloadCloud,
  CheckCircle2,
  Star,
  Pencil,
  Check,
  X,
  Search,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Upload,
  Folder as FolderIcon,
  FolderPlus,
} from "lucide-react";
import { StudyIcon } from "../components/icons/StudyIcon";
import { api } from "../api";
import type { Card, StudySetDetail } from "../types";
import { playWordAudio, prefetchWordAudio } from "../audioHelper";
import { Button, ModeTile } from "../components/ui";
import { useShell } from "../App";
import BulkPasteEditor from "../components/BulkPasteEditor";
import {
  parseBulkText,
  type CardDelimiter,
  type TermDelimiter,
} from "../utils/bulkParser";

type FilterMode = "all" | "starred" | "learning" | "mastered" | "new";

export default function SetDetailPage() {
  const { setId } = useParams();
  const navigate = useNavigate();
  const id = Number(setId);
  const { folders, refreshFolders, openNewFolder } = useShell();

  const [setData, setSetData] = useState<StudySetDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFolderMenu, setShowFolderMenu] = useState(false);

  // Mini-flashcard preview
  const [miniIdx, setMiniIdx] = useState(0);
  const [miniFlipped, setMiniFlipped] = useState(false);

  // Add card form
  const [korean, setKorean] = useState("");
  const [english, setEnglish] = useState("");
  const [romanization, setRomanization] = useState("");
  const [example, setExample] = useState("");
  const [adding, setAdding] = useState(false);

  // Inline edit
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState({ korean: "", english: "", romanization: "", example: "" });

  // Search & filter
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");

  // Import flashcards modal
  const [showBulk, setShowBulk] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [termDelim, setTermDelim] = useState<TermDelimiter>("tab");
  const [customTermDelim, setCustomTermDelim] = useState("-");
  const [cardDelim, setCardDelim] = useState<CardDelimiter>("newline");
  const [customCardDelim, setCustomCardDelim] = useState("\\n\\n");
  const [swapCols, setSwapCols] = useState(false);
  const [stripNum, setStripNum] = useState(true);
  const [showImportPreview, setShowImportPreview] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);

  // Pre-generate audio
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

  const cards = setData?.cards || [];
  const miniCard = cards[miniIdx] || cards[0] || null;

  useEffect(() => {
    if (miniIdx >= cards.length && cards.length > 0) setMiniIdx(0);
  }, [cards.length, miniIdx]);

  // Prefetch next mini-flashcard audio
  useEffect(() => {
    if (cards.length <= 1) return;
    const next = cards[(miniIdx + 1) % cards.length];
    if (next) prefetchWordAudio({ text: next.korean, cardId: next.id });
  }, [cards, miniIdx]);

  // Keyboard shortcuts for mini-flashcard navigation
  useEffect(() => {
    if (!miniCard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (showBulk || editingId !== null || e.isComposing) return;
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setMiniFlipped(false);
        setMiniIdx((i) => (i + 1) % cards.length);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setMiniFlipped(false);
        setMiniIdx((i) => (i - 1 + cards.length) % cards.length);
      } else if (e.code === "Space" || e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        setMiniFlipped((v) => !v);
      } else if (
        (e.key === "a" || e.key === "A") &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        playWordAudio({ text: miniCard.korean, cardId: miniCard.id });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cards.length, miniCard, showBulk, editingId]);

  const bulkParsed = useMemo(
    () =>
      parseBulkText(bulkText, {
        termDelimiter: termDelim,
        customTermDelimiter: customTermDelim,
        cardDelimiter: cardDelim,
        customCardDelimiter: customCardDelim,
        swapColumns: swapCols,
        stripNumbering: stripNum,
      }),
    [bulkText, termDelim, customTermDelim, cardDelim, customCardDelim, swapCols, stripNum]
  );

  const counts = useMemo(() => {
    const c = { all: cards.length, starred: 0, learning: 0, mastered: 0, new: 0 };
    for (const card of cards) {
      if (card.starred) c.starred++;
      if (card.familiarity === 2 || card.mastery_status === "mastered") c.mastered++;
      else if (card.familiarity === 1 || card.mastery_status === "learning") c.learning++;
      else c.new++;
    }
    return c;
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards.filter((c) => {
      if (filter === "starred" && !c.starred) return false;
      if (filter === "mastered" && !(c.familiarity === 2 || c.mastery_status === "mastered")) return false;
      if (filter === "learning" && !(c.familiarity === 1 || (c.familiarity !== 2 && c.mastery_status === "learning"))) return false;
      if (filter === "new" && (c.familiarity > 0 || c.mastery_status !== "new")) return false;
      if (!q) return true;
      return (
        c.korean.toLowerCase().includes(q) ||
        c.english.toLowerCase().includes(q) ||
        c.romanization.toLowerCase().includes(q)
      );
    });
  }, [cards, query, filter]);

  async function toggleStar(card: Card) {
    const updated = await api.updateCard(card.id, { starred: !card.starred });
    setSetData((prev) =>
      prev ? { ...prev, cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)) } : prev
    );
  }

  function startEdit(card: Card) {
    setEditingId(card.id);
    setEditDraft({
      korean: card.korean,
      english: card.english,
      romanization: card.romanization || "",
      example: card.example || "",
    });
  }

  async function saveEdit(cardId: number) {
    if (!editDraft.korean.trim() || !editDraft.english.trim()) return;
    const updated = await api.updateCard(cardId, {
      korean: editDraft.korean.trim(),
      english: editDraft.english.trim(),
      romanization: editDraft.romanization.trim(),
      example: editDraft.example.trim(),
    });
    setSetData((prev) =>
      prev ? { ...prev, cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)) } : prev
    );
    setEditingId(null);
  }

  async function handleAddCard(e: React.FormEvent) {
    e.preventDefault();
    if (!korean.trim() || !english.trim()) return;
    setAdding(true);
    try {
      const created = await api.addCard(id, {
        korean: korean.trim(),
        english: english.trim(),
        romanization: romanization.trim(),
        example: example.trim(),
      });
      setSetData((prev) =>
        prev ? { ...prev, card_count: prev.card_count + 1, cards: [...prev.cards, created] } : prev
      );
      setKorean("");
      setEnglish("");
      setRomanization("");
      setExample("");
    } finally {
      setAdding(false);
    }
  }

  async function handleBulkCommit(replace = false) {
    if (bulkParsed.length === 0) return;
    setBulkSaving(true);
    try {
      await api.bulkAddCards(id, bulkParsed, replace);
      setShowBulk(false);
      setBulkText("");
      setShowImportPreview(false);
      setMiniIdx(0);
      setMiniFlipped(false);
      await refresh();
    } finally {
      setBulkSaving(false);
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
        `Audio cached: ${res.generated} new, ${res.cached} existing` +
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
      <div className="flex items-center justify-center py-20 text-muted gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-brand" />
        Loading study set...
      </div>
    );
  }

  if (error || !setData) {
    return (
      <div className="space-y-4 py-12 text-center">
        <p className="text-bad">{error || "Set not found."}</p>
        <Link to="/" className="text-brand hover:underline text-sm font-medium">
          Back to Library
        </Link>
      </div>
    );
  }

  const canQuiz = cards.length >= 2;

  return (
    <div className="max-w-4xl mx-auto space-y-7">
      {/* Header */}
      <div className="space-y-3">
        <button
          onClick={() => navigate("/library/sets")}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Study Sets
        </button>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-3xl font-bold text-ink tracking-tight">{setData.title}</h1>
            {setData.description && (
              <p className="text-sm text-muted">{setData.description}</p>
            )}
            {setData.folder_ids && setData.folder_ids.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {setData.folder_ids.map((fid, idx) => (
                  <button
                    key={fid}
                    onClick={() => navigate(`/folders/${fid}`)}
                    className="inline-flex items-center gap-1 rounded-chip bg-surface2 border border-line px-2.5 py-0.5 text-xs font-medium text-brand-text hover:border-brand transition"
                  >
                    <FolderIcon className="w-3 h-3" />
                    {setData.folder_names?.[idx] || `Folder ${fid}`}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowFolderMenu((v) => !v)}
              >
                <StudyIcon name="folder" size={15} />
                Folder
              </Button>
              {showFolderMenu && (
                <div className="absolute right-0 mt-1.5 w-56 rounded-tile border border-line bg-surface p-2 shadow-card-dark z-30 space-y-1 text-xs">
                  {folders.length === 0 ? (
                    <button
                      onClick={() => {
                        setShowFolderMenu(false);
                        openNewFolder();
                      }}
                      className="flex w-full items-center gap-2 rounded-nav px-2.5 py-2 text-ink hover:bg-surface2"
                    >
                      <FolderPlus className="w-3.5 h-3.5 text-brand-text" />
                      Create a folder
                    </button>
                  ) : (
                    folders.map((f) => {
                      const inside = (setData.folder_ids || []).includes(f.id);
                      return (
                        <label
                          key={f.id}
                          className="flex items-center justify-between gap-2 rounded-nav px-2.5 py-1.5 text-ink hover:bg-surface2 cursor-pointer"
                        >
                          <span className="truncate">{f.name}</span>
                          <input
                            type="checkbox"
                            checked={inside}
                            onChange={async () => {
                              if (inside) await api.removeSetFromFolder(f.id, id);
                              else await api.addSetToFolder(f.id, id);
                              await refreshFolders();
                              await refresh();
                            }}
                            className="accent-brand"
                          />
                        </label>
                      );
                    })
                  )}
                </div>
              )}
            </div>
            <Button variant="secondary" size="sm" onClick={() => setShowBulk(true)}>
              <Upload className="w-3.5 h-3.5 text-brand-text" />
              Import
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handlePregenerate}
              disabled={pregenerating || cards.length === 0}
            >
              {pregenerating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" />
              ) : (
                <DownloadCloud className="w-3.5 h-3.5 text-brand-text" />
              )}
              {pregenerating ? "Caching..." : "Cache Audio"}
            </Button>
          </div>
        </div>

        {pregenResult && (
          <div className="inline-flex items-center gap-2 rounded-chip border border-ok/30 bg-ok-soft px-3.5 py-1.5 text-xs font-medium text-ok">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {pregenResult}
          </div>
        )}
      </div>

      {/* Quizlet-style ModeTiles (rounded-tile 12px) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <ModeTile
          icon={<StudyIcon name="flashcards" size={20} />}
          label="Flashcards"
          accent="brand"
          onClick={() => navigate(`/sets/${id}/flashcards`)}
          disabled={cards.length === 0}
        />
        <ModeTile
          icon={<StudyIcon name="learn" size={20} />}
          label="Learn"
          accent="brand"
          onClick={() => navigate(`/sets/${id}/learn`)}
          disabled={!canQuiz}
        />
        <ModeTile
          icon={<StudyIcon name="listening" size={20} />}
          label="Listening Quiz"
          accent="ok"
          onClick={() => navigate(`/sets/${id}/listening`)}
          disabled={!canQuiz}
        />
        <ModeTile
          icon={<StudyIcon name="podcast" size={20} />}
          label="Podcast Studio"
          accent="star"
          onClick={() => navigate(`/sets/${id}/podcasts`)}
          disabled={cards.length === 0}
        />
      </div>

      {/* Interactive Mini-Flashcard (signature Quizlet / Quenti preview) */}
      {miniCard && (
        <div className="space-y-3" data-testid="mini-flashcard-section">
          <div
            className="perspective-1200 cursor-pointer select-none"
            onClick={() => setMiniFlipped((v) => !v)}
            data-testid="mini-flashcard"
          >
            <div
              className={`relative h-72 w-full preserve-3d transition-transform duration-500 ${
                miniFlipped ? "rotate-y-180" : ""
              }`}
            >
              {/* Front */}
              <div className="backface-hidden absolute inset-0 rounded-2xl border border-line bg-surface p-8 flex flex-col items-center justify-center shadow-card-dark">
                <div className="absolute top-4 right-4 flex items-center gap-1.5">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      playWordAudio({ text: miniCard.korean, cardId: miniCard.id });
                    }}
                    className="rounded-lg p-2 text-muted hover:bg-surface2 hover:text-ink transition"
                    aria-label="Play mini card audio"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleStar(miniCard);
                    }}
                    className={`rounded-lg p-2 transition ${
                      miniCard.starred ? "text-star" : "text-muted hover:bg-surface2 hover:text-ink"
                    }`}
                    aria-label={miniCard.starred ? "Unstar card" : "Star card"}
                  >
                    <Star className={`w-4 h-4 ${miniCard.starred ? "fill-current" : ""}`} />
                  </button>
                </div>

                <div className="text-5xl font-bold text-ink text-center">{miniCard.korean}</div>
                {miniCard.romanization && (
                  <div className="text-sm text-muted mt-3">{miniCard.romanization}</div>
                )}
                <div className="absolute bottom-4 text-[11px] text-muted">
                  Space to flip · ← / → navigate · A audio
                </div>
              </div>

              {/* Back */}
              <div className="backface-hidden rotate-y-180 absolute inset-0 rounded-2xl border border-brand/40 bg-surface p-8 flex flex-col items-center justify-center shadow-card-dark">
                <div className="text-3xl font-bold text-ink text-center">{miniCard.english}</div>
                {miniCard.example && (
                  <div className="text-sm text-muted mt-3 text-center max-w-lg">
                    {miniCard.example}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between px-1">
            <div className="w-24 text-xs text-muted font-medium">
              {miniCard.familiarity === 2
                ? "Mastered"
                : miniCard.familiarity === 1
                ? "Familiar"
                : "Not studied"}
            </div>
            <div className="flex items-center gap-4">
              <button
                onClick={() => {
                  setMiniFlipped(false);
                  setMiniIdx((i) => (i - 1 + cards.length) % cards.length);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-ink hover:border-brand transition"
                aria-label="Previous preview card"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-semibold text-ink tabular-nums">
                {miniIdx + 1} / {cards.length}
              </span>
              <button
                onClick={() => {
                  setMiniFlipped(false);
                  setMiniIdx((i) => (i + 1) % cards.length);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-ink hover:border-brand transition"
                aria-label="Next preview card"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="w-24 flex justify-end">
              <button
                onClick={() => navigate(`/sets/${id}/flashcards`)}
                className="inline-flex items-center gap-1 rounded-lg p-2 text-muted hover:bg-surface2 hover:text-ink transition"
                title="Open fullscreen flashcards"
                aria-label="Fullscreen flashcards"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Terms section */}
      <div className="space-y-4 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-ink">
            Terms in this set ({cards.length})
          </h2>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search terms..."
              className="w-full rounded-lg border border-line bg-surface pl-9 pr-3 py-1.5 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none"
            />
          </div>
        </div>

        {/* Filter pills */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "all", label: `All (${counts.all})` },
              { id: "starred", label: `Starred (${counts.starred})` },
              { id: "learning", label: `Still learning (${counts.learning})` },
              { id: "mastered", label: `Mastered (${counts.mastered})` },
              { id: "new", label: `Not studied (${counts.new})` },
            ] as Array<{ id: FilterMode; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition ${
                filter === f.id
                  ? "bg-brand text-white border-brand"
                  : "bg-surface text-muted border-line hover:text-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Term rows with inline edit & star */}
        <div className="space-y-2.5">
          {filteredCards.map((card) => {
            const isEditing = editingId === card.id;
            return (
              <div
                key={card.id}
                className="rounded-xl border border-line bg-surface p-4 shadow-card transition"
                data-testid={`card-row-${card.id}`}
              >
                {isEditing ? (
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                    <input
                      value={editDraft.korean}
                      onChange={(e) => setEditDraft({ ...editDraft, korean: e.target.value })}
                      className="md:col-span-3 rounded-lg border border-brand bg-canvas px-3 py-2 text-sm text-ink focus:outline-none"
                      placeholder="Korean"
                      aria-label="Edit Korean"
                    />
                    <input
                      value={editDraft.english}
                      onChange={(e) => setEditDraft({ ...editDraft, english: e.target.value })}
                      className="md:col-span-3 rounded-lg border border-brand bg-canvas px-3 py-2 text-sm text-ink focus:outline-none"
                      placeholder="English"
                      aria-label="Edit English"
                    />
                    <input
                      value={editDraft.romanization}
                      onChange={(e) => setEditDraft({ ...editDraft, romanization: e.target.value })}
                      className="md:col-span-2 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                      placeholder="Romanization"
                    />
                    <input
                      value={editDraft.example}
                      onChange={(e) => setEditDraft({ ...editDraft, example: e.target.value })}
                      className="md:col-span-3 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                      placeholder="Example"
                    />
                    <div className="md:col-span-1 flex items-center justify-end gap-1">
                      <button
                        onClick={() => saveEdit(card.id)}
                        className="rounded-lg bg-ok p-2 text-white hover:opacity-90"
                        aria-label="Save card edit"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className="rounded-lg bg-surface2 p-2 text-muted hover:text-ink"
                        aria-label="Cancel card edit"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-4">
                    <div className="w-full sm:w-52 shrink-0 sm:border-r sm:border-line sm:pr-4">
                      <div className="text-lg font-bold text-ink">{card.korean}</div>
                      {card.romanization && (
                        <div className="text-xs text-muted">{card.romanization}</div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-ink">{card.english}</div>
                      {card.example && (
                        <div className="text-xs text-muted mt-0.5">{card.example}</div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`mr-1.5 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          card.familiarity === 2 || card.mastery_status === "mastered"
                            ? "bg-ok-soft text-ok"
                            : card.familiarity === 1 || card.mastery_status === "learning"
                            ? "bg-brand-soft text-indigo-600 dark:text-indigo-300"
                            : "bg-surface2 text-muted"
                        }`}
                      >
                        {card.familiarity === 2
                          ? "Mastered"
                          : card.familiarity === 1
                          ? "Familiar"
                          : "New"}
                      </span>
                      <button
                        onClick={() => playWordAudio({ text: card.korean, cardId: card.id })}
                        className="rounded-lg p-2 text-muted hover:bg-surface2 hover:text-ink transition"
                        aria-label={`Play audio for ${card.korean}`}
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => toggleStar(card)}
                        className={`rounded-lg p-2 transition ${
                          card.starred ? "text-star" : "text-muted hover:bg-surface2 hover:text-ink"
                        }`}
                        aria-label={`Star ${card.korean}`}
                      >
                        <Star className={`w-4 h-4 ${card.starred ? "fill-current" : ""}`} />
                      </button>
                      <button
                        onClick={() => startEdit(card)}
                        className="rounded-lg p-2 text-muted hover:bg-surface2 hover:text-ink transition"
                        aria-label={`Edit ${card.korean}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteCard(card.id)}
                        className="rounded-lg p-2 text-muted hover:bg-bad-soft hover:text-bad transition"
                        aria-label={`Delete ${card.korean}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Inline add card row */}
        <form
          onSubmit={handleAddCard}
          className="rounded-xl border border-dashed border-line bg-surface/70 p-4 space-y-3"
        >
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">
            Add a new term
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <input
              value={korean}
              onChange={(e) => setKorean(e.target.value)}
              placeholder="Korean (e.g., 도서관)"
              className="md:col-span-3 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              required
            />
            <input
              value={english}
              onChange={(e) => setEnglish(e.target.value)}
              placeholder="English meaning (e.g., Library)"
              className="md:col-span-3 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              required
            />
            <input
              value={romanization}
              onChange={(e) => setRomanization(e.target.value)}
              placeholder="Romanization"
              className="md:col-span-2 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
            <input
              value={example}
              onChange={(e) => setExample(e.target.value)}
              placeholder="Example sentence"
              className="md:col-span-3 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
            <button
              type="submit"
              disabled={adding || !korean.trim() || !english.trim()}
              className="md:col-span-1 inline-flex items-center justify-center gap-1 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-40 transition"
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
          </div>
        </form>
      </div>

      {/* Import flashcards modal (Knowt-inspired minimal layout) */}
      {showBulk && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Import flashcards"
        >
          <div className="w-full max-w-xl rounded-2xl border border-line bg-surface p-6 shadow-card-dark space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-ink">Import flashcards</h2>
                <p className="text-sm text-muted mt-1 leading-snug">
                  Paste rows from a doc or a spreadsheet, then pick how they split.
                </p>
              </div>
              <button
                onClick={() => setShowBulk(false)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line text-muted hover:bg-surface2 hover:text-ink transition"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <BulkPasteEditor
              rawText={bulkText}
              onRawTextChange={setBulkText}
              termDelimiter={termDelim}
              onTermDelimiterChange={setTermDelim}
              customTermDelimiter={customTermDelim}
              onCustomTermDelimiterChange={setCustomTermDelim}
              cardDelimiter={cardDelim}
              onCardDelimiterChange={setCardDelim}
              customCardDelimiter={customCardDelim}
              onCustomCardDelimiterChange={setCustomCardDelim}
              swapColumns={swapCols}
              onSwapColumnsChange={setSwapCols}
              stripNumbering={stripNum}
              onStripNumberingChange={setStripNum}
              previewOpen={showImportPreview}
              onPreviewOpenChange={setShowImportPreview}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2.5 text-xs text-muted" data-testid="bulk-preview-count">
                {!bulkText.trim() ? (
                  <span>Nothing pasted yet</span>
                ) : bulkParsed.length === 0 ? (
                  <span>No cards matched — check separator</span>
                ) : (
                  <>
                    <span className="font-medium text-ink">
                      {bulkParsed.length} card{bulkParsed.length === 1 ? "" : "s"} ready
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowImportPreview((v) => !v)}
                      className="font-medium text-brand-text hover:underline"
                    >
                      {showImportPreview ? "Hide preview" : "Preview"}
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleBulkCommit(false)}
                  disabled={bulkSaving || bulkParsed.length === 0}
                  className={`inline-flex items-center gap-1.5 rounded-action px-4 py-2 text-xs font-semibold transition ${
                    bulkParsed.length === 0 || bulkSaving
                      ? "bg-surface2 text-muted cursor-not-allowed opacity-60"
                      : "bg-brand text-brand-ink hover:bg-brand-hover"
                  }`}
                >
                  {bulkSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Add to bottom
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkCommit(true)}
                  disabled={bulkSaving || bulkParsed.length === 0}
                  className={`inline-flex items-center gap-1.5 rounded-action px-4 py-2 text-xs font-semibold transition ${
                    bulkParsed.length === 0 || bulkSaving
                      ? "bg-surface2 text-muted cursor-not-allowed opacity-60"
                      : "bg-surface2 border border-line text-ink hover:border-bad hover:text-bad"
                  }`}
                >
                  Replace entire set
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
