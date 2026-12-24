import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Volume2, CheckCircle2, XCircle, RotateCcw, Loader2, Trophy } from "lucide-react";
import { api } from "../api";
import type { Card, StudySetDetail } from "../types";
import { playWordAudio } from "../audioHelper";

interface LearnItem {
  card: Card;
  kind: "mc" | "type";
  options: Card[];
}

function buildOptions(target: Card, all: Card[]): Card[] {
  const others = all.filter((c) => c.id !== target.id);
  const shuffled = [...others].sort(() => Math.random() - 0.5).slice(0, 3);
  return [...shuffled, target].sort(() => Math.random() - 0.5);
}

export default function LearnPage() {
  const { setId } = useParams();
  const navigate = useNavigate();
  const id = Number(setId);

  const [setData, setSetData] = useState<StudySetDetail | null>(null);
  const [queue, setQueue] = useState<LearnItem[]>([]);
  const [totalInitial, setTotalInitial] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [answeredState, setAnsweredState] = useState<"idle" | "correct" | "wrong">("idle");
  const [loading, setLoading] = useState(true);

  function startRound(cards: Card[]) {
    const shuffled = [...cards].sort(() => Math.random() - 0.5);
    const items: LearnItem[] = shuffled.map((card, idx) => ({
      card,
      kind: idx % 3 === 2 ? "type" : "mc",
      options: buildOptions(card, cards),
    }));
    setQueue(items);
    setTotalInitial(items.length);
    setCompleted(0);
    setCorrectCount(0);
    setWrongCount(0);
    setSelectedId(null);
    setTypedAnswer("");
    setAnsweredState("idle");
  }

  useEffect(() => {
    api
      .getSet(id)
      .then((data) => {
        setSetData(data);
        if (data.cards.length >= 2) startRound(data.cards);
      })
      .finally(() => setLoading(false));
  }, [id]);

  const current = queue[0] || null;

  async function submitMc(option: Card) {
    if (!current || answeredState !== "idle") return;
    setSelectedId(option.id);
    const isCorrect = option.id === current.card.id;
    setAnsweredState(isCorrect ? "correct" : "wrong");
    if (isCorrect) setCorrectCount((c) => c + 1);
    else setWrongCount((w) => w + 1);
    await api.updateProgress(current.card.id, { mode: "learn", correct: isCorrect });
  }

  async function submitTyped(e: React.FormEvent) {
    e.preventDefault();
    if (!current || answeredState !== "idle" || !typedAnswer.trim()) return;
    const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
    const isCorrect = norm(typedAnswer) === norm(current.card.korean);
    setAnsweredState(isCorrect ? "correct" : "wrong");
    if (isCorrect) setCorrectCount((c) => c + 1);
    else setWrongCount((w) => w + 1);
    await api.updateProgress(current.card.id, { mode: "learn", correct: isCorrect });
  }

  function advance() {
    if (!current) return;
    const rest = queue.slice(1);
    if (answeredState === "wrong") {
      // Re-queue missed card near the end
      const requeue: LearnItem = {
        ...current,
        kind: "mc",
        options: setData ? buildOptions(current.card, setData.cards) : current.options,
      };
      const insertAt = Math.min(rest.length, 2);
      rest.splice(insertAt, 0, requeue);
    } else {
      setCompleted((c) => c + 1);
    }
    setQueue(rest);
    setSelectedId(null);
    setTypedAnswer("");
    setAnsweredState("idle");
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-zinc-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-mint" />
        Preparing Learn session...
      </div>
    );
  }

  const pct = totalInitial > 0 ? Math.min(100, Math.round((completed / totalInitial) * 100)) : 0;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(`/sets/${id}`)}
          className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white transition"
        >
          <ArrowLeft className="w-4 h-4" />
          {setData?.title || "Back"}
        </button>
        <div className="text-xs text-zinc-400">
          {completed} / {totalInitial} mastered this round
        </div>
      </div>

      <div className="h-2 w-full rounded-full bg-surface overflow-hidden">
        <div className="h-full bg-mint transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>

      {!current ? (
        <div className="rounded-3xl border border-line bg-surface p-10 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-mint/15 text-mint flex items-center justify-center mx-auto">
            <Trophy className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-white">Round Complete!</h2>
            <p className="text-zinc-400 text-sm mt-1">
              {correctCount} correct · {wrongCount} missed (re-queued and reviewed)
            </p>
          </div>
          <div className="flex justify-center gap-3">
            <button
              onClick={() => setData && startRound(setData.cards)}
              className="inline-flex items-center gap-2 rounded-full bg-mint px-6 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-mint-bright"
            >
              <RotateCcw className="w-4 h-4" />
              Study Again
            </button>
            <button
              onClick={() => navigate(`/sets/${id}`)}
              className="rounded-full border border-line px-6 py-2.5 text-sm text-zinc-200 hover:bg-surface2"
            >
              Back to Set
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border border-line bg-surface p-7 space-y-6 shadow-xl">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-surface2 px-3 py-1 text-xs font-medium text-zinc-300 border border-line">
              {current.kind === "mc" ? "Multiple Choice" : "Type the Korean word"}
            </span>
            {current.kind === "mc" && (
              <button
                onClick={() => playWordAudio({ text: current.card.korean, cardId: current.card.id })}
                className="rounded-full p-2 border border-line bg-surface2 text-mint hover:border-mint/50 transition"
                aria-label="Play audio"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="py-4">
            <div className="text-xs uppercase tracking-wider text-zinc-500 mb-2">
              {current.kind === "mc" ? "Korean Term" : "English Meaning"}
            </div>
            <div className="text-4xl font-bold text-white">
              {current.kind === "mc" ? current.card.korean : current.card.english}
            </div>
          </div>

          {current.kind === "mc" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {current.options.map((opt) => {
                const isTarget = opt.id === current.card.id;
                const isChosen = selectedId === opt.id;
                let cls = "border-line bg-canvas hover:border-mint/50 text-zinc-200";
                if (answeredState !== "idle") {
                  if (isTarget) cls = "border-emerald-400 bg-emerald-500/15 text-emerald-100";
                  else if (isChosen) cls = "border-red-400 bg-red-500/15 text-red-100";
                  else cls = "border-line bg-canvas/40 text-zinc-500";
                }
                return (
                  <button
                    key={opt.id}
                    onClick={() => submitMc(opt)}
                    className={`rounded-xl border px-4 py-3.5 text-left text-sm font-medium transition ${cls}`}
                  >
                    {opt.english}
                  </button>
                );
              })}
            </div>
          ) : (
            <form onSubmit={submitTyped} className="space-y-3">
              <input
                autoFocus
                value={typedAnswer}
                onChange={(e) => setTypedAnswer(e.target.value)}
                disabled={answeredState !== "idle"}
                placeholder="Type in Hangul..."
                className="w-full rounded-xl border border-line bg-canvas px-4 py-3 text-lg text-white focus:border-mint focus:outline-none disabled:opacity-70"
              />
              {answeredState === "idle" && (
                <button
                  type="submit"
                  disabled={!typedAnswer.trim()}
                  className="rounded-full bg-mint px-6 py-2 text-sm font-semibold text-zinc-950 hover:bg-mint-bright disabled:opacity-40"
                >
                  Check Answer
                </button>
              )}
            </form>
          )}

          {answeredState !== "idle" && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
              <div className="flex items-center gap-2 text-sm">
                {answeredState === "correct" ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    <span className="text-emerald-300 font-medium">
                      Correct! {current.card.korean} — {current.card.english}
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-red-400" />
                    <span className="text-red-300 font-medium">
                      Answer: {current.card.korean} ({current.card.english}) — we'll ask again
                    </span>
                  </>
                )}
              </div>
              <button
                onClick={advance}
                className="rounded-full bg-mint px-6 py-2 text-sm font-semibold text-zinc-950 hover:bg-mint-bright"
              >
                Continue
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
