// Inline details editor for one keyword: synonyms, the three Lightroom-style
// export flags, a re-parent picker, and two-step delete showing exactly what
// goes (keywords in the branch, photos losing tags).

import type { ReactElement } from "react";
import { React, api, ui } from "../runtime";
import { nameProblem, normalizeKeywordName } from "../model/names.ts";
import { deletePreviewWording } from "../model/delete-wording.ts";
import { parentChoices } from "../model/parent-choices.ts";
import {
  deleteNodeAction,
  kw,
  moveNodeAction,
  previewDelete,
  setFlag,
  setSynonyms,
} from "../store";
import type { RowData } from "./TreeRow.tsx";

export interface NodeEditorProps {
  data: RowData;
  armDelete: boolean;
  onClose(): void;
}

export function NodeEditor({ data, armDelete, onClose }: NodeEditorProps): ReactElement {
  const { node, key } = data;
  const [synText, setSynText] = React.useState(node.synonyms.join(", "));
  const [confirming, setConfirming] = React.useState(armDelete);
  const t = api.i18n.useT();

  const revision = kw((s) => s.revision);
  const parent = React.useMemo(
    () => parentChoices(kw.getState().roots, key),
    [revision, key],
  );

  const commitSynonyms = () => {
    const parts = synText
      .split(",")
      .map(normalizeKeywordName)
      .filter((s) => s.length > 0);
    const bad = parts.find((s) => nameProblem(s));
    if (bad) {
      ui.notify({ message: t('Synonym "{name}": {problem}', { name: bad, problem: nameProblem(bad, t) ?? "" }), tone: "warning" });
      return;
    }
    setSynonyms(key, parts);
  };

  const preview = confirming ? previewDelete(key) : null;
  const wording = preview ? deletePreviewWording(preview, t) : null;

  return (
    <div style={{ margin: `2px 4px 6px ${data.depth * 14 + 19}px` }}>
      <ui.Card>
        <ui.Stack gap={8}>
          <ui.Field label={t("Synonyms")}>
            <ui.TextInput
              value={synText}
              onChange={setSynText}
              title={t("Comma-separated; matched by autocomplete and search")}
              onBlur={commitSynonyms}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  commitSynonyms();
                }
              }}
            />
          </ui.Field>

          <ui.Toggle
            checked={node.includeOnExport}
            onChange={(v) => setFlag(key, "includeOnExport", v)}
            label={t("Include on export")}
          />
          <ui.Toggle
            checked={node.exportParents}
            onChange={(v) => setFlag(key, "exportParents", v)}
            label={t("Export parent keywords")}
          />
          <ui.Toggle
            checked={node.exportSynonyms}
            onChange={(v) => setFlag(key, "exportSynonyms", v)}
            label={t("Export synonyms")}
          />

          <ui.Field label={t("Parent")}>
            <ui.Select
              value={parent.value}
              onChange={(v) => {
                if (!moveNodeAction(key, v === "" ? null : v)) {
                  ui.notify({ message: t("Can't move a keyword into its own branch"), tone: "warning" });
                }
              }}
              // The top-level choice is the one label of the extension's own; the rest are keyword paths.
              options={parent.options.map((o) => (o.value === "" ? { ...o, label: t(o.label) } : o))}
              ariaLabel={t("Parent keyword")}
            />
          </ui.Field>

          {confirming && preview && wording ? (
            <ui.Stack gap={6}>
              <ui.Text tone="secondary">
                {wording.map((part, i) =>
                  part.strong ? <strong key={i}>{part.text}</strong> : <React.Fragment key={i}>{part.text}</React.Fragment>,
                )}
              </ui.Text>
              <ui.Row gap={6}>
                <ui.Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    void deleteNodeAction(key).then((message) => {
                      if (message) ui.notify({ message, tone: "warning" });
                      onClose();
                    });
                  }}
                >
                  {t("Delete")}
                </ui.Button>
                <ui.Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                  {t("Cancel")}
                </ui.Button>
              </ui.Row>
            </ui.Stack>
          ) : (
            <ui.Row gap={6} justify="space-between">
              <ui.Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
                {t("Delete…")}
              </ui.Button>
              <ui.Button variant="secondary" size="sm" onClick={onClose}>
                {t("Done")}
              </ui.Button>
            </ui.Row>
          )}
        </ui.Stack>
      </ui.Card>
    </div>
  );
}
