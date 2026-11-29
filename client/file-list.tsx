import type { PluginTheme } from "@getpaseo/plugin";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { ReactElement, ReactNode } from "react";
import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { StyleSheet, View } from "react-native";

import type { Controls } from "./actions";
import { commitKey } from "./commit-keys";
import type { ListedSection } from "./commit-lists";
import { CommitSections } from "./commit-section";
import type { CommitStops } from "./commit-section";
import type { CopyItem } from "./copy";
import { FileMenu } from "./file-menu";
import { FilterInput } from "./filter-input";
import { KeyboardFocusContext } from "./focus";
import { GroupSection } from "./group-section";
import { listedBy, selectedTo } from "./groups";
import type {
  GroupName,
  Open,
  OpenFile,
  OpenFiles,
  Repositories,
  SectionName,
  SidebarGroup,
} from "./groups";
import type { IgnorePlace } from "./ignore";
import { IgnorePrompt } from "./ignore-prompt";
import type { Ignoring } from "./ignore-prompt";
import { restingView, useKeyUp } from "./keyboard";
import type { Point } from "./menu";
import { passing } from "./passing";
import type { Passing } from "./passing";
import { whileShown } from "./shown";
import { filterKey, headingKey, listed, rowKey, settledStop } from "./sidebar-keys";
import type { SidebarList } from "./sidebar-keys";
import type { StopHandlers } from "./sidebar-rows";
import { indexOfStop, listedCommits, sidebarStops } from "./sidebar-stops";
import type { Narrowed, SelectedIn } from "./tab-state";
import { nothingFocused, useLatest } from "./web";

const styles = StyleSheet.create({
  fileList: { flex: 1 },
  // The room under the filter, which the files and the commits share.
  panes: { flex: 1 },
  list: { paddingVertical: 8 },
});

interface FileListProps {
  // The bar that names what's compared, above the filter.
  bar: ReactNode;
  groups: SidebarGroup[];
  // The groups of commits, under those of files, each with the commits it lists.
  sections: readonly ListedSection[];
  // What narrows the committed files, and what narrows them, to a commit selected, to all that's
  // new on the base, or to nothing, and opens them.
  narrowed: Narrowed | undefined;
  onNarrow: (narrowed?: Narrowed) => void;
  // Each of the worktree's groups' files that are submodules, or repositories inside the worktree.
  repositories: Repositories;
  open: Open | undefined;
  onOpen: (open: OpenFile | OpenFiles) => void;
  onOpenGroup: (group: GroupName) => void;
  // What the groups' files are filtered by.
  filter: string;
  onFilter: (filter: string) => void;
  // The groups whose files are hidden, and what collapses a group, or expands it if it's collapsed.
  collapsed: readonly SectionName[];
  onToggle: (group: SectionName) => void;
  // The height the commits' pane is at most, if one's been wanted, and what hears one wanted.
  commitsHeight: number | null;
  onCommitsHeight: (height: number) => void;
  controls: Controls;
  // Copies what a file's menu item names of the file at the path.
  onCopy: (item: CopyItem, path: string) => void;
  ignoring: Ignoring;
  // How many review comments are pending on each file's diff, by its key.
  pending: ReadonlyMap<string, number>;
  theme: PluginTheme;
}

type ListState = SidebarList &
  Pick<FileListProps, "collapsed"> & {
    onMenu: (file: OpenFile, point: Point) => void;
  };

// What the files' rows and the groups' headings hear things with, which acts on the groups and
// what's open as they are once one hears something, so it stays the same as they change, and a row
// renders again only once what it shows does. Holds the place in the sidebar of a row or heading an
// action runs from with focus in it, and once no action is running, moves focus, if nothing has
// focus, as once the row an action ran from is gone, to the row of the file the view moves on to,
// or else to the row or heading that takes its place.
function useStopHandlers(list: ListState, controls: Controls): StopHandlers & CommitStops {
  const focus = useContext(KeyboardFocusContext);
  const latest = useLatest(list);
  const held = useRef<number>(undefined);
  const busy = useSyncExternalStore(controls.subscribe, () => controls.state().busy);

  useLayoutEffect(() => {
    held.current = settledStop(held.current, { busy, unfocused: nothingFocused() }, list, focus);
  });

  return useMemo(
    () => ({
      onPress: (file, shift) => {
        const { open, onOpen } = latest.current;

        onOpen(shift ? selectedTo(open, file, listed(latest.current, file.group)) : file);
      },
      onRowKey: (command, row, repeat) =>
        rowKey(command, row, { list: latest.current, focus, controls, repeat }),
      onHeadingKey: (command, heading, repeat) =>
        headingKey(command, heading, { list: latest.current, focus, controls, repeat }),
      onCommitKey: (command, row, repeat) =>
        commitKey(command, row, { list: latest.current, focus, controls, repeat }),
      onMenu: (file, point) => {
        latest.current.onMenu(file, point);
      },
      onHold: (stop) => {
        const index = indexOfStop(latest.current.stops, stop);

        held.current = index === -1 ? undefined : index;
      },
    }),
    [focus, latest, controls],
  );
}

// How long after keys last move focus past a file it opens: longer than a key held down takes to
// press itself again.
const settling = 200;

