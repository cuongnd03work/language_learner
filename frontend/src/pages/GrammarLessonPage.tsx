import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Volume2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Pencil,
  Loader2,
  X,
  RotateCcw,
  Cpu,
  AlertCircle,
  FileJson,
  Image as ImageIcon,
  Trash2,
} from "lucide-react";
import { api } from "../api";
import type {
  GrammarChoiceItem,
  GrammarConjugationTable,
  GrammarDialogueItem,
  GrammarExercises,
  GrammarExerciseSource,
  GrammarFillBlankItem,
  GrammarGuide,
  GrammarLesson,
  GrammarSentenceBuilderItem,
  StudySet,
} from "../types";
import { playWordAudio } from "../audioHelper";
import { checkKoreanGrammarAnswer } from "../utils/grammarGrading";
import { Button, FilterChip } from "../components/ui";

type LessonTab =
  | "guide"
  | "step1"
  | "step_match"
  | "step_fill"
  | "step_build"
  | "step2"
  | "step3";

function highlightSnippet(text: string, snippet?: string) {
  if (!snippet || !text.includes(snippet)) return text;
  const idx = text.indexOf(snippet);
  return (
    <>
      {text.slice(0, idx)}
      <span className="rounded bg-brand-soft px-1.5 py-0.5 text-brand-text font-bold">
        {snippet}
      </span>
      {text.slice(idx + snippet.length)}
    </>
  );
}

function SceneContext({
  sceneHint,
  imageUrl,
}: {
  sceneHint?: string;
  imageUrl?: string;
}) {
  if (!sceneHint && !imageUrl) return null;
  return (
    <div className="flex items-center gap-3 rounded-input bg-surface2 border border-line px-3 py-2 text-xs text-muted">
      {imageUrl && (
        <img
          src={imageUrl}
          alt={sceneHint || "Exercise illustration"}
          className="h-14 w-14 shrink-0 rounded-nav object-cover border border-line"
        />
      )}
      {sceneHint && (
        <span className="inline-flex items-center gap-1.5 leading-snug">
          {!imageUrl && <ImageIcon className="w-3.5 h-3.5 shrink-0 text-brand-text" />}
          <span>{sceneHint}</span>
        </span>
      )}
    </div>
  );
}

function isExtraExercise(item: { source?: GrammarExerciseSource }) {
  return item.source === "generated" || item.source === "textbook";
}

function SourceBadge({ source }: { source?: GrammarExerciseSource }) {
  if (source === "textbook") {
    return (
      <span className="rounded-chip border border-line bg-surface2 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
        Textbook
      </span>
    );
  }
  if (source === "generated") {
    return (
      <span className="rounded-chip border border-line bg-brand-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-text">
        Generated
      </span>
    );
  }
  return null;
}

function ExtraSectionHeader({
  count,
  hasGenerated,
  clearing,
  onClearGenerated,
}: {
  count: number;
  hasGenerated: boolean;
  clearing: boolean;
  onClearGenerated: () => void;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-3 pt-4 pb-1"
      data-testid="extra-drills-divider"
    >
      <div className="h-px flex-1 bg-line" />
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
        Extra &amp; Generated Practice ({count})
      </span>
      {hasGenerated && (
        <button
          type="button"
          onClick={onClearGenerated}
          disabled={clearing}
          data-testid="clear-generated-btn"
          className="inline-flex items-center gap-1.5 rounded-action border border-line bg-surface2 px-3 py-1 text-[11px] font-semibold text-muted hover:border-bad hover:text-bad transition disabled:opacity-50"
        >
          {clearing ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Trash2 className="w-3 h-3" />
          )}
          Clear generated
        </button>
      )}
      <div className="h-px flex-1 bg-line" />
    </div>
  );
}

function deterministicShuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = (i * 7 + 3) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export default function GrammarLessonPage() {
  const { lessonId } = useParams();
  const navigate = useNavigate();
  const id = Number(lessonId);

  const [lesson, setLesson] = useState<GrammarLesson | null>(null);
  const [sets, setSets] = useState<StudySet[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<LessonTab>("guide");

  // Step 1: Conjugation table
  const [conjInputs, setConjInputs] = useState<Record<string, string>>({});
  const [conjResults, setConjResults] = useState<Record<string, boolean>>({});
  const [conjChecked, setConjChecked] = useState(false);
  const [showHints, setShowHints] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Step Match & Combine
  const [selectedLeftId, setSelectedLeftId] = useState<string | null>(null);
  const [matchedPairIds, setMatchedPairIds] = useState<Record<string, boolean>>({});
  const [wrongMatchFlash, setWrongMatchFlash] = useState<string | null>(null);
  const [matchInputs, setMatchInputs] = useState<Record<string, string>>({});
  const [matchChecked, setMatchChecked] = useState<Record<string, boolean>>({});
  const [matchPassed, setMatchPassed] = useState<Record<string, boolean>>({});
  const [matchRevealed, setMatchRevealed] = useState<Record<string, boolean>>({});

  // Step Fill-in-the-blank
  const [fillInputs, setFillInputs] = useState<Record<string, string>>({});
  const [fillResults, setFillResults] = useState<Record<string, boolean>>({});
  const [fillChecked, setFillChecked] = useState(false);

  // Step Sentence Builder
  const [buildInputs, setBuildInputs] = useState<Record<string, string>>({});
  const [buildChecked, setBuildChecked] = useState<Record<string, boolean>>({});
  const [buildPassed, setBuildPassed] = useState<Record<string, boolean>>({});
  const [buildRevealed, setBuildRevealed] = useState<Record<string, boolean>>({});

  // Step 2: Dialogue completion
  const [dlgInputs, setDlgInputs] = useState<Record<string, string>>({});
  const [dlgChecked, setDlgChecked] = useState<Record<string, boolean>>({});
  const [dlgPassed, setDlgPassed] = useState<Record<string, boolean>>({});
  const [dlgRevealed, setDlgRevealed] = useState<Record<string, boolean>>({});

  // Step 3: Nuance quiz
  const [choicePicked, setChoicePicked] = useState<Record<string, number>>({});

  // Edit guide modal
  const [showEdit, setShowEdit] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editChapter, setEditChapter] = useState("");
  const [editLevel, setEditLevel] = useState("TOPIK 1");
  const [editSummary, setEditSummary] = useState("");
  const [editExplanation, setEditExplanation] = useState("");
  const [editRulesText, setEditRulesText] = useState("");
  const [editWarningsText, setEditWarningsText] = useState("");
  const [editExamplesText, setEditExamplesText] = useState("");
  const [editLinkedSetId, setEditLinkedSetId] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  // Edit drills modal (structured JSON with 1-click templates)
  const [showEditDrills, setShowEditDrills] = useState(false);
  const [drillsJson, setDrillsJson] = useState("");
  const [drillsError, setDrillsError] = useState<string | null>(null);
  const [drillsSaving, setDrillsSaving] = useState(false);

  // Optional Generate drills modal (local LLM)
  const [showGen, setShowGen] = useState(false);
  const [genSetId, setGenSetId] = useState("");
  const [genMode, setGenMode] = useState<"replace" | "append">("replace");
  const [generating, setGenerating] = useState(false);
  const [clearingGen, setClearingGen] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [l, s] = await Promise.all([api.getGrammar(id), api.listSets()]);
      setLesson(l);
      setSets(s);
      setGenSetId(l.linked_set_id ? String(l.linked_set_id) : "");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [id]);

  async function markStepComplete(step: string) {
    if (!lesson || lesson.completed_steps.includes(step)) return;
    const nextSteps = Array.from(new Set([...lesson.completed_steps, step]));
    const updated = await api.updateGrammar(lesson.id, { completed_steps: nextSteps });
    setLesson(updated);
  }

  const exercises = lesson?.exercises || {};
  const tables = exercises.conjugation_tables || [];
  const matchBlock = exercises.match_and_combine || null;
  const matchPairs = matchBlock?.pairs || [];
  const fillWordBank = exercises.fill_word_bank || [];
  const fillBlanks = exercises.fill_blanks || [];
  const builders = exercises.sentence_builders || [];
  const wordBank = exercises.dialogue_word_bank || [];
  const dialogueExample = exercises.dialogue_example || null;
  const dialogues = exercises.dialogue_completions || [];
  const choices = exercises.contrastive_choices || [];

  const primaryTables = useMemo(() => tables.filter((t) => !isExtraExercise(t)), [tables]);
  const extraTables = useMemo(() => tables.filter((t) => isExtraExercise(t)), [tables]);

  const primaryFillBlanks = useMemo(() => fillBlanks.filter((f) => !isExtraExercise(f)), [fillBlanks]);
  const extraFillBlanks = useMemo(() => fillBlanks.filter((f) => isExtraExercise(f)), [fillBlanks]);

  const primaryBuilders = useMemo(() => builders.filter((b) => !isExtraExercise(b)), [builders]);
  const extraBuilders = useMemo(() => builders.filter((b) => isExtraExercise(b)), [builders]);

  const primaryDialogues = useMemo(() => dialogues.filter((d) => !isExtraExercise(d)), [dialogues]);
  const extraDialogues = useMemo(() => dialogues.filter((d) => isExtraExercise(d)), [dialogues]);

  const primaryChoices = useMemo(() => choices.filter((c) => !isExtraExercise(c)), [choices]);
  const extraChoices = useMemo(() => choices.filter((c) => isExtraExercise(c)), [choices]);

  const hasAnyGeneratedDrills = useMemo(
    () =>
      tables.some((t) => t.source === "generated") ||
      fillBlanks.some((f) => f.source === "generated") ||
      builders.some((b) => b.source === "generated") ||
      dialogues.some((d) => d.source === "generated") ||
      choices.some((c) => c.source === "generated") ||
      matchPairs.some((p) => p.source === "generated"),
    [tables, fillBlanks, builders, dialogues, choices, matchPairs]
  );

  const shuffledRightPairs = useMemo(
    () => deterministicShuffle(matchPairs),
    [matchPairs]
  );

  const uniqueRightOptions = useMemo(() => {
    const seen = new Set<string>();
    const opts: string[] = [];
    for (const p of shuffledRightPairs) {
      if (!seen.has(p.right)) {
        seen.add(p.right);
        opts.push(p.right);
      }
    }
    return opts;
  }, [shuffledRightPairs]);

  const isManyToOne = uniqueRightOptions.length < matchPairs.length;

  // Dynamic tab list: show Guide + all populated exercise types (or fallback Table if lesson has 0 drills)
  const activeExerciseTabs = useMemo(() => {
    const tabs: { id: LessonTab; label: string; stepKey: string }[] = [];
    if (tables.length > 0) tabs.push({ id: "step1", label: "Conjugation", stepKey: "step1" });
    if (matchPairs.length > 0) tabs.push({ id: "step_match", label: "Match & Combine", stepKey: "step_match" });
    if (fillBlanks.length > 0) tabs.push({ id: "step_fill", label: "Fill-in-the-Blank", stepKey: "step_fill" });
    if (builders.length > 0) tabs.push({ id: "step_build", label: "Sentence Builder", stepKey: "step_build" });
    if (dialogues.length > 0) tabs.push({ id: "step2", label: "Dialogue", stepKey: "step2" });
    if (choices.length > 0) tabs.push({ id: "step3", label: "Nuance Quiz", stepKey: "step3" });
    return tabs;
  }, [tables.length, matchPairs.length, fillBlanks.length, builders.length, dialogues.length, choices.length]);

  const flatConjKeys = useMemo(() => {
    const keys: { key: string; expected: string; base: string }[] = [];
    for (const t of [...primaryTables, ...extraTables]) {
      t.rows.forEach((row, rIdx) => {
        row.answers.forEach((expected, cIdx) => {
          keys.push({ key: `${t.id}:${rIdx}:${cIdx}`, expected, base: row.base });
        });
      });
    }
    return keys;
  }, [primaryTables, extraTables]);

  function nextTabAfter(currentId: LessonTab): LessonTab | null {
    const idx = activeExerciseTabs.findIndex((t) => t.id === currentId);
    if (idx >= 0 && idx + 1 < activeExerciseTabs.length) return activeExerciseTabs[idx + 1].id;
    return null;
  }

  async function handleCheckConjugations() {
    const nextRes: Record<string, boolean> = {};
    let allOk = flatConjKeys.length > 0;
    for (const item of flatConjKeys) {
      const ok = checkKoreanGrammarAnswer(conjInputs[item.key] || "", item.expected);
      nextRes[item.key] = ok;
      if (!ok) allOk = false;
    }
    setConjResults(nextRes);
    setConjChecked(true);
    if (allOk) await markStepComplete("step1");
  }

  function handleSelectRightMatch(rightPairId: string) {
    if (!selectedLeftId || matchedPairIds[rightPairId]) return;
    if (selectedLeftId === rightPairId) {
      setMatchedPairIds((prev) => ({ ...prev, [rightPairId]: true }));
      setSelectedLeftId(null);
      setWrongMatchFlash(null);
    } else {
      setWrongMatchFlash(rightPairId);
      window.setTimeout(() => setWrongMatchFlash(null), 500);
    }
  }

  function handleSelectRightOption(rightText: string) {
    if (!selectedLeftId) return;
    const selectedPair = matchPairs.find((p) => p.id === selectedLeftId);
    if (!selectedPair) return;
    if (selectedPair.right === rightText) {
      setMatchedPairIds((prev) => ({ ...prev, [selectedLeftId]: true }));
      setSelectedLeftId(null);
      setWrongMatchFlash(null);
    } else {
      setWrongMatchFlash(rightText);
      window.setTimeout(() => setWrongMatchFlash(null), 500);
    }
  }

  async function handleCheckMatchCombine(pairId: string, combined: string, accepted: string[] = []) {
    const ok = checkKoreanGrammarAnswer(matchInputs[pairId] || "", combined, accepted);
    const nextChecked = { ...matchChecked, [pairId]: true };
    const nextPassed = { ...matchPassed, [pairId]: ok };
    setMatchChecked(nextChecked);
    setMatchPassed(nextPassed);
    if (
      matchPairs.length > 0 &&
      matchPairs.every((p) => matchedPairIds[p.id] && nextPassed[p.id] === true)
    ) {
      await markStepComplete("step_match");
    }
  }

  async function handleCheckFillBlanks() {
    const nextRes: Record<string, boolean> = {};
    let allOk = fillBlanks.length > 0;
    for (const item of fillBlanks) {
      const ok = checkKoreanGrammarAnswer(
        fillInputs[item.id] || "",
        item.answers[0] || "",
        [...item.answers.slice(1), ...(item.accepted || [])]
      );
      nextRes[item.id] = ok;
      if (!ok) allOk = false;
    }
    setFillResults(nextRes);
    setFillChecked(true);
    if (allOk) await markStepComplete("step_fill");
  }

  async function handleCheckBuilder(itemId: string, answer: string, accepted: string[] = []) {
    const ok = checkKoreanGrammarAnswer(buildInputs[itemId] || "", answer, accepted);
    const nextChecked = { ...buildChecked, [itemId]: true };
    const nextPassed = { ...buildPassed, [itemId]: ok };
    setBuildChecked(nextChecked);
    setBuildPassed(nextPassed);
    if (builders.length > 0 && builders.every((b) => nextPassed[b.id] === true)) {
      await markStepComplete("step_build");
    }
  }

  async function handleCheckDialogueItem(
    itemId: string,
    answers: string[],
    accepted: string[] = [],
    acceptedPerBlank?: string[][]
  ) {
    const ok = answers.every((ans, idx) => {
      const perBlank = acceptedPerBlank?.[idx] ?? (answers.length === 1 ? accepted : []);
      return checkKoreanGrammarAnswer(dlgInputs[`${itemId}:${idx}`] || "", ans, perBlank);
    });
    const nextChecked = { ...dlgChecked, [itemId]: true };
    const nextPassed = { ...dlgPassed, [itemId]: ok };
    setDlgChecked(nextChecked);
    setDlgPassed(nextPassed);
    if (dialogues.length > 0 && dialogues.every((d) => nextPassed[d.id] === true)) {
      await markStepComplete("step2");
    }
  }

  async function handleOverrideDialogue(itemId: string) {
    const nextChecked = { ...dlgChecked, [itemId]: true };
    const nextPassed = { ...dlgPassed, [itemId]: true };
    setDlgChecked(nextChecked);
    setDlgPassed(nextPassed);
    if (dialogues.length > 0 && dialogues.every((d) => nextPassed[d.id] === true)) {
      await markStepComplete("step2");
    }
  }

  async function handlePickChoice(itemId: string, optIdx: number, correctIdx: number) {
    if (choicePicked[itemId] !== undefined) return;
    const next = { ...choicePicked, [itemId]: optIdx };
    setChoicePicked(next);
    if (optIdx === correctIdx) {
      const item = choices.find((c) => c.id === itemId);
      if (item) {
        const sentence = `${item.sentence_before} ${item.options[correctIdx]}${item.sentence_after}`.trim();
        playWordAudio({ text: sentence, speed: 0.95 });
      }
    }
    if (choices.length > 0 && choices.every((c) => next[c.id] !== undefined)) {
      await markStepComplete("step3");
    }
  }

  function openEditModal() {
    if (!lesson) return;
    const g = lesson.guide || {};
    setEditTitle(lesson.title);
    setEditChapter(lesson.chapter);
    setEditLevel(lesson.level);
    setEditSummary(lesson.summary);
    setEditExplanation(g.explanation || "");
    const ruleLines: string[] = [];
    for (const grp of g.rule_groups || []) {
      for (const r of grp.rows || []) {
        ruleLines.push(r.tag ? `${r.pattern} | ${r.tag}` : r.pattern);
      }
    }
    setEditRulesText(ruleLines.join("\n"));
    setEditWarningsText((g.warnings || []).join("\n"));
    setEditExamplesText(
      (g.examples || [])
        .map((ex) => [ex.korean, ex.english, ex.equivalent].filter(Boolean).join(" | "))
        .join("\n")
    );
    setEditLinkedSetId(lesson.linked_set_id ? String(lesson.linked_set_id) : "");
    setShowEdit(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!lesson || !editTitle.trim()) return;
    setEditSaving(true);
    try {
      const ruleRows = editRulesText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => {
          const [pattern, tag] = l.split("|").map((p) => p.trim());
          return { pattern, tag: tag || undefined };
        });
      const nextGuide: GrammarGuide = {
        lead_dialogue: lesson.guide?.lead_dialogue || [],
        explanation: editExplanation.trim(),
        rule_groups: ruleRows.length > 0 ? [{ title: "Formation Rules", rows: ruleRows }] : [],
        warnings: editWarningsText
          .split(/\r?\n/)
          .map((w) => w.trim())
          .filter(Boolean),
        examples: editExamplesText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => {
            const parts = l.split("|").map((p) => p.trim());
            return {
              korean: parts[0] || "",
              english: parts[1] || "",
              equivalent: parts[2] || "",
            };
          })
          .filter((ex) => ex.korean),
      };
      const updated = await api.updateGrammar(lesson.id, {
        title: editTitle.trim(),
        chapter: editChapter.trim(),
        level: editLevel,
        summary: editSummary.trim(),
        guide: nextGuide,
        linked_set_id: editLinkedSetId ? Number(editLinkedSetId) : null,
      });
      setLesson(updated);
      setShowEdit(false);
    } finally {
      setEditSaving(false);
    }
  }

  function openEditDrillsModal() {
    if (!lesson) return;
    setDrillsError(null);
    setDrillsJson(JSON.stringify(lesson.exercises || {}, null, 2));
    setShowEditDrills(true);
  }

  function appendDrillTemplate(kind: "table" | "match" | "fill" | "build" | "dialogue" | "nuance") {
    try {
      const cur: GrammarExercises = drillsJson.trim() ? JSON.parse(drillsJson) : {};
      const uid = Math.random().toString(36).slice(2, 7);
      if (kind === "table") {
        cur.conjugation_tables = [
          ...(cur.conjugation_tables || []),
          {
            id: `t_${uid}`,
            title: "Conjugation Table",
            columns: ["Target form"],
            example_row: { base: "먹다", answers: ["먹어서"] },
            rows: [{ base: "가다", answers: ["가서"], hint: "" }],
            source: "user",
          },
        ];
      } else if (kind === "match") {
        cur.match_and_combine = {
          title: "Match and combine into one sentence",
          example_pair: {
            left: "도서관에 갔어요.",
            right: "책을 읽었어요.",
            combined: "도서관에 가서 책을 읽었어요.",
          },
          pairs: [
            ...(cur.match_and_combine?.pairs || []),
            { id: `p_${uid}`, left: "커피를 샀어요.", right: "마셨어요.", combined: "커피를 사서 마셨어요.", accepted: [], source: "user" },
          ],
        };
      } else if (kind === "fill") {
        cur.fill_blanks = [
          ...(cur.fill_blanks || []),
          { id: `fb_${uid}`, before: "밖이", after: ". 창문을 닫으세요.", cue: "시끄럽다", answers: ["시끄러워요"], translation: "It's noisy outside.", source: "user" },
        ];
      } else if (kind === "build") {
        cur.sentence_builders = [
          ...(cur.sentence_builders || []),
          { id: `sb_${uid}`, cues: ["옷", "두껍다", "안 따뜻하다"], answer: "옷이 두껍지만 안 따뜻해요.", translation: "The coat is thick, but not warm.", source: "user" },
        ];
      } else if (kind === "dialogue") {
        cur.dialogue_completions = [
          ...(cur.dialogue_completions || []),
          { id: `d_${uid}`, prompt_speaker: "가", prompt: "어제 뭐 했어요?", prompt_en: "What did you do yesterday?", response_speaker: "나", prefix: "", suffix: ".", cue: "집에서 쉬다", answers: ["집에서 쉬었어요"], accepted: [], source: "user" },
        ];
      } else if (kind === "nuance") {
        cur.contrastive_choices = [
          ...(cur.contrastive_choices || []),
          { id: `c_${uid}`, sentence_before: "늦게 가서 버스를", sentence_after: ".", translation: "I was late so I couldn't catch the bus.", options: ["안 탔어요", "못 탔어요"], correct_index: 1, explanation: "External circumstance -> 못.", source: "user" },
        ];
      }
      setDrillsJson(JSON.stringify(cur, null, 2));
      setDrillsError(null);
    } catch {
      setDrillsError("Fix the JSON syntax first before inserting a template.");
    }
  }

  async function handleSaveDrills(e: React.FormEvent) {
    e.preventDefault();
    if (!lesson) return;
    setDrillsError(null);
    let parsed: GrammarExercises;
    try {
      parsed = JSON.parse(drillsJson);
    } catch {
      setDrillsError("Invalid JSON syntax.");
      return;
    }
    setDrillsSaving(true);
    try {
      const updated = await api.updateGrammar(lesson.id, { exercises: parsed });
      setLesson(updated);
      setShowEditDrills(false);
    } finally {
      setDrillsSaving(false);
    }
  }

  async function handleClearGenerated() {
    if (!lesson) return;
    setClearingGen(true);
    try {
      const updated = await api.clearGeneratedGrammarExercises(lesson.id);
      setLesson(updated);
      setConjInputs({});
      setConjResults({});
      setConjChecked(false);
      setFillInputs({});
      setFillResults({});
      setFillChecked(false);
      setBuildInputs({});
      setBuildChecked({});
      setBuildPassed({});
      setDlgInputs({});
      setDlgChecked({});
      setDlgPassed({});
      setChoicePicked({});
    } finally {
      setClearingGen(false);
    }
  }

  async function handleGenerateExercises() {
    if (!lesson) return;
    setGenerating(true);
    setGenError(null);
    try {
      const updated = await api.generateGrammarExercises(lesson.id, {
        linked_set_id: genSetId ? Number(genSetId) : null,
        mode: genMode,
      });
      setLesson(updated);
      setConjInputs({});
      setConjResults({});
      setConjChecked(false);
      setFillInputs({});
      setFillResults({});
      setFillChecked(false);
      setMatchedPairIds({});
      setMatchInputs({});
      setMatchChecked({});
      setMatchPassed({});
      setBuildInputs({});
      setBuildChecked({});
      setBuildPassed({});
      setDlgInputs({});
      setDlgChecked({});
      setDlgPassed({});
      setChoicePicked({});
      setShowGen(false);
      if (tab === "guide") setTab("step1");
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "Failed to generate exercises");
    } finally {
      setGenerating(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted gap-2 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-brand" />
        Loading grammar lesson...
      </div>
    );
  }

  if (!lesson) {
    return (
      <div className="py-16 text-center space-y-3">
        <p className="text-bad">Grammar lesson not found.</p>
        <Link to="/grammar" className="text-sm font-semibold text-brand-text hover:underline">
          Back to Grammar
        </Link>
      </div>
    );
  }

  const guide = lesson.guide || {};
  const isStepDone = (key: string) => lesson.completed_steps.includes(key);
  const conjCorrectCount = Object.values(conjResults).filter(Boolean).length;
  const fillCorrectCount = Object.values(fillResults).filter(Boolean).length;
  const allPairsMatched = matchPairs.length > 0 && matchPairs.every((p) => matchedPairIds[p.id]);
  let runningInputIdx = 0;

  const renderConjugationTable = (t: GrammarConjugationTable) => (
    <div
      key={t.id}
      className="rounded-2xl border border-line bg-surface overflow-hidden shadow-card"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-surface2 border-b border-line">
        <span className="text-xs font-bold text-ink">{t.title}</span>
        <SourceBadge source={t.source} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              <th className="px-4 py-2.5 font-semibold w-44">Base form</th>
              {t.columns.map((col, ci) => (
                <th key={ci} className="px-4 py-2.5 font-semibold">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {t.example_row && (
              <tr className="bg-brand-soft">
                <td className="px-4 py-2.5 font-semibold text-ink">
                  <span className="mr-2 rounded bg-surface border border-line px-1.5 py-0.5 text-[10px] font-bold text-brand-text">
                    보기
                  </span>
                  {t.example_row.base}
                </td>
                {t.example_row.answers.map((ans, ai) => (
                  <td key={ai} className="px-4 py-2.5 font-semibold text-brand-text">
                    {ans}
                  </td>
                ))}
              </tr>
            )}

            {t.rows.map((row, rIdx) => (
              <tr key={rIdx}>
                <td className="px-4 py-3 font-semibold text-ink align-top">
                  <div>{row.base}</div>
                  {showHints && row.hint && (
                    <div className="text-[11px] font-normal text-star mt-0.5">
                      {row.hint}
                    </div>
                  )}
                </td>
                {row.answers.map((expected, cIdx) => {
                  const cellKey = `${t.id}:${rIdx}:${cIdx}`;
                  const refIndex = runningInputIdx++;
                  const graded = conjChecked ? conjResults[cellKey] : undefined;
                  return (
                    <td key={cIdx} className="px-4 py-2.5 align-top">
                      <input
                        ref={(el) => {
                          inputRefs.current[refIndex] = el;
                        }}
                        value={conjInputs[cellKey] || ""}
                        onChange={(e) => {
                          setConjInputs((prev) => ({ ...prev, [cellKey]: e.target.value }));
                          if (conjChecked) setConjChecked(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            const nextEl = inputRefs.current[refIndex + 1];
                            if (nextEl) nextEl.focus();
                            else handleCheckConjugations();
                          }
                        }}
                        placeholder="..."
                        data-testid={`conj-input-${t.id}-${rIdx}-${cIdx}`}
                        className={`w-full rounded-input border bg-canvas px-3 py-2 text-sm text-ink focus:outline-none transition ${
                          graded === true
                            ? "border-ok"
                            : graded === false
                            ? "border-bad"
                            : "border-line focus:border-brand"
                        }`}
                      />
                      {graded === false && (
                        <div className="text-[11px] font-medium text-bad mt-1">
                          Expected: <strong className="text-ink">{expected}</strong>
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderFillBlankItem = (item: GrammarFillBlankItem, idx: number) => {
    const graded = fillChecked ? fillResults[item.id] : undefined;
    return (
      <div
        key={item.id}
        className="rounded-2xl border border-line bg-surface p-5 space-y-2.5 shadow-card"
      >
        <SceneContext sceneHint={item.scene_hint} imageUrl={item.image_url} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-base font-semibold text-ink">
            <span className="text-xs font-bold text-muted mr-1">({idx + 1})</span>
            <span>{item.before}</span>
            <input
              value={fillInputs[item.id] || ""}
              onChange={(e) => {
                setFillInputs((prev) => ({ ...prev, [item.id]: e.target.value }));
                if (fillChecked) setFillChecked(false);
              }}
              placeholder="..."
              data-testid={`fill-input-${item.id}`}
              className={`w-36 rounded-input border bg-canvas px-3 py-1.5 text-sm text-ink focus:outline-none ${
                graded === true
                  ? "border-ok"
                  : graded === false
                  ? "border-bad"
                  : "border-line focus:border-brand"
              }`}
            />
            <span>{item.after}</span>
          </div>
          <SourceBadge source={item.source} />
        </div>
        {item.translation && (
          <div className="text-xs text-muted">{item.translation}</div>
        )}
        {graded === false && (
          <div className="text-xs font-medium text-bad">
            Expected: <strong className="text-ink">{item.answers.join(" / ")}</strong>
          </div>
        )}
      </div>
    );
  };

  const renderBuilderItem = (b: GrammarSentenceBuilderItem, idx: number) => {
    const checked = buildChecked[b.id];
    const passed = buildPassed[b.id];
    const revealed = buildRevealed[b.id];
    return (
      <form
        key={b.id}
        onSubmit={(e) => {
          e.preventDefault();
          handleCheckBuilder(b.id, b.answer, b.accepted);
        }}
        className="rounded-2xl border border-line bg-surface p-5 space-y-3 shadow-card"
      >
        <SceneContext sceneHint={b.scene_hint} imageUrl={b.image_url} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-muted mr-1">({idx + 1})</span>
            {b.cues.map((cue, ci) => (
              <span key={ci} className="inline-flex items-center gap-2">
                {ci > 0 && <span className="text-muted text-xs">/</span>}
                <span className="rounded-chip bg-surface2 border border-line px-3 py-1 text-xs font-bold text-ink">
                  {cue}
                </span>
              </span>
            ))}
          </div>
          <SourceBadge source={b.source} />
        </div>
        {b.translation && (
          <div className="text-xs text-muted">{b.translation}</div>
        )}
        <input
          value={buildInputs[b.id] || ""}
          onChange={(e) => {
            setBuildInputs((prev) => ({ ...prev, [b.id]: e.target.value }));
            if (checked) setBuildChecked((prev) => ({ ...prev, [b.id]: false }));
          }}
          placeholder="Build the full Korean sentence..."
          data-testid={`build-input-${b.id}`}
          className={`w-full rounded-input border bg-canvas px-3 py-2 text-sm text-ink focus:outline-none ${
            checked
              ? passed
                ? "border-ok"
                : "border-bad"
              : "border-line focus:border-brand"
          }`}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            {checked && passed && (
              <span className="inline-flex items-center gap-1 font-semibold text-ok">
                <CheckCircle2 className="w-4 h-4" />
                Correct!
              </span>
            )}
            {checked && !passed && (
              <span className="inline-flex items-center gap-1 font-semibold text-bad">
                <XCircle className="w-4 h-4" />
                Expected: {b.answer}
              </span>
            )}
            {!checked && revealed && (
              <span className="font-medium text-brand-text">Sample: {b.answer}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setBuildRevealed((prev) => ({ ...prev, [b.id]: !prev[b.id] }))
              }
              className="rounded-action border border-line bg-surface2 px-3 py-1 font-semibold text-muted hover:text-ink"
            >
              {revealed ? "Hide" : "Reveal"}
            </button>
            <Button type="submit" size="sm">
              Check
            </Button>
          </div>
        </div>
      </form>
    );
  };

  const isMotLesson = lesson.title.includes("못");
  const renderDialogueItem = (item: GrammarDialogueItem, idx: number) => {
    const checked = dlgChecked[item.id];
    const passed = dlgPassed[item.id];
    const revealed = dlgRevealed[item.id];
    const hasBetween = Boolean(item.between && item.between.length > 0);
    const formattedExpected = hasBetween
      ? item.answers.map((a, i) => a + (item.between?.[i] || "")).join("")
      : item.answers.join(" / ");
    return (
      <div
        key={item.id}
        className="rounded-2xl border border-line bg-surface p-5 space-y-3 shadow-card"
        data-testid={`dlg-card-${item.id}`}
      >
        <SceneContext sceneHint={item.scene_hint} imageUrl={item.image_url} />
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-xs font-bold text-muted">
              <span>({idx + 1})</span>
              <span>{item.prompt_speaker}</span>
              <SourceBadge source={item.source} />
            </div>
            <div className="text-base font-bold text-ink">{item.prompt}</div>
            {item.prompt_en && <div className="text-xs text-muted">{item.prompt_en}</div>}
          </div>
          <button
            type="button"
            onClick={() => playWordAudio({ text: item.prompt, speed: 0.95 })}
            className="rounded-full p-2 text-muted hover:bg-surface2 hover:text-ink transition shrink-0"
            aria-label={`Play prompt ${idx + 1}`}
          >
            <Volume2 className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleCheckDialogueItem(item.id, item.answers, item.accepted, item.accepted_per_blank);
          }}
          className="space-y-3 rounded-tile bg-surface2 p-4"
        >
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-bold text-brand-text shrink-0">
              {item.response_speaker}:
            </span>
            {item.prefix && <span className="font-medium text-ink">{item.prefix}</span>}
            {item.answers.map((_, aIdx) => (
              <span
                key={aIdx}
                className={`inline-flex items-center gap-2 ${
                  hasBetween ? "flex-1 min-w-[150px]" : "flex-1 min-w-[200px]"
                }`}
              >
                {aIdx > 0 &&
                  (item.between?.[aIdx - 1] ? (
                    <span className="font-medium text-ink shrink-0">
                      {item.between[aIdx - 1]}
                    </span>
                  ) : (
                    <span className="text-muted font-bold">/</span>
                  ))}
                <input
                  value={dlgInputs[`${item.id}:${aIdx}`] || ""}
                  onChange={(e) => {
                    setDlgInputs((prev) => ({
                      ...prev,
                      [`${item.id}:${aIdx}`]: e.target.value,
                    }));
                    if (checked) {
                      setDlgChecked((prev) => ({ ...prev, [item.id]: false }));
                    }
                  }}
                  placeholder={
                    hasBetween
                      ? "..."
                      : item.answers.length > 1
                      ? isMotLesson
                        ? aIdx === 0
                          ? "Short form (못 V)"
                          : "Long form (V-지 못하다)"
                        : `Form ${aIdx + 1}...`
                      : "Type your Korean response..."
                  }
                  data-testid={`dlg-input-${item.id}-${aIdx}`}
                  className={`w-full rounded-input border bg-canvas px-3 py-2 text-sm text-ink focus:outline-none ${
                    checked
                      ? passed
                        ? "border-ok"
                        : "border-bad"
                      : "border-line focus:border-brand"
                  }`}
                />
              </span>
            ))}
            {item.suffix && <span className="text-ink">{item.suffix}</span>}
          </div>

          {item.cue && (
            <div className="text-xs text-muted">
              Cue: <span className="text-ink font-medium">({item.cue})</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2 text-xs">
              {checked && passed && (
                <span className="inline-flex items-center gap-1 font-semibold text-ok">
                  <CheckCircle2 className="w-4 h-4" />
                  Correct!
                </span>
              )}
              {checked && !passed && (
                <span className="inline-flex items-center gap-1 font-semibold text-bad">
                  <XCircle className="w-4 h-4" />
                  Expected: {formattedExpected}
                </span>
              )}
              {!checked && revealed && (
                <span className="font-medium text-brand-text">
                  Sample: {formattedExpected}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {checked && !passed && (
                <button
                  type="button"
                  onClick={() => handleOverrideDialogue(item.id)}
                  className="rounded-action border border-line bg-surface px-3 py-1 text-xs font-semibold text-ink hover:border-ok hover:text-ok transition"
                >
                  Override: I was right
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setDlgRevealed((prev) => ({
                    ...prev,
                    [item.id]: !prev[item.id],
                  }))
                }
                className="rounded-action border border-line bg-surface px-3 py-1 text-xs font-semibold text-muted hover:text-ink transition"
              >
                {revealed ? "Hide" : "Reveal"}
              </button>
              <Button type="submit" size="sm">
                Check
              </Button>
            </div>
          </div>
        </form>
      </div>
    );
  };

  const renderChoiceItem = (q: GrammarChoiceItem, idx: number) => {
    const picked = choicePicked[q.id];
    const isCorrect = picked === q.correct_index;
    const fullSentence = `${q.sentence_before} ${q.options[q.correct_index]}${q.sentence_after}`.trim();
    return (
      <div
        key={q.id}
        className="rounded-2xl border border-line bg-surface p-5 space-y-3.5 shadow-card"
        data-testid={`choice-card-${q.id}`}
      >
        <SceneContext sceneHint={q.scene_hint} imageUrl={q.image_url} />
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-muted">
              <span>({idx + 1})</span>
              <SourceBadge source={q.source} />
            </div>
            <div className="text-lg font-semibold text-ink leading-relaxed">
              {q.sentence_before}{" "}
              <span className="mx-1 inline-flex flex-wrap items-center gap-1.5 align-middle rounded-full bg-surface2 border border-line px-2 py-0.5">
                {q.options.map((opt, oi) => {
                  let cls = "text-ink hover:bg-surface";
                  if (picked !== undefined) {
                    if (oi === q.correct_index) cls = "bg-ok-soft text-ok";
                    else if (oi === picked) cls = "bg-bad-soft text-bad";
                    else cls = "text-muted";
                  }
                  return (
                    <button
                      key={oi}
                      type="button"
                      onClick={() => handlePickChoice(q.id, oi, q.correct_index)}
                      className={`rounded-full px-3 py-1 text-sm font-bold transition ${cls}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </span>{" "}
              {q.sentence_after}
            </div>
            {q.translation && <div className="text-xs text-muted">{q.translation}</div>}
          </div>
          <button
            type="button"
            onClick={() => playWordAudio({ text: fullSentence, speed: 0.95 })}
            className="rounded-full p-2 text-muted hover:bg-surface2 hover:text-ink transition shrink-0"
            aria-label={`Play sentence ${idx + 1}`}
          >
            <Volume2 className="w-4 h-4" />
          </button>
        </div>

        {picked !== undefined && q.explanation && (
          <div
            className={`flex items-start gap-2 rounded-tile px-3.5 py-2.5 text-xs font-medium ${
              isCorrect ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"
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
  };

  const firstExerciseTab = activeExerciseTabs[0] || null;
  const nextAfterCurrent = nextTabAfter(tab);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="space-y-3">
        <button
          onClick={() => navigate("/grammar")}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Grammar
        </button>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-bold text-ink tracking-tight">{lesson.title}</h1>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted">
              <span>{[lesson.chapter, lesson.level].filter(Boolean).join(" · ")}</span>
              {lesson.linked_set_id && lesson.linked_set_title && (
                <>
                  <span>·</span>
                  <Link
                    to={`/sets/${lesson.linked_set_id}`}
                    className="text-brand-text hover:underline"
                  >
                    Vocab: {lesson.linked_set_title}
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={openEditModal}>
              <Pencil className="w-3.5 h-3.5" />
              Edit Guide
            </Button>
            <Button variant="secondary" size="sm" onClick={openEditDrillsModal}>
              <FileJson className="w-3.5 h-3.5" />
              Edit Drills
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setShowGen(true)}>
              <Cpu className="w-3.5 h-3.5 text-brand-text" />
              Generate Drills
            </Button>
          </div>
        </div>
      </div>

      {/* Dynamic Pill Tabs */}
      <div className="flex flex-wrap gap-2">
        <FilterChip active={tab === "guide"} onClick={() => setTab("guide")}>
          Guide
        </FilterChip>
        {activeExerciseTabs.map((t, i) => (
          <FilterChip key={t.id} active={tab === t.id} onClick={() => setTab(t.id)}>
            {isStepDone(t.stepKey) && <CheckCircle2 className="w-3.5 h-3.5 text-ok" />}
            {i + 1}. {t.label}
          </FilterChip>
        ))}
      </div>

      {/* TAB: TEXTBOOK GUIDE */}
      {tab === "guide" && (
        <div className="space-y-5" data-testid="grammar-guide-view">
          {guide.lead_dialogue && guide.lead_dialogue.length > 0 && (
            <div className="rounded-2xl border border-line bg-surface p-5 space-y-3 shadow-card">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                Dialogue
              </div>
              <div className="space-y-2.5">
                {guide.lead_dialogue.map((line, i) => (
                  <div
                    key={i}
                    className="flex items-start justify-between gap-3 rounded-tile bg-surface2 px-4 py-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface border border-line text-xs font-bold text-ink">
                        {line.speaker}
                      </span>
                      <div className="space-y-0.5">
                        <div className="text-base font-bold text-ink leading-snug">
                          {highlightSnippet(line.korean, line.highlight)}
                        </div>
                        {line.english && <div className="text-xs text-muted">{line.english}</div>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => playWordAudio({ text: line.korean, speed: 0.95 })}
                      className="rounded-full p-2 text-muted hover:bg-surface hover:text-ink transition shrink-0"
                      aria-label={`Play ${line.korean}`}
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {guide.explanation && (
            <div className="rounded-2xl border border-line bg-surface p-5 space-y-2 shadow-card">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                Meaning &amp; Usage
              </div>
              <p className="text-sm text-ink leading-relaxed">{guide.explanation}</p>
            </div>
          )}

          {guide.rule_groups && guide.rule_groups.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {guide.rule_groups.map((grp, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-line bg-surface overflow-hidden shadow-card"
                >
                  <div className="bg-surface2 px-4 py-2.5 text-xs font-bold text-ink border-b border-line">
                    {grp.title}
                  </div>
                  <div className="divide-y divide-line">
                    {grp.rows.map((r, ri) => (
                      <div
                        key={ri}
                        className="flex items-center justify-between gap-2 px-4 py-3 text-sm"
                      >
                        <span className="font-semibold text-ink">{r.pattern}</span>
                        {r.tag && (
                          <span className="shrink-0 rounded-chip bg-surface2 border border-line px-2 py-0.5 text-[11px] font-medium text-muted">
                            {r.tag}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {guide.warnings && guide.warnings.length > 0 && (
            <div className="rounded-tile border border-line border-l-4 border-l-star bg-surface2 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-star">
                <AlertTriangle className="w-3.5 h-3.5" />
                Watch out
              </div>
              <ul className="space-y-1.5 text-sm text-ink">
                {guide.warnings.map((w, i) => (
                  <li key={i} className="leading-relaxed">
                    {w}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {guide.examples && guide.examples.length > 0 && (
            <div className="rounded-2xl border border-line bg-surface overflow-hidden shadow-card">
              <div className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-muted border-b border-line">
                Examples
              </div>
              <div className="divide-y divide-line">
                {guide.examples.map((ex, i) => (
                  <div key={i} className="flex items-start justify-between gap-3 px-5 py-3.5">
                    <div className="space-y-0.5">
                      <div className="text-base font-semibold text-ink">
                        {ex.korean}{" "}
                        {ex.equivalent && (
                          <span className="text-sm font-medium text-brand-text">
                            {ex.equivalent}
                          </span>
                        )}
                      </div>
                      {ex.english && <div className="text-xs text-muted">{ex.english}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => playWordAudio({ text: ex.korean, speed: 0.95 })}
                      className="rounded-full p-2 text-muted hover:bg-surface2 hover:text-ink transition shrink-0"
                      aria-label={`Play example ${i + 1}`}
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            {firstExerciseTab ? (
              <Button onClick={() => setTab(firstExerciseTab.id)}>
                Start: {firstExerciseTab.label}
                <ArrowRight className="w-4 h-4" />
              </Button>
            ) : (
              <>
                <Button variant="secondary" onClick={openEditDrillsModal}>
                  <FileJson className="w-4 h-4" />
                  Add Drills Manually
                </Button>
                <Button onClick={() => setShowGen(true)}>
                  <Cpu className="w-4 h-4" />
                  Generate Drills with LLM
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB: CONJUGATION TABLE (쓰세요) */}
      {tab === "step1" && (
        <div className="space-y-5" data-testid="grammar-step1-view">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-medium text-muted">
              Complete each table (<span className="text-ink font-semibold">쓰세요</span>). Press Enter to jump to the next cell.
            </div>
            <button
              type="button"
              onClick={() => setShowHints((v) => !v)}
              className="rounded-action border border-line bg-surface2 px-3 py-1 text-xs font-semibold text-ink hover:border-brand transition"
            >
              {showHints ? "Hide hints" : "Show hints"}
            </button>
          </div>

          {primaryTables.map((t) => renderConjugationTable(t))}

          {extraTables.length > 0 && (
            <>
              <ExtraSectionHeader
                count={extraTables.length}
                hasGenerated={extraTables.some((t) => t.source === "generated") || hasAnyGeneratedDrills}
                clearing={clearingGen}
                onClearGenerated={handleClearGenerated}
              />
              {extraTables.map((t) => renderConjugationTable(t))}
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs font-semibold tabular-nums text-muted" data-testid="conj-score">
              {conjChecked && (
                <span className={conjCorrectCount === flatConjKeys.length ? "text-ok" : "text-ink"}>
                  {conjCorrectCount} / {flatConjKeys.length} correct
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setConjInputs({});
                  setConjResults({});
                  setConjChecked(false);
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </Button>
              <Button onClick={handleCheckConjugations}>Check Answers</Button>
              {isStepDone("step1") && nextAfterCurrent && (
                <Button variant="secondary" onClick={() => setTab(nextAfterCurrent)}>
                  Next Step
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: MATCH & COMBINE (알맞은 것을 연결하고 문장을 쓰세요) */}
      {tab === "step_match" && matchBlock && (
        <div className="space-y-5" data-testid="grammar-match-view">
          <div className="text-xs font-medium text-muted">{matchBlock.title}</div>

          {matchBlock.example_pair && (
            <div
              className="rounded-tile bg-brand-soft border border-line px-4 py-3 text-sm text-ink space-y-1.5"
              data-testid="match-example-box"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-surface border border-line px-1.5 py-0.5 text-[10px] font-bold text-brand-text">
                  보기
                </span>
                <span className="text-muted font-semibold">{matchBlock.example_pair.left}</span>
                <span className="text-brand-text font-bold">
                  {matchBlock.example_pair.prompt ? "→" : "+"}
                </span>
                <span className="text-muted font-semibold">{matchBlock.example_pair.right}</span>
                {!matchBlock.example_pair.prompt && (
                  <>
                    <span className="text-brand-text font-bold">→</span>
                    <span className="font-bold text-ink">{matchBlock.example_pair.combined}</span>
                  </>
                )}
              </div>
              {matchBlock.example_pair.prompt && (
                <div className="pl-11 space-y-0.5">
                  <div>
                    <span className="font-bold text-muted mr-1.5">
                      {matchBlock.example_pair.prompt_speaker || "가"}:
                    </span>
                    <span className="font-semibold text-ink">
                      {matchBlock.example_pair.prompt}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold text-brand-text mr-1.5">
                      {matchBlock.example_pair.response_speaker || "나"}:
                    </span>
                    <span className="font-bold text-ink">{matchBlock.example_pair.combined}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Phase A: Pair Matching */}
          <div className="rounded-2xl border border-line bg-surface p-5 space-y-3 shadow-card">
            <div className="flex items-center justify-between text-xs font-semibold text-muted">
              <span>Step A — Click one phrase on the left, then its match on the right</span>
              <span className="tabular-nums">
                {Object.keys(matchedPairIds).length} / {matchPairs.length} matched
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                {matchPairs.map((p, idx) => {
                  const matched = matchedPairIds[p.id];
                  const selected = selectedLeftId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={matched}
                      onClick={() => setSelectedLeftId(selected ? null : p.id)}
                      data-testid={`match-left-${p.id}`}
                      className={`flex w-full items-center gap-2.5 rounded-tile border px-3.5 py-3 text-left text-sm font-semibold transition ${
                        matched
                          ? "border-ok bg-ok-soft text-ok"
                          : selected
                          ? "border-brand bg-brand-soft text-ink"
                          : "border-line bg-surface2 text-ink hover:border-brand"
                      }`}
                    >
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface border border-line text-[11px] font-bold text-muted tabular-nums">
                        {idx + 1}
                      </span>
                      <span>{p.left}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2">
                {isManyToOne
                  ? uniqueRightOptions.map((rightText) => {
                      const matchingPairs = matchPairs
                        .map((p, idx) => ({ p, num: idx + 1 }))
                        .filter((item) => item.p.right === rightText);
                      const matchedNums = matchingPairs
                        .filter((item) => matchedPairIds[item.p.id])
                        .map((item) => item.num);
                      const allMatchedForOpt =
                        matchingPairs.length > 0 && matchedNums.length === matchingPairs.length;
                      const isWrong = wrongMatchFlash === rightText;
                      return (
                        <button
                          key={rightText}
                          type="button"
                          disabled={allMatchedForOpt}
                          onClick={() => handleSelectRightOption(rightText)}
                          data-testid={`match-right-opt-${rightText}`}
                          className={`flex w-full items-center justify-between gap-2 rounded-tile border px-3.5 py-3 text-left text-sm font-semibold transition ${
                            allMatchedForOpt
                              ? "border-ok bg-ok-soft text-ok"
                              : isWrong
                              ? "border-bad bg-bad-soft text-bad"
                              : matchedNums.length > 0
                              ? "border-brand bg-surface2 text-ink hover:border-brand"
                              : "border-line bg-surface2 text-ink hover:border-brand"
                          }`}
                        >
                          <span>{rightText}</span>
                          {matchedNums.length > 0 && (
                            <span className="inline-flex flex-wrap items-center gap-1">
                              {matchedNums.map((num) => (
                                <span
                                  key={num}
                                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ok text-white text-[11px] font-bold tabular-nums"
                                >
                                  {num}
                                </span>
                              ))}
                            </span>
                          )}
                        </button>
                      );
                    })
                  : shuffledRightPairs.map((p) => {
                      const matched = matchedPairIds[p.id];
                      const isWrong = wrongMatchFlash === p.id;
                      const pairIdx = matchPairs.findIndex((item) => item.id === p.id) + 1;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={matched}
                          onClick={() => handleSelectRightMatch(p.id)}
                          data-testid={`match-right-${p.id}`}
                          className={`flex w-full items-center justify-between gap-2 rounded-tile border px-3.5 py-3 text-left text-sm font-semibold transition ${
                            matched
                              ? "border-ok bg-ok-soft text-ok"
                              : isWrong
                              ? "border-bad bg-bad-soft text-bad"
                              : "border-line bg-surface2 text-ink hover:border-brand"
                          }`}
                        >
                          <span>{p.right}</span>
                          {matched && (
                            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ok text-white text-[11px] font-bold tabular-nums">
                              {pairIdx}
                            </span>
                          )}
                        </button>
                      );
                    })}
              </div>
            </div>
          </div>

          {/* Phase B: Combine ONLY matched pairs (progressive unlock — no spoilers for Step A!) */}
          <div className="space-y-3" data-testid="match-step-b">
            <div className="text-xs font-semibold text-muted">
              Step B — Combine each matched pair into one natural Korean sentence
              {allPairsMatched && (
                <span className="ml-2 text-ok font-semibold">(All pairs matched!)</span>
              )}
            </div>
            {matchPairs.filter((p) => matchedPairIds[p.id]).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line bg-surface2 px-5 py-6 text-center text-xs text-muted">
                Match pairs in Step A above to unlock the sentence-combining drills.
              </div>
            ) : (
              matchPairs
                .filter((p) => matchedPairIds[p.id])
                .map((p) => {
                  const idx = matchPairs.findIndex((item) => item.id === p.id);
                  const checked = matchChecked[p.id];
                  const passed = matchPassed[p.id];
                  const revealed = matchRevealed[p.id];
                  return (
                    <form
                      key={p.id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleCheckMatchCombine(p.id, p.combined, p.accepted);
                      }}
                      className="rounded-2xl border border-line bg-surface p-4 space-y-3 shadow-card"
                      data-testid={`match-combine-card-${p.id}`}
                    >
                      {p.prompt ? (
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-bold text-muted">({idx + 1})</span>
                                <span className="rounded-chip border border-line bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-text">
                                  {p.left} → {p.right}
                                </span>
                              </div>
                              <div className="text-base font-bold text-ink">
                                <span className="text-muted mr-1.5 font-bold">
                                  {p.prompt_speaker || "가"}:
                                </span>
                                {p.prompt}
                              </div>
                              {p.prompt_en && (
                                <div className="text-xs text-muted">{p.prompt_en}</div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => playWordAudio({ text: p.prompt!, speed: 0.95 })}
                              className="rounded-full p-2 text-muted hover:bg-surface2 hover:text-ink transition shrink-0"
                              aria-label={`Play prompt ${idx + 1}`}
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 rounded-tile bg-surface2 px-3.5 py-2.5 text-sm">
                            <span className="font-bold text-brand-text shrink-0">
                              {p.response_speaker || "나"}:
                            </span>
                            <input
                              value={matchInputs[p.id] || ""}
                              onChange={(e) => {
                                setMatchInputs((prev) => ({ ...prev, [p.id]: e.target.value }));
                                if (checked) setMatchChecked((prev) => ({ ...prev, [p.id]: false }));
                              }}
                              placeholder="Type your Korean response..."
                              data-testid={`match-input-${p.id}`}
                              className={`flex-1 min-w-[200px] rounded-input border bg-canvas px-3 py-2 text-sm text-ink focus:outline-none ${
                                checked
                                  ? passed
                                    ? "border-ok"
                                    : "border-bad"
                                  : "border-line focus:border-brand"
                              }`}
                            />
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="text-sm text-ink">
                            <span className="mr-2 text-xs font-bold text-muted">({idx + 1})</span>
                            <span className="font-semibold">{p.left}</span>
                            <span className="mx-2 text-muted">+</span>
                            <span className="font-semibold">{p.right}</span>
                          </div>
                          <input
                            value={matchInputs[p.id] || ""}
                            onChange={(e) => {
                              setMatchInputs((prev) => ({ ...prev, [p.id]: e.target.value }));
                              if (checked) setMatchChecked((prev) => ({ ...prev, [p.id]: false }));
                            }}
                            placeholder="Type combined Korean sentence..."
                            data-testid={`match-input-${p.id}`}
                            className={`w-full rounded-input border bg-canvas px-3 py-2 text-sm text-ink focus:outline-none ${
                              checked
                                ? passed
                                  ? "border-ok"
                                  : "border-bad"
                                : "border-line focus:border-brand"
                            }`}
                          />
                        </>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          {checked && passed && (
                            <span className="inline-flex items-center gap-1 font-semibold text-ok">
                              <CheckCircle2 className="w-4 h-4" />
                              Correct!
                            </span>
                          )}
                          {checked && !passed && (
                            <span className="inline-flex items-center gap-1 font-semibold text-bad">
                              <XCircle className="w-4 h-4" />
                              Expected: {p.combined}
                            </span>
                          )}
                          {!checked && revealed && (
                            <span className="font-medium text-brand-text">Sample: {p.combined}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setMatchRevealed((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                            }
                            className="rounded-action border border-line bg-surface2 px-3 py-1 font-semibold text-muted hover:text-ink"
                          >
                            {revealed ? "Hide" : "Reveal"}
                          </button>
                          <Button type="submit" size="sm">
                            Check
                          </Button>
                        </div>
                      </div>
                    </form>
                  );
                })
            )}
          </div>
        </div>
      )}

      {/* TAB: FILL-IN-THE-BLANK (문장을 완성하세요) */}
      {tab === "step_fill" && (
        <div className="space-y-4" data-testid="grammar-fill-view">
          {fillWordBank.length > 0 && (
            <div className="rounded-tile border border-line bg-surface2 p-3.5 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                Word Bank
              </div>
              <div className="flex flex-wrap gap-2">
                {fillWordBank.map((w, i) => (
                  <span
                    key={i}
                    className="rounded-chip bg-surface border border-line px-3 py-1 text-xs font-semibold text-ink"
                  >
                    {w}
                  </span>
                ))}
              </div>
            </div>
          )}

          {primaryFillBlanks.map((item, idx) => renderFillBlankItem(item, idx))}

          {extraFillBlanks.length > 0 && (
            <>
              <ExtraSectionHeader
                count={extraFillBlanks.length}
                hasGenerated={extraFillBlanks.some((f) => f.source === "generated") || hasAnyGeneratedDrills}
                clearing={clearingGen}
                onClearGenerated={handleClearGenerated}
              />
              {extraFillBlanks.map((item, idx) =>
                renderFillBlankItem(item, primaryFillBlanks.length + idx)
              )}
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs font-semibold tabular-nums text-muted" data-testid="fill-score">
              {fillChecked && (
                <span className={fillCorrectCount === fillBlanks.length ? "text-ok" : "text-ink"}>
                  {fillCorrectCount} / {fillBlanks.length} correct
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setFillInputs({});
                  setFillResults({});
                  setFillChecked(false);
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </Button>
              <Button onClick={handleCheckFillBlanks}>Check Answers</Button>
            </div>
          </div>
        </div>
      )}

      {/* TAB: SENTENCE BUILDER (보기와 같이 문장을 만드세요) */}
      {tab === "step_build" && (
        <div className="space-y-4" data-testid="grammar-build-view">
          {builders[0]?.example_cues && builders[0]?.example_answer && (
            <div className="rounded-tile bg-brand-soft border border-line px-4 py-3 text-sm text-ink">
              <span className="mr-2 rounded bg-surface border border-line px-1.5 py-0.5 text-[10px] font-bold text-brand-text">
                보기
              </span>
              <span className="text-muted">{builders[0].example_cues.join(" / ")}</span>
              <span className="mx-2 text-brand-text font-bold">→</span>
              <span className="font-bold text-ink">{builders[0].example_answer}</span>
            </div>
          )}

          {primaryBuilders.map((b, idx) => renderBuilderItem(b, idx))}

          {extraBuilders.length > 0 && (
            <>
              <ExtraSectionHeader
                count={extraBuilders.length}
                hasGenerated={extraBuilders.some((b) => b.source === "generated") || hasAnyGeneratedDrills}
                clearing={clearingGen}
                onClearGenerated={handleClearGenerated}
              />
              {extraBuilders.map((b, idx) =>
                renderBuilderItem(b, primaryBuilders.length + idx)
              )}
            </>
          )}
        </div>
      )}

      {/* TAB: DIALOGUE COMPLETION */}
      {tab === "step2" && (
        <div className="space-y-4" data-testid="grammar-step2-view">
          {wordBank.length > 0 && (
            <div className="rounded-tile border border-line bg-surface2 p-3.5 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                Word Bank
              </div>
              <div className="flex flex-wrap gap-2">
                {wordBank.map((w, i) => (
                  <span
                    key={i}
                    className="rounded-chip bg-surface border border-line px-3 py-1 text-xs font-semibold text-ink"
                  >
                    {w}
                  </span>
                ))}
              </div>
            </div>
          )}

          {dialogueExample && (
            <div
              className="rounded-tile bg-brand-soft border border-line px-4 py-3 text-sm text-ink space-y-1"
              data-testid="dialogue-example-box"
            >
              <div className="flex items-start gap-2">
                <span className="mt-0.5 rounded bg-surface border border-line px-1.5 py-0.5 text-[10px] font-bold text-brand-text shrink-0">
                  보기
                </span>
                <div className="space-y-0.5">
                  <div>
                    <span className="font-bold text-muted mr-1.5">
                      {dialogueExample.prompt_speaker}:
                    </span>
                    <span className="font-semibold text-ink">{dialogueExample.prompt}</span>
                  </div>
                  <div>
                    <span className="font-bold text-brand-text mr-1.5">
                      {dialogueExample.response_speaker}:
                    </span>
                    <span className="font-bold text-ink">{dialogueExample.response}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {primaryDialogues.map((item, idx) => renderDialogueItem(item, idx))}

          {extraDialogues.length > 0 && (
            <>
              <ExtraSectionHeader
                count={extraDialogues.length}
                hasGenerated={extraDialogues.some((d) => d.source === "generated") || hasAnyGeneratedDrills}
                clearing={clearingGen}
                onClearGenerated={handleClearGenerated}
              />
              {extraDialogues.map((item, idx) =>
                renderDialogueItem(item, primaryDialogues.length + idx)
              )}
            </>
          )}

          {isStepDone("step2") && nextAfterCurrent && (
            <div className="flex justify-end pt-1">
              <Button onClick={() => setTab(nextAfterCurrent)}>
                Next Step
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          )}
        </div>
      )}

      {/* TAB: NUANCE QUIZ */}
      {tab === "step3" && (
        <div className="space-y-4" data-testid="grammar-step3-view">
          <div className="text-xs font-medium text-muted">
            Choose the natural, grammatically correct form (<span className="text-ink font-semibold">알맞은 것을 고르세요</span>).
          </div>

          {primaryChoices.map((q, idx) => renderChoiceItem(q, idx))}

          {extraChoices.length > 0 && (
            <>
              <ExtraSectionHeader
                count={extraChoices.length}
                hasGenerated={extraChoices.some((c) => c.source === "generated") || hasAnyGeneratedDrills}
                clearing={clearingGen}
                onClearGenerated={handleClearGenerated}
              />
              {extraChoices.map((q, idx) =>
                renderChoiceItem(q, primaryChoices.length + idx)
              )}
            </>
          )}

          {isStepDone("step3") && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ok bg-ok-soft px-5 py-4">
              <div className="text-sm font-bold text-ok">
                All {choices.length} nuance checks completed!
              </div>
              <Button variant="secondary" onClick={() => navigate("/grammar")}>
                Back to Grammar Library
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Edit Guide Modal */}
      {showEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Edit grammar guide"
        >
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-xl rounded-2xl border border-line bg-surface p-6 space-y-4 shadow-card-dark max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-lg font-bold text-ink">Edit grammar guide</h2>
              <button
                type="button"
                onClick={() => setShowEdit(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-muted hover:bg-surface2 hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Title*</label>
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Chapter</label>
                <input
                  value={editChapter}
                  onChange={(e) => setEditChapter(e.target.value)}
                  className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Level</label>
                <select
                  value={editLevel}
                  onChange={(e) => setEditLevel(e.target.value)}
                  className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink"
                >
                  <option value="TOPIK 1">TOPIK 1</option>
                  <option value="TOPIK 2">TOPIK 2</option>
                  <option value="TOPIK 3">TOPIK 3</option>
                  <option value="TOPIK 4+">TOPIK 4+</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Linked vocab set</label>
                <select
                  value={editLinkedSetId}
                  onChange={(e) => setEditLinkedSetId(e.target.value)}
                  className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink"
                >
                  <option value="">None</option>
                  {sets.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Summary</label>
              <input
                value={editSummary}
                onChange={(e) => setEditSummary(e.target.value)}
                className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">Explanation</label>
              <textarea
                rows={3}
                value={editExplanation}
                onChange={(e) => setEditExplanation(e.target.value)}
                className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Rules (one per line: pattern | optional tag)
              </label>
              <textarea
                rows={4}
                value={editRulesText}
                onChange={(e) => setEditRulesText(e.target.value)}
                className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-xs font-mono text-ink focus:border-brand focus:outline-none resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Warnings (one per line)
              </label>
              <textarea
                rows={2}
                value={editWarningsText}
                onChange={(e) => setEditWarningsText(e.target.value)}
                className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Examples (Korean | English | optional =equivalent)
              </label>
              <textarea
                rows={3}
                value={editExamplesText}
                onChange={(e) => setEditExamplesText(e.target.value)}
                className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => setShowEdit(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={editSaving}>
                {editSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Changes
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Drills Modal (manual JSON + 1-click templates for all 6 types) */}
      {showEditDrills && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Edit workbook drills"
        >
          <form
            onSubmit={handleSaveDrills}
            className="w-full max-w-2xl rounded-2xl border border-line bg-surface p-6 space-y-4 shadow-card-dark max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-ink">Edit workbook drills</h2>
                <p className="text-xs text-muted mt-0.5">
                  Add or edit any of the 6 workbook exercise types directly. Click a template below to insert a starter item.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditDrills(false)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line text-muted hover:bg-surface2 hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["table", "+ Table"],
                  ["match", "+ Match & Combine"],
                  ["fill", "+ Fill-in-the-Blank"],
                  ["build", "+ Sentence Builder"],
                  ["dialogue", "+ Dialogue"],
                  ["nuance", "+ Nuance Quiz"],
                ] as const
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => appendDrillTemplate(kind)}
                  className="rounded-action border border-line bg-surface2 px-3 py-1 text-xs font-semibold text-ink hover:border-brand transition"
                >
                  {label}
                </button>
              ))}
            </div>

            {drillsError && (
              <div className="flex items-start gap-2 rounded-input border border-bad bg-bad-soft px-3.5 py-2.5 text-xs text-bad">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{drillsError}</span>
              </div>
            )}

            <textarea
              rows={14}
              value={drillsJson}
              onChange={(e) => setDrillsJson(e.target.value)}
              className="w-full rounded-input border border-line bg-canvas px-3.5 py-3 text-xs font-mono text-ink focus:border-brand focus:outline-none resize-none"
            />

            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowEditDrills(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={drillsSaving}>
                {drillsSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Drills
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Optional Generate Drills Modal (Local LLM) */}
      {showGen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Generate workbook drills"
        >
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 space-y-4 shadow-card-dark">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-ink">Generate extra drills</h2>
                <p className="text-xs text-muted mt-1">
                  Workbook and manually added drills always stay at the top and are never overwritten.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGen(false)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line text-muted hover:bg-surface2 hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {genError && (
              <div className="flex items-start gap-2 rounded-input border border-bad bg-bad-soft px-3.5 py-2.5 text-xs text-bad">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{genError}</span>
              </div>
            )}

            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Vocabulary set (optional)
                </label>
                <select
                  value={genSetId}
                  onChange={(e) => setGenSetId(e.target.value)}
                  className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                >
                  <option value="">Common TOPIK vocabulary</option>
                  {sets.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.title} ({s.card_count} terms)
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-ink">Generated drills</div>
                <div className="flex gap-2">
                  <FilterChip active={genMode === "replace"} onClick={() => setGenMode("replace")}>
                    Replace generated
                  </FilterChip>
                  <FilterChip active={genMode === "append"} onClick={() => setGenMode("append")}>
                    Append generated
                  </FilterChip>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setShowGen(false)} disabled={generating}>
                Cancel
              </Button>
              <Button onClick={handleGenerateExercises} disabled={generating}>
                {generating && <Loader2 className="w-4 h-4 animate-spin" />}
                {generating ? "Generating..." : "Generate"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
