function normalizeKorean(text: string): string {
  return text
    .trim()
    .replace(/[.?!~,;]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function expandOptionalParens(pattern: string): string[] {
  const match = pattern.match(/\(([^)]+)\)/);
  if (!match) return [pattern];
  const inside = match[1];
  const before = pattern.slice(0, match.index);
  const after = pattern.slice((match.index || 0) + match[0].length);
  return [
    ...expandOptionalParens(before + inside + after),
    ...expandOptionalParens(before + after),
  ];
}

export function stripOptionalParensDisplay(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function checkKoreanGrammarAnswer(
  input: string,
  expected: string,
  accepted: string[] = []
): boolean {
  const normInput = normalizeKorean(input);
  if (!normInput) return false;
  const compactInput = normInput.replace(/\s+/g, "");

  const candidates = new Set<string>();
  for (const raw of [expected, ...accepted]) {
    if (!raw) continue;
    for (const expanded of expandOptionalParens(raw)) {
      const n = normalizeKorean(expanded);
      candidates.add(n);
      // Allow compact spacing on common Korean 하다 compounds (e.g. 공부하지 못해요 vs 공부 하지 못해요)
      candidates.add(n.replace(/\s+하지/g, "하지"));
      candidates.add(n.replace(/\s+해서/g, "해서"));
    }
  }

  for (const c of candidates) {
    if (normInput === c || compactInput === c.replace(/\s+/g, "")) {
      return true;
    }
  }
  return false;
}
