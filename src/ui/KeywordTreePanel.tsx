// Panel root: entry field, keyword search, the tree (with per-row editors),
// unfiled keywords found on photos but not yet in the tree, and the
// import/export footer. Dropping a dragged keyword on the panel background
// re-parents it to the top level.

import type { ReactElement } from "react";
import { React, api, ui } from "../runtime";
import { keyOf } from "../model/names.ts";
import { matchesSearch, searchNeedle, unfiledMatching } from "../model/search.ts";
import { createNode, indexTree, type KeywordNode } from "../model/tree.ts";
import {
  addRootKeyword,
  applyPaths,
  checkStateOf,
  clearFilter,
  createChild,
  importLrText,
  kw,
  moveNodeAction,
  removeFromTargets,
  saveKeywordList,
  setEditing,
  targetIds,
  targetKeyCounts,
  toggleFilterKey,
} from "../store";
import { EntryField } from "./EntryField.tsx";
import { NodeEditor } from "./NodeEditor.tsx";
import { DND_KEYWORD, TreeRow, type RowData } from "./TreeRow.tsx";
import { useKeywordCounts, useTargetPhotos } from "./hooks.ts";
import { useMenu } from "./menu.tsx";
import type { ContextMenuItem } from "../safelight";

const ONE_LINE = { whiteSpace: "nowrap" } as const;

interface VisibleRow {
  data: RowData;
  hasChildren: boolean;
  expanded: boolean;
}

