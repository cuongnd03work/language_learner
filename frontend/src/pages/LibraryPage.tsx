import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Folder as FolderIcon,
  Search,
  Pin,
  Trash2,
  Loader2,
  FolderPlus,
  MoreHorizontal,
} from "lucide-react";
import { StudyIcon } from "../components/icons/StudyIcon";
import { api } from "../api";
import type { Folder, PodcastSummary, StudySet } from "../types";
import { formatMs } from "../audioHelper";
import { Button, FilterChip, IconButton } from "../components/ui";
import { useShell } from "../App";

interface LibraryPageProps {
  defaultTab: "sets" | "folders" | "podcasts";
}

export default function LibraryPage({ defaultTab }: LibraryPageProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { openNewSet, openNewFolder, refreshFolders, dataVersion, bumpDataVersion } = useShell();

  const [tab, setTab] = useState<"sets" | "folders" | "podcasts">(defaultTab);
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [sets, setSets] = useState<StudySet[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [podcasts, setPodcasts] = useState<PodcastSummary[]>([]);
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setTab(defaultTab);
  }, [defaultTab]);

  useEffect(() => {
    const q = searchParams.get("q");
    if (q !== null) setQuery(q);
  }, [searchParams]);

  async function loadAll() {
    setLoading(true);
    try {
      const [s, f, p] = await Promise.all([
        api.listSets(),
        api.listFolders(),
        api.listAllPodcasts(),
      ]);
      setSets(s);
      setFolders(f);
      setPodcasts(p);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [dataVersion]);

  const filteredSets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sets;
    return sets.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.folder_names || []).some((fn) => fn.toLowerCase().includes(q))
    );
  }, [sets, query]);

  const filteredFolders = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return folders;
    return folders.filter((f) => f.name.toLowerCase().includes(q));
  }, [folders, query]);

  const filteredPodcasts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return podcasts;
    return podcasts.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.set_title || "").toLowerCase().includes(q)
    );
  }, [podcasts, query]);

  async function handleTogglePin(e: React.MouseEvent, folder: Folder) {
    e.stopPropagation();
    await api.updateFolder(folder.id, { pinned: !folder.pinned });
    await refreshFolders();
    await loadAll();
  }

  async function handleDeleteFolder(e: React.MouseEvent, folder: Folder) {
    e.stopPropagation();
    if (!window.confirm(`Delete folder "${folder.name}"? Study sets inside will be kept.`)) return;
    await api.deleteFolder(folder.id, false);
    await refreshFolders();
    bumpDataVersion();
  }

  async function handleDeleteSet(setItem: StudySet) {
    setOpenMenuId(null);
    if (!window.confirm(`Delete "${setItem.title}"?`)) return;
    await api.deleteSet(setItem.id);
    bumpDataVersion();
  }

  async function handleToggleSetFolder(setId: number, folderId: number, inFolder: boolean) {
    if (inFolder) {
      await api.removeSetFromFolder(folderId, setId);
    } else {
      await api.addSetToFolder(folderId, setId);
    }
    await refreshFolders();
    await loadAll();
  }

  function switchTab(next: "sets" | "folders" | "podcasts") {
    setTab(next);
    navigate(`/library/${next}`);
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-ink tracking-tight">Your library</h1>

      {/* Quizlet pill tab strip */}
      <div className="flex flex-wrap gap-2">
        <FilterChip active={tab === "sets"} onClick={() => switchTab("sets")}>
          Flashcards ({sets.length})
        </FilterChip>
        <FilterChip active={tab === "folders"} onClick={() => switchTab("folders")}>
          Folders ({folders.length})
        </FilterChip>
        <FilterChip active={tab === "podcasts"} onClick={() => switchTab("podcasts")}>
          Podcasts ({podcasts.length})
        </FilterChip>
      </div>

      {/* Inline Quizlet creation banner */}
      {tab !== "podcasts" && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-line bg-surface2 px-5 py-4">
          <div className="flex items-center gap-3 text-sm font-semibold text-ink">
            {tab === "sets" ? (
              <StudyIcon name="studySet" size={22} />
            ) : (
              <StudyIcon name="folder" size={22} />
            )}
            <span>
              {tab === "sets" ? "Create a new flashcard set" : "Create a new folder to group sets"}
            </span>
          </div>
          <Button size="sm" onClick={tab === "sets" ? openNewSet : openNewFolder}>
            Create
          </Button>
        </div>
      )}

      {/* Toolbar: search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-semibold text-muted uppercase tracking-wide">
          {tab === "sets" ? "All flashcard sets" : tab === "folders" ? "All folders" : "All podcasts"}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              tab === "sets"
                ? "Search flashcards..."
                : tab === "folders"
                ? "Search folders..."
                : "Search podcasts..."
            }
            className="w-full rounded-input border border-line bg-surface2 pl-9 pr-3 py-2 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-muted gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-brand" />
          Loading library...
        </div>
      ) : tab === "sets" ? (
        filteredSets.length === 0 ? (
          <div className="rounded-card border border-dashed border-line p-10 text-center text-sm text-muted">
            No matching flashcard sets found.
          </div>
        ) : (
          <div className="space-y-2" data-testid="library-sets-list">
            {filteredSets.map((s) => (
              <div
                key={s.id}
                onClick={() => navigate(`/sets/${s.id}`)}
                className="relative flex items-center justify-between gap-4 rounded-tile border border-transparent bg-surface2/60 px-4 py-3.5 cursor-pointer hover:bg-surface hover:border-line transition"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-nav bg-surface border border-line">
                    <StudyIcon name="studySet" size={22} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-ink truncate">{s.title}</div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted mt-0.5 tabular-nums">
                      <span>{s.card_count} terms</span>
                      {s.folder_names && s.folder_names.length > 0 && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-brand-text">
                            <FolderIcon className="w-3 h-3" />
                            {s.folder_names[0]}
                            {s.folder_names.length > 1 ? ` +${s.folder_names.length - 1}` : ""}
                          </span>
                        </>
                      )}
                      <span>·</span>
                      <span>
                        {s.card_count > 0 ? Math.round((s.mastered_count / s.card_count) * 100) : 0}% mastered
                      </span>
                    </div>
                  </div>
                </div>

                <div
                  className="relative shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <IconButton
                    size="sm"
                    onClick={() => setOpenMenuId(openMenuId === s.id ? null : s.id)}
                    aria-label={`More actions for ${s.title}`}
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </IconButton>

                  {openMenuId === s.id && (
                    <div className="absolute right-0 mt-1 w-56 rounded-tile border border-line bg-surface p-2 shadow-card-dark z-30 space-y-1 text-xs">
                      <div className="px-2 py-1 font-semibold text-muted uppercase text-[10px]">
                        Folders
                      </div>
                      {folders.length === 0 ? (
                        <button
                          onClick={() => {
                            setOpenMenuId(null);
                            openNewFolder();
                          }}
                          className="flex w-full items-center gap-2 rounded-nav px-2.5 py-2 text-ink hover:bg-surface2"
                        >
                          <FolderPlus className="w-3.5 h-3.5 text-brand-text" />
                          Create a folder first
                        </button>
                      ) : (
                        folders.map((f) => {
                          const inside = (s.folder_ids || []).includes(f.id);
                          return (
                            <label
                              key={f.id}
                              className="flex items-center justify-between gap-2 rounded-nav px-2.5 py-1.5 text-ink hover:bg-surface2 cursor-pointer"
                            >
                              <span className="truncate">{f.name}</span>
                              <input
                                type="checkbox"
                                checked={inside}
                                onChange={() => handleToggleSetFolder(s.id, f.id, inside)}
                                className="accent-brand"
                              />
                            </label>
                          );
                        })
                      )}
                      <div className="border-t border-line pt-1 mt-1">
                        <button
                          onClick={() => handleDeleteSet(s)}
                          className="flex w-full items-center gap-2 rounded-nav px-2.5 py-2 text-bad hover:bg-bad-soft font-medium"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete set
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      ) : tab === "folders" ? (
        filteredFolders.length === 0 ? (
          <div className="rounded-card border border-dashed border-line p-10 text-center text-sm text-muted">
            No folders yet. Create one to group related sets or split Anki decks.
          </div>
        ) : (
          <div className="space-y-2" data-testid="library-folders-list">
            {filteredFolders.map((f) => (
              <div
                key={f.id}
                onClick={() => navigate(`/folders/${f.id}`)}
                className="flex items-center justify-between gap-4 rounded-tile border border-transparent bg-surface2/60 px-4 py-3.5 cursor-pointer hover:bg-surface hover:border-line transition"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-nav bg-surface border border-line">
                    <StudyIcon name="folder" size={22} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-ink truncate">{f.name}</div>
                    <div className="text-xs text-muted mt-0.5 tabular-nums">
                      {f.set_count} set{f.set_count === 1 ? "" : "s"} · {f.total_cards} terms
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <IconButton
                    size="sm"
                    onClick={(e) => handleTogglePin(e, f)}
                    aria-label={f.pinned ? `Unpin ${f.name}` : `Pin ${f.name}`}
                    className={f.pinned ? "text-star" : ""}
                  >
                    <Pin className={`w-4 h-4 ${f.pinned ? "fill-current" : ""}`} />
                  </IconButton>
                  <IconButton
                    size="sm"
                    onClick={(e) => handleDeleteFolder(e, f)}
                    aria-label={`Delete ${f.name}`}
                    className="hover:text-bad hover:bg-bad-soft"
                  >
                    <Trash2 className="w-4 h-4" />
                  </IconButton>
                </div>
              </div>
            ))}
          </div>
        )
      ) : filteredPodcasts.length === 0 ? (
        <div className="rounded-card border border-dashed border-line p-10 text-center text-sm text-muted">
          No podcasts generated yet.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredPodcasts.map((ep) => (
            <div
              key={ep.id}
              onClick={() => navigate(`/sets/${ep.set_id}/podcasts?episode=${ep.id}`)}
              className="flex items-center justify-between gap-4 rounded-tile border border-transparent bg-surface2/60 px-4 py-3.5 cursor-pointer hover:bg-surface hover:border-line transition"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-nav bg-surface border border-line">
                  <StudyIcon name="podcast" size={22} />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-sm text-ink truncate">{ep.title}</div>
                  <div className="text-xs text-muted mt-0.5 tabular-nums">
                    {ep.set_title || "Study set"} · {ep.podcast_type} · {formatMs(ep.duration_ms)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
