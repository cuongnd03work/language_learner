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
} from "lucide-react";
import type { CheckInQuestion, MatchedVocab, PodcastEpisode } from "../types";
import { formatMs, playWordAudio } from "../audioHelper";

interface PodcastPlayerProps {
  episode: PodcastEpisode;
}

interface CheckInMarker {
  question: CheckInQuestion;
  index: number;
  triggerMs: number;
  replayMs: number;
  pct: number;
}

const SPEEDS = [0.75, 0.9, 1.0, 1.25];
const OPTION_LETTERS = ["A", "B", "C", "D"];

function highlightVocabText(
  text: string,
  vocab: MatchedVocab[],
  onSelectVocab: (v: MatchedVocab) => void
) {
  if (!vocab.length) return text;
  const targets = vocab
    .map((v) => {
      const stem =
        v.korean.length >= 2 && v.korean.endsWith("다")
          ? v.korean.slice(0, -1)
          : v.korean;
      const firstToken = v.korean.includes(" ") ? v.korean.split(" ")[0] : v.korean;
      const matchedToken = text.includes(v.korean)
        ? v.korean
        : text.includes(stem)
        ? stem
        : text.includes(firstToken)
        ? firstToken
        : "";
      return { vocab: v, token: matchedToken };
    })
    .filter((item) => item.token.length >= 1)
    .sort((a, b) => b.token.length - a.token.length);

  if (!targets.length) return text;

  const escaped = targets.map((t) =>
    t.token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  );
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
        className="mx-[1px] inline rounded bg-brand-soft px-1 py-0.5 text-brand-text underline decoration-dotted underline-offset-4 hover:opacity-85 transition font-semibold"
        title={`${found.vocab.korean} — ${found.vocab.english}`}
      >
        {part}
      </button>
    );
  });
}

