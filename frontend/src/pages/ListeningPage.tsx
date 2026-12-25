import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Volume2,
  Turtle,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Loader2,
  X,
} from "lucide-react";
import { StudyIcon } from "../components/icons/StudyIcon";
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
      <div className="flex items-center justify-center py-24 text-muted gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-brand" />
        Loading Listening Quiz...
      </div>
    );
  }

  const pct = totalInitial > 0 ? Math.min(100, Math.round((completed / totalInitial) * 100)) : 0;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Focus Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-sm font-bold text-ink">
          <StudyIcon name="listening" size={22} />
          <span>Listening Quiz</span>
          <span className="text-muted font-medium">
            · {completed} / {totalInitial}
          </span>
        </div>
        <button
          onClick={() => navigate(`/sets/${id}`)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-ink transition"
          aria-label="Exit Listening Quiz"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="h-1.5 w-full rounded-full bg-surface2 overflow-hidden">
        <div className="h-full bg-ok transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>

      {!current ? (
        <div className="rounded-2xl border border-line bg-surface p-10 text-center space-y-5 shadow-card-dark">
          <div className="w-16 h-16 rounded-2xl bg-ok-soft flex items-center justify-center mx-auto">
            <StudyIcon name="trophy" size={36} />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-ink">Listening Session Complete!</h2>
            <p className="text-muted text-sm mt-1">
              {correctTotal} correct · {wrongTotal} missed
            </p>
          </div>
          <div className="flex justify-center gap-3">
            <button
              onClick={() => setData && startSession(setData.cards)}
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
            >
              <RotateCcw className="w-4 h-4" />
              Practice Again
            </button>
            <button
              onClick={() => navigate(`/sets/${id}`)}
              className="rounded-xl border border-line px-6 py-2.5 text-sm font-semibold text-ink hover:bg-surface2"
            >
              Back to Set
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-line bg-surface p-7 space-y-6 shadow-card-dark">
          <div className="rounded-xl border border-line bg-canvas p-8 text-center space-y-5">
            {answered === "idle" ? (
              <>
                <div className="text-xs uppercase tracking-wider text-muted font-bold">
                  Listen & choose the English meaning
                </div>
                <div className="flex items-center justify-center gap-1.5 h-10" aria-hidden="true">
                  {["animate-wave-1", "animate-wave-2", "animate-wave-3", "animate-wave-4", "animate-wave-5"].map(
                    (cls, i) => (
                      <span
                        key={i}
                        className={`w-1.5 rounded-full bg-brand transition-all ${
                          isPlaying ? `${cls} h-9` : "h-3 opacity-45"
                        }`}
                      />
                    )
                  )}
                </div>
                <div className="text-sm text-muted" data-testid="korean-hidden-hint">
                  Korean text is hidden until you answer
                </div>
              </>
            ) : (
              <div className="space-y-2" data-testid="korean-reveal">
                <div className="text-xs uppercase tracking-wider text-muted font-semibold">
                  {answered === "correct" ? "You got it!" : "The spoken word was:"}
                </div>
                <div className="text-4xl font-bold text-ink">{current.card.korean}</div>
                {current.card.romanization && (
                  <div className="text-sm text-brand font-medium">{current.card.romanization}</div>
                )}
                {current.card.example && (
                  <div className="text-xs text-muted pt-1">{current.card.example}</div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => replay(1.0)}
                className="inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover transition"
              >
                <Volume2 className="w-4 h-4" />
                {answered === "idle" ? "Play Audio (R)" : "Replay (R)"}
              </button>
              <button
                onClick={() => replay(0.75)}
                className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-5 py-2.5 text-sm font-semibold text-ink hover:border-brand transition"
              >
                <Turtle className="w-4 h-4 text-brand" />
                Slow 0.75x (S)
              </button>
            </div>

            {audioError && <p className="text-xs text-bad">{audioError}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="listening-options">
            {current.options.map((opt, idx) => {
              const isTarget = opt.id === current.card.id;
              const isChosen = selectedId === opt.id;
              let cls = "border-line bg-canvas hover:border-brand text-ink";
              if (answered !== "idle") {
                if (isTarget) cls = "border-ok bg-ok-soft text-ok";
                else if (isChosen) cls = "border-bad bg-bad-soft text-bad";
                else cls = "border-line bg-canvas/50 text-muted";
              }
              return (
                <button
                  key={opt.id}
                  onClick={() => chooseOption(opt)}
                  className={`flex items-center gap-3 rounded-xl border-2 px-4 py-4 text-left text-sm font-semibold transition ${cls}`}
                >
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface2 text-xs text-muted border border-line">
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
                    <CheckCircle2 className="w-5 h-5 text-ok" />
                    <span className="text-ok font-bold">Nice ear!</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-bad" />
                    <span className="text-bad font-bold">
                      Not quite — we’ll replay this one later.
                    </span>
                  </>
                )}
              </div>
              <button
                onClick={advance}
                className="rounded-xl bg-brand px-6 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover transition"
              >
                Next Word
              </button>
            </div>
          )}
        </div>
      )}

      <p className="text-center text-xs text-muted">
        Shortcuts: R replay · S slow (0.75x) · 1–4 choose answer · Enter continue
      </p>
    </div>
  );
}
