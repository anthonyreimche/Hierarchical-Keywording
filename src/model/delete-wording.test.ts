// Run: node --experimental-strip-types src/model/delete-wording.test.ts
import assert from "node:assert";
import { deletePreviewWording, type WordingPart } from "./delete-wording.ts";

const text = (parts: WordingPart[]) => parts.map((p) => p.text).join("");
const strong = (parts: WordingPart[]) => parts.filter((p) => p.strong).map((p) => p.text);

{
  const w = deletePreviewWording({ keywordCount: 1, photoCount: 2 });
  assert.equal(text(w), "Deletes 1 keyword and removes its tags from 2 photos.");
  assert.deepEqual(strong(w), ["1 keyword", "2 photos"]);
}
{
  const w = deletePreviewWording({ keywordCount: 3, photoCount: 1 });
  assert.equal(text(w), "Deletes 3 keywords and removes their tags from 1 photo.");
  assert.deepEqual(strong(w), ["3 keywords", "1 photo"]);
}
{
  const w = deletePreviewWording({ keywordCount: 1, photoCount: 0 });
  assert.equal(text(w), "Deletes 1 keyword (no photos are tagged with it).");
  assert.deepEqual(strong(w), ["1 keyword"]);
  assert.equal(text(deletePreviewWording({ keywordCount: 2, photoCount: 0 })), "Deletes 2 keywords (no photos are tagged with them).");
}
{
  // A translation may put the counts in another order.
  const t = (key: string, values?: Readonly<Record<string, string | number>>) =>
    key === "Deletes {keywords} and removes their tags from {photos}." ? `From {photos}: {keywords}` : String(values?.count ?? key);
  assert.deepEqual(deletePreviewWording({ keywordCount: 2, photoCount: 5 }, t), [
    { text: "From " },
    { text: "5", strong: true },
    { text: ": " },
    { text: "2", strong: true },
  ]);
}

console.log("OK delete-wording.test.ts");
