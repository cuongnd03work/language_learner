import { useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Download,
  Volume2,
  Eye,
  EyeOff,
  CheckCircle2,
  XCircle,
  Sparkles,
} from "lucide-react";
import type { CheckInQuestion, MatchedVocab, PodcastEpisode } from "../types";
import { formatMs, playWordAudio } from "../audioHelper";

interface PodcastPlayerProps {
  episode: PodcastEpisode;
}

const SPEEDS = [0.75, 0.9, 1.0, 1.25];

function highlightVocabText(
  text: string,
  vocab: MatchedVocab[],
  onSelectVocab: (v: MatchedVocab) => void
) {
  if (!vocab.length) return text;
  const targets = vocab
    .map((v) => {
      const stem = v.korean.length >= 2 && v.korean.endsWith("다") ? v.korean.slice(0, -1) : v.korean;
      return { vocab: v, token: text.includes(v.korean) ? v.korean : stem };
    })
    .filter((item) => item.token.length >= 1 && text.includes(item.token))
    .sort((a, b) => b.token.length - a.token.length);

  if (!targets.length) return text;

  const escaped = targets.map((t) => t.token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "g");
  const parts = text.split(regex);

  return parts.map((part, idx) => {
    const found = targets.find((t) => t.token === part);
    if (!found) return <span key={idx}>{part}</span>;
    return (
      <button
        key={idx}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelectVocab(found.vocab);
        }}
        className="mx-[1px] inline-flex items-center rounded-md bg-mint/20 px-1 py-0.5 text-mint border border-mint/40 hover:bg-mint/30 transition font-medium"
        title={`${found.vocab.korean} — ${found.vocab.english}`}
      >
        {part}
      </button>
    );
  });
}

