// Run: node --experimental-strip-types src/model/suggest.test.ts
import assert from "node:assert";
import { currentTerm, MAX_SUGGESTIONS, suggestKeywords, withTermReplaced, type VocabularyEntry } from "./suggest.ts";

const vocabulary: VocabularyEntry[] = [
  { match: "Animals", insert: "Animals", context: "Animals" },
  { match: "Eagle", insert: "Eagle", context: "Animals > Birds > Eagle" },
  { match: "raptor", insert: "Eagle", context: "synonym of Animals > Birds > Eagle" },
  { match: "Sea Eagle", insert: "Sea Eagle", context: "Animals > Birds > Sea Eagle" },
  { match: "trip", insert: "trip", context: "unfiled" },
];

{
  assert.equal(currentTerm("Sun, Moon,  ea "), "ea");
  assert.equal(currentTerm("Eagle"), "Eagle");
  assert.equal(currentTerm("Sun, "), "");
}

{
  assert.deepEqual(suggestKeywords("", vocabulary), []);
  // Prefix matches come before matches inside a name.
  assert.deepEqual(
    suggestKeywords("ea", vocabulary).map((s) => s.value),
    ["Eagle", "Sea Eagle"],
  );
  // A synonym suggests the keyword it belongs to, with the synonym as context.
  assert.deepEqual(suggestKeywords("rap", vocabulary), [
    { value: "Eagle", context: "synonym of Animals > Birds > Eagle" },
  ]);
  // What was typed in full isn't suggested back.
  assert.deepEqual(suggestKeywords("trip", vocabulary), []);
  // One row per keyword, however many of its spellings match.
  assert.deepEqual(
    suggestKeywords("a", vocabulary).map((s) => s.value),
    ["Animals", "Eagle", "Sea Eagle"],
  );
}

{
  const many: VocabularyEntry[] = Array.from({ length: 20 }, (_, i) => ({
    match: `Tag ${i}`,
    insert: `Tag ${i}`,
    context: "unfiled",
  }));
  assert.equal(suggestKeywords("tag", many).length, MAX_SUGGESTIONS);
}

{
  assert.equal(withTermReplaced("ea", "Eagle"), "Eagle");
  assert.equal(withTermReplaced("Sun, Moon, ea", "Eagle"), "Sun, Moon, Eagle");
}

console.log("OK suggest.test.ts");
