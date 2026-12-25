/**
 * Smart grading inspired by Quizlet & Quenti:
 * - Ignores case, punctuation, extra whitespace
 * - Strips parenthetical notes like "(polite)", "(formal)"
 * - Supports "/" separated synonyms
 * - Allows 1-character Levenshtein typo for English answers of length >= 5
 */

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[.,!?;:"'`~…]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = Math.min(prev, dp[j], dp[j - 1]) + 1;
      }
      prev = temp;
    }
  }
  return dp[n];
}

export interface GradeResult {
  correct: boolean;
  closeMatch: boolean;
}

export function gradeAnswer(userInput: string, target: string, isKorean: boolean): GradeResult {
  const typed = normalize(userInput);
  if (!typed) return { correct: false, closeMatch: false };

  const rawFull = target.trim().toLowerCase().replace(/[.,!?;:"'`~…]+/g, "").replace(/\s+/g, " ");
  const stripped = normalize(target);

  // Build candidate acceptable answers (full, stripped of parens, and "/" or ";" alternatives)
  const candidates = new Set<string>([rawFull, stripped]);
  for (const part of stripped.split(/[\/;]/)) {
    const clean = part.trim();
    if (clean) candidates.add(clean);
  }
  // Allow dropping leading "to " for English verbs (e.g. "study" for "to study")
  if (!isKorean) {
    for (const c of Array.from(candidates)) {
      if (c.startsWith("to ")) candidates.add(c.slice(3).trim());
    }
  }

  for (const cand of candidates) {
    if (!cand) continue;
    if (typed === cand) return { correct: true, closeMatch: false };
    if (!isKorean && cand.length >= 5 && Math.abs(typed.length - cand.length) <= 1) {
      if (levenshtein(typed, cand) <= 1) {
        return { correct: true, closeMatch: true };
      }
    }
  }

  return { correct: false, closeMatch: false };
}
