import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Volume2,
  Shuffle,
  Check,
  RotateCcw,
  Loader2,
} from "lucide-react";
import { api } from "../api";
import type { Card, StudySetDetail } from "../types";
import { playWordAudio, prefetchWordAudio } from "../audioHelper";

export default function FlashcardPage() {
  const { setId } = useParams();
  const navigate = useNavigate();
  const id = Number(setId);

  const [setData, setSetData] = useState<StudySetDetail | null>(null);
  const [deck, setDeck] = useState<Card[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [koreanFirst, setKoreanFirst] = useState(true);
  const [onlyLearning, setOnlyLearning] = useState(false);
  const [speed, setSpeed] = useState(1.0);
  const [playing, setPlaying] = useState(false);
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
    if (!onlyLearning) return deck;
    return deck.filter((c) => c.mastery_status !== "mastered");
  }, [deck, onlyLearning]);

  const current = activeDeck[index] || activeDeck[0] || null;

  useEffect(() => {
    if (index >= activeDeck.length && activeDeck.length > 0) {
      setIndex(0);
    }
  }, [activeDeck.length, index]);

  // Prefetch next card audio
  useEffect(() => {
    const next = activeDeck[index + 1];
    if (next) prefetchWordAudio({ text: next.korean, cardId: next.id, speed });
  }, [activeDeck, index, speed]);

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

  async function markStatus(status: "learning" | "mastered") {
    if (!current) return;
    const updated = await api.updateProgress(current.id, {
      mode: "flashcard",
      correct: status === "mastered",
      mastery_status: status,
    });
    setDeck((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    setFlipped(false);
    if (index < activeDeck.length - 1) {
      setIndex((i) => i + 1);
    }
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
  }

  // Keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (e.code === "ArrowRight") {
        setFlipped(false);
        setIndex((i) => Math.min(activeDeck.length - 1, i + 1));
      } else if (e.code === "ArrowLeft") {
        setFlipped(false);
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key.toLowerCase() === "a") {
        handlePlay();
      } else if (e.key === "1") {
        markStatus("learning");
      } else if (e.key === "2") {
        markStatus("mastered");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-zinc-400 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-mint" />
        Loading flashcards...
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => navigate(`/sets/${id}`)}
          className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white transition"
        >
          <ArrowLeft className="w-4 h-4" />
          {setData?.title || "Back"}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setKoreanFirst((v) => !v)}
            className="rounded-full border border-line bg-surface px-3 py-1 text-xs text-zinc-300 hover:border-mint/50"
          >
            {koreanFirst ? "Korean → English" : "English → Korean"}
          </button>
          <button
            onClick={() => {
              setOnlyLearning((v) => !v);
              setIndex(0);
              setFlipped(false);
            }}
            className={`rounded-full border px-3 py-1 text-xs transition ${
              onlyLearning
                ? "border-mint/50 bg-mint/15 text-mint"
                : "border-line bg-surface text-zinc-300"
            }`}
          >
            {onlyLearning ? "Still Learning" : "All Cards"}
          </button>
          <button
            onClick={shuffleDeck}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1 text-xs text-zinc-300 hover:border-mint/50"
          >
            <Shuffle className="w-3.5 h-3.5" />
            Shuffle
          </button>
        </div>
      </div>

      {!current ? (
        <div className="rounded-2xl border border-line bg-surface p-12 text-center space-y-3">
          <Check className="w-10 h-10 text-mint mx-auto" />
          <h2 className="text-xl font-semibold text-white">All cards mastered!</h2>
          <p className="text-sm text-zinc-400">Switch back to "All Cards" to review again.</p>
          <button
            onClick={() => setOnlyLearning(false)}
            className="rounded-full bg-mint px-5 py-2 text-sm font-semibold text-zinc-950"
          >
            Show All Cards
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>
              Card {index + 1} / {activeDeck.length}
            </span>
            <div className="flex items-center gap-1.5">
              <span>Speed:</span>
              {[0.75, 1.0, 1.2].map((s) => (
                <button
                  key={s}
                  onClick={() => setSpeed(s)}
                  className={`rounded px-2 py-0.5 border text-[11px] ${
                    speed === s
                      ? "border-mint/50 bg-mint/15 text-mint"
                      : "border-line text-zinc-400 hover:text-white"
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          </div>

          {/* Flip Card */}
          <div
            className="perspective-1200 cursor-pointer select-none"
            onClick={() => setFlipped((v) => !v)}
            data-testid="flashcard"
          >
            <div
              className={`relative h-80 w-full preserve-3d transition-transform duration-500 ${
                flipped ? "rotate-y-180" : ""
              }`}
            >
              {/* Front */}
              <div className="backface-hidden absolute inset-0 rounded-3xl border border-line bg-surface p-8 flex flex-col items-center justify-center shadow-2xl">
                <div className="absolute top-5 left-6 text-xs uppercase tracking-wider text-zinc-500">
                  {koreanFirst ? "Korean" : "English"}
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePlay(current);
                  }}
                  className={`absolute top-4 right-5 rounded-full p-2.5 border transition ${
                    playing
                      ? "border-mint bg-mint/20 text-mint"
                      : "border-line bg-surface2 text-zinc-200 hover:border-mint/50 hover:text-mint"
                  }`}
                  aria-label="Play pronunciation"
                >
                  <Volume2 className="w-5 h-5" />
                </button>

                <div className="text-center space-y-3">
                  <div
                    className={`font-bold text-white ${
                      koreanFirst ? "text-5xl" : "text-3xl"
                    }`}
                  >
                    {koreanFirst ? current.korean : current.english}
                  </div>
                  {koreanFirst && current.romanization && (
                    <div className="text-sm text-zinc-500">{current.romanization}</div>
                  )}
                </div>

                <div className="absolute bottom-5 text-xs text-zinc-500">
                  Click or press Space to flip
                </div>
              </div>

              {/* Back */}
              <div className="backface-hidden rotate-y-180 absolute inset-0 rounded-3xl border border-mint/40 bg-[#141a1d] p-8 flex flex-col items-center justify-center shadow-2xl">
                <div className="absolute top-5 left-6 text-xs uppercase tracking-wider text-mint">
                  {koreanFirst ? "English" : "Korean"}
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePlay(current);
                  }}
                  className="absolute top-4 right-5 rounded-full p-2.5 border border-mint/40 bg-mint/10 text-mint hover:bg-mint/20 transition"
                  aria-label="Play pronunciation"
                >
                  <Volume2 className="w-5 h-5" />
                </button>

                <div className="text-center space-y-3">
                  <div
                    className={`font-bold text-white ${
                      koreanFirst ? "text-3xl" : "text-5xl"
                    }`}
                  >
                    {koreanFirst ? current.english : current.korean}
                  </div>
                  {!koreanFirst && current.romanization && (
                    <div className="text-sm text-mint/80">{current.romanization}</div>
                  )}
                  {current.example && (
                    <div className="text-sm text-zinc-400 pt-2 max-w-md">{current.example}</div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <button
              onClick={() => {
                setFlipped(false);
                setIndex((i) => Math.max(0, i - 1));
              }}
              disabled={index === 0}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-4 py-2 text-sm text-zinc-200 hover:bg-surface2 disabled:opacity-30"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </button>

            <div className="flex items-center gap-3">
              <button
                onClick={() => markStatus("learning")}
                className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-5 py-2 text-sm font-medium text-amber-200 hover:bg-amber-500/20 transition"
              >
                <RotateCcw className="w-4 h-4" />
                Still learning (1)
              </button>
              <button
                onClick={() => markStatus("mastered")}
                className="inline-flex items-center gap-2 rounded-full bg-mint px-5 py-2 text-sm font-semibold text-zinc-950 hover:bg-mint-bright transition"
              >
                <Check className="w-4 h-4" />
                Know it (2)
              </button>
            </div>

            <button
              onClick={() => {
                setFlipped(false);
                setIndex((i) => Math.min(activeDeck.length - 1, i + 1));
              }}
              disabled={index >= activeDeck.length - 1}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-4 py-2 text-sm text-zinc-200 hover:bg-surface2 disabled:opacity-30"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <p className="text-center text-xs text-zinc-500">
            Shortcuts: Space flip · A audio · ← / → navigate · 1 still learning · 2 mastered
          </p>
        </>
      )}
    </div>
  );
}