export default function PodcastPlayer({ episode }: PodcastPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(episode.duration_ms || 0);
  const [speed, setSpeed] = useState(1.0);
  const [showEnglish, setShowEnglish] = useState(true);
  const [selectedVocab, setSelectedVocab] = useState<MatchedVocab | null>(null);

  // Check-in quiz state
  const [answeredIds, setAnsweredIds] = useState<Record<string, number>>({});
  const [activePromptQ, setActivePromptQ] = useState<CheckInQuestion | null>(null);
  const [triggeredIds, setTriggeredIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setIsPlaying(false);
    setCurrentMs(0);
    setDurationMs(episode.duration_ms || 0);
    setSelectedVocab(null);
    setAnsweredIds({});
    setActivePromptQ(null);
    setTriggeredIds(new Set());
  }, [episode.id, episode.duration_ms]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [speed]);

  const activeLineIndex = useMemo(() => {
    const idx = episode.dialogue.findIndex(
      (line) => currentMs >= line.start_ms && currentMs <= line.end_ms + 250
    );
    return idx;
  }, [currentMs, episode.dialogue]);

  const checkInByLine = useMemo(() => {
    const map = new Map<number, CheckInQuestion[]>();
    for (const q of episode.check_in_questions) {
      const list = map.get(q.after_line_index) || [];
      list.push(q);
      map.set(q.after_line_index, list);
    }
    return map;
  }, [episode.check_in_questions]);

  function handleTimeUpdate() {
    const el = audioRef.current;
    if (!el) return;
    const ms = el.currentTime * 1000;
    setCurrentMs(ms);

    // Check if playback crossed a check-in question trigger point
    if (episode.check_in_enabled && !activePromptQ) {
      for (const q of episode.check_in_questions) {
        if (triggeredIds.has(q.id) || answeredIds[q.id] !== undefined) continue;
        const targetLine = episode.dialogue[q.after_line_index];
        if (targetLine && ms >= targetLine.end_ms && ms <= targetLine.end_ms + 650) {
          el.pause();
          setIsPlaying(false);
          setTriggeredIds((prev) => new Set(prev).add(q.id));
          setActivePromptQ(q);
          break;
        }
      }
    }
  }

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }

  function seekMs(ms: number) {
    const el = audioRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(durationMs || el.duration * 1000 || 0, ms));
    el.currentTime = clamped / 1000;
    setCurrentMs(clamped);
  }

  function answerCheckIn(q: CheckInQuestion, optIdx: number) {
    setAnsweredIds((prev) => ({ ...prev, [q.id]: optIdx }));
  }

  const audioSrc = `/media/${episode.audio_path}`;

  return (
    <div className="space-y-5">
      {/* Audio player card */}
      <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 mb-1.5">
              <span className="rounded-full bg-mint/15 px-2.5 py-0.5 text-mint border border-mint/30">
                {episode.podcast_type}
              </span>
              <span className="rounded-full bg-surface2 px-2.5 py-0.5 border border-line">
                {episode.level}
              </span>
              <span className="rounded-full bg-surface2 px-2.5 py-0.5 border border-line">
                {episode.language_mode}
              </span>
              <span className="text-zinc-500">
                {episode.speaker1_name} ({episode.speaker1_voice}) & {episode.speaker2_name} ({episode.speaker2_voice})
              </span>
            </div>
            <h2 className="text-xl font-semibold text-white">{episode.title}</h2>
            {episode.summary && <p className="text-sm text-zinc-400 mt-1">{episode.summary}</p>}
          </div>
          <a
            href={audioSrc}
            download={`podcast_${episode.id}.wav`}
            className="inline-flex items-center gap-2 rounded-full border border-line bg-surface2 px-4 py-2 text-xs font-medium text-zinc-200 hover:border-mint/50 hover:text-white transition"
          >
            <Download className="w-3.5 h-3.5" />
            Download WAV
          </a>
        </div>

        <audio
          ref={audioRef}
          src={audioSrc}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const dur = e.currentTarget.duration;
            if (Number.isFinite(dur) && dur > 0) {
              setDurationMs(Math.round(dur * 1000));
            }
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          onTimeUpdate={handleTimeUpdate}
        />

        {/* Scrubber */}
        <div className="space-y-1.5">
          <input
            type="range"
            min={0}
            max={Math.max(1, durationMs)}
            value={Math.min(currentMs, durationMs)}
            onChange={(e) => seekMs(Number(e.target.value))}
            className="w-full accent-mint cursor-pointer"
            aria-label="Podcast timeline"
          />
          <div className="flex justify-between text-xs text-zinc-400 font-mono">
            <span>{formatMs(currentMs)}</span>
            <span>{formatMs(durationMs)}</span>
          </div>
        </div>

        {/* Transport controls */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => seekMs(currentMs - 5000)}
              className="rounded-full p-2 text-zinc-300 hover:bg-surface2 hover:text-white transition"
              title="Back 5 seconds"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={togglePlay}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-mint text-zinc-950 hover:bg-mint-bright transition"
              aria-label={isPlaying ? "Pause podcast" : "Play podcast"}
            >
              {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
            </button>
            <button
              onClick={() => seekMs(currentMs + 5000)}
              className="rounded-full p-2 text-zinc-300 hover:bg-surface2 hover:text-white transition"
              title="Forward 5 seconds"
            >
              <RotateCw className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {SPEEDS.map((s) => (
              <button
                key={s}
                onClick={() => setSpeed(s)}
                className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
                  speed === s
                    ? "border-mint/50 bg-mint/15 text-mint"
                    : "border-line text-zinc-400 hover:text-white"
                }`}
              >
                {s}x
              </button>
            ))}
            <button
              onClick={() => setShowEnglish((v) => !v)}
              className="ml-2 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface2 px-3 py-1 text-xs text-zinc-200 hover:border-mint/40 transition"
            >
              {showEnglish ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showEnglish ? "Hide English" : "Show English"}
            </button>
          </div>
        </div>
      </div>

      {/* Selected vocab popover card */}
      {selectedVocab && (
        <div
          className="flex items-center justify-between gap-4 rounded-xl border border-mint/40 bg-mint/10 px-5 py-3"
          data-testid="vocab-popover"
        >
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-semibold text-white">{selectedVocab.korean}</span>
              {selectedVocab.romanization && (
                <span className="text-xs text-mint/80">{selectedVocab.romanization}</span>
              )}
            </div>
            <div className="text-sm text-zinc-200">{selectedVocab.english}</div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => playWordAudio({ text: selectedVocab.korean, speed: 0.95 })}
              className="inline-flex items-center gap-1.5 rounded-full bg-mint px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-mint-bright transition"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Pronounce
            </button>
            <button
              onClick={() => setSelectedVocab(null)}
              className="rounded-full px-2.5 py-1 text-xs text-zinc-300 hover:text-white"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Check-in live pause modal */}
      {activePromptQ && (
        <div className="rounded-2xl border border-mint/50 bg-[#142022] p-5 space-y-4">
          <div className="flex items-center gap-2 text-mint text-xs font-semibold uppercase tracking-wide">
            <Sparkles className="w-4 h-4" />
            Check-in Question
          </div>
          <p className="text-white font-medium">{activePromptQ.question}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {activePromptQ.options.map((opt, idx) => {
              const chosen = answeredIds[activePromptQ.id];
              const isChosen = chosen === idx;
              const isCorrect = idx === activePromptQ.correct_index;
              let cls = "border-line bg-surface hover:border-mint/50 text-zinc-200";
              if (chosen !== undefined) {
                if (isCorrect) cls = "border-emerald-400 bg-emerald-500/15 text-emerald-100";
                else if (isChosen) cls = "border-red-400 bg-red-500/15 text-red-100";
                else cls = "border-line bg-surface/50 text-zinc-500";
              }
              return (
                <button
                  key={idx}
                  onClick={() => answeredIds[activePromptQ.id] === undefined && answerCheckIn(activePromptQ, idx)}
                  className={`rounded-xl border px-4 py-2.5 text-left text-sm transition ${cls}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
          {answeredIds[activePromptQ.id] !== undefined && (
            <div className="flex items-center justify-between gap-4 pt-1">
              <p className="text-xs text-zinc-300">{activePromptQ.explanation}</p>
              <button
                onClick={() => {
                  setActivePromptQ(null);
                  audioRef.current?.play().catch(() => {});
                }}
                className="shrink-0 rounded-full bg-mint px-5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-mint-bright transition"
              >
                Continue Podcast
              </button>
            </div>
          )}
        </div>
      )}

      {/* Synced script */}
      <div className="rounded-2xl border border-line bg-surface overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <h3 className="text-sm font-semibold text-white">Interactive Script</h3>
          <span className="text-xs text-zinc-400">
            Click any line to jump · Click highlighted words for meaning
          </span>
        </div>
        <div className="divide-y divide-line/60">
          {episode.dialogue.map((line) => {
            const active = activeLineIndex === line.index;
            const isS2 = line.speaker === "speaker2";
            const inlineQuestions = checkInByLine.get(line.index) || [];

            return (
              <div key={line.index}>
                <div
                  onClick={() => seekMs(line.start_ms)}
                  className={`flex gap-4 px-5 py-4 cursor-pointer transition ${
                    active ? "bg-mint/10 border-l-2 border-l-mint" : "hover:bg-surface2/50 border-l-2 border-l-transparent"
                  }`}
                >
                  <div className="shrink-0 w-24">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        isS2
                          ? "bg-indigo-500/15 text-indigo-300 border border-indigo-400/30"
                          : "bg-mint/15 text-mint border border-mint/30"
                      }`}
                    >
                      {line.speaker_name}
                    </span>
                    <div className="text-[11px] font-mono text-zinc-500 mt-1">
                      {formatMs(line.start_ms)}
                    </div>
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="text-base text-white leading-relaxed">
                      {highlightVocabText(line.korean, line.matched_vocab || [], (v) =>
                        setSelectedVocab(v)
                      )}
                    </div>
                    {showEnglish && line.english && (
                      <p className="text-sm text-zinc-400">{line.english}</p>
                    )}
                  </div>
                </div>

                {/* Inline check-in cards directly below their line */}
                {inlineQuestions.map((q) => {
                  const chosen = answeredIds[q.id];
                  const isCorrect = chosen === q.correct_index;
                  return (
                    <div
                      key={q.id}
                      className="mx-5 my-3 rounded-xl border border-line bg-canvas/80 p-4 space-y-3"
                      data-testid="checkin-card"
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-mint">
                        <Sparkles className="w-3.5 h-3.5" />
                        Check-in Question
                      </div>
                      <p className="text-sm text-white font-medium">{q.question}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt, oi) => {
                          let style = "border-line bg-surface text-zinc-200 hover:border-mint/40";
                          if (chosen !== undefined) {
                            if (oi === q.correct_index)
                              style = "border-emerald-400 bg-emerald-500/15 text-emerald-100";
                            else if (oi === chosen)
                              style = "border-red-400 bg-red-500/15 text-red-100";
                            else style = "border-line bg-surface/50 text-zinc-500";
                          }
                          return (
                            <button
                              key={oi}
                              onClick={() => chosen === undefined && answerCheckIn(q, oi)}
                              className={`rounded-lg border px-3 py-2 text-left text-xs transition ${style}`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {chosen !== undefined && (
                        <div
                          className={`flex items-start gap-2 text-xs ${
                            isCorrect ? "text-emerald-300" : "text-amber-300"
                          }`}
                        >
                          {isCorrect ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          )}
                          <span>
                            {isCorrect ? "Correct! " : "Not quite. "}
                            {q.explanation}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
