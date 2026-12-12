// Entry-field parsing: comma-separated terms, each optionally a hierarchy path
// ("Animals > Birds > Eagle" or the XMP spelling "Animals|Birds|Eagle").

import { nameProblem, normalizeKeywordName } from "./names.ts";
import { english, type Translate } from "./words.ts";

export interface ParsedEntry {
  paths: string[][];
  errors: string[];
}

export function parseEntry(raw: string, t: Translate = english): ParsedEntry {
  const paths: string[][] = [];
  const errors: string[] = [];
  for (const term of raw.split(",")) {
    if (term.trim().length === 0) continue;
    const segments = term
      .split(/[>|]/)
      .map(normalizeKeywordName)
      .filter((s) => s.length > 0);
    if (segments.length === 0) continue;
    const bad = segments.map((s) => nameProblem(s, t)).find((p) => p !== null);
    if (bad) {
      errors.push(t('"{term}": {problem}', { term: term.trim(), problem: bad }));
      continue;
    }
    paths.push(segments);
  }
  return { paths, errors };
}
