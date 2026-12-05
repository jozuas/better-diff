import type { PluginTheme, RpcOutput } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useId, useState } from "react";
import { View } from "react-native";

import type { changesRpc } from "../shared/changes";
import { contentsRpc } from "../shared/contents";
import { excludesFileRpc, ignoreRpc, patternsRpc } from "../shared/ignore";
import type { Controls } from "./actions";
import { barShown, groupsOf, tabShown, uncommittedListed } from "./compared-model";
import type { CommitsRead, Compared } from "./compared-model";
import type { Picked } from "./comparison";
import { SidebarBar } from "./comparison-bar";
import { copy } from "./copy";
import type { CopyItem } from "./copy";
import { FileList } from "./file-list";
import type { Open, OpenFile, SectionName } from "./groups";
import { linkedMessage } from "./ignore";
import type { Place } from "./ignore";
import type { Ignoring } from "./ignore-prompt";
import { ListedCommits } from "./listed-commits";
import type { ListedPages } from "./listed-commits";
import type { Picking } from "./picker";
import { Queried } from "./queried";
import { fileListWidth, fittedWidth } from "./resize";
import { Separator } from "./separator";
import type { Selected, SidebarTab } from "./tab-state";
import { fittingWidth } from "./web";

type Listed = RpcOutput<typeof changesRpc>;

// What the sidebar shows, which the panel keeps in its tab.
export interface SidebarState extends ListedPages {
  open: Open | undefined;
  onOpen: (open: Open) => void;
  // What the files are filtered by.
  filter: string;
  onFilter: (filter: string) => void;
  // The groups whose files are hidden, and what collapses a group, or expands it if it's collapsed.
  collapsed: readonly SectionName[];
  onToggle: (group: SectionName) => void;
  // The file list's width as it was last let go of, and what hears it each time it's let go.
  width: number;
  onWidth: (width: number) => void;
  // What's selected in Commits, once what's compared is read, or the tab has started with
  // something, and what selects something else there, and opens what it shows.
  selected: Selected | undefined;
  onSelect: (selected: Selected) => void;
  // Selects what lists the file in Commits, the uncommitted changes, or for a committed file,
  // COMMITS's heading, and opens the file.
  onShowFile: (file: OpenFile) => void;
  // Which of the sidebar's tabs shows, while it has them, and what shows the other.
  sidebarTab: SidebarTab;
  onSidebarTab: (tab: SidebarTab) => void;
  // What the tab picked of the base and the head, and what hears it pick another.
  picked: Picked;
  onPick: (picked: Picked) => void;
  // Which of the two is being picked, if either is, and what hears a picker open or close.
  picking: Picking | undefined;
  onPicking: (picking?: Picking) => void;
}

