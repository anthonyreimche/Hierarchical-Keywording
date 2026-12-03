// Tooltip for a keyword row's count button, agreeing in number with how many
// photos carry the keyword.

export function countButtonTitle(count: number, deepCount: number): string {
  const photos = `${count} photo${count === 1 ? "" : "s"}`;
  const head = deepCount !== count ? `${photos} (${deepCount} incl. children)` : photos;
  return `${head} — click to filter, Ctrl+click to add to filter`;
}
