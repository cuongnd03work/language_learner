import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Headphones,
  Volume2,
  Turtle,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Loader2,
  Trophy,
} from "lucide-react";
import { api } from "../api";
import type { Card, StudySetDetail } from "../types";
import { playWordAudio, prefetchWordAudio } from "../audioHelper";

interface ListeningItem {
  card: Card;
  options: Card[];
}

function buildOptions(target: Card, all: Card[]): Card[] {
  const others = all.filter((c) => c.id !== target.id);
  const distractors = [...others].sort(() => Math.random() - 0.5).slice(0, 3);
  return [...distractors, target].sort(() => Math.random() - 0.5);
}

export default function ListeningPage() {
  const { setId } = useParams();
  const navigate = useNavigate();
  const id = Number(setId);

  const [setData, setSetData] = useState<StudySetDetail | null>(null);
  const [queue, setQueue] = useState<ListeningItem[]>([]);
  const [totalInitial, setTotalInitial] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [correctTotal, setCorrectTotal] = useState(0);
  const [wrongTotal, setWrongTotal] = useState(0);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [answered, setAnswered] = useState<"idle" | "correct" | "wrong">("idle");
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  function startSession(cards: Card[]) {
    const shuffled = [...cards].sort(() => Math.random() - 0.5);
    const items: ListeningItem[] = shuffled.map((card) => ({
      card,
      options: buildOptions(card, cards),
    }));
    setQueue(items);
    setTotalInitial(items.length);
    setCompleted(0);
    setCorrectTotal(0);
    setWrongTotal(0);
    setSelectedId(null);
    setAnswered("idle");
    setAudioError(null);
  }

  useEffect(() => {
    api
      .getSet(id)
      .then((data) => {
        setSetData(data);
        if (data.cards.length >= 2) startSession(data.cards);
      })
      .finally(() => setLoading(false));
  }, [id]);

  const current = queue[0] || null;

  // Auto-play current question & prefetch the next 3 cards into disk/browser cache
  useEffect(() => {
    if (!current) return;
    setAudioError(null);
    playWordAudio({
      text: current.card.korean,
      cardId: current.card.id,
      speed: 1.0,
      onStart: () => setIsPlaying(true),
      onEnd: () => setIsPlaying(false),
      onError: (err) => setAudioError(err.message),
    });

    queue.slice(1, 4).forEach((item) => {
      prefetchWordAudio({ text: item.card.korean, cardId: item.card.id, speed: 1.0 });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.card.id, completed, wrongTotal]);

  function replay(speed = 1.0) {
    if (!current) return;
    setAudioError(null);
    playWordAudio({
      text: current.card.korean,
      cardId: current.card.id,
      speed,
      onStart: () => setIsPlaying(true),
      onEnd: () => setIsPlaying(false),
      onError: (err) => setAudioError(err.message),
    });
  }

  async function chooseOption(opt: Card) {
    if (!current || answered !== "idle") return;
    setSelectedId(opt.id);
    const isCorrect = opt.id === current.card.id;
    setAnswered(isCorrect ? "correct" : "wrong");
    if (isCorrect) setCorrectTotal((c) => c + 1);
    else setWrongTotal((w) => w + 1);
    await api.updateProgress(current.card.id, { mode: "listening", correct: isCorrect });
  }

  function advance() {
    if (!current) return;
    const rest = queue.slice(1);
    if (answered === "wrong") {
      const insertAt = Math.min(rest.length, 2);
      rest.splice(insertAt, 0, {
        card: current.card,
        options: setData ? buildOptions(current.card, setData.cards) : current.options,
      });
    } else {
      setCompleted((c) => c + 1);
    }
    setQueue(rest);
    setSelectedId(null);
    setAnswered("idle");
  }

  // Keyboard shortcuts: R replay, S slow, 1-4 answer, Enter next
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!current) return;
      const k = e.key.toLowerCase();
      if (k === "r") replay(1.0);
      else if (k === "s") replay(0.75);
      else if (answered === "idle" && ["1", "2", "3", "4"].includes(e.key)) {
        const opt = current.options[Number(e.key) - 1];
        if (opt) chooseOption(opt);
      } else if (answered !== "idle" && (e.key === "Enter" || e.code === "Space")) {
        e.preventDefault();
        advance();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-zinc-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-mint" />
        Loading Listening Quiz...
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
        <div className="inline-flex items-center gap-1.5 rounded-full bg-mint/15 border border-mint/30 px-3 py-1 text-xs font-medium text-mint">
          <Headphones className="w-3.5 h-3.5" />
          Audio-to-Meaning Mode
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
            <h2 className="text-2xl font-bold text-white">Listening Session Complete!</h2>
            <p className="text-zinc-400 text-sm mt-1">
              {correctTotal} correct · {wrongTotal} missed
            </p>
          </div>
          <div className="flex justify-center gap-3">
            <button
              onClick={() => setData && startSession(setData.cards)}
              className="inline-flex items-center gap-2 rounded-full bg-mint px-6 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-mint-bright"
            >
              <RotateCcw className="w-4 h-4" />
              Practice Again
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
          {/* Audio prompt box — Korean Hangul is intentionally HIDDEN until answered */}
          <div className="rounded-2xl border border-line bg-canvas/80 p-8 text-center space-y-5">
            {answered === "idle" ? (
              <>
                <div className="text-xs uppercase tracking-wider text-mint font-semibold">
                  Listen carefully & pick the English meaning
                </div>
                <div
                  className="flex items-center justify-center gap-1.5 h-10"
                  aria-hidden="true"
                >
                  {["animate-wave-1", "animate-wave-2", "animate-wave-3", "animate-wave-4", "animate-wave-5"].map(
                    (cls, i) => (
                      <span
                        key={i}
                        className={`w-1.5 rounded-full bg-mint transition-all ${
                          isPlaying ? `${cls} h-9` : "h-3 opacity-45"
                        }`}
                      />
                    )
                  )}
                </div>
                <div className="text-sm text-zinc-500" data-testid="korean-hidden-hint">
                  Korean text is hidden until you answer
                </div>
              </>
            ) : (
              <div className="space-y-2" data-testid="korean-reveal">
                <div className="text-xs uppercase tracking-wider text-zinc-400">
                  {answered === "correct" ? "You got it!" : "The spoken word was:"}
                </div>
                <div className="text-4xl font-bold text-white">{current.card.korean}</div>
                {current.card.romanization && (
                  <div className="text-sm text-mint">{current.card.romanization}</div>
                )}
                {current.card.example && (
                  <div className="text-xs text-zinc-400 pt-1">{current.card.example}</div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => replay(1.0)}
                className="inline-flex items-center gap-2 rounded-full bg-mint px-6 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-mint-bright transition"
              >
                <Volume2 className="w-4 h-4" />
                {answered === "idle" ? "Play Audio (R)" : "Replay (R)"}
              </button>
              <button
                onClick={() => replay(0.75)}
                className="inline-flex items-center gap-2 rounded-full border border-line bg-surface2 px-5 py-2.5 text-sm font-medium text-zinc-200 hover:border-mint/50 transition"
              >
                <Turtle className="w-4 h-4 text-mint" />
                Slow 0.75x (S)
              </button>
            </div>

            {audioError && <p className="text-xs text-red-400">{audioError}</p>}
          </div>

          {/* 4 English options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="listening-options">
            {current.options.map((opt, idx) => {
              const isTarget = opt.id === current.card.id;
              const isChosen = selectedId === opt.id;
              let cls = "border-line bg-canvas hover:border-mint/50 text-zinc-100";
              if (answered !== "idle") {
                if (isTarget) cls = "border-emerald-400 bg-emerald-500/15 text-emerald-100";
                else if (isChosen) cls = "border-red-400 bg-red-500/15 text-red-100";
                else cls = "border-line bg-canvas/40 text-zinc-500";
              }
              return (
                <button
                  key={opt.id}
                  onClick={() => chooseOption(opt)}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-4 text-left text-sm font-medium transition ${cls}`}
                >
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface2 text-xs text-zinc-400 border border-line">
                    {idx + 1}
                  </span>
                  <span>{opt.english}</span>
                </button>
              );
            })}
          </div>

          {answered !== "idle" && (
            <div className="flex items-center justify-between gap-4 border-t border-line pt-4">
              <div className="flex items-center gap-2 text-sm">
                {answered === "correct" ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    <span className="text-emerald-300 font-medium">Nice ear!</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-red-400" />
                    <span className="text-red-300 font-medium">
                      Not quite — we’ll replay this one later.
                    </span>
                  </>
                )}
              </div>
              <button
                onClick={advance}
                className="rounded-full bg-mint px-6 py-2 text-sm font-semibold text-zinc-950 hover:bg-mint-bright transition"
              >
                Next Word
              </button>
            </div>
          )}
        </div>
      )}

      <p className="text-center text-xs text-zinc-500">
        Shortcuts: R replay · S slow (0.75x) · 1–4 choose answer · Enter continue
      </p>
    </div>
  );
}
