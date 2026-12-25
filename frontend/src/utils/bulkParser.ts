export type TermDelimiter = "auto" | "tab" | "comma" | "dash" | "colon" | "custom";
export type CardDelimiter = "newline" | "semicolon" | "blankline" | "custom";

export interface ParsedCard {
  korean: string;
  english: string;
  romanization: string;
  example: string;
}

export interface BulkParseOptions {
  termDelimiter: TermDelimiter;
  customTermDelimiter?: string;
  cardDelimiter: CardDelimiter;
  customCardDelimiter?: string;
  swapColumns: boolean;
  stripNumbering: boolean;
}

const LEADING_NUM_RE = /^\s*(?:\d+[.)]\s*|[-•*]\s+)/;

export function unescapeDelimiter(raw: string): string {
  return raw.replace(/\\n/g, "\n").replace(/\\t/g, "\t");
}

function splitCards(raw: string, delimiter: CardDelimiter, custom?: string): string[] {
  if (delimiter === "semicolon") {
    return raw.split(";").map((s) => s.trim()).filter(Boolean);
  }
  if (delimiter === "blankline") {
    return raw.split(/\r?\n\s*\r?\n/).map((s) => s.trim()).filter(Boolean);
  }
  if (delimiter === "custom" && custom) {
    const unescaped = unescapeDelimiter(custom);
    if (unescaped === "\n\n") {
      return raw.split(/\r?\n\s*\r?\n/).map((s) => s.trim()).filter(Boolean);
    }
    return raw.split(unescaped).map((s) => s.trim()).filter(Boolean);
  }
  return raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

function resolveTermDelimiter(line: string, choice: TermDelimiter, custom?: string): string | null {
  if (choice === "tab") return "\t";
  if (choice === "comma") return ",";
  if (choice === "dash") return line.includes(" - ") ? " - " : line.includes("–") ? "–" : "-";
  if (choice === "colon") return ":";
  if (choice === "custom" && custom) {
    const unescaped = unescapeDelimiter(custom);
    if (unescaped === "-") return line.includes(" - ") ? " - " : "-";
    return unescaped;
  }

  // auto-detect priority
  const candidates = ["\t", " - ", " – ", " — ", ": ", ":", ","];
  for (const c of candidates) {
    if (line.includes(c)) return c;
  }
  return null;
}

export function parseBulkText(raw: string, opts: BulkParseOptions): ParsedCard[] {
  if (!raw.trim()) return [];
  const chunks = splitCards(raw, opts.cardDelimiter, opts.customCardDelimiter);
  const results: ParsedCard[] = [];

  for (const rawChunk of chunks) {
    const cleaned = opts.stripNumbering ? rawChunk.replace(LEADING_NUM_RE, "").trim() : rawChunk.trim();
    if (!cleaned) continue;
    const delim = resolveTermDelimiter(cleaned, opts.termDelimiter, opts.customTermDelimiter);
    if (!delim || !cleaned.includes(delim)) continue;

    const parts = cleaned.split(delim).map((p) => p.trim());
    if (parts.length < 2) continue;

    const colA = parts[0] || "";
    const colB = parts[1] || "";
    const romanization = parts[2] || "";
    const example = parts[3] || "";
    const korean = opts.swapColumns ? colB : colA;
    const english = opts.swapColumns ? colA : colB;

    if (korean && english) {
      results.push({ korean, english, romanization, example });
    }
  }
  return results;
}
