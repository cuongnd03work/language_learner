import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Volume2,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Loader2,
  SlidersHorizontal,
  X,
  Star,
  Headphones,
  ArrowRight,
} from "lucide-react";
import { StudyIcon } from "../components/icons/StudyIcon";
import { api } from "../api";
import type { Card, StudySetDetail } from "../types";
import { playWordAudio, prefetchWordAudio } from "../audioHelper";
import { gradeAnswer } from "../utils/grading";

type QuestionKind = "mc" | "written" | "listening";
type AnswerDir = "english" | "korean" | "both";

interface LearnOptions {
  answerDir: AnswerDir;
  enableMc: boolean;
  enableWritten: boolean;
  enableListening: boolean;
  roundSize: number;
  starredOnly: boolean;
  autoPlayAudio: boolean;
  retypeMissed: boolean;
}

interface LearnQuestion {
  card: Card;
  kind: QuestionKind;
  answerInKorean: boolean;
  options: Card[];
}

const DEFAULT_OPTIONS: LearnOptions = {
  answerDir: "english",
  enableMc: true,
  enableWritten: true,
  enableListening: false,
  roundSize: 7,
  starredOnly: false,
  autoPlayAudio: true,
  retypeMissed: true,
};

function buildOptions(target: Card, pool: Card[]): Card[] {
  const others = pool.filter((c) => c.id !== target.id);
  const shuffled = [...others].sort(() => Math.random() - 0.5).slice(0, 3);
  return [...shuffled, target].sort(() => Math.random() - 0.5);
}

function chooseKindAndDir(
  familiarity: number,
  opts: LearnOptions
): { kind: QuestionKind; answerInKorean: boolean } {
  const enabled: QuestionKind[] = [];
  if (opts.enableMc) enabled.push("mc");
  if (opts.enableWritten) enabled.push("written");
  if (opts.enableListening) enabled.push("listening");
  if (enabled.length === 0) enabled.push("mc");

  let kind: QuestionKind;
  if (familiarity >= 1) {
    if (opts.enableWritten) {
      kind = "written";
    } else if (opts.enableListening && Math.random() < 0.5) {
      kind = "listening";
    } else {
      kind = enabled[0];
    }
  } else {
    if (opts.enableMc && opts.enableListening) {
      kind = Math.random() < 0.35 ? "listening" : "mc";
    } else if (opts.enableMc) {
      kind = "mc";
    } else if (opts.enableListening) {
      kind = "listening";
    } else {
      kind = "written";
    }
  }

  let answerInKorean = opts.answerDir === "korean";
  if (opts.answerDir === "both") {
    answerInKorean = Math.random() < 0.5;
  }
  if (kind === "listening") answerInKorean = false;
  return { kind, answerInKorean };
}

function computeNextFamiliarity(
  card: Card,
  isCorrect: boolean,
  questionKind: QuestionKind
): number {
  if (!isCorrect) return 0;
  if (questionKind === "written") return 2;
  return Math.min(2, card.familiarity + 1);
}

const MAX_VISIBLE_SEGMENTS = 6;

