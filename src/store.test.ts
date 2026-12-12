// Tree edits that rewrite photo keywords: the photo write comes before the tree
// is committed, and a failed write leaves both photos and tree as they were.
// Run: node --experimental-strip-types src/store.test.ts

import assert from "node:assert";
import { initRuntime } from "./runtime.ts";
import {
  checkStateOf,
  deleteNodeAction,
  flushPersist,
  initKeywordStore,
  kw,
  recentChips,
  renameNodeAction,
  saveKeywordList,
  targetKeyCounts,
} from "./store.ts";
import { createNode, indexTree } from "./model/tree.ts";
import { english } from "./model/words.ts";
import type { StateCreator } from "zustand";
import type { AppStore, CatalogPhoto, CatalogState, SafelightAPI } from "./safelight";

(globalThis as { window?: typeof globalThis }).window = globalThis;

function makeStore<T>(init: StateCreator<T>): AppStore<T> {
  let state: T;
  const listeners = new Set<(s: T, p: T) => void>();
  const set = (partial: Partial<T> | ((s: T) => Partial<T>)) => {
    const patch = typeof partial === "function" ? partial(state) : partial;
    const prev = state;
    state = { ...state, ...patch };
    listeners.forEach((l) => l(state, prev));
  };
  state = init(set, () => state);
  const hook = (() => state) as AppStore<T>;
  hook.getState = () => state;
  hook.setState = set;
  hook.subscribe = (l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  };
  return hook;
}

const photo = (id: string, keywords: string[]): CatalogPhoto => ({ id, filename: `${id}.NEF`, relPath: `${id}.NEF`, keywords });

// Mirrors core: exact-string matching, in-memory change applied before the
// (possibly failing) storage write.
const failing = { add: false, remove: false };
const calls: string[] = [];
const useCatalogStore = makeStore<CatalogState>((set, get) => {
  const commit = (ids: string[], edit: (k: string[]) => string[], fail: boolean) => {
    const idSet = new Set(ids);
    set({ photos: get().photos.map((p) => (idSet.has(p.id) ? { ...p, keywords: edit(p.keywords) } : p)) });
    return fail ? Promise.reject(new Error("disk full")) : Promise.resolve();
  };
  return {
    photos: [],
    selectedIds: new Set<string>(),
    activePhotoId: null,
    addKeywords: (ids, keywords) => {
      calls.push(`add ${keywords.join(",")}`);
      if (failing.add) return Promise.reject(new Error("disk full"));
      return commit(ids, (k) => [...k, ...keywords.filter((w) => !k.includes(w))], false);
    },
    removeKeywords: (ids, keywords) => {
      calls.push(`remove ${keywords.join(",")}`);
      const drop = new Set(keywords);
      return commit(ids, (k) => k.filter((w) => !drop.has(w)), failing.remove);
    },
    selectAll: () => {},
    setActivePhoto: () => {},
  };
});

interface UndoHooks {
  onUndo?(): void;
  onRedo?(): void;
}
const groups: { label: string; calls: string[]; hooks: UndoHooks }[] = [];

const settings = new Map<string, unknown>();
const saved: { name: string; text: string }[] = [];
const saveReply: { result: boolean; fail: boolean } = { result: true, fail: false };
const api = {
  files: {
    saveText: (name: string, text: string): Promise<boolean> => {
      saved.push({ name, text });
      return saveReply.fail ? Promise.reject(new Error("disk full")) : Promise.resolve(saveReply.result);
    },
  },
  settings: {
    get: <T,>(key: string, fallback: T): T => (settings.has(key) ? (settings.get(key) as T) : fallback),
    set: (key: string, value: unknown) => void settings.set(key, value),
    onChange: () => () => {},
  },
  stores: { useCatalogStore, create: makeStore },
  i18n: { t: english },
  catalog: {
    // Mirrors core: the writes made while run runs are one undo step under the label.
    groupUndo: async <T,>(label: string, run: () => T | Promise<T>, hooks?: UndoHooks): Promise<T> => {
      const start = calls.length;
      try {
        return await run();
      } finally {
        if (calls.length > start) groups.push({ label, calls: calls.slice(start), hooks: hooks ?? {} });
      }
    },
  },
} as unknown as SafelightAPI;

