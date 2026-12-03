import type { PluginTheme, RpcOutput } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQueries } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useId, useState } from "react";
import { View } from "react-native";

import type { changesRpc } from "../shared/changes";
import { commitsRpc } from "../shared/comparison";
import { contentsRpc } from "../shared/contents";
import { excludesFileRpc, ignoreRpc, patternsRpc } from "../shared/ignore";
import type { Controls } from "./actions";
import { listedSection, morePages, pageQueries, readTogether } from "./commit-lists";
import type { CommitSection, ListedSection, PagesAsked, ReadCommits } from "./commit-lists";
import { barShown, groupsOf, sectionsOf, tabShown, uncommittedListed } from "./compared-model";
import type { Compared } from "./compared-model";
import type { Comparison, Picked } from "./comparison";
import { SidebarBar } from "./comparison-bar";
import { copy } from "./copy";
import type { CopyItem } from "./copy";
import { FileList } from "./file-list";
import type { Open, OpenFile, SectionName } from "./groups";
import { linkedMessage } from "./ignore";
import type { Place } from "./ignore";
import type { Ignoring } from "./ignore-prompt";
import type { Picking } from "./picker";
import { Queried } from "./queried";
import { fileListWidth } from "./resize";
import { Separator } from "./separator";
import type { Selected, SidebarTab } from "./tab-state";
import { fittingWidth } from "./web";

type Listed = RpcOutput<typeof changesRpc>;

// What the sidebar shows, which the panel keeps in its tab.
export interface SidebarState {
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
// with the id shows, kept once it's let go, and no wider than the panel's width leaves room for.
function useFileListWidth(
  kept: number,
  onKept: (width: number) => void,
  id: string,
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
      onResized(fittingWidth(id) ?? wanted);
    },
  };
}

// The commits a group listed last, while it reads others, as of another base, or none is read.
function useLastListed(read: ReadCommits | undefined): ReadCommits | undefined {
  const [last, setLast] = useState<ReadCommits>();
  const now = read ?? last;

  if (now !== last) {
    setLast(now);
  }

  return now;
}

// One of the groups of commits, if there is one, with the commits it lists, the newest first, read
// while it's expanded: as many as it lists at first, and a hundred more each time it's asked for
// more, a page at a time, so that those it lists stay while more are read, until it lists other
// commits, as of another base. Those it listed last stay until the others are read.
function useListedGroup(
  directory: string,
  section: CommitSection | undefined,
  collapsed: readonly SectionName[],
): ListedSection | undefined {
  const listCommits = useRpc(commitsRpc);
  const [asked, setAsked] = useState<PagesAsked>();

  const read = useQueries({
    queries: pageQueries(directory, section, asked, collapsed, listCommits),
    combine: readTogether,
  });

  const shown = useLastListed(read);

  return section === undefined
    ? undefined
    : listedSection(section, shown, collapsed, () => {
        setAsked(morePages(section, asked));
      });
}

// Each of the groups of commits with the commits it lists: the head's own, and those new on the
// base, where there are any.
function useListedSections(
  directory: string,
  sections: readonly CommitSection[],
  collapsed: readonly SectionName[],
): ListedSection[] {
  const own = useListedGroup(
    directory,
    sections.find(({ group }) => group === "commits"),
    collapsed,
  );

  const newOnBase = useListedGroup(
    directory,
    sections.find(({ group }) => group === "newOnBase"),
    collapsed,
  );

  return [own, newOnBase].flatMap((listed) => listed ?? []);
}

interface SidebarProps extends SidebarState {
  directory: string;
  changes: UseQueryResult<Listed>;
  // What the tab compares, as read, once it is, and the read of the comparison itself.
  compared: Compared | undefined;
  comparison: UseQueryResult<Comparison>;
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
  comparison,
  selected,
  onSelect,
  sidebarTab,
  onSidebarTab,
  picked,
  onPick,
  picking,
  onPicking,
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
    fileList,
    panelWidth,
  );

  const sections = useListedSections(directory, sectionsOf(compared), collapsed);

  return (
    <>
      <View nativeID={fileList} style={{ width }}>
        <Queried query={changes} theme={theme}>
          {(data) => (
            <FileList
              bar={
                <SidebarBar
                  shown={barShown(compared, comparison.error)}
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
