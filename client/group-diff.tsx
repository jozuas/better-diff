import type { PluginTheme, RpcOutput } from "@getpaseo/plugin";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { UseQueryOptions, UseQueryResult } from "@tanstack/react-query";
import {
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactElement } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { diffRpc, groupRpc } from "../shared/diff";
import type { Controls } from "./actions";
import { anyMeasured, tallest } from "./bar-heights";
import { leftOutText } from "./committed-files";
import { DiffLayout } from "./diff-layout";
import type { Layout } from "./diff-style";
import { useLeftOutFiles } from "./find-page";
import { KeyboardFocusContext } from "./focus";
import { FontSizesContext } from "./fonts";
import { GroupFileBar } from "./group-file-bar";
import { GroupFileDiff } from "./group-file-diff";
import { diffOf, listedFiles } from "./groups";
import type { GroupName, Open, OpenFile } from "./groups";
import { restingView, useFocusOnPress } from "./keyboard";
import { fileMark } from "./marked";
import { isMarked, MarksContext } from "./marks";
import { overDiffsPath } from "./place";
import { Queried } from "./queried";
import { filesToRender, linesShown, stillRendered } from "./rendering";
import { ReviewedInGroup } from "./reviewed-in-group";
import { useSelectedLines } from "./selected-lines";
import { fileId, selectedOf } from "./selection";
import { SelectionBarLayer } from "./selection-bar";
import { ButtonRoomContext } from "./sidebar-look";
import type { Selected } from "./tab-state";
import {
  KeptPlaceContext,
  scrollToOffset,
  scrollToTop,
  scrollUpTo,
  stopScrollAnchoring,
  useSettledFocus,
} from "./web";

type Diff = RpcOutput<typeof diffRpc>;

type GroupRead = RpcOutput<typeof groupRpc>;

type DiffQuery = UseQueryOptions<Diff, Error, Diff, (string | boolean)[]>;

// How many lines the files whose diffs render at first show, as many as a tall view shows, and how
// many more those whose diffs render each time after that do.
const firstLines = 200;
const moreLines = 1000;

// How many of the files, from the first, have their diffs rendered: at first those whose lines fill
// the view, and then more each time the last are, in a transition that what the page hears comes
// before, so that the view shows the first files of a group of thousands of lines at once, and
// scrolls them and hears the pointer over them while it renders the others. Once files join or
// leave, those rendered still are, so that what the view shows below one that joins above stays. A file
// marked as reviewed, of which only its bar shows, counts for none.
function useRenderedFiles(files: GroupRead["files"], group: GroupName): number {
  const { marked } = useContext(MarksContext);

  const lines = useMemo(
    () =>
      files.map((file) =>
        isMarked(marked, { group, path: file.path }, diffOf(file)?.kind) === true
          ? 0
          : linesShown(file),
      ),
    [files, marked, group],
  );

  const [rendered, setRendered] = useState(() => ({
    files,
    count: filesToRender(lines, 0, firstLines),
  }));

  if (rendered.files !== files) {
    setRendered({
      files,
      count: stillRendered(rendered.files, rendered.count, files),
    });
  }

  const { count } = rendered;

  useEffect(() => {
    if (count < lines.length) {
      startTransition(() => {
        setRendered({ files, count: filesToRender(lines, count, moreLines) });
      });
    }
  }, [files, lines, count]);

  return count;
}

// Has the view keep the place of the start of each file's diff, and of what's over them, if anything
// is, by its element's id, and settle, keeping its place, each time it renders, with whether an action
// is running.
function useKeptStarts(
  files: GroupRead["files"],
  view: string,
  over: { id: string; shows: boolean },
  busy: boolean,
): void {
  const kept = useContext(KeptPlaceContext);
  const { id, shows } = over;

  const starts = useMemo(
    () =>
      new Map([
        ...(shows ? [[overDiffsPath, id] as const] : []),
        ...files.map(({ path }, index) => [path, fileId(view, index)] as const),
      ]),
    [files, view, id, shows],
  );

  useLayoutEffect(() => {
    kept.showStarts(starts);
  }, [kept, starts]);

  useLayoutEffect(() => {
    kept.settle(busy);
  });
}