export default function PodcastPlayer({ episode }: PodcastPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(episode.duration_ms || 0);
  const [speed, setSpeed] = useState(1.0);
  const [showEnglish, setShowEnglish] = useState(true);
  const [selectedVocab, setSelectedVocab] = useState<MatchedVocab | null>(null);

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
    return episode.dialogue.findIndex(
      (line) => currentMs >= line.start_ms && currentMs <= line.end_ms + 250
    );
  }, [currentMs, episode.dialogue]);

  const checkInMarkers = useMemo<CheckInMarker[]>(() => {
    return episode.check_in_questions.map((q, index) => {
      const targetLine = episode.dialogue[q.after_line_index];
      const triggerMs = targetLine ? targetLine.end_ms : 0;
      const replayLine =
        episode.dialogue[Math.max(0, q.after_line_index - 1)] || targetLine;
      const replayMs = replayLine ? replayLine.start_ms : 0;
      const pct =
        durationMs > 0
          ? Math.max(2, Math.min(98, (triggerMs / durationMs) * 100))
          : 0;
      return { question: q, index, triggerMs, replayMs, pct };
    });
  }, [episode.check_in_questions, episode.dialogue, durationMs]);

  const markerByQuestionId = useMemo(() => {
    const map = new Map<string, CheckInMarker>();
    for (const m of checkInMarkers) map.set(m.question.id, m);
    return map;
  }, [checkInMarkers]);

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
    if (!el || isScrubbingRef.current) return;
    const ms = el.currentTime * 1000;
    setCurrentMs(ms);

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
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  }

  function seekMs(ms: number) {
    const el = audioRef.current;
    const maxDur =
      durationMs || (el && Number.isFinite(el.duration) ? el.duration * 1000 : 0);
    const clamped = Math.max(0, maxDur > 0 ? Math.min(maxDur, ms) : ms);
    if (el) {
      el.currentTime = clamped / 1000;
    }
    setCurrentMs(clamped);
  }

  function seekFromPointerEvent(clientX: number) {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || durationMs <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    seekMs(ratio * durationMs);
  }

  function handleScrubPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    isScrubbingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekFromPointerEvent(e.clientX);
  }

  function handleScrubPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!isScrubbingRef.current) return;
    seekFromPointerEvent(e.clientX);
  }

  function handleScrubPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!isScrubbingRef.current) return;
    isScrubbingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  function handleScrubKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      seekMs(currentMs - 5000);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      seekMs(currentMs + 5000);
    }
  }

  function replayCheckIn(marker: CheckInMarker) {
    setActivePromptQ(null);
    seekMs(marker.replayMs);
    audioRef.current?.play().catch(() => {});
    const cardEl = document.getElementById(`checkin-${marker.question.id}`);
    cardEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function answerCheckIn(q: CheckInQuestion, optIdx: number) {
    setAnsweredIds((prev) => ({ ...prev, [q.id]: optIdx }));
  }

  const audioSrc = `/media/${episode.audio_path}`;
  const progressPct =
    durationMs > 0 ? Math.max(0, Math.min(100, (currentMs / durationMs) * 100)) : 0;
  const totalCheckIns = checkInMarkers.length;
  const activeMarker = activePromptQ ? markerByQuestionId.get(activePromptQ.id) : null;

  return (
    <div className="space-y-5">
      {/* Main Audio Player Card */}
      <div className="rounded-2xl border border-line bg-surface p-6 space-y-5 shadow-card-dark">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="text-xs font-medium text-muted">
              {episode.podcast_type} · {episode.level} · {episode.language_mode} ·{" "}
              {episode.speaker1_name} &amp; {episode.speaker2_name}
            </div>
            <h2 className="text-xl font-bold text-ink leading-snug">{episode.title}</h2>
            {episode.summary && (
              <p className="text-sm text-muted leading-relaxed">{episode.summary}</p>
            )}
          </div>

          <a
            href={audioSrc}
            download={`podcast_${episode.id}.wav`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-action border border-line bg-surface2 px-3.5 py-1.5 text-xs font-semibold text-ink hover:border-brand transition"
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
            if (Number.isFinite(dur) && dur > 0) setDurationMs(Math.round(dur * 1000));
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          onTimeUpdate={handleTimeUpdate}
        />

        {/* Custom Scrubber with Check-in Question Markers */}
        <div className="space-y-1.5">
          <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            aria-label="Podcast timeline"
            aria-valuemin={0}
            aria-valuemax={Math.max(1, durationMs)}
            aria-valuenow={Math.round(currentMs)}
            onPointerDown={handleScrubPointerDown}
            onPointerMove={handleScrubPointerMove}
            onPointerUp={handleScrubPointerUp}
            onPointerCancel={handleScrubPointerUp}
            onKeyDown={handleScrubKeyDown}
            className="relative py-3 cursor-pointer select-none group focus:outline-none"
          >
            <div className="relative h-1.5 w-full rounded-full bg-surface2">
              {/* Played progress fill */}
              <div
                className="h-full rounded-full bg-brand"
                style={{ width: `${progressPct}%` }}
              />

              {/* Check-in markers */}
              {checkInMarkers.map((m) => {
                const chosen = answeredIds[m.question.id];
                const dotColor =
                  chosen === undefined
                    ? "bg-star"
                    : chosen === m.question.correct_index
                    ? "bg-ok"
                    : "bg-bad";
                return (
                  <button
                    key={m.question.id}
                    type="button"
                    data-testid="checkin-marker"
                    aria-label={`Check-in ${m.index + 1} at ${formatMs(m.triggerMs)}`}
                    title={`Check-in ${m.index + 1} (${formatMs(m.triggerMs)}) — Click to replay segment: ${m.question.question}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      replayCheckIn(m);
                    }}
                    className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3 w-3 rounded-full ring-2 ring-surface transition-transform hover:scale-125 z-10 ${dotColor}`}
                    style={{ left: `${m.pct}%` }}
                  />
                );
              })}

              {/* Playhead thumb */}
              <div
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full bg-ink shadow transition-transform scale-90 group-hover:scale-110 z-20"
                style={{ left: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-muted font-mono tabular-nums">
            <span>{formatMs(currentMs)}</span>
            {totalCheckIns > 0 && (
              <span className="inline-flex items-center gap-1.5 font-sans text-[11px] text-muted">
                <span className="h-2 w-2 rounded-full bg-star shrink-0" />
                {totalCheckIns} check-in point{totalCheckIns === 1 ? "" : "s"} — click dot to replay
              </span>
            )}
            <span>{formatMs(durationMs)}</span>
          </div>
        </div>

        {/* Playback Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => seekMs(currentMs - 5000)}
              className="rounded-full p-2 text-muted hover:bg-surface2 hover:text-ink transition"
              title="Back 5 seconds"
              aria-label="Back 5 seconds"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-brand text-brand-ink hover:bg-brand-hover transition"
              aria-label={isPlaying ? "Pause podcast" : "Play podcast"}
            >
              {isPlaying ? (
                <Pause className="w-5 h-5" />
              ) : (
                <Play className="w-5 h-5 ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => seekMs(currentMs + 5000)}
              className="rounded-full p-2 text-muted hover:bg-surface2 hover:text-ink transition"
              title="Forward 5 seconds"
              aria-label="Forward 5 seconds"
            >
              <RotateCw className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center rounded-full border border-line bg-surface2 p-0.5">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
                    speed === s
                      ? "bg-brand text-brand-ink"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowEnglish((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-action border border-line bg-surface2 px-3.5 py-1.5 text-xs font-semibold text-ink hover:border-brand transition"
            >
              {showEnglish ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              {showEnglish ? "Hide English" : "Show English"}
            </button>
          </div>
        </div>
      </div>

      {/* Selected Vocabulary Popover */}
      {selectedVocab && (
        <div
          className="flex flex-wrap items-center justify-between gap-4 rounded-tile border border-brand bg-brand-soft px-5 py-3"
          data-testid="vocab-popover"
        >
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-ink">{selectedVocab.korean}</span>
              {selectedVocab.romanization && (
                <span className="text-xs text-muted">{selectedVocab.romanization}</span>
              )}
            </div>
            <div className="text-sm text-ink">{selectedVocab.english}</div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => playWordAudio({ text: selectedVocab.korean, speed: 0.95 })}
              className="inline-flex items-center gap-1.5 rounded-action bg-brand px-3.5 py-1.5 text-xs font-semibold text-brand-ink hover:bg-brand-hover transition"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Pronounce
            </button>
            <button
              type="button"
              onClick={() => setSelectedVocab(null)}
              className="rounded-action px-3 py-1.5 text-xs font-medium text-muted hover:text-ink transition"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Active Pause Check-in Prompt */}
      {activePromptQ && (
        <div className="rounded-tile border border-line border-l-4 border-l-brand bg-surface2 p-5 space-y-4 shadow-card-dark">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-brand-text">
              Check-in {activeMarker ? `${activeMarker.index + 1} / ${totalCheckIns}` : "Question"}
            </span>
            {activeMarker && (
              <button
                type="button"
                onClick={() => replayCheckIn(activeMarker)}
                className="inline-flex items-center gap-1.5 rounded-action border border-line bg-surface px-3 py-1 text-xs font-semibold text-ink hover:border-brand transition tabular-nums"
              >
                <RotateCcw className="w-3 h-3" />
                Replay · {formatMs(activeMarker.replayMs)}
              </button>
            )}
          </div>
          <p className="text-base text-ink font-semibold">{activePromptQ.question}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {activePromptQ.options.map((opt, idx) => {
              const chosen = answeredIds[activePromptQ.id];
              const isChosen = chosen === idx;
              const isCorrect = idx === activePromptQ.correct_index;
              let cls = "border-line bg-surface hover:border-brand text-ink";
              if (chosen !== undefined) {
                if (isCorrect) cls = "border-ok bg-ok-soft text-ok";
                else if (isChosen) cls = "border-bad bg-bad-soft text-bad";
                else cls = "border-line bg-canvas text-muted";
              }
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() =>
                    answeredIds[activePromptQ.id] === undefined &&
                    answerCheckIn(activePromptQ, idx)
                  }
                  className={`flex items-center gap-2.5 rounded-tile border px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium transition ${cls}`}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-surface border border-line text-[11px] font-bold text-muted">
                    {OPTION_LETTERS[idx] ?? idx + 1}
                  </span>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>
          {answeredIds[activePromptQ.id] !== undefined && (
            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <p className="text-xs text-muted">{activePromptQ.explanation}</p>
              <button
                type="button"
                onClick={() => {
                  setActivePromptQ(null);
                  audioRef.current?.play().catch(() => {});
                }}
                className="shrink-0 rounded-action bg-brand px-5 py-1.5 text-xs font-semibold text-brand-ink hover:bg-brand-hover transition"
              >
                Continue Podcast
              </button>
            </div>
          )}
        </div>
      )}

      {/* Interactive Script */}
      <div className="rounded-2xl border border-line bg-surface overflow-hidden shadow-card-dark">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-line">
          <h3 className="text-sm font-bold text-ink">Interactive Script</h3>
          <span className="text-xs text-muted">
            Click any line to jump · Click highlighted words for meaning
          </span>
        </div>
        <div className="divide-y divide-line">
          {episode.dialogue.map((line) => {
            const active = activeLineIndex === line.index;
            const isS2 = line.speaker === "speaker2";
            const inlineQuestions = checkInByLine.get(line.index) || [];

            return (
              <div key={line.index}>
                <div
                  onClick={() => seekMs(line.start_ms)}
                  className={`flex gap-4 px-5 py-4 cursor-pointer transition border-l-4 ${
                    active
                      ? "bg-brand-soft border-l-brand"
                      : "hover:bg-surface2 border-l-transparent"
                  }`}
                >
                  <div className="shrink-0 w-24 space-y-1 pt-0.5">
                    <div className="inline-flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          isS2 ? "bg-muted" : "bg-brand"
                        }`}
                      />
                      <span
                        className={`text-xs font-bold ${
                          isS2 ? "text-ink" : "text-brand-text"
                        }`}
                      >
                        {line.speaker_name}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-muted pl-3.5">
                      {formatMs(line.start_ms)}
                    </div>
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="text-base text-ink leading-relaxed font-medium">
                      {highlightVocabText(
                        line.korean,
                        line.matched_vocab || [],
                        (v) => setSelectedVocab(v)
                      )}
                    </div>
                    {showEnglish && line.english && (
                      <p className="text-sm text-muted">{line.english}</p>
                    )}
                  </div>
                </div>

                {inlineQuestions.map((q) => {
                  const chosen = answeredIds[q.id];
                  const isCorrect = chosen === q.correct_index;
                  const marker = markerByQuestionId.get(q.id);
                  return (
                    <div
                      key={q.id}
                      id={`checkin-${q.id}`}
                      className="mx-5 my-3 rounded-tile bg-surface2 border border-line border-l-4 border-l-brand p-4 space-y-3"
                      data-testid="checkin-card"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold uppercase tracking-wider text-brand-text">
                          Check-in {marker ? `${marker.index + 1} / ${totalCheckIns}` : "Question"}
                        </span>
                        {marker && (
                          <button
                            type="button"
                            onClick={() => replayCheckIn(marker)}
                            className="inline-flex items-center gap-1.5 rounded-action border border-line bg-surface px-3 py-1 text-xs font-semibold text-ink hover:border-brand transition tabular-nums"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Replay · {formatMs(marker.replayMs)}
                          </button>
                        )}
                      </div>
                      <p className="text-sm text-ink font-semibold">{q.question}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt, oi) => {
                          let style = "border-line bg-surface text-ink hover:border-brand";
                          if (chosen !== undefined) {
                            if (oi === q.correct_index)
                              style = "border-ok bg-ok-soft text-ok";
                            else if (oi === chosen)
                              style = "border-bad bg-bad-soft text-bad";
                            else style = "border-line bg-canvas text-muted";
                          }
                          return (
                            <button
                              key={oi}
                              type="button"
                              onClick={() => chosen === undefined && answerCheckIn(q, oi)}
                              className={`flex items-center gap-2.5 rounded-tile border px-3.5 py-2.5 text-left text-xs sm:text-sm font-medium transition ${style}`}
                            >
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-surface border border-line text-[11px] font-bold text-muted">
                                {OPTION_LETTERS[oi] ?? oi + 1}
                              </span>
                              <span>{opt}</span>
                            </button>
                          );
                        })}
                      </div>
                      {chosen !== undefined && (
                        <div
                          className={`flex items-start gap-2 text-xs font-medium ${
                            isCorrect ? "text-ok" : "text-bad"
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
