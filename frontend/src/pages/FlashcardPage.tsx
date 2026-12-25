import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ChevronLeft,
  ChevronRight,
  Volume2,
  Shuffle,
  Check,
  X,
  RotateCcw,
  Loader2,
  Star,
  Lightbulb,
  Undo2,
  Play,
  Pause,
  Pencil,
  SlidersHorizontal,
  Brain,
} from "lucide-react";
import { StudyIcon } from "../components/icons/StudyIcon";
import { api } from "../api";
import type { Card, StudySetDetail } from "../types";
import { playWordAudio, prefetchWordAudio } from "../audioHelper";
import { Button, StatusPill } from "../components/ui";

interface HistoryEntry {
  index: number;
  cardId: number;
  prevStatus: "new" | "learning" | "mastered";
  prevFamiliarity: number;
  decision: "learning" | "mastered";
}

export default function FlashcardPage() {
  const { setId } = useParams();
  const navigate = useNavigate();
  const id = Number(setId);

  const [setData, setSetData] = useState<StudySetDetail | null>(null);
  const [deck, setDeck] = useState<Card[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [slideDir, setSlideDir] = useState<"left" | "right" | null>(null);
  const [trackProgress, setTrackProgress] = useState(true);
  const [stillLearningIds, setStillLearningIds] = useState<Set<number>>(new Set());
  const [knowIds, setKnowIds] = useState<Set<number>>(new Set());
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [sessionDone, setSessionDone] = useState(false);

  const [koreanFirst, setKoreanFirst] = useState(true);
  const [starredOnly, setStarredOnly] = useState(false);
  const [speed, setSpeed] = useState(1.0);
  const [playing, setPlaying] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState({ korean: "", english: "", romanization: "" });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getSet(id)
      .then((data) => {
        setSetData(data);
        setDeck(data.cards);
      })
      .finally(() => setLoading(false));
  }, [id]);

  const activeDeck = useMemo(() => {
    if (!starredOnly) return deck;
    return deck.filter((c) => c.starred);
  }, [deck, starredOnly]);

  const current = !sessionDone ? activeDeck[index] || null : null;

  useEffect(() => {
    const next = activeDeck[index + 1];
    if (next) prefetchWordAudio({ text: next.korean, cardId: next.id, speed });
  }, [activeDeck, index, speed]);

  // Auto-play loop
  useEffect(() => {
    if (!autoPlay || !current || editing) return;
    let cancelled = false;
    setFlipped(false);
    playWordAudio({ text: current.korean, cardId: current.id, speed });
    const t1 = window.setTimeout(() => {
      if (!cancelled) setFlipped(true);
    }, 1800);
    const t2 = window.setTimeout(() => {
      if (!cancelled) {
        setFlipped(false);
        if (index < activeDeck.length - 1) setIndex((i) => i + 1);
        else setAutoPlay(false);
      }
    }, 3800);
    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [autoPlay, current?.id, index, activeDeck.length, editing, speed]);

  function handlePlay(card: Card | null = current) {
    if (!card) return;
    playWordAudio({
      text: card.korean,
      cardId: card.id,
      speed,
      onStart: () => setPlaying(true),
      onEnd: () => setPlaying(false),
    });
  }

  async function toggleStar() {
    if (!current) return;
    const updated = await api.updateCard(current.id, { starred: !current.starred });
    setDeck((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  }

  function startQuickEdit() {
    if (!current) return;
    setEditDraft({
      korean: current.korean,
      english: current.english,
      romanization: current.romanization || "",
    });
    setEditing(true);
  }

  async function saveQuickEdit() {
    if (!current || !editDraft.korean.trim() || !editDraft.english.trim()) return;
    const updated = await api.updateCard(current.id, {
      korean: editDraft.korean.trim(),
      english: editDraft.english.trim(),
      romanization: editDraft.romanization.trim(),
    });
    setDeck((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    setEditing(false);
  }

  async function markCard(decision: "learning" | "mastered") {
    if (!current || slideDir) return;
    const target = current;
    const prevIdx = index;

    setSlideDir(decision === "learning" ? "left" : "right");
    setHistory((h) => [
      ...h,
      {
        index: prevIdx,
        cardId: target.id,
        prevStatus: target.mastery_status,
        prevFamiliarity: target.familiarity,
        decision,
      },
    ]);

    if (decision === "learning") {
      setStillLearningIds((s) => new Set(s).add(target.id));
      setKnowIds((s) => {
        const next = new Set(s);
        next.delete(target.id);
        return next;
      });
    } else {
      setKnowIds((s) => new Set(s).add(target.id));
      setStillLearningIds((s) => {
        const next = new Set(s);
        next.delete(target.id);
        return next;
      });
    }

    api
      .updateProgress(target.id, {
        mode: "flashcard",
        correct: decision === "mastered",
        mastery_status: decision,
        familiarity: decision === "mastered" ? 2 : 1,
      })
      .then((updated) => {
        setDeck((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      });

    window.setTimeout(() => {
      setSlideDir(null);
      setFlipped(false);
      setShowHint(false);
      if (prevIdx >= activeDeck.length - 1) {
        setSessionDone(true);
      } else {
        setIndex(prevIdx + 1);
      }
    }, 180);
  }

  async function handleUndo() {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setSessionDone(false);
    setIndex(last.index);
    setFlipped(false);
    setShowHint(false);
    setStillLearningIds((s) => {
      const next = new Set(s);
      next.delete(last.cardId);
      return next;
    });
    setKnowIds((s) => {
      const next = new Set(s);
      next.delete(last.cardId);
      return next;
    });
    const updated = await api.updateCard(last.cardId, {
      mastery_status: last.prevStatus,
      familiarity: last.prevFamiliarity,
    });
    setDeck((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  }

  function shuffleDeck() {
    setDeck((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
    setIndex(0);
    setFlipped(false);
    setShowHint(false);
    setSessionDone(false);
  }

  function focusStillLearning() {
    const missed = deck.filter((c) => stillLearningIds.has(c.id));
    if (missed.length === 0) return;
    setDeck(missed);
    setStillLearningIds(new Set());
    setKnowIds(new Set());
    setHistory([]);
    setIndex(0);
    setFlipped(false);
    setSessionDone(false);
  }

  function restartAll() {
    if (setData) setDeck(setData.cards);
    setStillLearningIds(new Set());
    setKnowIds(new Set());
    setHistory([]);
    setIndex(0);
    setFlipped(false);
    setShowHint(false);
    setSessionDone(false);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (editing || showOptions) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (!sessionDone) setFlipped((v) => !v);
      } else if (e.code === "ArrowRight") {
        if (trackProgress && !sessionDone) markCard("mastered");
        else {
          setFlipped(false);
          setIndex((i) => Math.min(activeDeck.length - 1, i + 1));
        }
      } else if (e.code === "ArrowLeft") {
        if (trackProgress && !sessionDone) markCard("learning");
        else {
          setFlipped(false);
          setIndex((i) => Math.max(0, i - 1));
        }
      } else if (e.key.toLowerCase() === "a") {
        handlePlay();
      } else if (e.key.toLowerCase() === "h") {
        setShowHint((v) => !v);
      } else if (e.key === "1") {
        markCard("learning");
      } else if (e.key === "2") {
        markCard("mastered");
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-muted gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-brand" />
        Loading flashcards...
      </div>
    );
  }

  const totalCount = activeDeck.length || 1;
  const pct = sessionDone ? 100 : Math.round(((index + 1) / totalCount) * 100);
  const knowPct = Math.round((knowIds.size / Math.max(1, knowIds.size + stillLearningIds.size)) * 100);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Distraction-free Quizlet study header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-sm font-bold text-ink">
          <StudyIcon name="flashcards" size={22} />
          <span>Flashcards</span>
        </div>

        <div className="text-center">
          <div className="text-sm font-bold text-ink tabular-nums">
            {sessionDone ? `${activeDeck.length} / ${activeDeck.length}` : `${Math.min(index + 1, activeDeck.length)} / ${activeDeck.length}`}
          </div>
          <div className="text-[11px] text-muted truncate max-w-[240px]">
            {setData?.title}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowOptions((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-brand transition"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Options
          </button>
          <button
            onClick={() => navigate(`/sets/${id}`)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-ink transition"
            aria-label="Exit flashcards"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-1 w-full rounded-full bg-surface2 overflow-hidden">
        <div className="h-full bg-brand transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>

      {/* Two-pile Track Progress counters */}
      {trackProgress && !sessionDone && (
        <div className="flex items-center justify-between text-xs font-bold">
          <div
            className="inline-flex items-center gap-2 rounded-full border border-bad/40 bg-bad-soft px-3.5 py-1 text-bad"
            data-testid="still-learning-counter"
          >
            <span className="tabular-nums">{stillLearningIds.size}</span>
            <span>Still learning</span>
          </div>
          <div
            className="inline-flex items-center gap-2 rounded-full border border-ok/40 bg-ok-soft px-3.5 py-1 text-ok"
            data-testid="know-counter"
          >
            <span>Know</span>
            <span className="tabular-nums">{knowIds.size}</span>
          </div>
        </div>
      )}

      {/* Options modal */}
      {showOptions && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 space-y-5 shadow-card-dark">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">Flashcard Options</h2>
              <button onClick={() => setShowOptions(false)} className="text-muted hover:text-ink">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <label className="flex items-center justify-between">
                <span className="text-ink font-medium">Track progress (Still learning / Know)</span>
                <input
                  type="checkbox"
                  checked={trackProgress}
                  onChange={(e) => setTrackProgress(e.target.checked)}
                  className="w-4 h-4 accent-brand"
                />
              </label>
              <label className="flex items-center justify-between">
                <span className="text-ink font-medium">Study starred only</span>
                <input
                  type="checkbox"
                  checked={starredOnly}
                  onChange={(e) => {
                    setStarredOnly(e.target.checked);
                    setIndex(0);
                    setFlipped(false);
                    setSessionDone(false);
                  }}
                  className="w-4 h-4 accent-brand"
                />
              </label>
              <div className="flex items-center justify-between">
                <span className="text-ink font-medium">Front side</span>
                <button
                  onClick={() => setKoreanFirst((v) => !v)}
                  className="rounded-lg border border-line bg-canvas px-3 py-1 text-xs font-semibold text-ink"
                >
                  {koreanFirst ? "Korean → English" : "English → Korean"}
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink font-medium">Audio speed</span>
                <div className="flex gap-1.5">
                  {[0.75, 1.0, 1.2].map((s) => (
                    <button
                      key={s}
                      onClick={() => setSpeed(s)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold border ${
                        speed === s
                          ? "bg-brand text-white border-brand"
                          : "border-line text-muted hover:text-ink"
                      }`}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <button
              onClick={() => setShowOptions(false)}
              className="w-full rounded-xl bg-brand py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Completion screen (Quizlet 2-column donut + pill CTAs) */}
      {sessionDone || !current ? (
        <div className="space-y-8 py-4">
          <h2 className="text-3xl font-bold text-ink leading-tight max-w-lg">
            {stillLearningIds.size === 0
              ? "Nice work! You’ve sorted through all the cards."
              : "Good progress! Focus on the ones you missed."}
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            <div className="space-y-4">
              <div className="text-sm font-bold text-ink">How you're doing</div>
              <div className="flex items-center gap-6">
                <div className="relative h-28 w-28 shrink-0">
                  <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke="var(--bg-surface2)"
                      strokeWidth="12"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke={stillLearningIds.size === 0 ? "var(--accent-ok)" : "var(--accent-brand)"}
                      strokeWidth="12"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 40}
                      strokeDashoffset={
                        2 * Math.PI * 40 * (1 - Math.max(0, Math.min(100, knowPct)) / 100)
                      }
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    {stillLearningIds.size === 0 ? (
                      <Check className="w-9 h-9 text-ok stroke-[3]" />
                    ) : (
                      <span className="text-xl font-extrabold text-ink tabular-nums">{knowPct}%</span>
                    )}
                  </div>
                </div>

                <div className="flex-1 space-y-2.5">
                  <StatusPill label="Know" value={knowIds.size} tone="ok" className="w-full" />
                  <StatusPill label="Still learning" value={stillLearningIds.size} tone="bad" className="w-full" />
                  <StatusPill
                    label="Terms remaining"
                    value={Math.max(0, activeDeck.length - knowIds.size - stillLearningIds.size)}
                    tone="neutral"
                    className="w-full"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-sm font-bold text-ink">Next steps</div>
              {stillLearningIds.size > 0 && (
                <Button size="lg" onClick={focusStillLearning} className="w-full">
                  Focus on {stillLearningIds.size} Still learning
                </Button>
              )}
              <Button
                variant={stillLearningIds.size > 0 ? "secondary" : "primary"}
                size="lg"
                onClick={() => navigate(`/sets/${id}/learn`)}
                className="w-full"
              >
                <Brain className="w-4 h-4" />
                Practice with questions
              </Button>
              <Button variant="secondary" size="lg" onClick={restartAll} className="w-full">
                <RotateCcw className="w-4 h-4" />
                Restart Flashcards
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Main Flip Card */}
          <div
            className={`perspective-1200 select-none ${
              slideDir === "left"
                ? "anim-slide-left"
                : slideDir === "right"
                ? "anim-slide-right"
                : "anim-card-enter"
            }`}
            onClick={() => !editing && setFlipped((v) => !v)}
            data-testid="flashcard"
          >
            <div
              className={`relative h-96 w-full preserve-3d transition-transform duration-500 cursor-pointer ${
                flipped ? "rotate-y-180" : ""
              }`}
            >
              {/* Front */}
              <div className="backface-hidden absolute inset-0 rounded-2xl border border-line bg-surface p-8 flex flex-col items-center justify-center shadow-card-dark">
                <div className="absolute top-4 left-5 flex items-center gap-2">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowHint((v) => !v);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      showHint
                        ? "bg-brand-soft text-indigo-600 dark:text-indigo-300"
                        : "text-muted hover:bg-surface2 hover:text-ink"
                    }`}
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    {showHint
                      ? current.romanization ||
                        (() => {
                          const en = current.english.trim();
                          const showLen = en.toLowerCase().startsWith("to ")
                            ? Math.min(en.length, 5)
                            : Math.max(2, Math.ceil(en.length / 2));
                          return `${en.slice(0, showLen)}...`;
                        })()
                      : "Get a hint"}
                  </button>
                </div>

                <div className="absolute top-4 right-4 flex items-center gap-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlay(current);
                    }}
                    className={`rounded-lg p-2 transition ${
                      playing ? "text-brand bg-brand-soft" : "text-muted hover:bg-surface2 hover:text-ink"
                    }`}
                    aria-label="Play pronunciation"
                  >
                    <Volume2 className="w-5 h-5" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      startQuickEdit();
                    }}
                    className="rounded-lg p-2 text-muted hover:bg-surface2 hover:text-ink transition"
                    aria-label="Edit card"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleStar();
                    }}
                    className={`rounded-lg p-2 transition ${
                      current.starred ? "text-star" : "text-muted hover:bg-surface2 hover:text-ink"
                    }`}
                    aria-label="Star card"
                  >
                    <Star className={`w-4 h-4 ${current.starred ? "fill-current" : ""}`} />
                  </button>
                </div>

                {editing ? (
                  <div
                    className="w-full max-w-md space-y-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      value={editDraft.korean}
                      onChange={(e) => setEditDraft({ ...editDraft, korean: e.target.value })}
                      className="w-full rounded-lg border border-brand bg-canvas px-3 py-2 text-base font-bold text-ink"
                      placeholder="Korean"
                    />
                    <input
                      value={editDraft.english}
                      onChange={(e) => setEditDraft({ ...editDraft, english: e.target.value })}
                      className="w-full rounded-lg border border-brand bg-canvas px-3 py-2 text-sm text-ink"
                      placeholder="English"
                    />
                    <input
                      value={editDraft.romanization}
                      onChange={(e) => setEditDraft({ ...editDraft, romanization: e.target.value })}
                      className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                      placeholder="Romanization"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setEditing(false)}
                        className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-muted"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={saveQuickEdit}
                        className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-center space-y-3">
                    <div className={`font-bold text-ink ${koreanFirst ? "text-5xl" : "text-3xl"}`}>
                      {koreanFirst ? current.korean : current.english}
                    </div>
                  </div>
                )}

                <div className="absolute bottom-4 text-xs text-muted">
                  Click or press Space to flip
                </div>
              </div>

              {/* Back */}
              <div className="backface-hidden rotate-y-180 absolute inset-0 rounded-2xl border border-brand/40 bg-surface p-8 flex flex-col items-center justify-center shadow-card-dark">
                <div className="absolute top-4 right-4 flex items-center gap-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlay(current);
                    }}
                    className="rounded-lg p-2 text-muted hover:bg-surface2 hover:text-ink transition"
                    aria-label="Play pronunciation"
                  >
                    <Volume2 className="w-5 h-5" />
                  </button>
                </div>

                <div className="text-center space-y-3">
                  <div className={`font-bold text-ink ${koreanFirst ? "text-4xl" : "text-5xl"}`}>
                    {koreanFirst ? current.english : current.korean}
                  </div>
                  {current.romanization && (
                    <div className="text-sm text-muted">{current.romanization}</div>
                  )}
                  {current.example && (
                    <div className="text-sm text-ink/80 pt-2 max-w-md">{current.example}</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Primary grading / nav row */}
          {trackProgress ? (
            <div className="flex items-center justify-center gap-4 pt-1">
              <button
                onClick={() => markCard("learning")}
                className="flex h-12 w-36 items-center justify-center gap-2 rounded-full border-2 border-bad/50 bg-surface text-bad font-bold text-sm hover:bg-bad-soft transition"
                aria-label="Still learning"
              >
                <X className="w-4 h-4" />
                Still learning
              </button>
              <button
                onClick={() => markCard("mastered")}
                className="flex h-12 w-36 items-center justify-center gap-2 rounded-full border-2 border-ok/50 bg-surface text-ok font-bold text-sm hover:bg-ok-soft transition"
                aria-label="Know it"
              >
                <Check className="w-4 h-4" />
                Know it
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-5 pt-1">
              <button
                onClick={() => {
                  setFlipped(false);
                  setShowHint(false);
                  setIndex((i) => Math.max(0, i - 1));
                }}
                disabled={index === 0}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink disabled:opacity-30"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                onClick={() => {
                  setFlipped(false);
                  setShowHint(false);
                  setIndex((i) => Math.min(activeDeck.length - 1, i + 1));
                }}
                disabled={index >= activeDeck.length - 1}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink disabled:opacity-30"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          )}

          {/* Bottom control dock */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line text-xs">
            <div className="flex items-center gap-2">
              <button
                onClick={handleUndo}
                disabled={history.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold text-muted hover:bg-surface2 hover:text-ink disabled:opacity-35 transition"
                data-testid="undo-button"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Undo
              </button>
              <button
                onClick={() => setAutoPlay((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                  autoPlay
                    ? "bg-brand text-white"
                    : "text-muted hover:bg-surface2 hover:text-ink"
                }`}
              >
                {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                Auto-play
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={shuffleDeck}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold text-muted hover:bg-surface2 hover:text-ink transition"
              >
                <Shuffle className="w-3.5 h-3.5" />
                Shuffle
              </button>
              <button
                onClick={() => {
                  setStarredOnly((v) => !v);
                  setIndex(0);
                  setFlipped(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                  starredOnly ? "text-star bg-surface2" : "text-muted hover:bg-surface2 hover:text-ink"
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${starredOnly ? "fill-current" : ""}`} />
                Starred
              </button>
            </div>
          </div>

          <p className="text-center text-[11px] text-muted">
            Shortcuts: Space flip · ← Still learning · → Know · A audio · H hint · Ctrl+Z undo
          </p>
        </>
      )}
    </div>
  );
}
