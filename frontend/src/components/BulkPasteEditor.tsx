import { useMemo, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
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
  showInlineStatus?: boolean;
  previewOpen?: boolean;
  onPreviewOpenChange?: (open: boolean) => void;
  onParsedChange?: (cards: ParsedCard[]) => void;
}

function RadioDot({ active }: { active: boolean }) {
  return (
    <span
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
        active ? "border-brand" : "border-line group-hover:border-muted"
      }`}
    >
      {active && <span className="h-2.5 w-2.5 rounded-full bg-brand" />}
    </span>
  );
}

function buildPlaceholder(
  termDelimiter: TermDelimiter,
  customTermDelimiter: string,
  cardDelimiter: CardDelimiter,
  customCardDelimiter: string
): string {
  const sepLabel =
    termDelimiter === "comma"
      ? ", "
      : termDelimiter === "custom"
      ? customTermDelimiter === "-"
        ? " - "
        : customTermDelimiter || " - "
      : "\t";

  if (cardDelimiter === "semicolon") {
    return `Paste your cards here, separated by ;\nTerm${sepLabel}Definition; Term${sepLabel}Definition`;
  }
  if (cardDelimiter === "custom" && customCardDelimiter) {
    const cardDisplay = customCardDelimiter === "\\n\\n" ? "\n\n" : ` ${customCardDelimiter} `;
    return `Paste your cards here\nTerm${sepLabel}Definition${cardDisplay}Term${sepLabel}Definition`;
  }
  return `Paste your cards here, one per line\nTerm${sepLabel}Definition`;
}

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
  showInlineStatus = false,
  previewOpen,
  onPreviewOpenChange,
}: BulkPasteEditorProps) {
  const [internalPreviewOpen, setInternalPreviewOpen] = useState(false);
  const isPreviewOpen = previewOpen ?? internalPreviewOpen;
  const setPreviewOpen = onPreviewOpenChange ?? setInternalPreviewOpen;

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

  const placeholder = useMemo(
    () =>
      buildPlaceholder(
        termDelimiter,
        customTermDelimiter,
        cardDelimiter,
        customCardDelimiter
      ),
    [termDelimiter, customTermDelimiter, cardDelimiter, customCardDelimiter]
  );

  const hasRomanization = parsed.some((c) => Boolean(c.romanization));

  return (
    <div className="space-y-4">
      {/* Two-column minimal radio selectors */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        {/* Left: Between term and definition */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-ink">
            Between term and definition
          </div>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => onTermDelimiterChange("tab")}
              className="group flex items-center gap-3 text-sm text-ink"
              role="radio"
              aria-checked={termDelimiter === "tab"}
            >
              <RadioDot active={termDelimiter === "tab"} />
              <span>Tab</span>
            </button>

            <button
              type="button"
              onClick={() => onTermDelimiterChange("comma")}
              className="group flex items-center gap-3 text-sm text-ink"
              role="radio"
              aria-checked={termDelimiter === "comma"}
            >
              <RadioDot active={termDelimiter === "comma"} />
              <span>Comma</span>
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onTermDelimiterChange("custom")}
                className="group flex items-center"
                role="radio"
                aria-checked={termDelimiter === "custom"}
                aria-label="Custom term delimiter"
              >
                <RadioDot active={termDelimiter === "custom"} />
              </button>
              <input
                value={customTermDelimiter}
                onFocus={() => onTermDelimiterChange("custom")}
                onChange={(e) => {
                  onTermDelimiterChange("custom");
                  onCustomTermDelimiterChange(e.target.value);
                }}
                placeholder="-"
                aria-label="Custom term separator value"
                className={`w-28 rounded-full bg-surface2 border px-3.5 py-1 text-xs text-ink placeholder:text-muted focus:border-brand focus:outline-none transition ${
                  termDelimiter === "custom" ? "border-brand" : "border-transparent"
                }`}
              />
            </div>
          </div>
        </div>

        {/* Right: Between cards */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-ink">Between cards</div>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => onCardDelimiterChange("newline")}
              className="group flex items-center gap-3 text-sm text-ink"
              role="radio"
              aria-checked={cardDelimiter === "newline"}
            >
              <RadioDot active={cardDelimiter === "newline"} />
              <span>New line</span>
            </button>

            <button
              type="button"
              onClick={() => onCardDelimiterChange("semicolon")}
              className="group flex items-center gap-3 text-sm text-ink"
              role="radio"
              aria-checked={cardDelimiter === "semicolon"}
            >
              <RadioDot active={cardDelimiter === "semicolon"} />
              <span>Semicolon</span>
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onCardDelimiterChange("custom")}
                className="group flex items-center"
                role="radio"
                aria-checked={cardDelimiter === "custom"}
                aria-label="Custom card delimiter"
              >
                <RadioDot active={cardDelimiter === "custom"} />
              </button>
              <input
                value={customCardDelimiter}
                onFocus={() => onCardDelimiterChange("custom")}
                onChange={(e) => {
                  onCardDelimiterChange("custom");
                  onCustomCardDelimiterChange(e.target.value);
                }}
                placeholder="\\n\\n"
                aria-label="Custom card separator value"
                className={`w-28 rounded-full bg-surface2 border px-3.5 py-1 text-xs text-ink placeholder:text-muted focus:border-brand focus:outline-none transition ${
                  cardDelimiter === "custom" ? "border-brand" : "border-transparent"
                }`}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Textarea */}
      <textarea
        rows={7}
        value={rawText}
        onChange={(e) => onRawTextChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-line bg-canvas px-4 py-3.5 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none resize-none leading-relaxed"
        data-testid="bulk-paste-input"
      />

      {/* Optional inline status line (used inside ImportModal Paste/CSV tab) */}
      {showInlineStatus && (
        <div
          className="flex items-center justify-between gap-3 text-xs text-muted"
          data-testid="bulk-preview-count"
        >
          {!rawText.trim() ? (
            <span>Nothing pasted yet</span>
          ) : parsed.length === 0 ? (
            <span>No cards matched — check separator</span>
          ) : (
            <div className="flex items-center gap-2.5">
              <span className="font-medium text-ink">
                {parsed.length} card{parsed.length === 1 ? "" : "s"} ready
              </span>
              <button
                type="button"
                onClick={() => setPreviewOpen(!isPreviewOpen)}
                className="font-medium text-brand-text hover:underline"
              >
                {isPreviewOpen ? "Hide preview" : "Preview"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* On-demand collapsible preview table */}
      {isPreviewOpen && parsed.length > 0 && (
        <div className="rounded-xl border border-line bg-canvas overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2 bg-surface2 border-b border-line">
            <span className="text-[11px] font-semibold text-muted">
              Preview ({parsed.length})
            </span>
            <button
              type="button"
              onClick={() => onSwapColumnsChange(!swapColumns)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                swapColumns
                  ? "bg-brand-soft text-brand-text"
                  : "text-muted hover:text-ink"
              }`}
            >
              <ArrowLeftRight className="w-3 h-3" />
              Swap KR ↔ EN
            </button>
          </div>
          <div className="max-h-48 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="sticky top-0 bg-surface2 text-muted border-b border-line">
                <tr>
                  <th className="px-3 py-1.5 font-semibold w-9">#</th>
                  <th className="px-3 py-1.5 font-semibold">Term</th>
                  <th className="px-3 py-1.5 font-semibold">Definition</th>
                  {hasRomanization && (
                    <th className="px-3 py-1.5 font-semibold">Romanization</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {parsed.map((card, i) => (
                  <tr key={i} className="hover:bg-surface2">
                    <td className="px-3 py-1.5 text-muted font-mono">{i + 1}</td>
                    <td className="px-3 py-1.5 font-semibold text-ink">{card.korean}</td>
                    <td className="px-3 py-1.5 text-ink/90">{card.english}</td>
                    {hasRomanization && (
                      <td className="px-3 py-1.5 text-muted">{card.romanization || "—"}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