initRuntime(api);
initKeywordStore();

function reset(photos: CatalogPhoto[], names: string[]): void {
  failing.add = false;
  failing.remove = false;
  calls.length = 0;
  groups.length = 0;
  useCatalogStore.setState({ photos });
  const animals = createNode("Animals");
  animals.children = names.map((n) => createNode(n));
  kw.setState({ roots: [animals] });
}

const keywordsOf = (id: string) => useCatalogStore.getState().photos.find((p) => p.id === id)!.keywords;
const treeNames = () => [...indexTree(kw.getState().roots).values()].map((e) => e.node.name).sort();

// ── rename: add the new name first, remove only the stale spellings ───────────
{
  reset([photo("p1", ["dog"]), photo("p2", ["DOG", "Sun"])], ["Dog"]);
  const res = await renameNodeAction("dog", "Hound");
  assert.equal(res.ok, true);
  assert.deepEqual(calls, ["add Hound", "remove dog,DOG"]);
  assert.deepEqual(keywordsOf("p1"), ["Hound"]);
  assert.deepEqual(keywordsOf("p2"), ["Sun", "Hound"]);
  assert.deepEqual(treeNames(), ["Animals", "Hound"]);
}

// ── rename: the typed name is normalized before photos are rewritten ──────────
{
  reset([photo("p1", ["Dog"])], ["Dog"]);
  kw.setState({ expanded: ["dog"], filterKeys: ["dog"], editingKey: "dog" });
  const res = await renameNodeAction("dog", "  Big   Hound ");
  assert.equal(res.ok, true);
  assert.deepEqual(keywordsOf("p1"), ["Big Hound"]);
  assert.deepEqual(treeNames(), ["Animals", "Big Hound"]);
  const s = kw.getState();
  assert.deepEqual([s.expanded, s.filterKeys, s.editingKey], [["big hound"], ["big hound"], "big hound"]);
}

// ── rename: a case-only rename never removes the final spelling ───────────────
{
  reset([photo("p1", ["dog"]), photo("p2", ["Dog"])], ["dog"]);
  const res = await renameNodeAction("dog", "Dog");
  assert.equal(res.ok, true);
  assert.deepEqual(calls, ["add Dog", "remove dog"]);
  assert.deepEqual(keywordsOf("p1"), ["Dog"]);
  assert.deepEqual(keywordsOf("p2"), ["Dog"]);
}

// ── rename: addKeywords rejecting keeps the old keyword and the old tree ──────
{
  reset([photo("p1", ["Dog"]), photo("p2", ["Dog", "Sun"])], ["Dog"]);
  failing.add = true;
  const res = await renameNodeAction("dog", "Hound");
  assert.equal(res.ok, false);
  assert.match(res.message ?? "", /disk full/);
  assert.equal(res.tone, "warning");
  assert.deepEqual(keywordsOf("p1"), ["Dog"]);
  assert.deepEqual(keywordsOf("p2"), ["Dog", "Sun"]);
  assert.deepEqual(treeNames(), ["Animals", "Dog"]);
  flushPersist();
  const saved = settings.get("tree") as { roots: { children: { name: string }[] }[] };
  assert.deepEqual(saved.roots[0].children.map((c) => c.name), ["Dog"]);
}

// ── rename merging into an existing keyword: same order, same rollback ────────
{
  reset([photo("p1", ["Pup"]), photo("p2", ["Dog"])], ["Dog", "Pup"]);
  failing.add = true;
  const res = await renameNodeAction("pup", "dog");
  assert.equal(res.ok, false);
  assert.deepEqual(keywordsOf("p1"), ["Pup"]);
  assert.deepEqual(treeNames(), ["Animals", "Dog", "Pup"]);
}

