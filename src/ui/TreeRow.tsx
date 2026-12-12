// One keyword row: disclosure, tri-state check against the current photo
// targets, name (inline-renamable), photo count doubling as the filter toggle,
// and a hover menu. Rows are drag sources (re-parent) and drop targets for
// both other keyword rows and photo drags from the Library grid.

import type { DragEvent, ReactElement } from "react";
import { React, api, ui } from "../runtime";
import type { KeywordNode } from "../model/tree.ts";
import { countButtonTitle } from "../model/count-wording.ts";
import {
  applyPaths,
  moveNodeAction,
  renameNodeAction,
  toggleFilterKey,
  toggleOnTargets,
  toggleExpanded,
  type CheckState,
} from "../store";

export const DND_KEYWORD = "application/x-hk-keyword";
export const DND_PHOTOS = "application/x-safelight-photos";

export interface RowData {
  node: KeywordNode;
  key: string;
  depth: number;
  path: string[];
}

export interface TreeRowProps {
  data: RowData;
  hasChildren: boolean;
  expanded: boolean;
  checkState: CheckState;
  count: number;
  deepCount: number;
  filterActive: boolean;
  renaming: boolean;
  unfiled?: boolean;
  onRenameStart(): void;
  onRenameEnd(): void;
  onOpenMenu(e: { clientX: number; clientY: number }, data: RowData): void;
}

export function TreeRow(props: TreeRowProps): ReactElement {
  const { data, hasChildren, expanded, checkState, count, deepCount, filterActive } = props;
  const t = api.i18n.useT();
  const [hover, setHover] = React.useState(false);
  const [dropping, setDropping] = React.useState(false);

  const acceptsDrop = (e: DragEvent) =>
    (e.dataTransfer.types.includes(DND_KEYWORD) || e.dataTransfer.types.includes(DND_PHOTOS)) &&
    !props.unfiled;

  return (
    <div
      draggable={!props.renaming && !props.unfiled}
      onDragStart={(e) => {
        e.dataTransfer.setData(DND_KEYWORD, data.key);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        if (!acceptsDrop(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = e.dataTransfer.types.includes(DND_PHOTOS) ? "copy" : "move";
        setDropping(true);
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => {
        setDropping(false);
        if (!acceptsDrop(e)) return;
        e.preventDefault();
        e.stopPropagation();
        const photoJson = e.dataTransfer.getData(DND_PHOTOS);
        if (photoJson) {
          try {
            const ids = JSON.parse(photoJson) as string[];
            if (Array.isArray(ids) && ids.length > 0) {
              void applyPaths([[data.node.name]], ids).then(() =>
                ui.notify(t('Tagged {count} photos with "{name}"', { count: ids.length, name: data.node.name })),
              );
            }
          } catch {
            // not our payload
          }
          return;
        }
        const dragged = e.dataTransfer.getData(DND_KEYWORD);
        if (dragged && dragged !== data.key && !moveNodeAction(dragged, data.key)) {
          ui.notify({ message: t("Can't move a keyword into its own branch"), tone: "warning" });
        }
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onContextMenu={(e) => {
        e.preventDefault();
        props.onOpenMenu(e, data);
      }}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 5,
        padding: "1px 4px 1px 0",
        paddingLeft: data.depth * 14,
        borderRadius: 4,
        background: dropping ? ui.tokens.surface3 : hover ? ui.tokens.surface2 : "transparent",
        outline: dropping ? `1px solid ${ui.tokens.accent}` : "none",
      }}
    >
      {hasChildren ? (
        <span
          onClick={() => toggleExpanded(data.key)}
          title={expanded ? t("Collapse") : t("Expand")}
          style={{
            width: 14,
            textAlign: "center",
            cursor: "pointer",
            userSelect: "none",
            transform: expanded ? "rotate(90deg)" : "none",
          }}
        >
          <ui.Text size="2xs" tone="muted">
            ▶
          </ui.Text>
        </span>
      ) : (
        <span style={{ width: 14 }} />
      )}

      <ui.Checkbox
        checked={checkState === "on" ? true : checkState === "mixed" ? "mixed" : false}
        onChange={() => void toggleOnTargets(data.key)}
        ariaLabel={data.node.name}
        title={checkState === "on" ? t("Remove from selected photos") : t("Apply to selected photos")}
      />

      {props.renaming ? (
        <RenameInput data={data} onDone={props.onRenameEnd} />
      ) : (
        <span
          onDoubleClick={props.unfiled ? undefined : () => props.onRenameStart()}
          style={{
            flex: 1,
            minWidth: 0,
            fontStyle: props.unfiled ? "italic" : "normal",
            userSelect: "none",
          }}
        >
          <ui.Text
            tone={props.unfiled ? "secondary" : "primary"}
            truncate
            title={data.node.synonyms.length > 0 ? t("Synonyms: {synonyms}", { synonyms: data.node.synonyms.join(", ") }) : undefined}
          >
            {data.node.name}
            {!data.node.includeOnExport && (
              <span title={t("Excluded from export")} style={{ color: ui.tokens.textMuted }}>
                {" "}
                ⊘
              </span>
            )}
          </ui.Text>
        </span>
      )}

      <ui.Button
        variant="ghost"
        size="sm"
        active={filterActive}
        title={countButtonTitle(count, deepCount, t)}
        onClick={(e) => toggleFilterKey(data.key, e.ctrlKey || e.metaKey)}
      >
        {count}
      </ui.Button>

      <ui.Button
        variant="ghost"
        size="sm"
        title={t("Keyword menu")}
        onClick={(e) => props.onOpenMenu(e, data)}
        style={{ visibility: hover ? "visible" : "hidden" }}
      >
        ⋯
      </ui.Button>
    </div>
  );
}

function RenameInput({ data, onDone }: { data: RowData; onDone(): void }): ReactElement {
  const [name, setName] = React.useState(data.node.name);
  const boxRef = React.useRef<HTMLSpanElement | null>(null);

  React.useEffect(() => {
    const input = boxRef.current?.querySelector("input");
    input?.focus();
    input?.select();
  }, []);

  const commit = async () => {
    if (name.trim() && name !== data.node.name) {
      const res = await renameNodeAction(data.key, name);
      if (res.message) ui.notify({ message: res.message, tone: res.tone });
    }
    onDone();
  };

  return (
    <span ref={boxRef} style={{ flex: 1, minWidth: 0 }}>
      <ui.TextInput
        value={name}
        onChange={setName}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            void commit();
          } else if (e.key === "Escape") {
            e.stopPropagation();
            onDone();
          }
        }}
        onBlur={() => void commit()}
      />
    </span>
  );
}
