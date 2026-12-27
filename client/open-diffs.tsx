import type { PluginTheme, RpcOutput } from "@getpaseo/plugin";
import type { ReactElement } from "react";

import type { diffRpc } from "../shared/diff";
import type { Controls } from "./actions";
import { committedIn, placeholderOf } from "./compared-model";
import type { Compared } from "./compared-model";
import type { Layout } from "./diff-style";
import { DiffView } from "./diff-view";
import { DiffWithFind } from "./find-bar";
import type { PanelFind } from "./find-page";
import type { OpenFile } from "./groups";
import { ShownDiffsContext } from "./shown-diffs";
import type { SidebarState } from "./sidebar";

interface OpenDiffsProps {
  // What's open, and selected, in the sidebar, and what the tab compares, as read, once it is.
  sidebar: Pick<SidebarState, "open" | "selected" | "filter">;
  compared: Compared | undefined;
  layout: Layout;
  // The worktree's, and whether diffs are read with whitespace changes hidden.
  directory: string;
  hideWhitespace: boolean;
  // The file to open once the one that's open has no more to do.
  next: OpenFile | undefined;
  panelFind: PanelFind;
  // Which keeps the diffs that show, as read.
  shownDiffs: Map<string, RpcOutput<typeof diffRpc>>;
  controls: Controls;
  theme: PluginTheme;
}

// The diffs of what's open in the sidebar, with the find bar under them while it's open.
export function OpenDiffs({
  sidebar: { open, selected, filter },
  compared,
  panelFind,
  shownDiffs,
  theme,
  ...diff
}: OpenDiffsProps): ReactElement {
  return (
    <DiffWithFind panelFind={panelFind} theme={theme}>
      <ShownDiffsContext value={shownDiffs}>
        <DiffView
          open={open}
          selected={selected}
          placeholder={placeholderOf(compared)}
          committed={committedIn(compared)}
          filter={filter}
          theme={theme}
          {...diff}
        />
      </ShownDiffsContext>
    </DiffWithFind>
  );
}