// ── rename: removing the stale spelling failing still leaves the new name ─────
{
  reset([photo("p1", ["Dog"])], ["Dog"]);
  failing.remove = true;
  const res = await renameNodeAction("dog", "Hound");
  assert.ok(keywordsOf("p1").includes("Hound"));
  assert.deepEqual(treeNames(), ["Animals", "Hound"]);
  assert.match(res.message ?? "", /disk full/);
  assert.equal(res.tone, "warning");
}

// ── rename merging into an existing keyword reports the merge as information ──
{
  reset([photo("p1", ["Pup"])], ["Dog", "Pup"]);
  const res = await renameNodeAction("pup", "dog");
  assert.equal(res.ok, true);
  assert.equal(res.message, 'Merged into "Dog"');
  assert.equal(res.tone, "info");
}

// ── rename: a refused name is a warning ───────────────────────────────────────
{
  reset([], ["Dog"]);
  const res = await renameNodeAction("dog", "Bad{brace}");
  assert.equal(res.ok, false);
  assert.equal(res.tone, "warning");
}

// ── delete: removeKeywords rejecting restores the subtree ─────────────────────
{
  reset([photo("p1", ["Dog"])], ["Dog", "Cat"]);
  failing.remove = true;
  const message = await deleteNodeAction("animals");
  assert.match(message ?? "", /disk full/);
  assert.deepEqual(treeNames(), ["Animals", "Cat", "Dog"]);
}

// ── delete: success strips the subtree's keywords ─────────────────────────────
{
  reset([photo("p1", ["Dog", "Sun"])], ["Dog"]);
  const message = await deleteNodeAction("dog");
  assert.equal(message, null);
  assert.deepEqual(keywordsOf("p1"), ["Sun"]);
  assert.deepEqual(treeNames(), ["Animals"]);
}

// ── undo: a rename is one undo step, and its undo and redo rename the tree ────
{
  reset([photo("p1", ["Dog"]), photo("p2", ["dog", "Sun"])], ["Dog"]);
  await renameNodeAction("dog", "Hound");
  assert.equal(groups.length, 1, "the add and the remove are one step");
  assert.equal(groups[0].label, "rename of keyword “Dog”");
  assert.deepEqual(groups[0].calls, ["add Hound", "remove Dog,dog"]);

  groups[0].hooks.onUndo?.();
  assert.deepEqual(treeNames(), ["Animals", "Dog"], "undo names the keyword as it was");
  groups[0].hooks.onRedo?.();
  assert.deepEqual(treeNames(), ["Animals", "Hound"]);
  flushPersist();
  const stored = settings.get("tree") as { roots: { children: { name: string }[] }[] };
  assert.deepEqual(stored.roots[0].children.map((c) => c.name), ["Hound"]);
}

// ── undo: a rename that merged puts the merged keyword back with its children ─
{
  reset([photo("p1", ["Pup"])], ["Dog", "Pup"]);
  const pup = indexTree(kw.getState().roots).get("pup")!.node;
  pup.children = [createNode("Puppy")];
  await renameNodeAction("pup", "dog");
  assert.deepEqual(treeNames(), ["Animals", "Dog", "Puppy"]);
  assert.equal(indexTree(kw.getState().roots).get("puppy")!.path.join("/"), "Animals/Dog/Puppy");

  groups[0].hooks.onUndo?.();
  const index = indexTree(kw.getState().roots);
  assert.equal(index.get("pup")!.path.join("/"), "Animals/Pup");
  assert.equal(index.get("puppy")!.path.join("/"), "Animals/Pup/Puppy");
  groups[0].hooks.onRedo?.();
  assert.deepEqual(treeNames(), ["Animals", "Dog", "Puppy"]);
}