// Copies what a file's menu item names of the file at the path, and says why where it copies
// nothing.
function useCopy(directory: string): (item: CopyItem, path: string) => void {
  const toast = useToast();
  const readContents = useRpc(contentsRpc);

  const run = useMutation({
    mutationFn: async ({ item, path }: { item: CopyItem; path: string }) => {
      const refused = await copy(item, directory, path, { readContents, write: copyText });

      return refused;
    },
    onSuccess: (refused) => {
      if (refused !== undefined) {
        toast.show(refused, { variant: "warning" });
      }
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  return (item, path) => {
    run.mutate({ item, path });
  };
}

// Ignores untracked files with the rules their menus add, and then shows the changes as they are,
// and says why where it can't.
function useIgnoring(directory: string, refresh: () => Promise<void>): Ignoring {
  const toast = useToast();
  const readExcludesFile = useRpc(excludesFileRpc);
  const readPatterns = useRpc(patternsRpc);
  const ignore = useRpc(ignoreRpc);

  const run = useMutation({
    mutationFn: async ({ place, rule }: { place: Place; rule: string }) => {
      const ignored = await ignore({ directory, place, rule });

      await refresh();

      return ignored;
    },
    onSuccess: (ignored) => {
      if (ignored.status === "linked") {
        toast.show(linkedMessage(ignored.link), { variant: "warning" });
      }
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  return {
    excludesFile: {
      queryKey: [directory, "excludes file"],
      queryFn: async () => {
        const { path } = await readExcludesFile({ directory });

        return path;
      },
    },
    patterns: (path) => (inDirectory) => ({
      queryKey: [directory, "ignore patterns", path, inDirectory],
      queryFn: async () => {
        const patterns = await readPatterns({ directory, path, inDirectory });

        return patterns;
      },
    }),
    onIgnore: (place, rule) => {
      run.mutate({ place, rule });
    },
  };
}

// The file list's width, from the one kept, as its separator is dragged, or fit to what the list
// with the id shows, in the sidebar's tab that shows, kept once it's let go, and no wider than the
// panel's width leaves room for.
function useFileListWidth(
  kept: number,
  onKept: (width: number) => void,
  { id, tab }: { id: string; tab: SidebarTab | undefined },
  panel: number,
) {
  const [wanted, setWanted] = useState(kept);

  function onResized(width: number): void {
    setWanted(fileListWidth(width, panel));
    onKept(fileListWidth(width, panel));
  }

  return {
    width: fileListWidth(wanted, panel),
    onResize: setWanted,
    onResized,
    onFit: () => {
      const fitting = fittingWidth(id);

      onResized(fitting === null ? wanted : fittedWidth(fitting, panel, tab));
    },
  };
}

interface SidebarProps extends SidebarState {
  directory: string;
  changes: UseQueryResult<Listed>;
  // What the tab compares, as read, once it is, and its commits, as read.
  compared: Compared | undefined;
  commits: CommitsRead | undefined;
  // How many review comments are pending on each file's diff, by its key.
  pending: ReadonlyMap<string, number>;
  controls: Controls;
  // Shows the changes as they are now, as once a file's ignored.
  refresh: () => Promise<void>;
  // How wide the panel it's in is.
  panelWidth: number;
  theme: PluginTheme;
}

// The changed files, once they're listed, beside the separator that resizes their list.
export function Sidebar({
  directory,
  changes,
  compared,
  commits,
  selected,
  onSelect,
  sidebarTab,
  onSidebarTab,
  picked,
  onPick,
  picking,
  onPicking,
  pages,
  onPagesAsked,
  open,
  onOpen,
  filter,
  onFilter,
  collapsed,
  onToggle,
  width: kept,
  onWidth,
  controls,
  refresh,
  panelWidth,
  pending,
  theme,
}: SidebarProps): ReactElement {
  const fileList = useId();
  const onCopy = useCopy(directory);
  const ignoring = useIgnoring(directory, refresh);

  const { width, onResize, onResized, onFit } = useFileListWidth(
    kept,
    onWidth,
    { id: fileList, tab: tabShown(compared, sidebarTab) },
    panelWidth,
  );

  return (
    <>
      <View nativeID={fileList} style={{ width }}>
        <ListedCommits
          directory={directory}
          compared={compared}
          collapsed={collapsed}
          pages={pages}
          onPagesAsked={onPagesAsked}
        >
          {(sections) => (
            <Queried query={changes} theme={theme}>
              {(data) => (
                <FileList
                  bar={
                    <SidebarBar
                      shown={barShown(commits)}
                      directory={directory}
                      picking={picking}
                      onPicking={onPicking}
                      picked={picked}
                      onPick={onPick}
                      panelWidth={panelWidth}
                      theme={theme}
                    />
                  }
                  groups={groupsOf(compared, filter, open)}
                  tab={tabShown(compared, sidebarTab)}
                  onTab={onSidebarTab}
                  uncommitted={uncommittedListed(compared)}
                  sections={sections}
                  selected={selected}
                  onSelect={onSelect}
                  repositories={data.repositories}
                  open={open}
                  onOpen={onOpen}
                  onOpenGroup={(group) => {
                    onOpen({ group });
                  }}
                  filter={filter}
                  onFilter={onFilter}
                  collapsed={collapsed}
                  onToggle={onToggle}
                  controls={controls}
                  onCopy={onCopy}
                  ignoring={ignoring}
                  pending={pending}
                  theme={theme}
                />
              )}
            </Queried>
          )}
        </ListedCommits>
      </View>
      <Separator
        width={width}
        onResize={onResize}
        onResized={onResized}
        onFit={onFit}
        theme={theme}
      />
    </>
  );
}
