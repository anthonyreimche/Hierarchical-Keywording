// Autocomplete for the keyword entry: the term being typed is whatever follows
// the last comma, and a suggestion matches a keyword by name or by synonym.

import type { TextSuggestion } from "../safelight";
import { keyOf } from "./names.ts";

export interface VocabularyEntry {
  /** The spelling typed against: a keyword's name or one of its synonyms. */
  match: string;
  /** The keyword name that taking the suggestion puts in the entry. */
  insert: string;
  /** Muted context: the full path, or the matched synonym. */
  context: string;
}

export const MAX_SUGGESTIONS = 8;

export function currentTerm(text: string): string {
  return text.slice(text.lastIndexOf(",") + 1).trim();
}

export function suggestKeywords(term: string, vocabulary: VocabularyEntry[]): TextSuggestion[] {
  if (term.length === 0) return [];
  const needle = term.toLowerCase();
  const starts: TextSuggestion[] = [];
  const contains: TextSuggestion[] = [];
  const seen = new Set<string>();
  for (const { match, insert, context } of vocabulary) {
    const hay = match.toLowerCase();
    if (hay === needle || seen.has(keyOf(insert))) continue;
    if (hay.startsWith(needle)) starts.push({ value: insert, context });
    else if (hay.includes(needle)) contains.push({ value: insert, context });
    else continue;
    seen.add(keyOf(insert));
  }
  return [...starts, ...contains].slice(0, MAX_SUGGESTIONS);
}

export function withTermReplaced(text: string, insert: string): string {
  const head = text.slice(0, text.lastIndexOf(",") + 1);
  return head.length ? `${head} ${insert}` : insert;
}