// What opens files, as keys move focus through the rows at once, or while one is held down, once
// keys stop moving focus past them, with the latest `onOpen`.
function usePassing(onOpen: (open: OpenFile | OpenFiles) => void): Passing {
  const latest = useLatest(onOpen);

  const passes = useMemo(
    () =>
      passing((open) => {
        latest.current(open);
      }, settling),
    [latest],
  );

  useEffect(() => passes.dispose, [passes]);

  return passes;
}

// What selects commits, as keys move focus through their rows at once, or while one is held down,
// once keys stop moving focus past them, with the latest `onNarrow`.
function usePassingCommits(
  onNarrow: (narrowed?: Narrowed) => void,
): Passing<Narrowed | undefined, SelectedIn> {
  const latest = useLatest(onNarrow);

  const passes = useMemo(
    () =>
      passing<Narrowed | undefined, SelectedIn>((narrowed) => {
        latest.current(narrowed);
      }, settling),
    [latest],
  );

  useEffect(() => passes.dispose, [passes]);

  return passes;
}

// Has keys in the view of a file open the file the sidebar lists after it or before it.
function useListedFiles(list: ListState): void {
  const focus = useContext(KeyboardFocusContext);
  const latest = useLatest(list);

  useLayoutEffect(
    () =>
      focus.addListed({
        listed: (file, step) =>
          listedBy(latest.current.groups, latest.current.collapsed, file, step),
        open: (file) => {
          latest.current.onOpen(file);
        },
      }),
    [focus, latest],
  );
}

// The changed files, in their groups, under the filter they're listed by. Each file and group has
// its actions at the end of its row, shown while the pointer is over it or focus is in it, and
// always for the open file or group, or the file the selection reaches. A file's row opens its
// file, or if shift-clicked selects the files from the open one to it, and opens its menu when
// right-clicked. Keys move focus through the sidebar's headings and rows, opening each file they
// reach, or while one is held down, the file they stop at, once it's let go, and from a row into
// its file's diff. Shift+↑/↓ selects one more file or one fewer, and moves focus to the file the
// selection reaches. A place picked in an untracked file's menu asks for the rule ignoring it,
// where the menu was.
export function FileList({
  bar,
  groups,
  sections,
  narrowed,
  onNarrow,
  repositories,
  open,
  onOpen,
  onOpenGroup,
  filter,
  onFilter,
  collapsed,
  onToggle,
  commitsHeight,
  onCommitsHeight,
  controls,
  onCopy,
  ignoring,
  pending,
  theme,
}: FileListProps): ReactElement {
  const [menu, setMenu] = useState<{ file: OpenFile; point: Point }>();
  const [room, setRoom] = useState(Number.POSITIVE_INFINITY);
  const [prompt, setPrompt] = useState<{ path: string; place: IgnorePlace; point: Point }>();
  const focus = useContext(KeyboardFocusContext);
  const id = useId();
  const passes = usePassing(onOpen);
  const commitPasses = usePassingCommits(onNarrow);

  const commits = useMemo(() => listedCommits(sections), [sections]);

  const list: ListState = {
    groups,
    open,
    onOpen: passes.open,
    onPass: passes.pass,
    narrowed,
    onNarrow: commitPasses.open,
    onPassCommit: commitPasses.pass,
    collapsed,
    stops: useMemo(() => sidebarStops(groups, collapsed, commits), [groups, collapsed, commits]),
    onMenu: (file, point) => {
      setMenu({ file, point });
    },
  };

  const stops = useStopHandlers(list, controls);

  useListedFiles(list);
  useKeyUp(id, () => {
    passes.flush();
    commitPasses.flush();
  });

  return (
    <View nativeID={id} style={styles.fileList}>
      {bar}
      <FilterInput
        filter={filter}
        onFilter={onFilter}
        onKey={(command) => filterKey(command, { filter, onFilter }, list, focus)}
        theme={theme}
      />
      <View
        style={styles.panes}
        onLayout={whileShown(({ height }) => {
          setRoom(height);
        })}
      >
        <ScrollView {...restingView} contentContainerStyle={styles.list}>
          {groups.map((group) => (
            <GroupSection
              key={group.name}
              group={group}
              repositories={group.name === "committed" ? [] : repositories[group.name]}
              open={open}
              onOpenGroup={() => {
                onOpenGroup(group.name);
              }}
              expanded={!collapsed.includes(group.name)}
              onToggle={() => {
                onToggle(group.name);
              }}
              stops={stops}
              pending={pending}
              controls={controls}
              theme={theme}
            />
          ))}
        </ScrollView>
        <CommitSections
          sections={sections}
          narrowed={narrowed}
          onNarrow={commitPasses.open}
          open={open}
          collapsed={collapsed}
          onToggle={onToggle}
          height={commitsHeight}
          onHeight={onCommitsHeight}
          room={room}
          stops={stops}
          controls={controls}
          theme={theme}
        />
      </View>
      {menu === undefined ? null : (
        <FileMenu
          file={menu.file}
          point={menu.point}
          onCopy={(item) => {
            onCopy(item, menu.file.path);
          }}
          ignoring={ignoring}
          onIgnore={(place) => {
            setPrompt({ path: menu.file.path, place, point: menu.point });
          }}
          onClose={() => {
            setMenu(undefined);
          }}
          theme={theme}
        />
      )}
      {prompt === undefined ? null : (
        <IgnorePrompt
          path={prompt.path}
          place={prompt.place}
          point={prompt.point}
          ignoring={ignoring}
          onClose={() => {
            setPrompt(undefined);
          }}
          theme={theme}
        />
      )}
    </View>
  );
}
