import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Plus,
  Search,
  Trash2,
  Loader2,
  X,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { api } from "../api";
import type { GrammarGuide, GrammarLesson, StudySet } from "../types";
import { StudyIcon } from "../components/icons/StudyIcon";
import { Button, FilterChip, IconButton } from "../components/ui";

function parseRulesText(raw: string): GrammarGuide["rule_groups"] {
  const rows = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [pattern, tag] = line.split("|").map((p) => p.trim());
      return { pattern, tag: tag || undefined };
    })
    .filter((r) => r.pattern);
  return rows.length > 0 ? [{ title: "Formation Rules", rows }] : [];
}

function parseExamplesText(raw: string): GrammarGuide["examples"] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split("|").map((p) => p.trim());
      return {
        korean: parts[0] || "",
        english: parts[1] || "",
        equivalent: parts[2] || "",
      };
    })
    .filter((e) => e.korean);
}

export default function GrammarLibraryPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [lessons, setLessons] = useState<GrammarLesson[]>([]);
  const [sets, setSets] = useState<StudySet[]>([]);
  const [loading, setLoading] = useState(true);
  const [chapterFilter, setChapterFilter] = useState("all");
  const [query, setQuery] = useState("");

  // Create / Import modal
  const [showCreate, setShowCreate] = useState(false);
  const [createTab, setCreateTab] = useState<"manual" | "json">("manual");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Manual form
  const [title, setTitle] = useState("");
  const [chapter, setChapter] = useState("");
  const [level, setLevel] = useState("TOPIK 1");
  const [summary, setSummary] = useState("");
  const [explanation, setExplanation] = useState("");
  const [rulesText, setRulesText] = useState("");
  const [warningsText, setWarningsText] = useState("");
  const [examplesText, setExamplesText] = useState("");
  const [linkedSetId, setLinkedSetId] = useState("");

  // JSON import form
  const [jsonInput, setJsonInput] = useState("");

  async function loadAll() {
    setLoading(true);
    try {
      const [g, s] = await Promise.all([api.listGrammar(), api.listSets()]);
      setLessons(g);
      setSets(s);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      setShowCreate(true);
      searchParams.delete("new");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const chapters = useMemo(() => {
    const uniq = new Set<string>();
    for (const l of lessons) {
      if (l.chapter) uniq.add(l.chapter);
    }
    return Array.from(uniq);
  }, [lessons]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lessons.filter((l) => {
      if (chapterFilter !== "all" && l.chapter !== chapterFilter) return false;
      if (!q) return true;
      return (
        l.title.toLowerCase().includes(q) ||
        l.summary.toLowerCase().includes(q) ||
        l.chapter.toLowerCase().includes(q)
      );
    });
  }, [lessons, chapterFilter, query]);

  function resetModal() {
    setError(null);
    setTitle("");
    setChapter("");
    setLevel("TOPIK 1");
    setSummary("");
    setExplanation("");
    setRulesText("");
    setWarningsText("");
    setExamplesText("");
    setLinkedSetId("");
    setJsonInput("");
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (createTab === "json") {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(jsonInput);
        } catch {
          throw new Error("Invalid JSON syntax. Please check commas and quotes.");
        }
        if (!parsed || typeof parsed !== "object" || !String(parsed.title || "").trim()) {
          throw new Error('JSON must include a "title" field.');
        }
        const created = await api.createGrammar({
          title: String(parsed.title).trim(),
          chapter: String(parsed.chapter || ""),
          level: String(parsed.level || "TOPIK 1"),
          summary: String(parsed.summary || ""),
          guide: (parsed.guide as GrammarGuide) || {},
          exercises: (parsed.exercises as GrammarLesson["exercises"]) || {},
          linked_set_id: linkedSetId ? Number(linkedSetId) : null,
        });
        setShowCreate(false);
        resetModal();
        navigate(`/grammar/${created.id}`);
        return;
      }

      if (!title.trim()) {
        throw new Error("Please enter a grammar pattern title.");
      }

      const guide: GrammarGuide = {
        lead_dialogue: [],
        explanation: explanation.trim(),
        rule_groups: parseRulesText(rulesText),
        warnings: warningsText
          .split(/\r?\n/)
          .map((w) => w.trim())
          .filter(Boolean),
        examples: parseExamplesText(examplesText),
      };
      const created = await api.createGrammar({
        title: title.trim(),
        chapter: chapter.trim(),
        level: level.trim() || "TOPIK 1",
        summary: summary.trim() || explanation.trim().slice(0, 120),
        guide,
        exercises: {
          conjugation_tables: [],
          dialogue_word_bank: [],
          dialogue_completions: [],
          contrastive_choices: [],
        },
        linked_set_id: linkedSetId ? Number(linkedSetId) : null,
      });
      setShowCreate(false);
      resetModal();
      navigate(`/grammar/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save grammar lesson");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(e: React.MouseEvent, lesson: GrammarLesson) {
    e.stopPropagation();
    if (!window.confirm(`Delete grammar lesson "${lesson.title}"?`)) return;
    await api.deleteGrammar(lesson.id);
    setLessons((prev) => prev.filter((item) => item.id !== lesson.id));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-ink tracking-tight">Grammar</h1>
          <p className="text-sm text-muted mt-1">
            Textbook guides &amp; 3-step workbook practice — author your own notes, optionally generate drills.
          </p>
        </div>
        <Button
          onClick={() => {
            resetModal();
            setShowCreate(true);
          }}
        >
          <Plus className="w-4 h-4" />
          New Grammar
        </Button>
      </div>

      {/* Chapter filter chips & search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <FilterChip
            active={chapterFilter === "all"}
            onClick={() => setChapterFilter("all")}
          >
            All ({lessons.length})
          </FilterChip>
          {chapters.map((ch) => (
            <FilterChip
              key={ch}
              active={chapterFilter === ch}
              onClick={() => setChapterFilter(ch)}
            >
              {ch}
            </FilterChip>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search grammar..."
            className="w-full rounded-input border border-line bg-surface2 pl-9 pr-3 py-2 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-muted gap-2 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-brand" />
          Loading grammar lessons...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-card border border-dashed border-line bg-surface2 p-12 text-center space-y-3">
          <p className="text-sm text-muted">No grammar lessons match your filter.</p>
          <Button
            size="sm"
            onClick={() => {
              resetModal();
              setShowCreate(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            Add your first grammar pattern
          </Button>
        </div>
      ) : (
        <div className="space-y-2.5" data-testid="grammar-list">
          {filtered.map((lesson) => {
            const ex = lesson.exercises || {};
            const activeKeys: string[] = [];
            if ((ex.conjugation_tables || []).length > 0) activeKeys.push("step1");
            if ((ex.match_and_combine?.pairs || []).length > 0) activeKeys.push("step_match");
            if ((ex.fill_blanks || []).length > 0) activeKeys.push("step_fill");
            if ((ex.sentence_builders || []).length > 0) activeKeys.push("step_build");
            if ((ex.dialogue_completions || []).length > 0) activeKeys.push("step2");
            if ((ex.contrastive_choices || []).length > 0) activeKeys.push("step3");
            const totalSteps = activeKeys.length;
            const doneCount = activeKeys.filter((k) =>
              lesson.completed_steps.includes(k)
            ).length;
            const isComplete = totalSteps > 0 && doneCount >= totalSteps;
            return (
              <div
                key={lesson.id}
                onClick={() => navigate(`/grammar/${lesson.id}`)}
                className="flex items-center justify-between gap-4 rounded-tile border border-transparent bg-surface2 px-4 py-4 cursor-pointer hover:bg-surface hover:border-line transition"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-nav bg-surface border border-line">
                    <StudyIcon name="createSet" size={22} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-base text-ink truncate">
                      {lesson.title}
                    </div>
                    <div className="text-xs text-muted mt-0.5 truncate">
                      {[lesson.chapter, lesson.level, lesson.linked_set_title]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                    {lesson.summary && (
                      <div className="text-xs text-muted mt-1 line-clamp-1">
                        {lesson.summary}
                      </div>
                    )}
                  </div>
                </div>

                <div
                  className="flex items-center gap-2 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span
                    className={`inline-flex items-center gap-1 rounded-chip px-2.5 py-1 text-[11px] font-semibold tabular-nums ${
                      isComplete
                        ? "bg-ok-soft text-ok"
                        : "bg-surface border border-line text-muted"
                    }`}
                  >
                    {isComplete && <CheckCircle2 className="w-3 h-3" />}
                    {totalSteps === 0
                      ? "Guide only"
                      : isComplete
                      ? `${doneCount}/${totalSteps} done`
                      : `${doneCount}/${totalSteps} steps`}
                  </span>
                  <IconButton
                    size="sm"
                    onClick={(e) => handleDelete(e, lesson)}
                    aria-label={`Delete ${lesson.title}`}
                    className="hover:text-bad hover:bg-bad-soft"
                  >
                    <Trash2 className="w-4 h-4" />
                  </IconButton>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Import Grammar Modal */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="New grammar lesson"
        >
          <form
            onSubmit={handleCreateSubmit}
            className="w-full max-w-xl rounded-2xl border border-line bg-surface p-6 space-y-4 shadow-card-dark max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-ink">New grammar lesson</h2>
                <p className="text-sm text-muted mt-0.5">
                  Add textbook rules yourself, or import a structured JSON lesson.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line text-muted hover:bg-surface2 hover:text-ink transition"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex gap-2">
              <FilterChip
                active={createTab === "manual"}
                onClick={() => {
                  setCreateTab("manual");
                  setError(null);
                }}
              >
                Manual Entry
              </FilterChip>
              <FilterChip
                active={createTab === "json"}
                onClick={() => {
                  setCreateTab("json");
                  setError(null);
                }}
              >
                Import JSON
              </FilterChip>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-input border border-bad bg-bad-soft px-3.5 py-2.5 text-xs text-bad">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {createTab === "manual" ? (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Pattern title*
                    </label>
                    <input
                      autoFocus
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., V-(으)면"
                      className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Chapter
                    </label>
                    <input
                      value={chapter}
                      onChange={(e) => setChapter(e.target.value)}
                      placeholder="e.g., Hi! Korean 1B · 8-3"
                      className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Level
                    </label>
                    <select
                      value={level}
                      onChange={(e) => setLevel(e.target.value)}
                      className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                    >
                      <option value="TOPIK 1">TOPIK 1</option>
                      <option value="TOPIK 2">TOPIK 2</option>
                      <option value="TOPIK 3">TOPIK 3</option>
                      <option value="TOPIK 4+">TOPIK 4+</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Link vocabulary set (optional)
                    </label>
                    <select
                      value={linkedSetId}
                      onChange={(e) => setLinkedSetId(e.target.value)}
                      className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                    >
                      <option value="">None</option>
                      {sets.map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.title} ({s.card_count} terms)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Short summary
                  </label>
                  <input
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="e.g., Conditional 'if / when' connecting condition to outcome."
                    className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Textbook explanation
                  </label>
                  <textarea
                    rows={3}
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                    placeholder="Explain meaning, nuance, and when to attach each form..."
                    className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none resize-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Rules (one per line: pattern | optional tag)
                  </label>
                  <textarea
                    rows={3}
                    value={rulesText}
                    onChange={(e) => setRulesText(e.target.value)}
                    placeholder={"가다 + 면 → 가면 | no 받침\n먹다 + 으면 → 먹으면 | has 받침\n춥다 + 으면 → 추우면 | ㅂ irregular"}
                    className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none resize-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Warnings / common mistakes (one per line)
                  </label>
                  <textarea
                    rows={2}
                    value={warningsText}
                    onChange={(e) => setWarningsText(e.target.value)}
                    placeholder="Use -(으)면 for future hypothetical conditions."
                    className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none resize-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Examples (one per line: Korean | English)
                  </label>
                  <textarea
                    rows={3}
                    value={examplesText}
                    onChange={(e) => setExamplesText(e.target.value)}
                    placeholder={"눈이 오면 길이 미끄러워요. | If it snows, the road is slippery."}
                    className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none resize-none"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <textarea
                  rows={10}
                  value={jsonInput}
                  onChange={(e) => setJsonInput(e.target.value)}
                  placeholder={'{\n  "title": "V-(으)면",\n  "chapter": "Hi! Korean 1B · 8-1",\n  "level": "TOPIK 1",\n  "summary": "Conditional if/when",\n  "guide": { "explanation": "...", "rule_groups": [], "examples": [] },\n  "exercises": { "conjugation_tables": [], "dialogue_completions": [], "contrastive_choices": [] }\n}'}
                  className="w-full rounded-input border border-line bg-canvas px-3.5 py-3 text-xs text-ink placeholder:text-muted focus:border-brand focus:outline-none font-mono resize-none"
                />
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Link vocabulary set (optional)
                  </label>
                  <select
                    value={linkedSetId}
                    onChange={(e) => setLinkedSetId(e.target.value)}
                    className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  >
                    <option value="">None</option>
                    {sets.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.title} ({s.card_count} terms)
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Save lesson
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
