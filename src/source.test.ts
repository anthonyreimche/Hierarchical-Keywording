// Source hygiene: files git can diff, and a README that names the panel as the app shows it.
// Run: node --experimental-strip-types src/source.test.ts

import assert from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

// A NUL byte makes git treat the file as binary, so its diff can't be reviewed.
{
  const withNul = sources(join(root, "src")).filter((path) => readFileSync(path).includes(0));
  assert.deepEqual(withNul, [], "no source file contains a NUL byte");
}

// Fixed pixel sizes don't match core's rows and don't grow with Larger text;
// core's sizes come from ui.Text or the ui.tokens text sizes.
{
  const fixed = sources(join(root, "src", "ui")).flatMap((path) =>
    readFileSync(path, "utf8")
      .split("\n")
      .filter((line) => /fontSize:\s*\d/.test(line))
      .map((line) => `${path}: ${line.trim()}`),
  );
  assert.deepEqual(fixed, [], "no pixel font sizes in the panel");
}

// Core titles an extension's only panel and its View menu item after the extension.
{
  const manifest = JSON.parse(readFileSync(join(root, "safelight.json"), "utf8")) as { name: string };
  const readme = readFileSync(join(root, "README.md"), "utf8");
  assert.ok(!/Keyword Tree panel|View menu ▸ Keyword Tree/.test(readme), "README doesn't use a panel name the app never shows");
  assert.ok(readme.includes(`View menu ▸ ${manifest.name}`), "README points to the View menu item by its real name");
}

// The tree is edited in place and only `revision` changes, so the details
// editor's parent picker must recompute on it or it shows the old parent.
{
  const editor = readFileSync(join(root, "src", "ui", "NodeEditor.tsx"), "utf8");
  assert.match(editor, /parentChoices\(kw\.getState\(\)\.roots, key\),\s*\[revision, key\]/, "parent picker follows tree edits");
}

// Hint text inside a field is cut off with Larger text; tooltips carry it.
{
  const hints = sources(join(root, "src", "ui")).flatMap((path) =>
    readFileSync(path, "utf8")
      .split("\n")
      .filter((line) => /placeholder="e\.g\./.test(line))
      .map((line) => `${path}: ${line.trim()}`),
  );
  assert.deepEqual(hints, [], "no example hints as placeholders");
}

// A blob link does nothing on the desktop; core's save dialogue does.
{
  const panel = readFileSync(join(root, "src", "ui", "KeywordTreePanel.tsx"), "utf8");
  assert.ok(!panel.includes("createObjectURL"), "export doesn't build a blob download");
  assert.ok(panel.includes("saveKeywordList"), "export saves through the store");
}

// Longer languages must not break a footer label over two lines: each label
// stays on one line and the row moves the Import/Export pair down instead.
{
  const panel = readFileSync(join(root, "src", "ui", "KeywordTreePanel.tsx"), "utf8");
  assert.match(panel, /const ONE_LINE = \{ whiteSpace: "nowrap" \}/, "a one-line label style");
  for (const label of ["+ New", "Import…", "Export"]) {
    assert.ok(panel.includes(`<span style={ONE_LINE}>{t("${label}")}</span>`), `"${label}" stays on one line`);
  }
  assert.match(panel, /<ui\.Row gap=\{6\} justify="space-between" wrap>/, "the footer row wraps rather than squeezing its buttons");
}

console.log("source tests passed");