export default function LearnPage() {
  const { setId } = useParams();
  const navigate = useNavigate();
  const id = Number(setId);

  const [setData, setSetData] = useState<StudySetDetail | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [options, setOptions] = useState<LearnOptions>(DEFAULT_OPTIONS);
  const [showOptions, setShowOptions] = useState(false);

  const [activeRoundIdx, setActiveRoundIdx] = useState(0);
  const [roundCardIds, setRoundCardIds] = useState<number[]>([]);
  const [queue, setQueue] = useState<LearnQuestion[]>([]);
  const [roundStudied, setRoundStudied] = useState<Card[]>([]);
  const [phase, setPhase] = useState<"question" | "checkpoint" | "complete">("question");

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [retypeInput, setRetypeInput] = useState("");
  const [retypeError, setRetypeError] = useState(false);
  const [needsRetype, setNeedsRetype] = useState(false);
  const [feedback, setFeedback] = useState<{
    status: "idle" | "correct" | "wrong" | "overridden";
    closeMatch?: boolean;
    gaveUp?: boolean;
    nextFamiliarity?: number;
  }>({ status: "idle" });
  const [loading, setLoading] = useState(true);

  const studyPool = useMemo(
    () => (options.starredOnly ? cards.filter((c) => c.starred) : cards),
    [cards, options.starredOnly]
  );

  const stats = useMemo(() => {
    let mastered = 0;
    let familiar = 0;
    let remaining = 0;
    for (const c of studyPool) {
      if (c.familiarity >= 2) mastered++;
      else if (c.familiarity === 1) familiar++;
      else remaining++;
    }
    return { total: studyPool.length, mastered, familiar, remaining };
  }, [studyPool]);

  const totalRounds = Math.max(1, Math.ceil(studyPool.length / options.roundSize));
  const currentRoundDisplay = Math.min(totalRounds, activeRoundIdx + 1);

  const cardById = useMemo(() => {
    const map = new Map<number, Card>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  const roundCards = useMemo(
    () => roundCardIds.map((cid) => cardById.get(cid)).filter((c): c is Card => Boolean(c)),
    [roundCardIds, cardById]
  );

  const roundMasteredCount = useMemo(
    () => roundCards.filter((c) => c.familiarity >= 2).length,
    [roundCards]
  );

  const hasMoreUnmastered = useMemo(
    () => studyPool.some((c) => c.familiarity < 2),
    [studyPool]
  );

  function startRound(sourceCards: Card[], opts: LearnOptions) {
    const pool = opts.starredOnly ? sourceCards.filter((c) => c.starred) : sourceCards;
    const totalR = Math.max(1, Math.ceil(pool.length / opts.roundSize));
    const unmastered = pool.filter((c) => c.familiarity < 2);
    if (unmastered.length === 0) {
      setActiveRoundIdx(totalR);
      setRoundCardIds([]);
      setQueue([]);
      setPhase("complete");
      return;
    }

    const masteredBefore = pool.length - unmastered.length;
    const computedRoundIdx = Math.min(totalR - 1, Math.floor(masteredBefore / opts.roundSize));

    // Prioritize familiar (1) cards FIRST so resuming a partially finished round finishes them immediately
    const prioritized = [...unmastered].sort(
      (a, b) => b.familiarity - a.familiarity || Math.random() - 0.5
    );
    const slice = prioritized.slice(0, opts.roundSize);
    const items: LearnQuestion[] = slice.map((card) => {
      const { kind, answerInKorean } = chooseKindAndDir(card.familiarity, opts);
      return {
        card,
        kind,
        answerInKorean,
        options: buildOptions(card, pool.length >= 2 ? pool : sourceCards),
      };
    });

    setActiveRoundIdx(computedRoundIdx);
    setRoundCardIds(slice.map((c) => c.id));
    setQueue(items);
    setRoundStudied([]);
    setSelectedId(null);
    setTypedAnswer("");
    setRetypeInput("");
    setRetypeError(false);
    setNeedsRetype(false);
    setFeedback({ status: "idle" });
    setPhase("question");
  }

  useEffect(() => {
    api
      .getSet(id)
      .then((data) => {
        setSetData(data);
        setCards(data.cards);
        if (data.cards.length >= 2) {
          startRound(data.cards, DEFAULT_OPTIONS);
        } else {
          setPhase("complete");
        }
      })
      .finally(() => setLoading(false));
  }, [id]);

  const current = phase === "question" ? queue[0] || null : null;

  // Auto-play Korean audio only for Listening questions; otherwise prefetch so audio is instant on correct answer
  useEffect(() => {
    if (!current || feedback.status !== "idle") return;
    if (current.kind === "listening") {
      playWordAudio({ text: current.card.korean, cardId: current.card.id });
    } else if (options.autoPlayAudio) {
      prefetchWordAudio({ text: current.card.korean, cardId: current.card.id });
    }
    if (queue[1]) prefetchWordAudio({ text: queue[1].card.korean, cardId: queue[1].card.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.card.id, current?.kind, phase]);

  async function applyOutcome(
    card: Card,
    isCorrect: boolean,
    questionKind: QuestionKind,
    isOverride = false
  ) {
    const nextFamiliarity = computeNextFamiliarity(card, isCorrect, questionKind);

    const updated = await api.updateProgress(card.id, {
      mode: "learn",
      correct: isCorrect,
      familiarity: nextFamiliarity,
    });

    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    setRoundStudied((prev) => {
      const idx = prev.findIndex((c) => c.id === updated.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = updated;
        return copy;
      }
      return [...prev, updated];
    });

    if (isOverride) {
      setFeedback({ status: "overridden", nextFamiliarity: updated.familiarity });
      setNeedsRetype(false);
    } else {
      setFeedback((prev) => ({ ...prev, nextFamiliarity: updated.familiarity }));
    }
    return updated;
  }

  async function handleMc(opt: Card) {
    if (!current || feedback.status !== "idle") return;
    setSelectedId(opt.id);
    const ok = opt.id === current.card.id;
    const nextFam = computeNextFamiliarity(current.card, ok, current.kind);
    setFeedback({ status: ok ? "correct" : "wrong", nextFamiliarity: nextFam });
    setNeedsRetype(!ok && options.retypeMissed);
    if (ok && options.autoPlayAudio && current.kind !== "listening") {
      playWordAudio({ text: current.card.korean, cardId: current.card.id });
    }
    await applyOutcome(current.card, ok, current.kind);
  }

  async function handleWrittenSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!current || feedback.status !== "idle" || !typedAnswer.trim()) return;
    const expected = current.answerInKorean ? current.card.korean : current.card.english;
    const graded = gradeAnswer(typedAnswer, expected, current.answerInKorean);
    const nextFam = computeNextFamiliarity(current.card, graded.correct, current.kind);
    setFeedback({
      status: graded.correct ? "correct" : "wrong",
      closeMatch: graded.closeMatch,
      nextFamiliarity: nextFam,
    });
    setNeedsRetype(!graded.correct && options.retypeMissed);
    if (graded.correct && options.autoPlayAudio && current.kind !== "listening") {
      playWordAudio({ text: current.card.korean, cardId: current.card.id });
    }
    await applyOutcome(current.card, graded.correct, current.kind);
  }

  async function handleDontKnow() {
    if (!current || feedback.status !== "idle") return;
    setFeedback({ status: "wrong", gaveUp: true, nextFamiliarity: 0 });
    setNeedsRetype(options.retypeMissed);
    await applyOutcome(current.card, false, current.kind);
  }

  async function handleOverrideRight() {
    if (!current || feedback.status !== "wrong") return;
    if (options.autoPlayAudio && current.kind !== "listening") {
      playWordAudio({ text: current.card.korean, cardId: current.card.id });
    }
    await applyOutcome(current.card, true, current.kind, true);
  }

  function advance() {
    if (!current) return;
    const rest = queue.slice(1);
    const pool = studyPool.length >= 2 ? studyPool : cards;
    const nextFam =
      feedback.nextFamiliarity ?? (feedback.status === "wrong" ? 0 : 2);

    if (feedback.status === "wrong") {
      // Spaced reinforcement inside the active round
      const { kind, answerInKorean } = chooseKindAndDir(0, options);
      const insertAt = Math.min(rest.length, 2);
      rest.splice(insertAt, 0, {
        card: { ...current.card, familiarity: 0 },
        kind,
        answerInKorean,
        options: buildOptions(current.card, pool),
      });
    } else if (nextFam < 2) {
      // Correct in MC/Listening -> Familiar (1): interleave Written inside THIS same round
      const { kind, answerInKorean } = chooseKindAndDir(nextFam, options);
      const insertAt = Math.min(rest.length, 3);
      rest.splice(insertAt, 0, {
        card: { ...current.card, familiarity: nextFam },
        kind,
        answerInKorean,
        options: buildOptions(current.card, pool),
      });
    }

    setSelectedId(null);
    setTypedAnswer("");
    setRetypeInput("");
    setRetypeError(false);
    setNeedsRetype(false);
    setFeedback({ status: "idle" });

    if (rest.length === 0) {
      setQueue([]);
      setPhase("checkpoint");
    } else {
      setQueue(rest);
    }
  }

  async function handleResetAll() {
    await api.resetProgress(id);
    const refreshed = await api.getSet(id);
    setSetData(refreshed);
    setCards(refreshed.cards);
    setShowOptions(false);
    startRound(refreshed.cards, options);
  }

  async function toggleStar(card: Card) {
    const updated = await api.updateCard(card.id, { starred: !card.starred });
    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    setRoundStudied((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  }

  // Keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (showOptions || e.isComposing) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (phase === "checkpoint" && e.key === "Enter") {
        startRound(cards, options);
      } else if (phase === "question" && current && feedback.status === "idle" && current.kind !== "written") {
        if (["1", "2", "3", "4"].includes(e.key)) {
          const opt = current.options[Number(e.key) - 1];
          if (opt) handleMc(opt);
        }
      } else if (
        phase === "question" &&
        feedback.status !== "idle" &&
        (feedback.status !== "wrong" || retypeMatches) &&
        e.key === "Enter"
      ) {
        e.preventDefault();
        advance();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-muted gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-brand" />
        Preparing Learn session...
      </div>
    );
  }

  const expectedText = current
    ? current.answerInKorean
      ? current.card.korean
      : current.card.english
    : "";
  const retypeMatches =
    !needsRetype ||
    gradeAnswer(retypeInput, expectedText, current?.answerInKorean || false).correct;

  const windowStart =
    totalRounds <= MAX_VISIBLE_SEGMENTS
      ? 0
      : Math.max(0, Math.min(activeRoundIdx - 1, totalRounds - MAX_VISIBLE_SEGMENTS));
  const visibleRoundIndices = Array.from(
    { length: Math.min(totalRounds, MAX_VISIBLE_SEGMENTS) },
    (_, i) => windowStart + i
  );
  const hasRightOverflow = windowStart + MAX_VISIBLE_SEGMENTS < totalRounds;
  const allMasteredBadge = stats.total > 0 && stats.mastered >= stats.total;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Focus Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-sm font-bold text-ink">
          <StudyIcon name="learn" size={22} />
          <span>Learn</span>
          <span className="text-muted font-medium">
            · Round {currentRoundDisplay} / {totalRounds}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowOptions(true)}
            className="inline-flex items-center gap-1.5 rounded-action border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-ink hover:border-brand transition"
            data-testid="learn-options-btn"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Options
          </button>
          <button
            onClick={() => navigate(`/sets/${id}`)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-muted hover:text-ink transition"
            aria-label="Exit Learn mode"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Quizlet-style segmented round progress bar */}
      <div className="space-y-2" data-testid="learn-progress-bar">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-8 min-w-8 items-center justify-center rounded-full bg-ok px-2 text-xs font-bold tabular-nums text-white shrink-0"
            data-testid="learn-mastered-badge"
          >
            {stats.mastered}
          </span>

          <div
            className="flex flex-1 items-center gap-2 min-w-0"
            style={
              hasRightOverflow
                ? {
                    WebkitMaskImage: "linear-gradient(to right, black 78%, transparent 100%)",
                    maskImage: "linear-gradient(to right, black 78%, transparent 100%)",
                  }
                : undefined
            }
          >
            {visibleRoundIndices.map((segIdx) => {
              let fillPct = 0;
              if (phase === "complete" || segIdx < activeRoundIdx) {
                fillPct = 100;
              } else if (segIdx === activeRoundIdx) {
                fillPct =
                  roundCards.length > 0
                    ? Math.round(
                        (roundCards.reduce((s, c) => s + Math.min(2, c.familiarity), 0) /
                          (roundCards.length * 2)) *
                          100
                      )
                    : 0;
              }
              return (
                <div
                  key={segIdx}
                  data-testid="learn-round-segment"
                  className="h-2.5 flex-1 rounded-full bg-surface2 border border-line/50 overflow-hidden"
                >
                  <div
                    className="h-full rounded-full bg-ok transition-all duration-300"
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
              );
            })}
          </div>

          <span
            className={`flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-xs font-bold tabular-nums shrink-0 ${
              allMasteredBadge
                ? "bg-ok text-white"
                : "bg-surface2 border border-line text-ink"
            }`}
            data-testid="learn-total-badge"
          >
            {stats.total}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-muted">
          <span>
            {phase === "complete"
              ? "All rounds complete"
              : `Round ${currentRoundDisplay} of ${totalRounds} · ${roundMasteredCount}/${roundCardIds.length} mastered this round`}
          </span>
          <span>
            Mastered: {stats.mastered} · Familiar: {stats.familiar} · Remaining: {stats.remaining}
          </span>
        </div>
      </div>

      {/* Options modal */}
      {showOptions && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Learn Options"
        >
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 space-y-5 shadow-card-dark">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">Learn Options</h2>
              <button onClick={() => setShowOptions(false)} className="text-muted hover:text-ink">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-medium text-ink">Answer with</span>
                <select
                  value={options.answerDir}
                  onChange={(e) => setOptions({ ...options, answerDir: e.target.value as AnswerDir })}
                  className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-semibold text-ink"
                >
                  <option value="english">English</option>
                  <option value="korean">Korean</option>
                  <option value="both">Both</option>
                </select>
              </div>

              <div className="space-y-2 border-t border-line pt-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Question types
                </div>
                <label className="flex items-center justify-between">
                  <span>Multiple choice</span>
                  <input
                    type="checkbox"
                    checked={options.enableMc}
                    onChange={(e) => setOptions({ ...options, enableMc: e.target.checked })}
                    className="w-4 h-4 accent-brand"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>Written (smart graded)</span>
                  <input
                    type="checkbox"
                    checked={options.enableWritten}
                    onChange={(e) => setOptions({ ...options, enableWritten: e.target.checked })}
                    className="w-4 h-4 accent-brand"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>Audio listening (hidden Hangul)</span>
                  <input
                    type="checkbox"
                    checked={options.enableListening}
                    onChange={(e) => setOptions({ ...options, enableListening: e.target.checked })}
                    className="w-4 h-4 accent-brand"
                  />
                </label>
              </div>

              <div className="space-y-2 border-t border-line pt-3">
                <div className="flex items-center justify-between">
                  <span>Cards per round</span>
                  <div className="flex gap-1.5">
                    {[5, 7, 10].map((n) => (
                      <button
                        key={n}
                        onClick={() => setOptions({ ...options, roundSize: n })}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold border ${
                          options.roundSize === n
                            ? "bg-brand text-white border-brand"
                            : "border-line text-muted"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center justify-between">
                  <span>Study starred only</span>
                  <input
                    type="checkbox"
                    checked={options.starredOnly}
                    onChange={(e) => setOptions({ ...options, starredOnly: e.target.checked })}
                    className="w-4 h-4 accent-brand"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>Play Korean audio on correct answer</span>
                  <input
                    type="checkbox"
                    checked={options.autoPlayAudio}
                    onChange={(e) => setOptions({ ...options, autoPlayAudio: e.target.checked })}
                    className="w-4 h-4 accent-brand"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span>Re-type missed answers</span>
                  <input
                    type="checkbox"
                    checked={options.retypeMissed}
                    onChange={(e) => setOptions({ ...options, retypeMissed: e.target.checked })}
                    className="w-4 h-4 accent-brand"
                  />
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-line">
              <button
                onClick={handleResetAll}
                className="text-xs font-semibold text-bad hover:underline"
              >
                Reset Learn progress
              </button>
              <button
                onClick={() => {
                  setShowOptions(false);
                  startRound(cards, options);
                }}
                className="rounded-action bg-brand px-6 py-2 text-sm font-semibold text-brand-ink hover:bg-brand-hover"
              >
                Apply & Restart Round
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Phase: Round Checkpoint */}
      {phase === "checkpoint" && (
        <div
          className="rounded-2xl border border-line bg-surface p-7 space-y-6 shadow-card-dark"
          data-testid="round-checkpoint"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-ink">
                Round {currentRoundDisplay} complete!
              </h2>
              <p className="text-sm text-muted mt-1">
                {stats.mastered} of {stats.total} terms mastered overall
              </p>
            </div>
            <button
              onClick={() => startRound(cards, options)}
              className="inline-flex items-center gap-2 rounded-action bg-brand px-6 py-2.5 text-sm font-semibold text-brand-ink hover:bg-brand-hover"
            >
              {hasMoreUnmastered
                ? `Continue to Round ${currentRoundDisplay + 1}`
                : "Finish & View Summary"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="divide-y divide-line rounded-xl border border-line bg-canvas overflow-hidden">
            {roundStudied.map((c) => (
              <div key={c.id} className="flex items-center gap-4 px-4 py-3">
                <div className="w-40 shrink-0 font-bold text-ink">{c.korean}</div>
                <div className="flex-1 text-sm text-muted">{c.english}</div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                    c.familiarity >= 2
                      ? "bg-ok-soft text-ok"
                      : c.familiarity === 1
                      ? "bg-brand-soft text-indigo-600 dark:text-indigo-300"
                      : "bg-bad-soft text-bad"
                  }`}
                >
                  {c.familiarity >= 2 ? "Mastered" : c.familiarity === 1 ? "Familiar" : "Retry"}
                </span>
                <button
                  onClick={() => playWordAudio({ text: c.korean, cardId: c.id })}
                  className="p-1.5 text-muted hover:text-ink"
                  aria-label={`Play ${c.korean}`}
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => toggleStar(c)}
                  className={`p-1.5 ${c.starred ? "text-star" : "text-muted hover:text-ink"}`}
                  aria-label={`Star ${c.korean}`}
                >
                  <Star className={`w-4 h-4 ${c.starred ? "fill-current" : ""}`} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Phase: Complete */}
      {phase === "complete" && (
        <div className="rounded-2xl border border-line bg-surface p-10 text-center space-y-5 shadow-card-dark">
          <div className="w-16 h-16 rounded-2xl bg-ok-soft flex items-center justify-center mx-auto">
            <StudyIcon name="trophy" size={36} />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-ink">Every term is mastered!</h2>
            <p className="text-sm text-muted mt-1">
              You mastered all {stats.total} cards across {totalRounds} round{totalRounds === 1 ? "" : "s"}.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              onClick={handleResetAll}
              className="inline-flex items-center gap-2 rounded-action bg-brand px-6 py-2.5 text-sm font-semibold text-brand-ink hover:bg-brand-hover"
            >
              <RotateCcw className="w-4 h-4" />
              Practice Again
            </button>
            <button
              onClick={() => navigate(`/sets/${id}`)}
              className="rounded-action border border-line px-6 py-2.5 text-sm font-semibold text-ink hover:bg-surface2"
            >
              Back to Set
            </button>
          </div>
        </div>
      )}

      {/* Phase: Question */}
      {phase === "question" && current && (
        <div className="rounded-2xl border border-line bg-surface p-7 space-y-6 shadow-card-dark anim-card-enter">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
              <span>
                {current.kind === "listening"
                  ? "Listen & Choose"
                  : current.kind === "written"
                  ? current.answerInKorean
                    ? "Type the Korean term"
                    : "Type the English meaning"
                  : current.answerInKorean
                  ? "Choose the Korean term"
                  : "Definition"}
              </span>
              {current.card.familiarity === 1 && (
                <span className="rounded bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">
                  Familiar
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => playWordAudio({ text: current.card.korean, cardId: current.card.id })}
                className="rounded-lg p-2 text-muted hover:bg-surface2 hover:text-ink transition"
                aria-label="Play audio"
              >
                <Volume2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => toggleStar(current.card)}
                className={`rounded-lg p-2 transition ${
                  current.card.starred ? "text-star" : "text-muted hover:bg-surface2 hover:text-ink"
                }`}
                aria-label="Star current card"
              >
                <Star className={`w-4 h-4 ${current.card.starred ? "fill-current" : ""}`} />
              </button>
            </div>
          </div>

          {/* Prompt area */}
          <div className="py-5">
            {current.kind === "listening" && feedback.status === "idle" ? (
              <div className="flex flex-col items-center gap-3">
                <button
                  onClick={() => playWordAudio({ text: current.card.korean, cardId: current.card.id })}
                  className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 text-sm font-semibold text-white hover:bg-brand-hover"
                >
                  <Headphones className="w-4 h-4" />
                  Play Korean Audio
                </button>
                <span className="text-xs text-muted">Hangul hidden until answered</span>
              </div>
            ) : (
              <div className="text-4xl font-bold text-ink leading-snug">
                {current.answerInKorean ? current.card.english : current.card.korean}
              </div>
            )}
          </div>

          {/* Answer area */}
          {current.kind === "written" ? (
            <form onSubmit={handleWrittenSubmit} className="space-y-3">
              <input
                autoFocus
                value={typedAnswer}
                onChange={(e) => setTypedAnswer(e.target.value)}
                disabled={feedback.status !== "idle"}
                placeholder={current.answerInKorean ? "Type in Korean..." : "Type the English meaning..."}
                className="w-full rounded-xl border-2 border-line bg-canvas px-4 py-3.5 text-base font-medium text-ink focus:border-brand focus:outline-none disabled:opacity-75"
                data-testid="learn-written-input"
              />
              {feedback.status === "idle" && (
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={handleDontKnow}
                    className="text-sm font-semibold text-brand hover:underline"
                    data-testid="dont-know-btn"
                  >
                    Don't know?
                  </button>
                  <button
                    type="submit"
                    disabled={!typedAnswer.trim()}
                    className="rounded-action bg-brand px-6 py-2.5 text-sm font-semibold text-brand-ink hover:bg-brand-hover disabled:opacity-40"
                  >
                    Answer
                  </button>
                </div>
              )}
            </form>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="learn-mc-options">
                {current.options.map((opt, idx) => {
                  const isTarget = opt.id === current.card.id;
                  const isChosen = selectedId === opt.id;
                  let cls = "border-line bg-canvas hover:border-brand text-ink";
                  if (feedback.status !== "idle") {
                    if (isTarget) cls = "border-ok bg-ok-soft text-ok";
                    else if (isChosen) cls = "border-bad bg-bad-soft text-bad";
                    else cls = "border-line bg-canvas/50 text-muted";
                  }
                  return (
                    <button
                      key={opt.id}
                      onClick={() => handleMc(opt)}
                      className={`flex items-center gap-3 rounded-xl border-2 px-4 py-4 text-left text-sm font-semibold transition ${cls}`}
                    >
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface2 text-xs text-muted">
                        {idx + 1}
                      </span>
                      <span>{current.answerInKorean ? opt.korean : opt.english}</span>
                    </button>
                  );
                })}
              </div>
              {feedback.status === "idle" && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={handleDontKnow}
                    className="text-sm font-semibold text-brand hover:underline"
                    data-testid="dont-know-btn"
                  >
                    Don't know?
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Feedback banner */}
          {feedback.status !== "idle" && (
            <div className="space-y-3 border-t border-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-sm">
                  {feedback.status === "correct" || feedback.status === "overridden" ? (
                    <>
                      <CheckCircle2 className="w-5 h-5 text-ok shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-ok">
                          {feedback.status === "overridden"
                            ? "Overridden — marked as correct!"
                            : feedback.closeMatch
                            ? "Close enough — counted as correct!"
                            : "Correct!"}
                        </div>
                        <div className="text-xs text-muted mt-0.5">
                          {current.card.korean} — {current.card.english}
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-5 h-5 text-bad shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-bad">
                          {feedback.gaveUp ? "Keep studying this one" : "Not quite"}
                        </div>
                        <div className="text-xs text-ink mt-0.5">
                          Correct answer: <strong>{expectedText}</strong> ({current.card.korean} — {current.card.english})
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {feedback.status === "wrong" && current.kind === "written" && !feedback.gaveUp && (
                  <button
                    type="button"
                    onClick={handleOverrideRight}
                    className="rounded-lg border border-line bg-surface2 px-3 py-1.5 text-xs font-semibold text-ink hover:border-ok hover:text-ok transition"
                    data-testid="override-btn"
                  >
                    Override: I was right
                  </button>
                )}
              </div>

              {needsRetype && feedback.status === "wrong" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (retypeMatches) {
                      advance();
                    } else {
                      setRetypeError(true);
                    }
                  }}
                  className="space-y-1.5"
                >
                  <label className="text-xs font-semibold text-muted">
                    Type the correct answer to continue:{" "}
                    <span className="text-ink">{expectedText}</span>
                  </label>
                  <input
                    autoFocus
                    value={retypeInput}
                    onChange={(e) => {
                      setRetypeInput(e.target.value);
                      if (retypeError) setRetypeError(false);
                    }}
                    placeholder={expectedText}
                    className={`w-full rounded-lg border bg-canvas px-3 py-2 text-sm text-ink focus:outline-none transition ${
                      retypeInput.trim() && retypeMatches
                        ? "border-ok focus:border-ok"
                        : "border-bad/50 focus:border-brand"
                    }`}
                  />
                  {retypeError && (
                    <div className="text-xs font-medium text-bad">
                      Not a match yet — type: <strong>{expectedText}</strong>
                    </div>
                  )}
                  {retypeInput.trim() && retypeMatches && (
                    <div className="text-xs font-medium text-ok">
                      Press Enter to continue
                    </div>
                  )}
                </form>
              )}

              <div className="flex justify-end">
                <button
                  onClick={advance}
                  disabled={!retypeMatches && feedback.status === "wrong"}
                  className="rounded-action bg-brand px-6 py-2.5 text-sm font-semibold text-brand-ink hover:bg-brand-hover disabled:opacity-40 transition"
                >
                  Continue
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