interface GroupFilesProps {
  read: GroupRead;
  // The id of the view they scroll in.
  view: string;
  // Whether they show the old versions' lines beside the new ones', rather than inline.
  sideBySide: boolean;
  // The query of a file's diff with its lines, though it would be collapsed, and with every line of
  // the file where `entire` says.
  expanded: (file: OpenFile, entire?: boolean) => DiffQuery;
  group: GroupName;
  // The group, or the files selected in it.
  open: Open;
  // What the sidebar's files are filtered by.
  filter: string;
  // What the view says while it has no files, unless that there are no changes.
  empty?: string | undefined;
  // How many files the view leaves out, which it says under those it shows.
  left?: number | undefined;
  // What shows above the first file's bar, as the bar of the commit the files are of.
  above?: ReactElement | undefined;
  // What the view shows of what's selected in Commits, which tells it apart from other views of the
  // group, as of the committed files of another commit, if that's known.
  shows: Selected | undefined;
  controls: Controls;
  theme: PluginTheme;
}

function GroupFiles({
  read,
  view,
  sideBySide,
  expanded,
  group,
  open,
  filter,
  empty = "No changes",
  left = 0,
  above,
  shows,
  controls,
  theme,
}: GroupFilesProps): ReactElement {
  const [expandedPaths, setExpandedPaths] = useState<string[]>([]);
  const [heights, setHeights] = useState<ReadonlyMap<string, number>>(new Map());
  const files = useMemo(() => listedFiles(read, filter), [read, filter]);
  const rendered = useRenderedFiles(files, group);
  const shownExpanded = files.filter(({ path }) => expandedPaths.includes(path));

  const expandedDiffs = useQueries({
    queries: shownExpanded.map(({ path }) => expanded({ group, path })),
  });

  // The file's diff read again with its lines, once they're asked for.
  function expandedDiff(path: string): UseQueryResult<Diff> | undefined {
    return expandedDiffs[shownExpanded.findIndex((file) => file.path === path)];
  }

  // Each file's diff as shown: read again with its lines, once it is, or else as the group's read
  // has it.
  const shownDiffs = files.map((file) => expandedDiff(file.path)?.data ?? diffOf(file));

  const selection = useSelectedLines(view);

  const fonts = useContext(FontSizesContext);
  const room = useContext(ButtonRoomContext);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        hint: { padding: 16, fontSize: fonts.text, color: theme.colors.foregroundMuted },
        atTop: { paddingLeft: 16 + room },
      }),
    [theme, fonts, room],
  );

  useEffect(() => {
    stopScrollAnchoring(view);
  }, [view]);

  const busy = useSyncExternalStore(controls.subscribe, () => controls.state().busy);

  const focus = useContext(KeyboardFocusContext);

  const over = useId();

  useKeptStarts(files, view, { id: over, shows: above !== undefined }, busy);
  useLeftOutFiles(view, files.length, left);
  useSettledFocus(busy, files.length === 0);
  useFocusOnPress(view, view, focus);

  const listed = files.map(({ path }) => path);
  const barHeight = tallest(heights, listed);
  const placed = anyMeasured(heights, listed);

  const toTop = useCallback(() => scrollToTop(view), [view]);

  // Focus only moves into the view once it knows how far under the files' bars to show a hunk.
  useLayoutEffect(() => (placed ? focus.shown(open, shows, toTop) : undefined));

  const onHunkRun = useCallback(
    (top: string, hunkBarHeight: number) => {
      scrollUpTo(view, top, barHeight + hunkBarHeight);
    },
    [view, barHeight],
  );

  const onFileRun = useCallback(
    (index: number) => {
      scrollUpTo(view, fileId(view, index), barHeight);
    },
    [view, barHeight],
  );

  const onShowFile = useCallback(
    (index: number) => {
      scrollToOffset(view, fileId(view, index), barHeight);
    },
    [view, barHeight],
  );

  const onExpand = useCallback((path: string) => {
    setExpandedPaths((paths) => [...paths, path]);
  }, []);

  return (
    <SelectionBarLayer theme={theme}>
      {(layer) => (
        <ReviewedInGroup group={group} files={files} onRun={onFileRun}>
          {(inGroup, onReviewed, onFold) => (
            <ScrollView
              {...restingView}
              nativeID={view}
              stickyHeaderIndices={files.map((_, index) => 2 * index + 1)}
            >
              <View nativeID={over}>{above}</View>
              {files.length === 0 ? (
                <Text style={[styles.hint, styles.atTop]}>{empty}</Text>
              ) : (
                inGroup.flatMap(({ shown, reviewed, unfolded, folded, onDiffReviewed }, index) => [
                  <GroupFileBar
                    key={`bar ${shown.path}`}
                    group={group}
                    path={shown.path}
                    view={view}
                    index={index}
                    diff={shownDiffs[index]}
                    barHeight={barHeight}
                    onHeights={setHeights}
                    onRun={onFileRun}
                    onShow={onShowFile}
                    onExpand={onExpand}
                    reviewed={reviewed}
                    onReviewed={onReviewed}
                    unfolded={unfolded}
                    onFold={onFold}
                    controls={controls}
                    theme={theme}
                  />,
                  <View key={`diff ${shown.path}`} dataSet={fileMark(shown.path)}>
                    <View nativeID={fileId(view, index)} />
                    {index < rendered ? (
                      <GroupFileDiff
                        group={group}
                        query={expanded}
                        read={shown}
                        expanded={expandedDiff(shown.path)}
                        view={view}
                        fileIndex={index}
                        selection={selectedOf(selection, shown.path)}
                        sideBySide={sideBySide}
                        barsBelow={barHeight}
                        onHunkRun={onHunkRun}
                        onFileRun={onFileRun}
                        onShowFile={onShowFile}
                        onReviewed={onDiffReviewed}
                        folded={folded}
                        controls={controls}
                        onExpand={onExpand}
                        theme={theme}
                      />
                    ) : null}
                  </View>,
                ])
              )}
              {left === 0 ? null : <Text style={styles.hint}>{leftOutText(left)}</Text>}
              {layer}
            </ScrollView>
          )}
        </ReviewedInGroup>
      )}
    </SelectionBarLayer>
  );
}

