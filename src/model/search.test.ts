// Run: node --experimental-strip-types src/model/search.test.ts
import assert from "node:assert";
import { matchesSearch, searchNeedle, unfiledMatching } from "./search.ts";

assert.equal(searchNeedle("  Prey "), "prey");
assert.equal(searchNeedle("   "), "");

assert.ok(matchesSearch("Eagle", ["raptor", "bird of prey"], "prey"));
assert.ok(matchesSearch("Golden Hour", [], "hour"));
assert.ok(!matchesSearch("CoreKw", [], "prey"));

const unfiled = [
  { key: "corekw", display: "CoreKw", count: 3 },
  { key: "hourglass", display: "Hourglass", count: 1 },
];

// The Unfiled list follows the same search as the tree.
assert.deepEqual(unfiledMatching(unfiled, "zzzz"), []);
assert.deepEqual(unfiledMatching(unfiled, "prey"), []);
assert.deepEqual(unfiledMatching(unfiled, " HOUR ").map((u) => u.key), ["hourglass"]);
assert.deepEqual(unfiledMatching(unfiled, ""), unfiled);

console.log("OK search.test.ts");
