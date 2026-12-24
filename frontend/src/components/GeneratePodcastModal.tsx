import { useEffect, useState } from "react";
import { X, HelpCircle, Crown, Loader2, AlertCircle } from "lucide-react";
import { api } from "../api";
import type { PodcastEpisode, VoiceInfo } from "../types";

interface GeneratePodcastModalProps {
  setId: number;
  setTitle: string;
  onClose: () => void;
  onGenerated: (episode: PodcastEpisode) => void;
}

const PODCAST_TYPES = [
  "Conversational",
  "Cafe Roleplay",
  "Interview",
  "Mini Lesson",
  "News Briefing",
];

const DURATIONS = ["Auto", "Short (~1 min)", "Medium (~2 min)", "Long (~4 min)"];

const LEVELS = [
  "TOPIK 1 (Beginner)",
  "TOPIK 2 (Elementary)",
  "TOPIK 3 (Intermediate)",
  "TOPIK 4 (Upper-Int)",
  "TOPIK 5-6 (Advanced)",
];

const LANGUAGES = ["Korean", "Korean + English"];

export default function GeneratePodcastModal({
  setId,
  setTitle,
  onClose,
  onGenerated,
}: GeneratePodcastModalProps) {
  const [voices, setVoices] = useState<VoiceInfo[]>([]);
  const [providerName, setProviderName] = useState("");
  const [podcastType, setPodcastType] = useState("Conversational");
  const [speaker1, setSpeaker1] = useState("F1");
  const [speaker2, setSpeaker2] = useState("M1");
  const [duration, setDuration] = useState("Auto");
  const [level, setLevel] = useState("TOPIK 2 (Elementary)");
  const [language, setLanguage] = useState("Korean");
  const [checkInEnabled, setCheckInEnabled] = useState(true);
  const [topicHint, setTopicHint] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getVoices("podcast")
      .then((res) => {
        setVoices(res.voices);
        setProviderName(res.provider);
        const female = res.voices.find((v) => v.gender === "female") || res.voices[0];
        const male = res.voices.find((v) => v.gender === "male") || res.voices[1] || res.voices[0];
        if (female) setSpeaker1(female.id);
        if (male) setSpeaker2(male.id);
      })
      .catch(() => {
        // Fallback defaults remain usable
      });
  }, []);

  async function handleGenerate() {
    setError(null);
    setGenerating(true);
    try {
      const episode = await api.generatePodcast(setId, {
        podcast_type: podcastType,
        speaker1_voice: speaker1,
        speaker2_voice: speaker2,
        duration,
        level,
        language,
        check_in_questions: checkInEnabled,
        topic_hint: topicHint.trim(),
      });
      onGenerated(episode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate podcast");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Generate a podcast"
    >
      <div className="w-full max-w-xl rounded-2xl border border-line bg-[#18191b] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between px-7 pt-7 pb-4">
          <div>
            <h2 className="text-2xl font-semibold text-white tracking-tight">
              Generate a podcast
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              New edits to <span className="text-zinc-200">{setTitle}</span> after the generation will not impact the podcast
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={generating}
            className="rounded-full p-2 text-zinc-300 border border-line hover:bg-surface2 hover:text-white transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form rows matching screenshot layout */}
        <div className="px-7 py-2 space-y-5">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-400" />
              <span className="break-words">{error}</span>
            </div>
          )}

          {/* Type of podcast */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
              <label htmlFor="pod-type">Type of podcast*</label>
              <span title="Controls conversation structure and tone">
                <HelpCircle className="w-4 h-4 text-zinc-400" />
              </span>
            </div>
            <select
              id="pod-type"
              value={podcastType}
              onChange={(e) => setPodcastType(e.target.value)}
              disabled={generating}
              className="w-56 rounded-full border border-zinc-600 bg-[#121315] px-4 py-2 text-sm text-white focus:border-mint focus:outline-none"
            >
              {PODCAST_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Speaker 1 */}
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="pod-spk1" className="text-sm font-medium text-zinc-100">
              Speaker 1
            </label>
            <select
              id="pod-spk1"
              value={speaker1}
              onChange={(e) => setSpeaker1(e.target.value)}
              disabled={generating}
              className="w-56 rounded-full border border-zinc-600 bg-[#121315] px-4 py-2 text-sm text-white focus:border-mint focus:outline-none"
            >
              {voices.length > 0 ? (
                voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))
              ) : (
                <option value="F1">F1 — Jisoo</option>
              )}
            </select>
          </div>

          {/* Speaker 2 */}
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="pod-spk2" className="text-sm font-medium text-zinc-100">
              Speaker 2
            </label>
            <select
              id="pod-spk2"
              value={speaker2}
              onChange={(e) => setSpeaker2(e.target.value)}
              disabled={generating}
              className="w-56 rounded-full border border-zinc-600 bg-[#121315] px-4 py-2 text-sm text-white focus:border-mint focus:outline-none"
            >
              {voices.length > 0 ? (
                voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))
              ) : (
                <option value="M1">M1 — Minjun</option>
              )}
            </select>
          </div>

          {/* Duration */}
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="pod-duration" className="text-sm font-medium text-zinc-100">
              Duration*
            </label>
            <select
              id="pod-duration"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              disabled={generating}
              className="w-56 rounded-full border border-zinc-600 bg-[#121315] px-4 py-2 text-sm text-white focus:border-mint focus:outline-none"
            >
              {DURATIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Level */}
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="pod-level" className="text-sm font-medium text-zinc-100">
              Level (TOPIK)*
            </label>
            <select
              id="pod-level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              disabled={generating}
              className="w-56 rounded-full border border-zinc-600 bg-[#121315] px-4 py-2 text-sm text-white focus:border-mint focus:outline-none"
            >
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          {/* Language */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <label htmlFor="pod-lang" className="text-sm font-medium text-zinc-100">
                Language*
              </label>
              <p className="text-xs text-zinc-400 mt-0.5">
                Pure Korean dialogue or bilingual Korean + English explanations
              </p>
            </div>
            <select
              id="pod-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              disabled={generating}
              className="w-56 shrink-0 rounded-full border border-zinc-600 bg-[#121315] px-4 py-2 text-sm text-white focus:border-mint focus:outline-none"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          {/* Optional topic hint */}
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="pod-topic" className="text-sm font-medium text-zinc-300">
              Scenario (optional)
            </label>
            <input
              id="pod-topic"
              value={topicHint}
              onChange={(e) => setTopicHint(e.target.value)}
              disabled={generating}
              placeholder="e.g., Ordering coffee in Seoul"
              className="w-56 rounded-full border border-zinc-700 bg-[#121315] px-4 py-1.5 text-sm text-white placeholder:text-zinc-500 focus:border-mint focus:outline-none"
            />
          </div>

          <div className="border-t border-line pt-4">
            {/* Check In Questions toggle */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-200">
                  <Crown className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-medium text-zinc-100">Check In Questions</div>
                  <div className="text-xs text-zinc-400">
                    Answer comprehension questions while the podcast plays
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={checkInEnabled}
                aria-label="Check In Questions"
                onClick={() => setCheckInEnabled((v) => !v)}
                disabled={generating}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  checkInEnabled ? "bg-mint" : "bg-zinc-600"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    checkInEnabled ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-7 pt-6 pb-7">
          <div className="text-xs text-zinc-500">
            {providerName ? `TTS: ${providerName}` : ""}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              disabled={generating}
              className="rounded-full border border-zinc-600 px-6 py-2 text-sm font-medium text-white hover:bg-surface2 disabled:opacity-50 transition"
            >
              Cancel
            </button>
            <button
              onClick={handleGenerate}
              disabled={generating}
              className="flex items-center gap-2 rounded-full bg-mint px-7 py-2 text-sm font-semibold text-zinc-950 hover:bg-mint-bright disabled:opacity-70 transition"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating...
                </>
              ) : (
                "Generate"
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
