import { useEffect, useState } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { Headphones, Trash2, Cpu } from "lucide-react";
import { api } from "./api";
import type { SystemStatus } from "./types";
import { formatBytes } from "./audioHelper";
import HomePage from "./pages/HomePage";
import SetDetailPage from "./pages/SetDetailPage";
import FlashcardPage from "./pages/FlashcardPage";
import LearnPage from "./pages/LearnPage";
import ListeningPage from "./pages/ListeningPage";
import PodcastPage from "./pages/PodcastPage";

function AppShell() {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [showStatusMenu, setShowStatusMenu] = useState(false);

  async function loadStatus() {
    try {
      const s = await api.getStatus();
      setStatus(s);
    } catch {
      // Backend may be starting up
    }
  }

  useEffect(() => {
    loadStatus();
  }, []);

  async function handleClearCache() {
    await api.clearCache();
    await loadStatus();
    setShowStatusMenu(false);
  }

  return (
    <div className="min-h-screen bg-canvas text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint/15 border border-mint/40 text-mint group-hover:bg-mint/25 transition">
              <Headphones className="w-5 h-5" />
            </div>
            <div>
              <div className="text-base font-bold tracking-tight text-white leading-none">
                KoriFlow
              </div>
              <div className="text-[10px] text-zinc-500 mt-0.5">Local Korean Studio</div>
            </div>
          </Link>

          {status && (
            <div className="relative">
              <button
                onClick={() => {
                  loadStatus();
                  setShowStatusMenu((v) => !v);
                }}
                className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs text-zinc-300 hover:border-mint/40 transition"
                data-testid="provider-badge"
              >
                <span className="h-2 w-2 rounded-full bg-mint" />
                <span>
                  TTS: <strong className="text-white">{status.tts_provider}</strong>
                </span>
                <span className="text-zinc-600">|</span>
                <span>
                  LLM: <strong className="text-white">{status.llm_model}</strong>
                </span>
              </button>

              {showStatusMenu && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-line bg-surface p-4 shadow-2xl space-y-3 text-xs z-40">
                  <div className="flex items-center gap-2 text-zinc-200 font-semibold">
                    <Cpu className="w-4 h-4 text-mint" />
                    Active `.env` Providers
                  </div>
                  <div className="space-y-1.5 text-zinc-400">
                    <div className="flex justify-between">
                      <span>Word TTS</span>
                      <span className="text-white font-mono">{status.tts_provider}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Podcast TTS</span>
                      <span className="text-white font-mono">{status.podcast_tts_provider}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>LLM Provider</span>
                      <span className="text-white font-mono">{status.llm_provider}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>LLM Model</span>
                      <span className="text-white font-mono">{status.llm_model}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Word Audio Cache</span>
                      <span className="text-white font-mono">
                        {status.cache.total_files} files ({formatBytes(status.cache.total_bytes)})
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-zinc-500 border-t border-line pt-2">
                    Switch providers anytime in <code className="text-mint">.env</code> and restart the backend.
                  </p>
                  <button
                    onClick={handleClearCache}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 py-1.5 text-red-300 hover:bg-red-500/20 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear Word Audio Cache
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-8">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/sets/:setId" element={<SetDetailPage />} />
          <Route path="/sets/:setId/flashcards" element={<FlashcardPage />} />
          <Route path="/sets/:setId/learn" element={<LearnPage />} />
          <Route path="/sets/:setId/listening" element={<ListeningPage />} />
          <Route path="/sets/:setId/podcasts" element={<PodcastPage />} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
