import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Layers,
  Folder as FolderIcon,
  Mic2,
  Loader2,
  ArrowRight,
} from "lucide-react";
import { StudyIcon } from "../components/icons/StudyIcon";
import { api } from "../api";
import type { Folder, PodcastSummary, StudySet } from "../types";
import { formatMs } from "../audioHelper";
import { FilterChip } from "../components/ui";
import { useShell } from "../App";

function relativeTime(iso?: string | null): string {
  if (!iso) return "Recently";
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ago`;
}

export default function HomePage() {
  const navigate = useNavigate();
  const { openImport, openNewSet, openNewFolder, dataVersion } = useShell();

  const [tab, setTab] = useState<"sets" | "folders" | "podcasts">("sets");
  const [sets, setSets] = useState<StudySet[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [podcasts, setPodcasts] = useState<PodcastSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([api.listSets(), api.listFolders(), api.listAllPodcasts()])
      .then(([s, f, p]) => {
        setSets(s);
        setFolders(f);
        setPodcasts(p);
      })
      .finally(() => setLoading(false));
  }, [dataVersion]);

  const recentSets = sets.slice(0, 6);
  const recentFolders = folders.slice(0, 6);
  const recentPodcasts = podcasts.slice(0, 6);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-ink tracking-tight">Home</h1>
        <p className="text-sm text-muted mt-1">Pick up right where you left off.</p>
      </div>

      {/* Knowt-inspired Your Recents container */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">Your Recents</h2>
          <Link
            to={
              tab === "folders"
                ? "/library/folders"
                : tab === "podcasts"
                ? "/library/podcasts"
                : "/library/sets"
            }
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-text hover:underline"
          >
            View all in Library
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="rounded-card border border-line bg-surface2/70 p-5 space-y-5">
          <div className="flex flex-wrap gap-2">
            <FilterChip active={tab === "sets"} onClick={() => setTab("sets")}>
              <Layers className="w-3.5 h-3.5" />
              Recent Sets
            </FilterChip>
            <FilterChip active={tab === "folders"} onClick={() => setTab("folders")}>
              <FolderIcon className="w-3.5 h-3.5" />
              Recent Folders
            </FilterChip>
            <FilterChip active={tab === "podcasts"} onClick={() => setTab("podcasts")}>
              <Mic2 className="w-3.5 h-3.5" />
              Recent Podcasts
            </FilterChip>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-10 text-muted gap-2 text-sm">
              <Loader2 className="w-4 h-4 animate-spin text-brand" />
              Loading recents...
            </div>
          ) : tab === "sets" ? (
            recentSets.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted">
                No study sets yet. Click <strong>+</strong> or <strong>Import (.apkg)</strong> to begin.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {recentSets.map((s) => {
                  const pct = s.card_count > 0 ? Math.round((s.mastered_count / s.card_count) * 100) : 0;
                  return (
                    <button
                      key={s.id}
                      onClick={() => navigate(`/sets/${s.id}`)}
                      className="text-left rounded-tile border border-line bg-surface p-4 hover:border-brand transition space-y-3 shadow-card"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-nav bg-surface2 shrink-0">
                          <StudyIcon name="studySet" size={20} />
                        </div>
                        <span className="rounded-chip bg-ok-soft px-2 py-0.5 text-[11px] font-bold text-ok tabular-nums">
                          {pct}%
                        </span>
                      </div>
                      <div>
                        <div className="font-bold text-sm text-ink line-clamp-1">{s.title}</div>
                        <div className="text-xs text-muted mt-0.5 tabular-nums">
                          {s.card_count} terms · Viewed {relativeTime(s.last_viewed_at || s.updated_at)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : tab === "folders" ? (
            recentFolders.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted">
                No folders yet. Create a folder to group split Anki decks cleanly.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {recentFolders.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => navigate(`/folders/${f.id}`)}
                    className="text-left rounded-tile border border-line bg-surface p-4 hover:border-brand transition space-y-3 shadow-card"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-nav bg-surface2">
                      <StudyIcon name="folder" size={20} />
                    </div>
                    <div>
                      <div className="font-bold text-sm text-ink line-clamp-1">{f.name}</div>
                      <div className="text-xs text-muted mt-0.5 tabular-nums">
                        {f.set_count} sets · {f.total_cards} terms
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : recentPodcasts.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted">
              No podcasts generated yet. Open any study set and click Podcast Studio.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {recentPodcasts.map((ep) => (
                <button
                  key={ep.id}
                  onClick={() => navigate(`/sets/${ep.set_id}/podcasts?episode=${ep.id}`)}
                  className="text-left rounded-tile border border-line bg-surface p-4 hover:border-brand transition space-y-3 shadow-card"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-8 w-8 items-center justify-center rounded-nav bg-surface2">
                      <StudyIcon name="podcast" size={20} />
                    </div>
                    <span className="text-[11px] font-mono text-muted tabular-nums">
                      {formatMs(ep.duration_ms)}
                    </span>
                  </div>
                  <div>
                    <div className="font-bold text-sm text-ink line-clamp-1">{ep.title}</div>
                    <div className="text-xs text-muted mt-0.5 line-clamp-1">
                      {ep.set_title || "Study set"} · {ep.dialogue.length} lines
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Quick Actions */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-ink">Quick Actions</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            onClick={openNewSet}
            className="text-left rounded-tile border border-line bg-surface p-5 hover:border-brand transition space-y-2 shadow-card"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-nav bg-surface2">
              <StudyIcon name="createSet" size={22} />
            </div>
            <div className="font-bold text-sm text-ink">Create flashcard set</div>
            <div className="text-xs text-muted">Build a custom Korean vocabulary deck manually.</div>
          </button>
          <button
            onClick={openImport}
            className="text-left rounded-tile border border-line bg-surface p-5 hover:border-brand transition space-y-2 shadow-card"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-nav bg-surface2">
              <StudyIcon name="importDeck" size={22} />
            </div>
            <div className="font-bold text-sm text-ink">Import Anki (.apkg) / Paste</div>
            <div className="text-xs text-muted">Split large Anki decks straight into a folder.</div>
          </button>
          <button
            onClick={openNewFolder}
            className="text-left rounded-tile border border-line bg-surface p-5 hover:border-brand transition space-y-2 shadow-card"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-nav bg-surface2">
              <StudyIcon name="folder" size={22} />
            </div>
            <div className="font-bold text-sm text-ink">Organize with a folder</div>
            <div className="text-xs text-muted">Group related sets and pin them to your sidebar.</div>
          </button>
        </div>
      </section>
    </div>
  );
}
