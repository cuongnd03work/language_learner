import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  BookA,
  Search,
  Volume2,
  ChevronDown,
  ChevronRight,
  Plus,
  Check,
  Loader2,
  EyeOff,
  RotateCcw,
  AlertCircle,
  ExternalLink,
  Trash2,
} from "lucide-react";
import { api } from "../api";
import type {
  DictionaryEntryResult,
  DictionaryLookupRecord,
  DictionaryStatus,
  StudySet,
} from "../types";
import { playWordAudio } from "../audioHelper";

type WidgetTab = "lookup" | "unknown";
type StatusFilter = "inbox" | "saved" | "ignored" | "all";
type SortMode = "frequent" | "recent";

interface Props {
  onSetsChanged: () => void;
}

export default function DictionaryWidget({ onSetsChanged }: Props) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<WidgetTab>("lookup");
  const [status, setStatus] = useState<DictionaryStatus | null>(null);

  // Lookup state
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<DictionaryEntryResult[]>([]);
  const [searchedQuery, setSearchedQuery] = useState("");
  const [fallbackUsed, setFallbackUsed] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [expandedResultKey, setExpandedResultKey] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Unknown words list state
  const [lookups, setLookups] = useState<DictionaryLookupRecord[]>([]);
  const [loadingLookups, setLoadingLookups] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("inbox");
  const [sortMode, setSortMode] = useState<SortMode>("frequent");
  const [selectedIds, setSelectedIds] = useState<Record<number, boolean>>({});
  const [expandedLookupId, setExpandedLookupId] = useState<number | null>(null);

  // Export state
  const [exportMode, setExportMode] = useState<"new_set" | "existing_set">("new_set");
  const [newSetTitle, setNewSetTitle] = useState("");
  const [targetSetId, setTargetSetId] = useState("");
  const [sets, setSets] = useState<StudySet[]>([]);
  const [exporting, setExporting] = useState(false);
  const [exportedInfo, setExportedInfo] = useState<{
    set_id: number;
    title: string;
    added_count: number;
  } | null>(null);

  async function refreshStatus() {
    try {
      setStatus(await api.getDictionaryStatus());
    } catch {}
  }

  async function refreshLookups(nextStatus = statusFilter, nextSort = sortMode) {
    setLoadingLookups(true);
    try {
      setLookups(await api.listDictionaryLookups(nextStatus, nextSort));
    } catch {
    } finally {
      setLoadingLookups(false);
    }
  }

  async function refreshSets() {
    try {
      const list = await api.listSets();
      setSets(list);
      if (!targetSetId && list.length > 0) setTargetSetId(String(list[0].id));
    } catch {}
  }

  useEffect(() => {
    refreshStatus();
  }, []);

  useEffect(() => {
    if (!open) return;
    refreshStatus();
    if (tab === "lookup") {
      window.setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      refreshLookups(statusFilter, sortMode);
      refreshSets();
    }
  }, [open, tab]);

  useEffect(() => {
    if (open && tab === "unknown") {
      refreshLookups(statusFilter, sortMode);
    }
  }, [statusFilter, sortMode]);

  // Global Alt+D toggle & Escape close
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.altKey && (e.key === "d" || e.key === "D")) {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function runLookup(rawQuery: string, record = true) {
    const q = rawQuery.trim();
    if (!q) return;
    setQuery(q);
    setSearching(true);
    setLookupError(null);
    setExportedInfo(null);
    setExpandedResultKey(null);
    try {
      const res = await api.lookupDictionary(q, { record, useLlmFallback: true });
      setResults(res.results);
      setSearchedQuery(res.query);
      setFallbackUsed(res.fallback_used);
      if (res.recorded_lookup) {
        await refreshStatus();
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "Lookup failed");
    } finally {
      setSearching(false);
    }
  }

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    await runLookup(query, true);
  }

  async function handleOpenInLookup(word: string) {
    setTab("lookup");
    await runLookup(word, false);
  }

  async function handleTrackEntry(entry: DictionaryEntryResult) {
    const ex0 = entry.examples[0];
    const rec = await api.recordDictionaryLookup({
      word: entry.word,
      query: searchedQuery || entry.word,
      pos: entry.pos,
      definitions: entry.definitions,
      romanization: entry.romanization,
      hanja: entry.hanja,
      level: entry.level,
      example_ko: ex0?.ko || "",
      example_en: ex0?.en || "",
      source: entry.source,
    });
    setResults((prev) =>
      prev.map((r) =>
        r.word === entry.word
          ? { ...r, tracked_count: rec.lookup_count, tracked_status: rec.status }
          : r
      )
    );
    await refreshStatus();
  }

  async function handleSetRowStatus(rowId: number, nextStatus: "inbox" | "ignored") {
    await api.updateDictionaryLookup(rowId, { status: nextStatus });
    if (nextStatus === "ignored") {
      setSelectedIds((prev) => {
        const next = { ...prev };
        delete next[rowId];
        return next;
      });
    }
    await Promise.all([refreshLookups(), refreshStatus()]);
  }

  async function handleDeleteRow(rowId: number) {
    await api.deleteDictionaryLookup(rowId);
    setSelectedIds((prev) => {
      const next = { ...prev };
      delete next[rowId];
      return next;
    });
    await Promise.all([refreshLookups(), refreshStatus()]);
  }

  const selectedList = useMemo(
    () => lookups.filter((l) => selectedIds[l.id]),
    [lookups, selectedIds]
  );

  function selectAllVisible() {
    const next: Record<number, boolean> = {};
    for (const l of lookups) next[l.id] = true;
    setSelectedIds(next);
  }

  function uncheckDuplicates() {
    setSelectedIds((prev) => {
      const next = { ...prev };
      for (const l of lookups) {
        if (l.existing_sets.length > 0) delete next[l.id];
      }
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds({});
  }

  async function handleExport() {
    if (selectedList.length === 0) return;
    if (exportMode === "existing_set" && !targetSetId) return;
    setExporting(true);
    setExportedInfo(null);
    try {
      const defaultTitle = `Dictionary Words (${new Date().toISOString().slice(0, 10)})`;
      const res = await api.exportDictionaryToSet({
        lookup_ids: selectedList.map((l) => l.id),
        mode: exportMode,
        set_title: exportMode === "new_set" ? newSetTitle.trim() || defaultTitle : undefined,
        target_set_id: exportMode === "existing_set" ? Number(targetSetId) : undefined,
      });
      setExportedInfo(res);
      setSelectedIds({});
      setNewSetTitle("");
      onSetsChanged();
      await Promise.all([refreshLookups(), refreshStatus(), refreshSets()]);
    } finally {
      setExporting(false);
    }
  }

  const providerLabel =
    status?.active_provider === "krdict"
      ? "KRDict"
      : status?.active_provider === "kaikki"
      ? "Kaikki"
      : status?.active_provider || "Offline";

  const inboxCount = status?.inbox_count || 0;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="dict-trigger-btn"
        className="flex w-full items-center justify-between gap-2 rounded-nav border border-line bg-surface2 px-3 py-2.5 text-sm font-semibold text-ink hover:border-brand transition"
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <BookA className="w-4 h-4 shrink-0 text-brand-text" />
          <span className="truncate">Dictionary</span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {inboxCount > 0 && (
            <span
              className="rounded-chip bg-brand px-1.5 py-0.5 text-[10px] font-bold text-brand-ink tabular-nums"
              data-testid="dict-inbox-badge"
            >
              {inboxCount}
            </span>
          )}
          <span className="text-[10px] font-medium text-muted hidden lg:inline">⌥D</span>
        </span>
      </button>
    );
  }

  return (
    <div
      className="w-full h-[58vh] max-h-[520px] min-h-[300px] rounded-tile border border-line bg-surface flex flex-col overflow-hidden"
      role="region"
      aria-label="Korean-English Dictionary"
      data-testid="dict-panel"
    >
      {/* Compact Header */}
      <button
        type="button"
        onClick={() => setOpen(false)}
        data-testid="dict-trigger-btn"
        className="flex w-full items-center justify-between gap-2 px-3 py-2 border-b border-line bg-surface2 text-left hover:bg-surface transition shrink-0"
        title="Collapse Dictionary (Esc)"
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <BookA className="w-3.5 h-3.5 text-brand-text shrink-0" />
          <span className="text-xs font-bold text-ink truncate">Dictionary</span>
          <span className="rounded-chip border border-line bg-surface px-1.5 py-0.5 text-[9px] font-semibold text-muted shrink-0">
            {providerLabel}
          </span>
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-muted shrink-0" />
      </button>

      {/* Compact Pill Tabs */}
      <div className="flex items-center gap-1.5 px-2.5 py-2 border-b border-line shrink-0">
        <button
          type="button"
          onClick={() => setTab("lookup")}
          className={`flex-1 rounded-action border px-2 py-1 text-[11px] font-semibold transition ${
            tab === "lookup"
              ? "border-brand bg-brand-soft text-brand-text"
              : "border-line bg-surface2 text-muted hover:text-ink"
          }`}
        >
          Lookup
        </button>
        <button
          type="button"
          onClick={() => setTab("unknown")}
          className={`flex-1 rounded-action border px-2 py-1 text-[11px] font-semibold transition ${
            tab === "unknown"
              ? "border-brand bg-brand-soft text-brand-text"
              : "border-line bg-surface2 text-muted hover:text-ink"
          }`}
        >
          Unknown ({inboxCount})
        </button>
      </div>

      {/* LOOKUP TAB */}
      {tab === "lookup" && (
        <div className="flex flex-col flex-1 min-h-0">
          <form
            onSubmit={handleLookup}
            className="flex items-center gap-1.5 px-2.5 py-2 border-b border-line shrink-0"
          >
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search KO / EN..."
                data-testid="dict-search-input"
                className="w-full rounded-input border border-line bg-canvas pl-8 pr-2 py-1.5 text-xs text-ink placeholder:text-muted focus:border-brand focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              data-testid="dict-search-btn"
              className="shrink-0 rounded-action bg-brand px-2.5 py-1.5 text-[11px] font-bold text-brand-ink hover:bg-brand-hover transition disabled:opacity-50"
            >
              {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Go"}
            </button>
          </form>

          <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2 space-y-2">
            {lookupError && (
              <div className="flex items-start gap-1.5 rounded-input border border-bad bg-bad-soft px-2 py-1.5 text-[11px] text-bad">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{lookupError}</span>
              </div>
            )}

            {!status?.ready && !fallbackUsed && (
              <div className="rounded-input border border-line bg-surface2 px-2.5 py-2 text-[11px] text-muted">
                No offline DB yet. Run <code className="text-ink">build_kaikki_db.py</code>.
              </div>
            )}

            {!searchedQuery && !searching && (
              <div className="py-5 text-center text-[11px] text-muted leading-relaxed px-2">
                Type a Korean word, conjugated form, or English term. Lookups auto-save to{" "}
                <strong className="text-ink">Unknown</strong>.
              </div>
            )}

            {searchedQuery && !searching && results.length === 0 && (
              <div className="py-5 text-center text-[11px] text-muted">
                No results for <strong className="text-ink">{searchedQuery}</strong>.
              </div>
            )}

            {fallbackUsed && results.length > 0 && (
              <div className="rounded-input border border-line bg-surface2 px-2 py-1 text-[10px] text-muted">
                Defined via local LLM fallback.
              </div>
            )}

            {results.map((entry, idx) => {
              const cardKey = `${entry.word}-${entry.pos}-${idx}`;
              const expanded = expandedResultKey === cardKey;
              return (
                <div
                  key={cardKey}
                  className={`rounded-input border bg-surface2 transition ${
                    expanded ? "border-brand" : "border-line hover:border-brand"
                  }`}
                  data-testid={`dict-result-${entry.word}`}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setExpandedResultKey(expanded ? null : cardKey)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setExpandedResultKey(expanded ? null : cardKey);
                      }
                    }}
                    className="p-2.5 space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="flex items-start gap-1 min-w-0">
                        {expanded ? (
                          <ChevronDown className="w-3.5 h-3.5 mt-0.5 text-brand-text shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 mt-0.5 text-muted shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-sm font-bold text-ink">{entry.word}</span>
                            {entry.pos && (
                              <span className="rounded-chip border border-line bg-surface px-1 py-0.5 text-[9px] font-semibold text-muted">
                                {entry.pos}
                              </span>
                            )}
                          </div>
                          {(entry.romanization || entry.matched_form) && (
                            <div className="text-[10px] text-muted truncate">
                              {entry.romanization}
                              {entry.matched_form && (
                                <span className="text-brand-text ml-1">← “{entry.matched_form}”</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => playWordAudio({ text: entry.word, speed: 0.95 })}
                          className="rounded-full p-1 text-muted hover:bg-surface hover:text-ink transition"
                          aria-label={`Play ${entry.word}`}
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTrackEntry(entry)}
                          data-testid={`dict-track-${entry.word}`}
                          title={
                            entry.tracked_count > 0
                              ? `Looked up ${entry.tracked_count} times`
                              : "Track word"
                          }
                          className={`inline-flex items-center gap-0.5 rounded-action border px-1.5 py-0.5 text-[10px] font-semibold transition ${
                            entry.tracked_count > 0
                              ? "border-ok bg-ok-soft text-ok"
                              : "border-line bg-surface text-ink hover:border-brand"
                          }`}
                        >
                          {entry.tracked_count > 0 ? (
                            <>
                              <Check className="w-2.5 h-2.5" />×{entry.tracked_count}
                            </>
                          ) : (
                            <Plus className="w-2.5 h-2.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {!expanded && (
                      <>
                        {entry.existing_sets.length > 0 && (
                          <div
                            className="rounded border border-star bg-surface px-1.5 py-1 text-[10px] text-star truncate"
                            title={`Already in: ${entry.existing_sets.map((s) => s.set_title).join(", ")}`}
                            data-testid={`dict-dup-badge-${entry.word}`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="font-semibold">Already in: </span>
                            <Link
                              to={`/sets/${entry.existing_sets[0].set_id}`}
                              className="underline hover:text-ink"
                            >
                              {entry.existing_sets[0].set_title}
                            </Link>
                            {entry.existing_sets.length > 1 &&
                              ` +${entry.existing_sets.length - 1}`}
                          </div>
                        )}
                        <ul className="space-y-0.5 text-[11px] text-ink list-disc pl-4">
                          {entry.definitions.slice(0, 2).map((def, di) => (
                            <li key={di} className="leading-snug line-clamp-2">
                              {def}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>

                  {expanded && (
                    <div
                      className="px-2.5 pb-2.5 pt-2 border-t border-line space-y-2 text-[11px]"
                      data-testid={`dict-result-detail-${entry.word}`}
                    >
                      {/* Meta tags */}
                      <div className="flex flex-wrap gap-1.5 text-[10px]">
                        {entry.hanja && (
                          <span className="rounded-chip border border-line bg-surface px-1.5 py-0.5 text-ink">
                            Hanja: <strong>{entry.hanja}</strong>
                          </span>
                        )}
                        {entry.level && (
                          <span className="rounded-chip border border-line bg-brand-soft px-1.5 py-0.5 text-brand-text font-semibold">
                            {entry.level}
                          </span>
                        )}
                        {entry.source && (
                          <span className="rounded-chip border border-line bg-surface px-1.5 py-0.5 text-muted uppercase">
                            {entry.source}
                          </span>
                        )}
                      </div>

                      {entry.matched_form && (
                        <div className="text-[10px] text-brand-text">
                          Matched from conjugated form: <strong>{entry.matched_form}</strong>
                        </div>
                      )}

                      {/* Full duplicate set list */}
                      {entry.existing_sets.length > 0 && (
                        <div
                          className="rounded border border-star bg-surface px-2 py-1.5 text-[10px] text-star space-y-0.5"
                          data-testid={`dict-dup-badge-${entry.word}`}
                        >
                          <div className="font-semibold">Already in ({entry.existing_sets.length}):</div>
                          <ul className="space-y-0.5 pl-3 list-disc">
                            {entry.existing_sets.map((s) => (
                              <li key={s.set_id}>
                                <Link
                                  to={`/sets/${s.set_id}`}
                                  className="underline hover:text-ink break-words"
                                >
                                  {s.set_title}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* All definitions */}
                      <div className="space-y-0.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                          Meanings
                        </div>
                        <ol className="space-y-0.5 text-[11px] text-ink list-decimal pl-4">
                          {entry.definitions.map((def, di) => (
                            <li key={di} className="leading-snug break-words">
                              {def}
                            </li>
                          ))}
                        </ol>
                      </div>

                      {/* All examples with audio */}
                      {entry.examples.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                            Examples
                          </div>
                          {entry.examples.map((ex, ei) => (
                            <div
                              key={ei}
                              className="flex items-start justify-between gap-1.5 rounded bg-surface border border-line px-2 py-1.5"
                            >
                              <div className="min-w-0 space-y-0.5 text-[10px]">
                                <div className="text-ink font-medium leading-snug break-words">
                                  {ex.ko}
                                </div>
                                {ex.en && (
                                  <div className="text-muted leading-snug break-words">
                                    {ex.en}
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => playWordAudio({ text: ex.ko, speed: 0.95 })}
                                className="rounded-full p-1 text-muted hover:text-ink transition shrink-0"
                                aria-label={`Play example ${ei + 1}`}
                              >
                                <Volume2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* UNKNOWN WORDS TAB */}
      {tab === "unknown" && (
        <div className="flex flex-col flex-1 min-h-0">
          {/* Compact Filters */}
          <div className="px-2.5 py-2 border-b border-line space-y-1.5 shrink-0">
            <div className="flex items-center justify-between gap-1">
              <div className="flex flex-wrap gap-1">
                {(["inbox", "saved", "ignored", "all"] as StatusFilter[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setStatusFilter(s);
                      setSelectedIds({});
                    }}
                    className={`rounded-action border px-1.5 py-0.5 text-[10px] font-semibold capitalize transition ${
                      statusFilter === s
                        ? "border-brand bg-brand-soft text-brand-text"
                        : "border-line bg-surface2 text-muted hover:text-ink"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setSortMode((m) => (m === "frequent" ? "recent" : "frequent"))}
                className="text-[10px] font-semibold text-muted hover:text-ink shrink-0"
                title="Toggle sort order"
              >
                {sortMode === "frequent" ? "Freq" : "New"}
              </button>
            </div>

            {lookups.length > 0 && (
              <div className="flex flex-wrap items-center gap-2.5 text-[10px] text-muted">
                <button type="button" onClick={selectAllVisible} className="hover:text-ink font-medium">
                  All
                </button>
                <button type="button" onClick={uncheckDuplicates} className="hover:text-ink font-medium">
                  No dup
                </button>
                {selectedList.length > 0 && (
                  <button type="button" onClick={clearSelection} className="hover:text-ink font-medium">
                    Clear ({selectedList.length})
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Rows */}
          <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2 space-y-1.5">
            {exportedInfo && (
              <div
                className="flex items-center justify-between gap-1.5 rounded-input border border-ok bg-ok-soft px-2 py-1.5 text-[11px] text-ok"
                data-testid="dict-export-success"
              >
                <span className="truncate">
                  Added <strong>{exportedInfo.added_count}</strong> to{" "}
                  <strong>{exportedInfo.title}</strong>
                </span>
                <Link
                  to={`/sets/${exportedInfo.set_id}`}
                  className="inline-flex items-center gap-0.5 font-bold underline shrink-0"
                >
                  Open
                  <ExternalLink className="w-2.5 h-2.5" />
                </Link>
              </div>
            )}

            {loadingLookups ? (
              <div className="py-6 flex items-center justify-center gap-1.5 text-[11px] text-muted">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" />
                Loading...
              </div>
            ) : lookups.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-muted">
                No words in <strong className="text-ink">{statusFilter}</strong>.
              </div>
            ) : (
              lookups.map((row) => {
                const checked = Boolean(selectedIds[row.id]);
                const expanded = expandedLookupId === row.id;
                const defs = row.definitions?.length
                  ? row.definitions
                  : row.definition_en
                  ? [row.definition_en]
                  : [];
                return (
                  <div
                    key={row.id}
                    className={`rounded-input border transition ${
                      checked
                        ? "border-brand bg-brand-soft"
                        : expanded
                        ? "border-brand bg-surface2"
                        : "border-line bg-surface2"
                    }`}
                    data-testid={`dict-unknown-row-${row.word}`}
                  >
                    <div className="flex items-start gap-2 px-2 py-1.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedIds((prev) => ({ ...prev, [row.id]: e.target.checked }))
                        }
                        className="mt-0.5 h-3.5 w-3.5 accent-brand shrink-0 cursor-pointer"
                        data-testid={`dict-check-${row.word}`}
                      />
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setExpandedLookupId(expanded ? null : row.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setExpandedLookupId(expanded ? null : row.id);
                          }
                        }}
                        className="flex-1 min-w-0 space-y-0.5 cursor-pointer"
                      >
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-bold text-ink truncate">{row.word}</span>
                          <span className="rounded-chip border border-line bg-surface px-1 py-0 text-[9px] font-bold text-muted tabular-nums shrink-0">
                            ×{row.lookup_count}
                          </span>
                          {row.existing_sets.length > 0 && (
                            <span
                              className="rounded-chip border border-star bg-surface px-1 py-0 text-[9px] font-semibold text-star shrink-0"
                              title={`Already in: ${row.existing_sets.map((s) => s.set_title).join(", ")}`}
                            >
                              dup
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-muted truncate">{row.definition_en}</div>
                      </div>

                      <div className="flex flex-col items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => playWordAudio({ text: row.word, speed: 0.95 })}
                          className="rounded p-0.5 text-muted hover:text-ink transition"
                          aria-label={`Play ${row.word}`}
                        >
                          <Volume2 className="w-3 h-3" />
                        </button>
                        <div className="flex items-center gap-0.5">
                          {row.status === "ignored" ? (
                            <button
                              type="button"
                              onClick={() => handleSetRowStatus(row.id, "inbox")}
                              className="rounded p-0.5 text-muted hover:text-ok transition"
                              title="Restore"
                            >
                              <RotateCcw className="w-3 h-3" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSetRowStatus(row.id, "ignored")}
                              className="rounded p-0.5 text-muted hover:text-ink transition"
                              title="Ignore"
                            >
                              <EyeOff className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(row.id)}
                            className="rounded p-0.5 text-muted hover:text-bad transition"
                            title="Delete"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {expanded && (
                      <div
                        className="px-2.5 pb-2 pt-1.5 border-t border-line space-y-1.5 text-[10px]"
                        data-testid={`dict-unknown-detail-${row.word}`}
                      >
                        <div className="flex flex-wrap gap-1">
                          {row.pos && (
                            <span className="rounded-chip border border-line bg-surface px-1.5 py-0.5 text-muted font-semibold">
                              {row.pos}
                            </span>
                          )}
                          {row.hanja && (
                            <span className="rounded-chip border border-line bg-surface px-1.5 py-0.5 text-ink">
                              Hanja: <strong>{row.hanja}</strong>
                            </span>
                          )}
                          {row.romanization && (
                            <span className="rounded-chip border border-line bg-surface px-1.5 py-0.5 text-muted">
                              {row.romanization}
                            </span>
                          )}
                          <span className="rounded-chip border border-line bg-surface px-1.5 py-0.5 text-muted tabular-nums">
                            Looked up ×{row.lookup_count}
                          </span>
                        </div>

                        {defs.length > 0 && (
                          <ol className="list-decimal pl-3.5 space-y-0.5 text-ink">
                            {defs.map((d, di) => (
                              <li key={di} className="leading-snug break-words">
                                {d}
                              </li>
                            ))}
                          </ol>
                        )}

                        {row.example_ko && (
                          <div className="flex items-start justify-between gap-1 rounded bg-surface border border-line px-2 py-1">
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-ink font-medium break-words">
                                {row.example_ko}
                              </div>
                              {row.example_en && (
                                <div className="text-muted break-words">{row.example_en}</div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => playWordAudio({ text: row.example_ko, speed: 0.95 })}
                              className="rounded p-0.5 text-muted hover:text-ink shrink-0"
                              aria-label="Play example"
                            >
                              <Volume2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}

                        {row.existing_sets.length > 0 && (
                          <div className="rounded border border-star bg-surface px-1.5 py-1 text-star space-y-0.5">
                            <div className="font-semibold">
                              Already in ({row.existing_sets.length}):
                            </div>
                            <ul className="list-disc pl-3 space-y-0.5">
                              {row.existing_sets.map((s) => (
                                <li key={s.set_id}>
                                  <Link
                                    to={`/sets/${s.set_id}`}
                                    className="underline hover:text-ink break-words"
                                  >
                                    {s.set_title}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => handleOpenInLookup(row.word)}
                          className="inline-flex items-center gap-1 rounded-action border border-line bg-surface px-2 py-0.5 font-semibold text-brand-text hover:border-brand transition"
                          data-testid={`dict-open-lookup-${row.word}`}
                        >
                          <Search className="w-2.5 h-2.5" />
                          Open in Lookup
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Compact Export Footer */}
          <div className="border-t border-line bg-surface2 px-2.5 py-2 space-y-1.5 shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setExportMode("new_set")}
                className={`flex-1 rounded-action border py-0.5 text-[10px] font-semibold transition ${
                  exportMode === "new_set"
                    ? "border-brand bg-brand-soft text-brand-text"
                    : "border-line bg-surface text-muted hover:text-ink"
                }`}
              >
                New Set
              </button>
              <button
                type="button"
                onClick={() => setExportMode("existing_set")}
                className={`flex-1 rounded-action border py-0.5 text-[10px] font-semibold transition ${
                  exportMode === "existing_set"
                    ? "border-brand bg-brand-soft text-brand-text"
                    : "border-line bg-surface text-muted hover:text-ink"
                }`}
              >
                Add to Set
              </button>
            </div>

            {exportMode === "new_set" ? (
              <input
                value={newSetTitle}
                onChange={(e) => setNewSetTitle(e.target.value)}
                placeholder="New set title..."
                data-testid="dict-export-title"
                className="w-full rounded-input border border-line bg-canvas px-2 py-1 text-[11px] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
              />
            ) : (
              <select
                value={targetSetId}
                onChange={(e) => setTargetSetId(e.target.value)}
                className="w-full rounded-input border border-line bg-canvas px-2 py-1 text-[11px] text-ink focus:border-brand focus:outline-none"
              >
                {sets.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.title}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={selectedList.length === 0 || exporting}
              onClick={handleExport}
              data-testid="dict-export-btn"
              className="w-full inline-flex items-center justify-center gap-1 rounded-action bg-brand py-1.5 text-[11px] font-bold text-brand-ink hover:bg-brand-hover transition disabled:opacity-45"
            >
              {exporting && <Loader2 className="w-3 h-3 animate-spin" />}
              {exportMode === "new_set"
                ? `Create Set (${selectedList.length})`
                : `Add Cards (${selectedList.length})`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
