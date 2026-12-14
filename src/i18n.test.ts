// Hierarchical Keywording in the interface's language (Safelight 3.2.11, #326).
// Its text is keyed by the English: the panel and its notices read it through
// api.i18n, the model words its messages through the translator it is handed,
// and what the extension registers (the panel's title, the shortcut, the
// settings) Safelight translates under the same keys. Every locale file
// translates every key the extension shows; en.json holds only the English
// plural forms. The panel is JSX, which these Node tests can't load, so the keys
// are read from the source: every literal handed to t(), and the registered
// titles, labels and hints. render-smoke.mjs draws the built panel in French.
// Run: node --experimental-strip-types src/i18n.test.ts

import assert from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parentChoices } from "./model/parent-choices.ts";

type Message = string | Readonly<{ one?: string; other: string }>;

const root = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, "safelight.json"), "utf8")) as {
  name: string;
  minAppVersion: string;
  languages: { available: string[] };
};
const locale = (code: string): Record<string, Message> => JSON.parse(readFileSync(join(root, "locales", `${code}.json`), "utf8"));
const forms = (message: Message): string[] => (typeof message === "string" ? [message] : Object.values(message).filter((f) => f !== undefined));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.ts$|\.d\.ts$/.test(entry.name) ? [path] : [];
  });
}

const LITERAL = String.raw`("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')`;
const unquote = (literal: string): string => (literal.startsWith("'") ? literal.slice(1, -1).replace(/\\'/g, "'") : JSON.parse(literal));

/** Every key the extension shows: the literals it hands to t(), what it
 *  registers, its name, and the Parent picker's top-level choice, which the
 *  details editor translates as the model labels it. */
function shownKeys(): string[] {
  const keys = new Set<string>([manifest.name, parentChoices([], "").options[0].label]);
  const call = new RegExp(String.raw`(?:^|[^\w$])t\(\s*${LITERAL}`, "g");
  for (const path of sources(join(root, "src"))) {
    for (const m of readFileSync(path, "utf8").matchAll(call)) keys.add(unquote(m[1]));
  }
  const registered = new RegExp(String.raw`^\s*(?:title|label|hint): ${LITERAL},?$`, "gm");
  for (const m of readFileSync(join(root, "src", "index.tsx"), "utf8").matchAll(registered)) keys.add(unquote(m[1]));
  return [...keys].sort();
}

// The manifest declares exactly the locale files it ships, and the Safelight that reads them.
{
  const files = readdirSync(join(root, "locales")).map((f) => f.replace(/\.json$/, "")).sort();
  assert.deepEqual([...manifest.languages.available].sort(), files);
  assert.equal(manifest.minAppVersion, "3.2.11");
}

// Every language translates every key, with no key left over and the same placeholders.
{
  const keys = shownKeys();
  for (const code of manifest.languages.available.filter((c) => c !== "en")) {
    const table = locale(code);
    assert.deepEqual(keys.filter((k) => !(k in table)), [], `${code} is missing`);
    assert.deepEqual(Object.keys(table).filter((k) => !keys.includes(k)), [], `${code} has unused`);
    for (const k of keys) for (const form of forms(table[k])) assert.deepEqual(placeholders(form), placeholders(k), `${code} ${k}`);
  }
}

// An ellipsis sits on its word, as in core; a plain space lets it wrap alone.
{
  for (const code of manifest.languages.available.filter((c) => c !== "en")) {
    for (const [k, message] of Object.entries(locale(code))) {
      for (const form of forms(message)) assert.ok(!form.includes(" …"), `${code} ${k}: no space before …`);
    }
  }
}

// English holds only the plural forms of keys it shows.
{
  const keys = new Set(shownKeys());
  for (const [k, message] of Object.entries(locale("en"))) {
    assert.ok(keys.has(k), k);
    assert.equal(typeof message, "object", k);
    for (const form of forms(message)) assert.deepEqual(placeholders(form), placeholders(k), k);
  }
}

console.log("OK i18n.test.ts");
