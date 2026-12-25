import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Pin,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  Loader2,
  FolderMinus,
  Search,
} from "lucide-react";
import { StudyIcon } from "../components/icons/StudyIcon";
import { api } from "../api";
import type { FolderDetail, StudySet } from "../types";
import { Button, IconButton } from "../components/ui";
import { useShell } from "../App";

export default function FolderDetailPage() {
  const { folderId } = useParams();
  const navigate = useNavigate();
  const id = Number(folderId);
  const { refreshFolders, bumpDataVersion } = useShell();

  const [folder, setFolder] = useState<FolderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");

  // Add sets modal
  const [showAddSets, setShowAddSets] = useState(false);
  const [allSets, setAllSets] = useState<StudySet[]>([]);
  const [selectedSetIds, setSelectedSetIds] = useState<Set<number>>(new Set());
  const [setSearch, setSetSearch] = useState("");

  async function loadFolder() {
    setLoading(true);
    try {
      const data = await api.getFolder(id);
      setFolder(data);
      setNameDraft(data.name);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadFolder();
  }, [id]);

  async function handleSaveName() {
    if (!folder || !nameDraft.trim()) return;
    await api.updateFolder(folder.id, { name: nameDraft.trim() });
    setEditingName(false);
    await refreshFolders();
    await loadFolder();
  }

  async function handleTogglePin() {
    if (!folder) return;
    await api.updateFolder(folder.id, { pinned: !folder.pinned });
    await refreshFolders();
    await loadFolder();
  }

  async function handleDeleteFolder() {
    if (!folder) return;
    const msg =
      folder.set_count > 0
        ? `Delete folder "${folder.name}"? Your ${folder.set_count} study sets will remain in Library.`
        : `Delete empty folder "${folder.name}"?`;
    if (!window.confirm(msg)) return;
    await api.deleteFolder(folder.id, false);
    await refreshFolders();
    bumpDataVersion();
    navigate("/library/folders");
  }

  async function handleRemoveSet(e: React.MouseEvent, setId: number) {
    e.stopPropagation();
    if (!folder) return;
    await api.removeSetFromFolder(folder.id, setId);
    await refreshFolders();
    await loadFolder();
  }

  async function openAddSetsModal() {
    const sets = await api.listSets();
    setAllSets(sets);
    setSelectedSetIds(new Set((folder?.sets || []).map((s) => s.id)));
    setSetSearch("");
    setShowAddSets(true);
  }

  async function saveFolderSets() {
    if (!folder) return;
    await api.setFolderSets(folder.id, Array.from(selectedSetIds));
    setShowAddSets(false);
    await refreshFolders();
    await loadFolder();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted gap-2 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-brand" />
        Loading folder...
      </div>
    );
  }

  if (!folder) {
    return (
      <div className="py-12 text-center space-y-3">
        <p className="text-bad">Folder not found.</p>
        <Button variant="secondary" onClick={() => navigate("/library/folders")}>
          Back to Folders
        </Button>
      </div>
    );
  }

  const filteredAllSets = allSets.filter((s) =>
    s.title.toLowerCase().includes(setSearch.trim().toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <StudyIcon name="folder" size={30} />
            {editingName ? (
              <div className="flex items-center gap-2">
                <input
                  autoFocus
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSaveName()}
                  className="rounded-input border border-brand bg-surface2 px-3 py-1 text-2xl font-bold text-ink focus:outline-none"
                />
                <IconButton variant="brand" size="sm" onClick={handleSaveName} aria-label="Save name">
                  <Check className="w-4 h-4" />
                </IconButton>
                <IconButton size="sm" onClick={() => setEditingName(false)} aria-label="Cancel">
                  <X className="w-4 h-4" />
                </IconButton>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <h1 className="text-3xl font-bold text-ink tracking-tight">{folder.name}</h1>
                <IconButton size="sm" onClick={() => setEditingName(true)} aria-label="Rename folder">
                  <Pencil className="w-4 h-4" />
                </IconButton>
              </div>
            )}
          </div>
          <p className="text-sm text-muted tabular-nums">
            {folder.set_count} set{folder.set_count === 1 ? "" : "s"} · {folder.total_cards} total terms
            {folder.description ? ` · ${folder.description}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={handleTogglePin}>
            <Pin className={`w-3.5 h-3.5 ${folder.pinned ? "fill-current text-star" : ""}`} />
            {folder.pinned ? "Pinned" : "Pin"}
          </Button>
          <Button size="sm" onClick={openAddSetsModal}>
            <Plus className="w-3.5 h-3.5" />
            Add sets
          </Button>
          <IconButton
            variant="surface"
            size="sm"
            onClick={handleDeleteFolder}
            aria-label="Delete folder"
            className="hover:text-bad hover:border-bad/40"
          >
            <Trash2 className="w-4 h-4" />
          </IconButton>
        </div>
      </div>

      {folder.sets.length === 0 ? (
        <div className="rounded-card border-2 border-dashed border-line bg-surface2/50 p-12 text-center space-y-4">
          <StudyIcon name="folder" size={40} className="mx-auto" />
          <div>
            <h2 className="text-lg font-bold text-ink">This folder is empty</h2>
            <p className="text-sm text-muted mt-1">
              Add existing flashcard sets or split an Anki .apkg deck directly into this folder.
            </p>
          </div>
          <Button onClick={openAddSetsModal}>
            <Plus className="w-4 h-4" />
            Add study sets
          </Button>
        </div>
      ) : (
        <div className="space-y-2" data-testid="folder-sets-list">
          {folder.sets.map((s) => {
            const pct = s.card_count > 0 ? Math.round((s.mastered_count / s.card_count) * 100) : 0;
            return (
              <div
                key={s.id}
                onClick={() => navigate(`/sets/${s.id}`)}
                className="flex items-center justify-between gap-4 rounded-tile border border-transparent bg-surface2/60 px-4 py-3.5 cursor-pointer hover:bg-surface hover:border-line transition"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-nav bg-surface border border-line">
                    <StudyIcon name="studySet" size={22} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-ink truncate">{s.title}</div>
                    <div className="text-xs text-muted mt-0.5 tabular-nums">
                      {s.card_count} terms · {pct}% mastered
                    </div>
                  </div>
                </div>
                <IconButton
                  size="sm"
                  onClick={(e) => handleRemoveSet(e, s.id)}
                  title="Remove from folder"
                  aria-label={`Remove ${s.title} from folder`}
                >
                  <FolderMinus className="w-4 h-4" />
                </IconButton>
              </div>
            );
          })}
        </div>
      )}

      {showAddSets && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Add sets to folder"
        >
          <div className="w-full max-w-lg rounded-card border border-line bg-surface p-6 space-y-4 shadow-card-dark max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">Manage sets in "{folder.name}"</h2>
              <IconButton size="sm" onClick={() => setShowAddSets(false)}>
                <X className="w-4 h-4" />
              </IconButton>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={setSearch}
                onChange={(e) => setSetSearch(e.target.value)}
                placeholder="Filter sets..."
                className="w-full rounded-input border border-line bg-canvas pl-9 pr-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
            </div>
            <div className="overflow-y-auto flex-1 space-y-1.5 pr-1">
              {filteredAllSets.map((s) => {
                const checked = selectedSetIds.has(s.id);
                return (
                  <label
                    key={s.id}
                    className={`flex items-center justify-between gap-3 rounded-tile border px-3.5 py-2.5 cursor-pointer transition ${
                      checked ? "border-brand bg-brand-soft" : "border-line bg-canvas hover:bg-surface2"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{s.title}</div>
                      <div className="text-xs text-muted tabular-nums">{s.card_count} terms</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedSetIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(s.id)) next.delete(s.id);
                          else next.add(s.id);
                          return next;
                        })
                      }
                      className="w-4 h-4 accent-brand shrink-0"
                    />
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-line">
              <Button variant="secondary" onClick={() => setShowAddSets(false)}>
                Cancel
              </Button>
              <Button onClick={saveFolderSets}>
                Save ({selectedSetIds.size} selected)
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
