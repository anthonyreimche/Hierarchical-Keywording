// The details editor's Parent picker: every keyword outside the edited one's
// own branch, by full path, and the key of its current parent ("" at top level).

import { keyOf } from "./names.ts";
import { collectNames, indexTree, type KeywordNode } from "./tree.ts";

export interface ParentOption {
  value: string;
  label: string;
}

export interface ParentChoices {
  value: string;
  options: ParentOption[];
}

export function parentChoices(roots: KeywordNode[], key: string): ParentChoices {
  const index = indexTree(roots);
  const entry = index.get(key);
  const inBranch = new Set(entry ? collectNames(entry.node).map(keyOf) : [key]);
  const options: ParentOption[] = [{ value: "", label: "(top level)" }];
  const others = [...index.entries()]
    .filter(([k]) => !inBranch.has(k))
    .sort((a, b) => a[1].path.join("\u0000").localeCompare(b[1].path.join("\u0000")));
  for (const [k, other] of others) options.push({ value: k, label: other.path.join(" > ") });
  return { value: entry?.parent ? keyOf(entry.parent.name) : "", options };
}
