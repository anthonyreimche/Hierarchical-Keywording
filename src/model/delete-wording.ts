// The two-step delete preview: one sentence agreeing in number with how many
// keywords and photos the delete touches, in parts so the counts can be bold.

import { english, type Translate } from "./words.ts";

export interface DeleteCounts {
  keywordCount: number;
  photoCount: number;
}

export interface WordingPart {
  text: string;
  strong?: boolean;
}

const COUNTS = /(\{keywords\}|\{photos\})/;

export function deletePreviewWording({ keywordCount, photoCount }: DeleteCounts, t: Translate = english): WordingPart[] {
  const counts: Record<string, string> = {
    "{keywords}": t("{count} keywords", { count: keywordCount }),
    "{photos}": t("{count} photos", { count: photoCount }),
  };
  // The sentence keeps its count placeholders, so each count can sit in it as a part of its own.
  const sentence =
    photoCount > 0
      ? t("Deletes {keywords} and removes their tags from {photos}.", { count: keywordCount, keywords: "{keywords}", photos: "{photos}" })
      : t("Deletes {keywords} (no photos are tagged with them).", { count: keywordCount, keywords: "{keywords}" });
  return sentence
    .split(COUNTS)
    .filter((piece) => piece !== "")
    .map((piece) => (piece in counts ? { text: counts[piece], strong: true } : { text: piece }));
}
