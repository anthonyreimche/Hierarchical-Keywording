// Run: node --experimental-strip-types src/model/delete-wording.test.ts
import assert from "node:assert";
import { deletePreviewWording } from "./delete-wording.ts";

{
  const w = deletePreviewWording({ keywordCount: 1, photoCount: 2 });
  assert.equal(w.keywords, "1 keyword");
  assert.equal(w.photos, "2 photos");
  assert.equal(w.removes, "and removes its tags from");
}
{
  const w = deletePreviewWording({ keywordCount: 3, photoCount: 1 });
  assert.equal(w.keywords, "3 keywords");
  assert.equal(w.photos, "1 photo");
  assert.equal(w.removes, "and removes their tags from");
}
{
  assert.equal(
    deletePreviewWording({ keywordCount: 1, photoCount: 0 }).untagged,
    "(no photos are tagged with it).",
  );
  assert.equal(
    deletePreviewWording({ keywordCount: 2, photoCount: 0 }).untagged,
    "(no photos are tagged with them).",
  );
}

console.log("OK delete-wording.test.ts");
