// Run: node --experimental-strip-types src/model/parent-choices.test.ts
import assert from "node:assert";
import { parentChoices } from "./parent-choices.ts";
import { createNode, moveNode, type KeywordNode } from "./tree.ts";

function forest(): KeywordNode[] {
  const nature = createNode("Nature");
  const birds = createNode("Birds");
  birds.children = [createNode("Eagle")];
  nature.children = [birds];
  return [nature, createNode("Places")];
}

{
  const roots = forest();
  const choices = parentChoices(roots, "eagle");
  assert.equal(choices.value, "birds");
  assert.deepEqual(
    choices.options.map((o) => o.label),
    ["(top level)", "Nature", "Nature > Birds", "Places"],
  );
}

// The picker reads the tree as it is now, so a move shows the new parent.
{
  const roots = forest();
  assert.ok(moveNode(roots, "eagle", "nature"));
  assert.equal(parentChoices(roots, "eagle").value, "nature");
  assert.ok(moveNode(roots, "eagle", "places"));
  const choices = parentChoices(roots, "eagle");
  assert.equal(choices.value, "places");
  assert.ok(choices.options.some((o) => o.value === "places" && o.label === "Places"));
}

// A keyword's own branch is never offered as its parent.
{
  const roots = forest();
  const choices = parentChoices(roots, "nature");
  assert.equal(choices.value, "");
  assert.deepEqual(choices.options.map((o) => o.label), ["(top level)", "Places"]);
}

console.log("OK parent-choices.test.ts");
