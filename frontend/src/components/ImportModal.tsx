import { useEffect, useMemo, useRef, useState } from "react";
import { Upload, X, FileArchive, FileText, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { api } from "../api";
import type { ApkgDeckPreview, ApkgPreview, Folder } from "../types";
import {
  parseBulkText,
  type CardDelimiter,
  type TermDelimiter,
} from "../utils/bulkParser";
import { Button, FilterChip } from "./ui";
import BulkPasteEditor from "./BulkPasteEditor";

interface ImportResultTarget {
  setId: number;
  folderId?: number | null;
  createdSetCount: number;
}

interface ImportModalProps {
  onClose: () => void;
  onImported: (target: ImportResultTarget) => void;
}

export default function ImportModal({ onClose, onImported }: ImportModalProps) {
  const [tab, setTab] = useState<"apkg" | "text">("text");

  // APKG state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<ApkgPreview | null>(null);
  const [selectedDeckId, setSelectedDeckId] = useState<string>("");
  const [apkgTitle, setApkgTitle] = useState("");
  const [apkgDesc, setApkgDesc] = useState("");
  const [koreanIdx, setKoreanIdx] = useState(0);
  const [englishIdx, setEnglishIdx] = useState(1);
  const [romanIdx, setRomanIdx] = useState<string>("");
  const [exampleIdx, setExampleIdx] = useState<string>("");
  const [noteIdx, setNoteIdx] = useState<string>("");
  const [importAudio, setImportAudio] = useState(true);
  const [importSplit, setImportSplit] = useState<string>("all");
  const [existingFolders, setExistingFolders] = useState<Folder[]>([]);
  const [folderChoice, setFolderChoice] = useState<string>("none"); // "none" | "auto" | "<folder_id>"

  useEffect(() => {
    api.listFolders().then(setExistingFolders).catch(() => {});
  }, []);

  const activeDeck: ApkgDeckPreview | null = useMemo(() => {
    if (!preview) return null;
    if (preview.decks && preview.decks.length > 0) {
      return preview.decks.find((d) => d.deck_id === selectedDeckId) || preview.decks[0];
    }
    return {
      deck_id: "default",
      deck_name: preview.deck_name,
      note_count: preview.note_count,
      fields: preview.fields,
      suggested_mapping: preview.suggested_mapping,
      sample_rows: preview.sample_rows,
      has_audio_media: preview.has_audio_media,
      notes_with_audio: preview.notes_with_audio,
    };
  }, [preview, selectedDeckId]);

  function applyDeckDefaults(deck: ApkgDeckPreview) {
    setSelectedDeckId(deck.deck_id);
    setApkgTitle(deck.deck_name);
    setKoreanIdx(deck.suggested_mapping.korean_field_idx);
    setEnglishIdx(deck.suggested_mapping.english_field_idx);
    setRomanIdx(
      deck.suggested_mapping.romanization_field_idx !== null
        ? String(deck.suggested_mapping.romanization_field_idx)
        : ""
    );
    setExampleIdx(
      deck.suggested_mapping.example_field_idx !== null
        ? String(deck.suggested_mapping.example_field_idx)
        : ""
    );
    setNoteIdx(
      deck.suggested_mapping.note_field_idx !== null
        ? String(deck.suggested_mapping.note_field_idx)
        : ""
    );
    setImportAudio(deck.has_audio_media);
    setImportSplit("all");
    setFolderChoice("none");
  }

  // Text / Paste state
  const [textTitle, setTextTitle] = useState("");
  const [textDesc, setTextDesc] = useState("");
  const [rawText, setRawText] = useState("");
  const [termDelimiter, setTermDelimiter] = useState<TermDelimiter>("tab");
  const [customTermDelimiter, setCustomTermDelimiter] = useState("-");
  const [cardDelimiter, setCardDelimiter] = useState<CardDelimiter>("newline");
  const [customCardDelimiter, setCustomCardDelimiter] = useState("\\n\\n");
  const [swapColumns, setSwapColumns] = useState(false);
  const [stripNumbering, setStripNumbering] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedCount = useMemo(
    () =>
      parseBulkText(rawText, {
        termDelimiter,
        customTermDelimiter,
        cardDelimiter,
        customCardDelimiter,
        swapColumns,
        stripNumbering,
      }).length,
    [
      rawText,
      termDelimiter,
      customTermDelimiter,
      cardDelimiter,
      customCardDelimiter,
      swapColumns,
      stripNumbering,
    ]
  );

  async function handleApkgUpload(file: File) {
    setError(null);
    setLoading(true);
    try {
      const data = await api.previewApkg(file);
      setPreview(data);
      const firstDeck = data.decks?.[0] || {
        deck_id: "default",
        deck_name: data.deck_name,
        note_count: data.note_count,
        fields: data.fields,
        suggested_mapping: data.suggested_mapping,
        sample_rows: data.sample_rows,
        has_audio_media: data.has_audio_media,
        notes_with_audio: data.notes_with_audio,
      };
      applyDeckDefaults(firstDeck);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to inspect .apkg file");
    } finally {
      setLoading(false);
    }
  }

  async function handleApkgCommit() {
    if (!preview || !activeDeck) return;
    setError(null);
    setLoading(true);
    try {
      const chunk_size =
        importSplit === "split_50" ? 50 : importSplit === "split_100" ? 100 : null;
      const max_cards = importSplit === "first_100" ? 100 : null;
      const baseTitle = apkgTitle.trim() || activeDeck.deck_name;
      const create_folder_name = folderChoice === "auto" ? baseTitle : null;
      const folder_id =
        folderChoice !== "none" && folderChoice !== "auto" ? Number(folderChoice) : null;
      const res = await api.commitApkg({
        token: preview.token,
        title: baseTitle,
        description: apkgDesc.trim(),
        korean_field_idx: koreanIdx,
        english_field_idx: englishIdx,
        romanization_field_idx: romanIdx === "" ? null : Number(romanIdx),
        example_field_idx: exampleIdx === "" ? null : Number(exampleIdx),
        note_field_idx: noteIdx === "" ? null : Number(noteIdx),
        import_audio: importAudio,
        deck_id: activeDeck.deck_id,
        chunk_size,
        max_cards,
        folder_id,
        create_folder_name,
      });
      onImported({
        setId: res.set_id,
        folderId: res.folder_id,
        createdSetCount: (res.created_set_ids || [res.set_id]).length,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleTextImport() {
    if (!textTitle.trim() || parsedCount === 0) {
      setError("Enter a study set title and paste at least one valid term/definition pair.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.importText({
        title: textTitle.trim(),
        description: textDesc.trim(),
        raw_text: rawText,
        term_delimiter: termDelimiter,
        custom_delimiter: customTermDelimiter,
        card_delimiter: cardDelimiter,
        custom_card_delimiter: customCardDelimiter,
        swap_columns: swapColumns,
        strip_numbering: stripNumbering,
      });
      onImported({ setId: res.set_id, createdSetCount: 1 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Import study set"
    >
      <div className="w-full max-w-3xl rounded-2xl border border-line bg-surface shadow-card-dark overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-line">
          <div>
            <h2 className="text-xl font-bold text-ink">Import study set</h2>
            <p className="text-sm text-muted mt-0.5">
              Paste from Quizlet/Excel/Notion with live preview, or upload an Anki .apkg deck.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-muted hover:bg-surface2 hover:text-ink transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs (FilterChip pills) */}
        <div className="flex gap-2 px-6 pt-4">
          <FilterChip
            active={tab === "text"}
            onClick={() => {
              setTab("text");
              setError(null);
            }}
          >
            <FileText className="w-3.5 h-3.5" />
            Paste / CSV
          </FilterChip>
          <FilterChip
            active={tab === "apkg"}
            onClick={() => {
              setTab("apkg");
              setError(null);
            }}
          >
            <FileArchive className="w-3.5 h-3.5" />
            Anki (.apkg)
          </FilterChip>
        </div>

        {/* Body */}
        <div className="px-6 py-5 overflow-y-auto flex-1 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-bad/40 bg-bad-soft px-4 py-3 text-sm text-bad">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {tab === "text" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">
                    Study set title*
                  </label>
                  <input
                    value={textTitle}
                    onChange={(e) => setTextTitle(e.target.value)}
                    placeholder="e.g., Korean Weather & Seasons"
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">
                    Description
                  </label>
                  <input
                    value={textDesc}
                    onChange={(e) => setTextDesc(e.target.value)}
                    placeholder="Optional description"
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <BulkPasteEditor
                rawText={rawText}
                onRawTextChange={setRawText}
                termDelimiter={termDelimiter}
                onTermDelimiterChange={setTermDelimiter}
                customTermDelimiter={customTermDelimiter}
                onCustomTermDelimiterChange={setCustomTermDelimiter}
                cardDelimiter={cardDelimiter}
                onCardDelimiterChange={setCardDelimiter}
                customCardDelimiter={customCardDelimiter}
                onCustomCardDelimiterChange={setCustomCardDelimiter}
                swapColumns={swapColumns}
                onSwapColumnsChange={setSwapColumns}
                stripNumbering={stripNumbering}
                onStripNumberingChange={setStripNumbering}
                showInlineStatus
              />
            </div>
          )}

          {tab === "apkg" && !preview && (
            <div
              className="rounded-xl border-2 border-dashed border-line bg-surface2/60 p-10 text-center hover:border-brand/60 transition cursor-pointer"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files[0];
                if (file) handleApkgUpload(file);
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".apkg"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleApkgUpload(file);
                }}
              />
              {loading ? (
                <div className="flex flex-col items-center gap-3 text-ink">
                  <Loader2 className="w-8 h-8 animate-spin text-brand" />
                  <p className="text-sm">Inspecting Anki package...</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-brand-soft text-brand flex items-center justify-center">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="font-semibold text-ink">Drop an Anki .apkg file here</p>
                    <p className="text-sm text-muted mt-1">
                      Supports legacy (.anki2/.anki21) and modern Anki 23+ (.anki21b zstd + protobuf media)
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "apkg" && preview && activeDeck && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-ok/30 bg-ok-soft px-4 py-3">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-ok shrink-0" />
                  <div className="text-sm">
                    <div className="font-semibold text-ink">
                      {activeDeck.deck_name} · {activeDeck.note_count} notes detected
                      {preview.decks.length > 1 ? ` (${preview.decks.length} decks in file)` : ""}
                    </div>
                    <div className="text-muted text-xs mt-0.5">
                      {activeDeck.fields.length} columns: {activeDeck.fields.join(", ")}
                      {activeDeck.has_audio_media
                        ? ` · ${activeDeck.notes_with_audio} cards include audio`
                        : ""}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setPreview(null)}
                  className="text-xs text-muted hover:text-ink underline shrink-0 ml-2"
                >
                  Change file
                </button>
              </div>

              {preview.decks.length > 1 && (
                <div>
                  <label className="block text-xs font-semibold text-brand mb-1">
                    Choose deck to import ({preview.decks.length} decks found)*
                  </label>
                  <select
                    value={activeDeck.deck_id}
                    onChange={(e) => {
                      const next = preview.decks.find((d) => d.deck_id === e.target.value);
                      if (next) applyDeckDefaults(next);
                    }}
                    className="w-full rounded-lg border-2 border-brand/50 bg-canvas px-3 py-2 text-sm font-medium text-ink focus:border-brand focus:outline-none"
                    data-testid="apkg-deck-select"
                  >
                    {preview.decks.map((d) => (
                      <option key={d.deck_id} value={d.deck_id}>
                        {d.deck_name} — {d.note_count} notes ({d.fields.length} fields)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">
                    Study set title*
                  </label>
                  <input
                    value={apkgTitle}
                    onChange={(e) => setApkgTitle(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                {activeDeck.note_count > 100 ? (
                  <div>
                    <label className="block text-xs font-semibold text-muted mb-1">
                      Import size / split
                    </label>
                    <select
                      value={importSplit}
                      onChange={(e) => {
                        const val = e.target.value;
                        setImportSplit(val);
                        if ((val === "split_50" || val === "split_100") && folderChoice === "none") {
                          setFolderChoice("auto");
                        }
                      }}
                      className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                    >
                      <option value="all">Import all {activeDeck.note_count} cards</option>
                      <option value="split_50">Split into sets of 50 cards</option>
                      <option value="split_100">Split into sets of 100 cards</option>
                      <option value="first_100">First 100 cards only</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-muted mb-1">
                      Description
                    </label>
                    <input
                      value={apkgDesc}
                      onChange={(e) => setApkgDesc(e.target.value)}
                      placeholder="Optional note"
                      className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-brand mb-1">
                    Korean field*
                  </label>
                  <select
                    value={koreanIdx}
                    onChange={(e) => setKoreanIdx(Number(e.target.value))}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  >
                    {activeDeck.fields.map((f, i) => (
                      <option key={i} value={i}>
                        {i + 1}. {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand mb-1">
                    English field*
                  </label>
                  <select
                    value={englishIdx}
                    onChange={(e) => setEnglishIdx(Number(e.target.value))}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  >
                    {activeDeck.fields.map((f, i) => (
                      <option key={i} value={i}>
                        {i + 1}. {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">
                    Romanization
                  </label>
                  <select
                    value={romanIdx}
                    onChange={(e) => setRomanIdx(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  >
                    <option value="">None</option>
                    {activeDeck.fields.map((f, i) => (
                      <option key={i} value={i}>
                        {i + 1}. {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">
                    Example sentence
                  </label>
                  <select
                    value={exampleIdx}
                    onChange={(e) => setExampleIdx(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  >
                    <option value="">None</option>
                    {activeDeck.fields.map((f, i) => (
                      <option key={i} value={i}>
                        {i + 1}. {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">
                    Note
                  </label>
                  <select
                    value={noteIdx}
                    onChange={(e) => setNoteIdx(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  >
                    <option value="">None</option>
                    {activeDeck.fields.map((f, i) => (
                      <option key={i} value={i}>
                        {i + 1}. {f}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted mb-1">
                  Save into folder
                </label>
                <select
                  value={folderChoice}
                  onChange={(e) => setFolderChoice(e.target.value)}
                  className="w-full rounded-input border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  data-testid="apkg-folder-select"
                >
                  <option value="none">No folder (keep at Library root)</option>
                  <option value="auto">
                    Auto-create folder "{apkgTitle.trim() || activeDeck.deck_name}"
                  </option>
                  {existingFolders.map((f) => (
                    <option key={f.id} value={String(f.id)}>
                      Existing folder: {f.name} ({f.set_count} sets)
                    </option>
                  ))}
                </select>
              </div>

              {activeDeck.has_audio_media && (
                <label className="flex items-center justify-between rounded-xl border border-line bg-surface2 px-4 py-3 cursor-pointer">
                  <div>
                    <div className="text-sm font-semibold text-ink">
                      Keep embedded Anki audio ({activeDeck.notes_with_audio} cards)
                    </div>
                    <div className="text-xs text-muted">
                      Turn off to synthesize uniform local voices with your active TTS provider instead.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={importAudio}
                    onChange={(e) => setImportAudio(e.target.checked)}
                    className="w-4 h-4 accent-brand"
                  />
                </label>
              )}

              <div>
                <div className="text-xs font-semibold text-muted mb-2">
                  Preview (first {activeDeck.sample_rows.length} rows of {activeDeck.deck_name})
                </div>
                <div className="overflow-x-auto rounded-xl border border-line bg-canvas">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-surface2 text-muted">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Korean</th>
                        <th className="px-3 py-2 font-semibold">English</th>
                        {exampleIdx !== "" && <th className="px-3 py-2 font-semibold">Example</th>}
                        {romanIdx !== "" && <th className="px-3 py-2 font-semibold">Romanization</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {activeDeck.sample_rows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 text-ink font-semibold">{row[koreanIdx] || "—"}</td>
                          <td className="px-3 py-2 text-ink/90">{row[englishIdx] || "—"}</td>
                          {exampleIdx !== "" && (
                            <td className="px-3 py-2 text-muted">{row[Number(exampleIdx)] || "—"}</td>
                          )}
                          {romanIdx !== "" && (
                            <td className="px-3 py-2 text-muted">
                              {row[Number(romanIdx)] || "—"}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-line bg-surface">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {tab === "apkg" ? (
            <Button onClick={handleApkgCommit} disabled={!preview || loading}>
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Import {activeDeck ? `${importSplit === "first_100" ? Math.min(100, activeDeck.note_count) : activeDeck.note_count} cards` : ""}
            </Button>
          ) : (
            <Button
              onClick={handleTextImport}
              disabled={loading || parsedCount === 0 || !textTitle.trim()}
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Import {parsedCount > 0 ? `${parsedCount} cards` : "Set"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
