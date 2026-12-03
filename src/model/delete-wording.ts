// Phrases for the two-step delete preview, agreeing in number with how many
// keywords and photos the delete touches.

export interface DeleteCounts {
  keywordCount: number;
  photoCount: number;
}

export interface DeleteWording {
  keywords: string;
  photos: string;
  removes: string;
  untagged: string;
}

export function deletePreviewWording({ keywordCount, photoCount }: DeleteCounts): DeleteWording {
  const single = keywordCount === 1;
  return {
    keywords: `${keywordCount} keyword${single ? "" : "s"}`,
    photos: `${photoCount} photo${photoCount === 1 ? "" : "s"}`,
    removes: `and removes ${single ? "its" : "their"} tags from`,
    untagged: `(no photos are tagged with ${single ? "it" : "them"}).`,
  };
}
