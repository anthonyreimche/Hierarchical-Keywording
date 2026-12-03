// The panel's keyword search: a case-blind substring of a keyword's name or
// one of its synonyms, applied to the tree and the Unfiled list alike.

export function searchNeedle(search: string): string {
  return search.trim().toLowerCase();
}

export function matchesSearch(name: string, synonyms: readonly string[], needle: string): boolean {
  return name.toLowerCase().includes(needle) || synonyms.some((s) => s.toLowerCase().includes(needle));
}

export function unfiledMatching<T extends { display: string }>(unfiled: readonly T[], search: string): readonly T[] {
  const needle = searchNeedle(search);
  if (!needle) return unfiled;
  return unfiled.filter((u) => matchesSearch(u.display, [], needle));
}
