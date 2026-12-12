// The keyword entry: comma-separated terms, "Parent > Child" (or "A|B") path
// creation, autocomplete over names and synonyms with each match's full path
// shown, and one-click re-apply of recent keywords.

import type { ReactElement } from "react";
import { React, api, ui } from "../runtime";
import { parseEntry } from "../model/paths.ts";
import { currentTerm, suggestKeywords, withTermReplaced, type VocabularyEntry } from "../model/suggest.ts";
import { indexTree } from "../model/tree.ts";
import { applyPaths, kw, recentChips, SETTING_APPLY_TAKEN_SUGGESTION } from "../store";
import { useEntryFocus, useKeywordCounts, useTargetPhotos } from "./hooks.ts";

export function EntryField(): ReactElement {
  const revision = kw((s) => s.revision);
  const recentNames = kw((s) => s.recent);
  const targets = useTargetPhotos();
  const counts = useKeywordCounts();
  const t = api.i18n.useT();

  const [value, setValue] = React.useState("");
  const boxRef = React.useRef<HTMLDivElement | null>(null);

  useEntryFocus(
    React.useCallback(() => {
      boxRef.current?.querySelector("input")?.focus();
    }, []),
  );

  // Searchable vocabulary: every tree keyword (by name and by synonym) plus
  // unfiled keywords seen on photos.
  const vocabulary = React.useMemo(() => {
    void revision;
    const index = indexTree(kw.getState().roots);
    const entries: VocabularyEntry[] = [];
    for (const { node, path } of index.values()) {
      const pathLabel = path.join(" > ");
      entries.push({ match: node.name, insert: node.name, context: pathLabel });
      for (const syn of node.synonyms) {
        entries.push({ match: syn, insert: node.name, context: t("synonym of {path}", { path: pathLabel }) });
      }
    }
    for (const [key, { display }] of counts) {
      if (!index.has(key)) entries.push({ match: display, insert: display, context: t("unfiled") });
    }
    return entries;
  }, [revision, counts, t]);

  const recent = React.useMemo(() => {
    void revision;
    return recentChips(recentNames, kw.getState().roots);
  }, [revision, recentNames]);

  const term = currentTerm(value);
  const suggestions = React.useMemo(() => suggestKeywords(term, vocabulary), [term, vocabulary]);

  const apply = async (raw: string) => {
    const { paths, errors } = parseEntry(raw, t);
    if (paths.length === 0 && errors.length === 0) return;
    const result = await applyPaths(paths);
    const problems = [...errors, ...result.errors];
    if (problems.length > 0) {
      ui.notify({ message: problems[0], tone: "warning" });
      return;
    }
    setValue("");
    if (result.applied.length > 0) {
      ui.notify(
        targets.length > 1
          ? t("Applied {count} keywords to {photos} photos", { count: result.applied.length, photos: targets.length })
          : t("Applied {names}", { names: result.applied.join(", ") }),
      );
    } else if (result.created.length > 0) {
      ui.notify(t("Created {names} (no photo selected)", { names: result.created.join(", ") }));
    }
  };

  const takeSuggestion = (insert: string) => {
    const next = withTermReplaced(value, insert);
    setValue(next);
    if (api.settings.get(SETTING_APPLY_TAKEN_SUGGESTION, true)) void apply(next);
  };

  return (
    <div ref={boxRef}>
      <ui.TextInput
        value={value}
        onChange={setValue}
        suggestions={suggestions}
        onAccept={takeSuggestion}
        placeholder={targets.length > 1 ? t("Add keywords to {count} photos…", { count: targets.length }) : t("Add keywords…")}
        title={t("Comma-separate keywords; type Nature > Birds > Eagle to create a hierarchy")}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            void apply(value);
          }
        }}
      />
      {recent.length > 0 && (
        <ui.Row gap={4} wrap style={{ marginTop: 6 }}>
          {recent.map((name) => (
            <ui.Button
              key={name}
              variant="secondary"
              size="sm"
              title={t('Apply "{name}"', { name })}
              onClick={() => void applyPaths([[name]])}
            >
              {name}
            </ui.Button>
          ))}
        </ui.Row>
      )}
    </div>
  );
}