// ── undo: a delete is one step whose undo puts the branch back in the tree ────
{
  reset([photo("p1", ["Dog", "Sun"]), photo("p2", ["Cat"])], ["Dog", "Cat"]);
  const dog = indexTree(kw.getState().roots).get("dog")!.node;
  dog.children = [createNode("Puppy")];
  await deleteNodeAction("dog");
  assert.equal(groups.length, 1);
  assert.equal(groups[0].label, "deletion of keyword “Dog”");
  assert.deepEqual(treeNames(), ["Animals", "Cat"]);

  groups[0].hooks.onUndo?.();
  const index = indexTree(kw.getState().roots);
  assert.equal(index.get("dog")!.path.join("/"), "Animals/Dog");
  assert.equal(index.get("puppy")!.path.join("/"), "Animals/Dog/Puppy");
  groups[0].hooks.onRedo?.();
  assert.deepEqual(treeNames(), ["Animals", "Cat"]);
}

// ── undo: an undone delete whose parent went since lands at the top ───────────
{
  reset([photo("p1", ["Dog"])], ["Dog"]);
  await deleteNodeAction("dog");
  await deleteNodeAction("animals");
  groups[0].hooks.onUndo?.();
  assert.equal(indexTree(kw.getState().roots).get("dog")!.path.join("/"), "Dog");
}

// ── undo: a tree edit that touches no photo makes no step ────────────────────
{
  reset([], ["Dog"]);
  await deleteNodeAction("dog");
  await renameNodeAction("animals", "Beasts");
  assert.equal(groups.length, 0);
}

// ── check states: one count map per render, each photo counted once ──────────
{
  const counts = targetKeyCounts([photo("a", ["Dog", "dog"]), photo("b", ["DOG"]), photo("c", ["Sun"])]);
  assert.equal(counts.get("dog"), 2);
  assert.equal(counts.get("sun"), 1);
  assert.equal(checkStateOf(counts.get("dog") ?? 0, 3), "mixed");
  assert.equal(checkStateOf(counts.get("cat") ?? 0, 3), "off");
  assert.equal(checkStateOf(3, 3), "on");
  assert.equal(checkStateOf(0, 0), "off");
}

// ── recent chips follow renames, merges and deletes ──────────────────────────
{
  reset([photo("p1", ["Pup"])], ["Dog", "Pup"]);
  kw.setState({ recent: ["Pup", "Dog"] });
  await renameNodeAction("pup", "Hound");
  assert.deepEqual(kw.getState().recent, ["Hound", "Dog"], "a rename renames the chip");

  await renameNodeAction("hound", "dog");
  assert.deepEqual(kw.getState().recent, ["Dog"], "a merge leaves one chip for the keyword merged into");

  reset([photo("p1", ["Dog"])], ["Dog", "Cat"]);
  kw.setState({ recent: ["Dog", "Cat", "Animals"] });
  await deleteNodeAction("dog");
  assert.deepEqual(kw.getState().recent, ["Cat", "Animals"], "deleting a keyword drops its chip");
  await deleteNodeAction("animals");
  assert.deepEqual(kw.getState().recent, [], "deleting a branch drops every chip in it");
}

// ── chips only offer keywords still in the tree, in the tree's spelling ───────
{
  reset([], ["Eagle"]);
  const { roots } = kw.getState();
  assert.deepEqual(recentChips(["eagle", "Eag", "Birds", "Animals"], roots), ["Eagle", "Animals"]);
}

// ── export saves through core's save dialogue, not a page download ───────────
{
  reset([], ["Eagle"]);
  saved.length = 0;
  assert.equal(await saveKeywordList(), "saved");
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, "safelight-keywords.txt");
  assert.equal(saved[0].text, "Animals\n\tEagle\n");

  saveReply.result = false;
  assert.equal(await saveKeywordList(), "cancelled");

  saveReply.result = true;
  saveReply.fail = true;
  await assert.rejects(saveKeywordList(), /disk full/);
  saveReply.fail = false;

  kw.setState({ roots: [] });
  saved.length = 0;
  assert.equal(await saveKeywordList(), "empty");
  assert.equal(saved.length, 0, "an empty tree opens no dialogue");
}

flushPersist();
console.log("store tests passed");
