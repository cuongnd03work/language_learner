import { useState, useRef } from "react";
import { Upload, X, FileArchive, FileText, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { api } from "../api";
import type { ApkgPreview } from "../types";

interface ImportModalProps {
  onClose: () => void;
  onImported: (setId: number) => void;
}

export default function ImportModal({ onClose, onImported }: ImportModalProps) {
  const [tab, setTab] = useState<"apkg" | "text">("apkg");

  // APKG state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<ApkgPreview | null>(null);
  const [apkgTitle, setApkgTitle] = useState("");
  const [apkgDesc, setApkgDesc] = useState("");
  const [koreanIdx, setKoreanIdx] = useState(0);
  const [englishIdx, setEnglishIdx] = useState(1);
  const [romanIdx, setRomanIdx] = useState<string>("");
  const [exampleIdx, setExampleIdx] = useState<string>("");
  const [noteIdx, setNoteIdx] = useState<string>("");
  const [importAudio, setImportAudio] = useState(true);

  // Text / CSV state
  const [textTitle, setTextTitle] = useState("");
  const [textDesc, setTextDesc] = useState("");
  const [rawText, setRawText] = useState("");
  const [delimiter, setDelimiter] = useState("tab");
  const [customDelimiter, setCustomDelimiter] = useState("");
  const [swapColumns, setSwapColumns] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleApkgUpload(file: File) {
    setError(null);
    setLoading(true);
    try {
      const data = await api.previewApkg(file);
      setPreview(data);
      setApkgTitle(data.deck_name);
      setKoreanIdx(data.suggested_mapping.korean_field_idx);
      setEnglishIdx(data.suggested_mapping.english_field_idx);
      setRomanIdx(
        data.suggested_mapping.romanization_field_idx !== null
          ? String(data.suggested_mapping.romanization_field_idx)
          : ""
      );
      setExampleIdx(
        data.suggested_mapping.example_field_idx !== null
          ? String(data.suggested_mapping.example_field_idx)
          : ""
      );
      setNoteIdx(
        data.suggested_mapping.note_field_idx !== null
          ? String(data.suggested_mapping.note_field_idx)
          : ""
      );
      setImportAudio(data.has_audio_media);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to inspect .apkg file");
    } finally {
      setLoading(false);
    }
  }

  async function handleApkgCommit() {
    if (!preview) return;
    setError(null);
    setLoading(true);
    try {
      const res = await api.commitApkg({
        token: preview.token,
        title: apkgTitle.trim() || preview.deck_name,
        description: apkgDesc.trim(),
        korean_field_idx: koreanIdx,
        english_field_idx: englishIdx,
        romanization_field_idx: romanIdx === "" ? null : Number(romanIdx),
        example_field_idx: exampleIdx === "" ? null : Number(exampleIdx),
        note_field_idx: noteIdx === "" ? null : Number(noteIdx),
        import_audio: importAudio,
      });
      onImported(res.set_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleTextImport() {
    if (!textTitle.trim() || !rawText.trim()) {
      setError("Please enter both a set title and your word pairs.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.importText({
        title: textTitle.trim(),
        description: textDesc.trim(),
        raw_text: rawText,
        term_delimiter: delimiter,
        custom_delimiter: customDelimiter,
        swap_columns: swapColumns,
      });
      onImported(res.set_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Import study set"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-line">
          <div>
            <h2 className="text-xl font-semibold text-white">Import study set</h2>
            <p className="text-sm text-zinc-400 mt-1">
              Bring decks directly from Anki (.apkg) or paste Quizlet / CSV word lists.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-zinc-400 hover:bg-surface2 hover:text-white transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 px-6 pt-4">
          <button
            onClick={() => {
              setTab("apkg");
              setError(null);
            }}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
              tab === "apkg"
                ? "bg-mint/15 text-mint border border-mint/40"
                : "text-zinc-400 hover:text-white hover:bg-surface2 border border-transparent"
            }`}
          >
            <FileArchive className="w-4 h-4" />
            Anki (.apkg)
          </button>
          <button
            onClick={() => {
              setTab("text");
              setError(null);
            }}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
              tab === "text"
                ? "bg-mint/15 text-mint border border-mint/40"
                : "text-zinc-400 hover:text-white hover:bg-surface2 border border-transparent"
            }`}
          >
            <FileText className="w-4 h-4" />
            Paste / CSV
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 overflow-y-auto flex-1 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {tab === "apkg" && !preview && (
            <div
              className="rounded-xl border-2 border-dashed border-line bg-surface2/40 p-10 text-center hover:border-mint/50 transition cursor-pointer"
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
                <div className="flex flex-col items-center gap-3 text-zinc-300">
                  <Loader2 className="w-8 h-8 animate-spin text-mint" />
                  <p className="text-sm">Inspecting Anki package...</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-mint/10 text-mint flex items-center justify-center">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="font-medium text-white">Drop an Anki .apkg file here</p>
                    <p className="text-sm text-zinc-400 mt-1">
                      Supports legacy (.anki2/.anki21) and modern Anki 23+ (.anki21b zstd + protobuf media)
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "apkg" && preview && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-mint/30 bg-mint/5 px-4 py-3">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-mint shrink-0" />
                  <div className="text-sm">
                    <div className="font-medium text-white">
                      {preview.deck_name} · {preview.note_count} notes detected
                    </div>
                    <div className="text-zinc-400">
                      {preview.fields.length} columns:{" "}
                      {preview.fields.join(", ")}
                      {preview.has_audio_media
                        ? ` · ${preview.notes_with_audio} cards include embedded audio`
                        : ""}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setPreview(null)}
                  className="text-xs text-zinc-400 hover:text-white underline"
                >
                  Change file
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Study set title*
                  </label>
                  <input
                    value={apkgTitle}
                    onChange={(e) => setApkgTitle(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Description
                  </label>
                  <input
                    value={apkgDesc}
                    onChange={(e) => setApkgDesc(e.target.value)}
                    placeholder="Optional note about this deck"
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-mint mb-1">
                    Korean field*
                  </label>
                  <select
                    value={koreanIdx}
                    onChange={(e) => setKoreanIdx(Number(e.target.value))}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
                  >
                    {preview.fields.map((f, i) => (
                      <option key={i} value={i}>
                        {i + 1}. {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-mint mb-1">
                    English field*
                  </label>
                  <select
                    value={englishIdx}
                    onChange={(e) => setEnglishIdx(Number(e.target.value))}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
                  >
                    {preview.fields.map((f, i) => (
                      <option key={i} value={i}>
                        {i + 1}. {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Romanization
                  </label>
                  <select
                    value={romanIdx}
                    onChange={(e) => setRomanIdx(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
                  >
                    <option value="">None</option>
                    {preview.fields.map((f, i) => (
                      <option key={i} value={i}>
                        {i + 1}. {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Example sentence
                  </label>
                  <select
                    value={exampleIdx}
                    onChange={(e) => setExampleIdx(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
                  >
                    <option value="">None</option>
                    {preview.fields.map((f, i) => (
                      <option key={i} value={i}>
                        {i + 1}. {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Note
                  </label>
                  <select
                    value={noteIdx}
                    onChange={(e) => setNoteIdx(e.target.value)}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
                  >
                    <option value="">None</option>
                    {preview.fields.map((f, i) => (
                      <option key={i} value={i}>
                        {i + 1}. {f}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {preview.has_audio_media && (
                <label className="flex items-center justify-between rounded-xl border border-line bg-surface2/50 px-4 py-3 cursor-pointer">
                  <div>
                    <div className="text-sm font-medium text-white">
                      Keep embedded Anki audio ({preview.notes_with_audio} cards)
                    </div>
                    <div className="text-xs text-zinc-400">
                      Turn off to synthesize uniform local voices with your active TTS provider instead.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={importAudio}
                    onChange={(e) => setImportAudio(e.target.checked)}
                    className="w-4 h-4 accent-mint"
                  />
                </label>
              )}

              <div>
                <div className="text-xs font-medium text-zinc-400 mb-2">
                  Preview (first {preview.sample_rows.length} rows)
                </div>
                <div className="overflow-x-auto rounded-lg border border-line">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-surface2 text-zinc-300">
                      <tr>
                        <th className="px-3 py-2 font-medium">Korean</th>
                        <th className="px-3 py-2 font-medium">English</th>
                        {romanIdx !== "" && <th className="px-3 py-2 font-medium">Romanization</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {preview.sample_rows.map((row, idx) => (
                        <tr key={idx} className="bg-canvas/50">
                          <td className="px-3 py-2 text-white">{row[koreanIdx] || "—"}</td>
                          <td className="px-3 py-2 text-zinc-300">{row[englishIdx] || "—"}</td>
                          {romanIdx !== "" && (
                            <td className="px-3 py-2 text-zinc-400">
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

          {tab === "text" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Study set title*
                  </label>
                  <input
                    value={textTitle}
                    onChange={(e) => setTextTitle(e.target.value)}
                    placeholder="e.g., Korean Restaurant Vocab"
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Description
                  </label>
                  <input
                    value={textDesc}
                    onChange={(e) => setTextDesc(e.target.value)}
                    placeholder="Optional description"
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-white focus:border-mint focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs text-zinc-400">Delimiter:</label>
                {[
                  { id: "tab", label: "Tab (Quizlet)" },
                  { id: "comma", label: "Comma (CSV)" },
                  { id: "dash", label: "Dash ( - )" },
                  { id: "custom", label: "Custom" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDelimiter(opt.id)}
                    className={`rounded-md px-2.5 py-1 text-xs border transition ${
                      delimiter === opt.id
                        ? "border-mint/50 bg-mint/15 text-mint"
                        : "border-line text-zinc-400 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                {delimiter === "custom" && (
                  <input
                    value={customDelimiter}
                    onChange={(e) => setCustomDelimiter(e.target.value)}
                    placeholder=":"
                    className="w-16 rounded-md border border-line bg-canvas px-2 py-1 text-xs text-white"
                  />
                )}
                <label className="ml-auto flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={swapColumns}
                    onChange={(e) => setSwapColumns(e.target.checked)}
                    className="accent-mint"
                  />
                  Swap columns
                </label>
              </div>

              <textarea
                rows={7}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={"사과\tApple\n바나나\tBanana\n우유\tMilk"}
                className="w-full rounded-xl border border-line bg-canvas p-3 text-sm text-white font-mono focus:border-mint focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-line bg-surface">
          <button
            onClick={onClose}
            className="rounded-full px-5 py-2 text-sm font-medium text-zinc-300 border border-line hover:bg-surface2 transition"
          >
            Cancel
          </button>
          {tab === "apkg" ? (
            <button
              onClick={handleApkgCommit}
              disabled={!preview || loading}
              className="flex items-center gap-2 rounded-full bg-mint px-6 py-2 text-sm font-semibold text-zinc-950 hover:bg-mint-bright disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Import {preview ? `${preview.note_count} cards` : ""}
            </button>
          ) : (
            <button
              onClick={handleTextImport}
              disabled={loading || !rawText.trim() || !textTitle.trim()}
              className="flex items-center gap-2 rounded-full bg-mint px-6 py-2 text-sm font-semibold text-zinc-950 hover:bg-mint-bright disabled:opacity-40 disabled:cursor-not-allowed transition"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Import Set
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
