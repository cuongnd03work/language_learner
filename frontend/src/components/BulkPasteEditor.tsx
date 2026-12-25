import { useMemo } from "react";
import { ArrowLeftRight, Sparkles } from "lucide-react";
import {
  parseBulkText,
  type CardDelimiter,
  type ParsedCard,
  type TermDelimiter,
} from "../utils/bulkParser";

interface BulkPasteEditorProps {
  rawText: string;
  onRawTextChange: (val: string) => void;
  termDelimiter: TermDelimiter;
  onTermDelimiterChange: (val: TermDelimiter) => void;
  customTermDelimiter: string;
  onCustomTermDelimiterChange: (val: string) => void;
  cardDelimiter: CardDelimiter;
  onCardDelimiterChange: (val: CardDelimiter) => void;
  customCardDelimiter: string;
  onCustomCardDelimiterChange: (val: string) => void;
  swapColumns: boolean;
  onSwapColumnsChange: (val: boolean) => void;
  stripNumbering: boolean;
  onStripNumberingChange: (val: boolean) => void;
  onParsedChange?: (cards: ParsedCard[]) => void;
}

const TERM_OPTS: Array<{ id: TermDelimiter; label: string }> = [
  { id: "auto", label: "Auto" },
  { id: "tab", label: "Tab" },
  { id: "comma", label: "Comma" },
  { id: "dash", label: "Dash" },
  { id: "colon", label: "Colon" },
  { id: "custom", label: "Custom" },
];

const CARD_OPTS: Array<{ id: CardDelimiter; label: string }> = [
  { id: "newline", label: "New line" },
  { id: "semicolon", label: "Semicolon" },
  { id: "blankline", label: "Blank line" },
  { id: "custom", label: "Custom" },
];

export default function BulkPasteEditor({
  rawText,
  onRawTextChange,
  termDelimiter,
  onTermDelimiterChange,
  customTermDelimiter,
  onCustomTermDelimiterChange,
  cardDelimiter,
  onCardDelimiterChange,
  customCardDelimiter,
  onCustomCardDelimiterChange,
  swapColumns,
  onSwapColumnsChange,
  stripNumbering,
  onStripNumberingChange,
}: BulkPasteEditorProps) {
  const parsed = useMemo(
    () =>
      parseBulkText(rawText, {
        termDelimiter,
        customTermDelimiter,
        cardDelimiter,
        customCardDelimiter,
        swapColumns,
        stripNumbering,
      }),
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

  return (
    <div className="space-y-4">
      <textarea
        rows={6}
        value={rawText}
        onChange={(e) => onRawTextChange(e.target.value)}
        placeholder={
          "Paste directly from Quizlet, Excel, Notion, or Docs:\n\n1. 비가 오다 - To rain\n2. 눈이 오다 - To snow\n우산\tUmbrella\n감기: Cold / flu"
        }
        className="w-full rounded-xl border border-line bg-canvas p-3.5 text-sm text-ink placeholder:text-muted/70 font-mono focus:border-brand focus:outline-none"
        data-testid="bulk-paste-input"
      />

      {/* Delimiter controls (Quizlet-style two-column selector) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-line bg-surface2 p-3.5">
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Between term and definition
          </div>
          <div className="flex flex-wrap gap-1.5">
            {TERM_OPTS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onTermDelimiterChange(opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium border transition ${
                  termDelimiter === opt.id
                    ? "bg-brand text-white border-brand"
                    : "bg-surface text-muted border-line hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
            {termDelimiter === "custom" && (
              <input
                value={customTermDelimiter}
                onChange={(e) => onCustomTermDelimiterChange(e.target.value)}
                placeholder="|"
                className="w-12 rounded-md border border-line bg-canvas px-2 py-0.5 text-xs text-ink"
              />
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Between cards
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CARD_OPTS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onCardDelimiterChange(opt.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium border transition ${
                  cardDelimiter === opt.id
                    ? "bg-brand text-white border-brand"
                    : "bg-surface text-muted border-line hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
            {cardDelimiter === "custom" && (
              <input
                value={customCardDelimiter}
                onChange={(e) => onCustomCardDelimiterChange(e.target.value)}
                placeholder="//"
                className="w-12 rounded-md border border-line bg-canvas px-2 py-0.5 text-xs text-ink"
              />
            )}
          </div>
        </div>
      </div>

      {/* Helper toggles */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
          <label className="inline-flex items-center gap-2 cursor-pointer hover:text-ink">
            <input
              type="checkbox"
              checked={stripNumbering}
              onChange={(e) => onStripNumberingChange(e.target.checked)}
              className="accent-brand rounded"
            />
            <span>Auto-strip numbering (1. / -)</span>
          </label>
          <button
            type="button"
            onClick={() => onSwapColumnsChange(!swapColumns)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              swapColumns
                ? "border-brand bg-brand-soft text-brand"
                : "border-line bg-surface text-muted hover:text-ink"
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Swap KR ↔ EN
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink" data-testid="bulk-preview-count">
          <Sparkles className="w-3.5 h-3.5 text-brand" />
          Preview · {parsed.length} card{parsed.length === 1 ? "" : "s"}
        </div>
      </div>

      {/* Live Preview Table */}
      {parsed.length > 0 ? (
        <div className="max-h-52 overflow-y-auto rounded-xl border border-line bg-canvas">
          <table className="w-full text-xs text-left">
            <thead className="sticky top-0 bg-surface2 text-muted border-b border-line">
              <tr>
                <th className="px-3 py-2 font-semibold w-10">#</th>
                <th className="px-3 py-2 font-semibold">Korean</th>
                <th className="px-3 py-2 font-semibold">English</th>
                {parsed.some((c) => c.romanization) && (
                  <th className="px-3 py-2 font-semibold">Romanization</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {parsed.map((card, i) => (
                <tr key={i} className="hover:bg-surface2/50">
                  <td className="px-3 py-2 text-muted font-mono">{i + 1}</td>
                  <td className="px-3 py-2 font-semibold text-ink">{card.korean}</td>
                  <td className="px-3 py-2 text-ink/90">{card.english}</td>
                  {parsed.some((c) => c.romanization) && (
                    <td className="px-3 py-2 text-muted">{card.romanization || "—"}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-xs text-muted">
          Start pasting word pairs above to see your cards split in real time.
        </div>
      )}
    </div>
  );
}
