// Run: node --experimental-strip-types src/model/count-wording.test.ts
import assert from "node:assert";
import { countButtonTitle } from "./count-wording.ts";

const tail = "click to filter, Ctrl+click to add to filter";

assert.equal(countButtonTitle(1, 1), `1 photo — ${tail}`);
assert.equal(countButtonTitle(0, 0), `0 photos — ${tail}`);
assert.equal(countButtonTitle(2, 2), `2 photos — ${tail}`);
assert.equal(countButtonTitle(1, 3), `1 photo (3 incl. children) — ${tail}`);
assert.equal(countButtonTitle(0, 1), `0 photos (1 incl. children) — ${tail}`);

console.log("OK count-wording.test.ts");