interface GroupDiffProps extends Omit<GroupFilesProps, "read" | "view" | "sideBySide"> {
  // The query of the group's files' diffs.
  query: UseQueryOptions<GroupRead, Error, GroupRead, (string | boolean)[]>;
  layout: Layout;
}

// The diffs of the files the group lists, one after another in one view, each under its file's bar,
// which stays at the top while the diff scrolls under it, until the next file's bar covers it, with
// each hunk's bar under it while the hunk's lines scroll under them both. The files' bars are as
// tall as the tallest, so none shows from under the one that covers it. A collapsed diff shows its
// lines once asked to, until another file or group is opened, and a file marked as reviewed only
// its bar, until its diff's asked for. Just before an action on a file or a hunk runs, the view
// scrolls up to its start if it's above, so what then takes its place shows from its start, and
// focus moves on to the hunk that takes the place of one an action ran on with focus in its bar.
// Once it shows, focus moves into it if keys opened the group. A press of the pointer on a hunk's
// lines moves focus to the hunk's bar.
export function GroupDiff({ query, layout, theme, ...files }: GroupDiffProps): ReactElement {
  const read = useQuery(query);
  const view = useId();
  const room = useContext(ButtonRoomContext);

  return (
    <DiffLayout layout={layout} view={view} theme={theme}>
      {(sideBySide) => (
        <Queried query={read} room={room} theme={theme}>
          {(data) => (
            <GroupFiles read={data} view={view} sideBySide={sideBySide} theme={theme} {...files} />
          )}
        </Queried>
      )}
    </DiffLayout>
  );
}
