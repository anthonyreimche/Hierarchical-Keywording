// Tooltip for a keyword row's count button, agreeing in number with how many
// photos carry the keyword.

import { english, type Translate } from "./words.ts";

export function countButtonTitle(count: number, deepCount: number, t: Translate = english): string {
  return deepCount !== count
    ? t("{count} photos ({deep} incl. children) — click to filter, Ctrl+click to add to filter", { count, deep: deepCount })
    : t("{count} photos — click to filter, Ctrl+click to add to filter", { count });
}