export function KeywordTreePanel(): ReactElement {
  const revision = kw((s) => s.revision);
  const expanded = kw((s) => s.expanded);
  const filterKeys = kw((s) => s.filterKeys);
  const editingKey = kw((s) => s.editingKey);
  const t = api.i18n.useT();
  const targets = useTargetPhotos();
  const counts = useKeywordCounts();
  const targetCounts = React.useMemo(() => targetKeyCounts(targets), [targets]);

  const [search, setSearch] = React.useState("");
  const [renamingKey, setRenamingKey] = React.useState<string | null>(null);
  const [armDelete, setArmDelete] = React.useState(false);
  const { menu, openMenu } = useMenu();
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  // Visible rows: the expansion-driven walk, or — while searching — every
  // match (name or synonym) with its ancestor chain forced open.
  const { rows, deepCounts } = React.useMemo(() => {
    const roots = kw.getState().roots;
    void revision;

    const deep = new Map<string, number>();
    const sumDeep = (node: KeywordNode): number => {
      let total = counts.get(keyOf(node.name))?.count ?? 0;
      for (const child of node.children) total += sumDeep(child);
      deep.set(keyOf(node.name), total);
      return total;
    };
    for (const root of roots) sumDeep(root);

    const needle = searchNeedle(search);
    let visibleKeys: Set<string> | null = null;
    if (needle) {
      visibleKeys = new Set();
      const walk = (nodes: KeywordNode[], ancestors: string[]) => {
        for (const node of nodes) {
          const key = keyOf(node.name);
          if (matchesSearch(node.name, node.synonyms, needle)) {
            visibleKeys!.add(key);
            for (const a of ancestors) visibleKeys!.add(a);
          }
          walk(node.children, [...ancestors, key]);
        }
      };
      walk(roots, []);
    }

    const out: VisibleRow[] = [];
    const walkVisible = (nodes: KeywordNode[], depth: number, path: string[]) => {
      for (const node of nodes) {
        const key = keyOf(node.name);
        if (visibleKeys && !visibleKeys.has(key)) continue;
        const nodePath = [...path, node.name];
        const isExpanded = visibleKeys ? true : expanded.includes(key);
        out.push({
          data: { node, key, depth, path: nodePath },
          hasChildren: node.children.length > 0,
          expanded: isExpanded,
        });
        if (node.children.length > 0 && isExpanded) walkVisible(node.children, depth + 1, nodePath);
      }
    };
    walkVisible(roots, 0, []);
    return { rows: out, deepCounts: deep };
  }, [revision, expanded, search, counts]);

  const treeIsEmpty = kw.getState().roots.length === 0;

  const unfiled = React.useMemo(() => {
    void revision;
    const index = indexTree(kw.getState().roots);
    return [...counts.entries()]
      .filter(([key]) => !index.has(key))
      .sort((a, b) => b[1].count - a[1].count)
      .map(([key, { display, count }]) => ({ key, display, count }));
  }, [revision, counts]);
  // The search box only shows beside a tree, so an empty tree searches nothing.
  const activeSearch = treeIsEmpty ? "" : search;
  const shownUnfiled = React.useMemo(() => unfiledMatching(unfiled, activeSearch), [unfiled, activeSearch]);
  const noMatches = searchNeedle(activeSearch) !== "" && rows.length === 0 && shownUnfiled.length === 0;

  const menuFor = (data: RowData, isUnfiled: boolean): ContextMenuItem[] => {
    const name = data.node.name;
    const haveTargets = targetIds().length > 0;
    if (isUnfiled) {
      return [
        { label: t("Add to keyword tree"), onClick: () => { addRootKeyword(name); ui.notify(t('Added "{name}" to the tree', { name })); } },
        { label: t("Filter by this"), onClick: () => toggleFilterKey(data.key, false) },
        {
          label: t("Remove from selection"),
          disabled: !haveTargets,
          onClick: () => void removeFromTargets(data.key).then(() => ui.notify(t('Removed "{name}"', { name }))),
        },
      ];
    }
    return [
      { label: t("New child keyword"), onClick: () => setRenamingKey(createChild(data.key)) },
      { label: t("Rename"), onClick: () => setRenamingKey(data.key) },
      { label: t("Edit details…"), onClick: () => { setArmDelete(false); setEditing(data.key); } },
      {
        label: t("Apply to selection"),
        disabled: !haveTargets,
        onClick: () => void applyPaths([[name]]).then(() => ui.notify(t('Applied "{name}"', { name }))),
      },
      {
        label: t("Remove from selection"),
        disabled: !haveTargets,
        onClick: () => void removeFromTargets(data.key).then(() => ui.notify(t('Removed "{name}"', { name }))),
      },
      { label: t("Filter by this"), onClick: () => toggleFilterKey(data.key, false) },
      { label: t("Delete…"), danger: true, onClick: () => { setArmDelete(true); setEditing(data.key); } },
    ];
  };

  const onImportFile = async (file: File) => {
    const { stats, parsed } = importLrText(await file.text());
    if (parsed.keywordCount === 0) {
      ui.notify({
        message: parsed.errors[0] ?? t("No keywords found — is this a Lightroom keyword list?"),
        tone: "warning",
      });
      return;
    }
    const counts = { added: stats.added, merged: stats.merged, count: parsed.errors.length };
    ui.notify({
      message: parsed.errors.length
        ? t("Imported {added} new, merged {merged} existing — {count} lines skipped", counts)
        : t("Imported {added} new, merged {merged} existing", counts),
      tone: parsed.errors.length ? "warning" : "info",
    });
  };

  const onExport = () => {
    saveKeywordList().then(
      (outcome) => {
        if (outcome === "empty") ui.notify({ message: t("The keyword tree is empty"), tone: "warning" });
      },
      (err: unknown) => {
        ui.notify({
          message: t("Couldn't save the keyword list: {reason}", { reason: err instanceof Error ? err.message : String(err) }),
          tone: "warning",
        });
      },
    );
  };

  return (
    <div
      style={{ padding: 10 }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DND_KEYWORD)) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
        }
      }}
      onDrop={(e) => {
        const dragged = e.dataTransfer.getData(DND_KEYWORD);
        if (dragged) {
          e.preventDefault();
          moveNodeAction(dragged, null);
        }
      }}
    >
      <ui.Stack gap={8}>
        <EntryField />

        {filterKeys.length > 0 && (
          <ui.Row gap={6} align="center">
            <ui.Text tone="secondary">{t("Filtering by {count} keywords", { count: filterKeys.length })}</ui.Text>
            <ui.Button variant="ghost" size="sm" onClick={clearFilter}>
              {t("Clear")}
            </ui.Button>
          </ui.Row>
        )}

        {!treeIsEmpty && (
          <ui.TextInput value={search} onChange={setSearch} placeholder={t("Search keywords…")} />
        )}

        {treeIsEmpty && unfiled.length === 0 ? (
          <ui.Text tone="muted">{t("No keywords yet")}</ui.Text>
        ) : (
          <div>
            {rows.map(({ data, hasChildren, expanded: isExpanded }) => (
              <React.Fragment key={data.key}>
                <TreeRow
                  data={data}
                  hasChildren={hasChildren}
                  expanded={isExpanded}
                  checkState={checkStateOf(targetCounts.get(data.key) ?? 0, targets.length)}
                  count={counts.get(data.key)?.count ?? 0}
                  deepCount={deepCounts.get(data.key) ?? 0}
                  filterActive={filterKeys.includes(data.key)}
                  renaming={renamingKey === data.key}
                  onRenameStart={() => setRenamingKey(data.key)}
                  onRenameEnd={() => setRenamingKey(null)}
                  onOpenMenu={(e, d) => openMenu(e, menuFor(d, false))}
                />
                {editingKey === data.key && (
                  <NodeEditor
                    data={data}
                    armDelete={armDelete}
                    onClose={() => {
                      setEditing(null);
                      setArmDelete(false);
                    }}
                  />
                )}
              </React.Fragment>
            ))}
            {noMatches && (
              <div style={{ padding: "4px 0" }}>
                <ui.Text tone="muted">{t('No keywords match "{search}"', { search })}</ui.Text>
              </div>
            )}
          </div>
        )}

        {shownUnfiled.length > 0 && (
          <ui.Section
            title={<span title={t("Keywords on photos in this catalogue that aren't in your tree yet")}>{t("Unfiled")}</span>}
          >
            <div>
              {shownUnfiled.map(({ key, display, count }) => (
                <TreeRow
                  key={key}
                  data={{ node: createNode(display), key, depth: 0, path: [display] }}
                  hasChildren={false}
                  expanded={false}
                  checkState={checkStateOf(targetCounts.get(key) ?? 0, targets.length)}
                  count={count}
                  deepCount={count}
                  filterActive={filterKeys.includes(key)}
                  renaming={false}
                  unfiled
                  onRenameStart={() => {}}
                  onRenameEnd={() => {}}
                  onOpenMenu={(e, d) => openMenu(e, menuFor(d, true))}
                />
              ))}
            </div>
          </ui.Section>
        )}

        <ui.Row gap={6} justify="space-between" wrap>
          <ui.Button
            variant="ghost"
            size="sm"
            title={t("Create a top-level keyword")}
            onClick={() => setRenamingKey(createChild(null))}
          >
            <span style={ONE_LINE}>{t("+ New")}</span>
          </ui.Button>
          <ui.Row gap={6} style={{ marginLeft: "auto" }}>
            <ui.Button
              variant="ghost"
              size="sm"
              title={t("Import a Lightroom keyword list (.txt)")}
              onClick={() => fileRef.current?.click()}
            >
              <span style={ONE_LINE}>{t("Import…")}</span>
            </ui.Button>
            <ui.Button
              variant="ghost"
              size="sm"
              title={t("Export the tree as a Lightroom keyword list (.txt)")}
              onClick={onExport}
            >
              <span style={ONE_LINE}>{t("Export")}</span>
            </ui.Button>
          </ui.Row>
        </ui.Row>
      </ui.Stack>

      <input
        ref={fileRef}
        type="file"
        accept=".txt,text/plain"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) void onImportFile(file);
        }}
      />
      {menu}
    </div>
  );
}
