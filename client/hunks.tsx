import type { PluginTheme, RpcOutput } from "@getpaseo/plugin";
import type { ReactElement } from "react";
import { Fragment, useContext, useMemo, useRef } from "react";

import type { diffRpc } from "../shared/diff";
import type { Controls } from "./actions";
import { barRequests } from "./bar-requests";
import { useFindableLines } from "./find-page";
import { fileBar, KeyboardFocusContext } from "./focus";
import type { OpenFile } from "./groups";
import { HunkArea, LinesBefore } from "./hunk-area";
import { HunkBar } from "./hunk-bar";
import { HunksView } from "./hunks-view";
import { pointedHunk } from "./pointed";
import { emptyRun, firstShownAbove, idOverEnd, showsAny, unchangedAction, upToShow } from "./runs";
import type { FoldOver } from "./runs";
import { useStillSelected } from "./selected-lines";
import { fileId, hunkId, rangeInHunk, unchangedLineId } from "./selection";
import type { SelectedLines } from "./selection";
import { scrollToBox } from "./show-box";
import type { UnderLine } from "./show-box";
import { useFocus } from "./text-selection";
import { EndBar } from "./unchanged-bar";
import { UnchangedLinesShown } from "./unchanged-shown";
import type { EntireQuery, UnchangedShown } from "./unchanged-shown";
import { useKeptLines } from "./view-page";
import {
  isOnPage,
  KeptPlaceContext,
  offsetIn,
  rectOf,
  scrollBy,
  scrollToOffset,
  scrollToShow,
  useLatest,
} from "./web";

type Diff = RpcOutput<typeof diffRpc>;

export interface HunksProps {
  diff: Diff;
  file: OpenFile;
  // The id of the view it's shown in, and its index among the view's files.
  view: string;
  fileIndex: number;
  // Its lines the page's text selection touches, if any, as they were selected.
  selection: SelectedLines | undefined;
  // Whether its hunks scroll in the view on their own, under bars that stay at the top, as when
  // it's the view's only diff, rather than with the view's other diffs.
  scrolls: boolean;
  // While they scroll with the view's other diffs, how far below the view's top their bars stay as
  // their lines scroll under them: under the file's bar, which stays at the top.
  barsBelow?: number;
  // The query of its diff with every line of the file, which showing its unchanged lines reads.
  entireQuery: EntireQuery;
  // Whether it shows the old version's lines beside the new one's, rather than inline.
  sideBySide: boolean;
  // Called just before an action on one of its hunks runs, with the id of the top of the hunk's
  // lines and the height of its bar.
  onHunkRun: (top: string, barHeight: number) => void;
  // Called with its index just before a shortcut in one of its hunks' bars runs an action on it.
  onFileRun?: (fileIndex: number) => void;
  // Marks its file as reviewed, or unmarks it, while it can be marked.
  onReviewed?: (() => void) | undefined;
  controls: Controls;
  theme: PluginTheme;
}

interface HunksUnderProps extends HunksProps {
  // What shows over them all, as the pull request's threads on the file as a whole.
  over: ReactElement | null;
}

// What a diff's hunks' bars do, with their hunk's index, and how tall they are.
interface BarActions {
  onToggleEntire: (hunk: number) => void;
  onUnchanged: (hunk: number, action: "open" | "close" | undefined) => void;
  onAfter: () => void;
  onUnfold: (fold: FoldOver) => void;
  onHeight: (height: number) => void;
  onRun: (hunk: number) => void;
  onShow: (hunk: number, height: number) => void;
  onReveal: (line: string) => void;
  onBox: (shown: UnderLine) => void;
  onGone: (hunk: string) => void;
  barHeight: () => number;
}

// What the bars act with, as the latest render gives it: what the diff shows of its unchanged lines,
// and what shows or hides them.
interface BarState {
  around: UnchangedShown;
  onHunkRun: HunksProps["onHunkRun"];
  view: string;
  fileIndex: number;
  barsBelow: number | undefined;
}

// The bars' actions, the same each render, with what the latest render gives them, so that a change
// that reaches only some hunks, as the selection's does, renders only their bars again. Toggling the
// entire file keeps the hunk in place, as showing or hiding the run of unchanged lines above it
// does, but for showing it where none of it would then be in sight, as with the hunk's bar at the
// top, where the view scrolls up to show it. Showing or hiding the lines at the diff's end keeps
// what's over them in place, and showing lines left out over another, that one. An action on a hunk
// while any unchanged lines show
// keeps the hunk's place too, where the next hunk takes its place. Showing a hunk scrolls the view
// to its lines' start, under its bar, and under the file's bar where that stays at the top too, and
// so does revealing a line, if it has to. What's under a line shows with it in the middle of the view,
// or from the line right under the bars, where they're taller than the view. Focus that was on the bar of
// a hunk that's gone moves on to the hunk nearest to where that was, or once the file shows none, while
// the view's still there, to what's in the file's place.
function useBarActions(container: string, state: BarState): BarActions {
  const latest = useLatest(state);
  const barHeight = useRef(0);
  const kept = useContext(KeptPlaceContext);
  const focus = useContext(KeyboardFocusContext);

  return useMemo(() => {
    // Scrolls the view up, if it has to, to show the run of unchanged lines above the hunk at the
    // index, whose first line has the id.
    function scrollToRun(hunk: number, first: string): void {
      const { view, barsBelow } = latest.current;
      const lines = offsetIn(view, hunkId(container, hunk)) ?? Number.POSITIVE_INFINITY;

      const up = upToShow({
        first: offsetIn(view, first),
        bar: lines - barHeight.current,
        ceiling: (barsBelow ?? 0) + barHeight.current,
        middle: rectOf(view).height / 2,
      });

      scrollBy(view, -up);
    }

    // Once the hunk at the index is back in its place, shows the run of unchanged lines above it,
    // if it shows.
    function showRun(hunk: number): void {
      const first = firstShownAbove(latest.current.around.unchanged, hunk);

      if (first !== undefined) {
        scrollToRun(hunk, unchangedLineId(container, first));
      }
    }

    return {
      onToggleEntire: (hunk) => {
        kept.hold(container, hunkId(container, hunk));
        latest.current.around.toggle(hunk);
      },
      onUnchanged: (hunk, action) => {
        if (action !== undefined) {
          kept.hold(container, hunkId(container, hunk), () => {
            showRun(hunk);
          });
          latest.current.around[action](hunk);
        }
      },
      onAfter: () => {
        const { around } = latest.current;
        const hunks = around.shownDiff.hunks.length;
        const action = unchangedAction(around.below.unchanged, around.below.shown);

        if (action !== undefined) {
          kept.hold(container, idOverEnd(container, hunks, around.runs));
          around[action](hunks);
        }
      },
      onUnfold: (fold) => {
        kept.hold(container, unchangedLineId(container, fold.line));
        latest.current.around.unfold(fold);
      },
      onHeight: (height) => {
        barHeight.current = height;
      },
      onRun: (hunk) => {
        const { around, onHunkRun } = latest.current;

        onHunkRun(hunkId(container, hunk), barHeight.current);

        if (showsAny(around.shown)) {
          kept.hold(container, hunkId(container, hunk));
        }
      },
      onShow: (hunk, height) => {
        const { view, barsBelow = 0 } = latest.current;

        barHeight.current = height;
        scrollToOffset(view, hunkId(container, hunk), barsBelow + barHeight.current);
      },
      onReveal: (line) => {
        const { view, barsBelow = 0 } = latest.current;

        scrollToShow(view, line, barsBelow + barHeight.current);
      },
      onBox: (shown) => {
        const { view, barsBelow = 0 } = latest.current;

        scrollToBox(view, shown, () => barsBelow + barHeight.current);
      },
      onGone: (hunk) => {
        const { around, view, fileIndex } = latest.current;

        if (isOnPage(view)) {
          focus.toPlace([fileIndex, around.known.gone.get(hunk) ?? fileBar]);
        }
      },
      barHeight: () => barHeight.current,
    };
  }, [container, latest, kept, focus]);
}

// Each hunk's bar is followed by its lines. The pointer over either reveals the hunk's actions, and
// the toggle that shows the entire file, with the unchanged lines around the hunks, once the diff
// is read again with them, or only the hunks again, which keeps the hunk in place, as the bar's
// count of the unchanged lines above the hunk does, which shows those, and what hides them again.
// Each bar stays at the top while its lines scroll under it, or under the file's bar while the
// hunks scroll with the view's other diffs, until the next hunk's bar covers it or the file's diff
// ends. After the last hunk's lines, a bar says how many unchanged lines the diff leaves out after
// them, which shows those, and hides them again, and where some show for what's on one of them, a bar
// over them shows those left out before them. While any unchanged
// lines show, the next hunk takes the place of one an action is run on. Side by side, the selection
// is in the side with focus. The pointer moving from one hunk to another renders only their bars
// again, and the selection changing only the hunks it leaves or reaches. Right-clicking its lines
// opens their menu, and letting go of a selection of them shows a bar, which start a comment and
// copy what was selected then.
function HunksShown({
  diff,
  file,
  view,
  fileIndex,
  selection,
  scrolls,
  barsBelow,
  sideBySide,
  onHunkRun,
  onFileRun,
  onReviewed,
  controls,
  over,
  theme,
  shown: around,
}: HunksUnderProps & { shown: UnchangedShown }): ReactElement {
  const { shownDiff, file: commented, shown: runs, window, showAround, unchanged, known } = around;
  const pointed = useMemo(() => pointedHunk(), []);
  const requests = useMemo(() => barRequests(), []);
  const focus = useFocus(sideBySide);

  const container = fileId(view, fileIndex);
  const bars = useBarActions(container, { around, onHunkRun, view, fileIndex, barsBelow });

  useKeptLines(file.path, shownDiff.hunks, unchanged, container, controls);

  useFindableLines(container, {
    view,
    fileIndex,
    hunks: shownDiff.hunks,
    unchanged,
    showAround,
    requests,
    side: focus?.side,
    margin: () => (barsBelow ?? 0) + bars.barHeight(),
  });

  const range = useStillSelected(selection, fileIndex, known.hunks, focus);

  // The highest the view shows lines from: under its file's bar, while that stays at its top, and
  // a hunk's bar.
  function ceiling(): number {
    return rectOf(view).y + (barsBelow ?? 0) + bars.barHeight();
  }

  const hunks = known.hunks.flatMap(({ key, name }, index) => {
    const each = around.above[index];

    if (each === undefined) {
      return [];
    }

    const { hunk } = each;
    const selected = rangeInHunk(range, index);

    return [
      <HunkBar
        key={`bar ${key}`}
        hunk={hunk}
        index={index}
        shownBy={key}
        name={name}
        version={shownDiff.version}
        fileVersion={diff.version}
        file={file}
        commented={commented}
        fileIndex={fileIndex}
        view={view}
        selection={selected}
        sides={focus}
        pointed={pointed}
        requests={requests}
        controls={controls}
        entire={runs.entire}
        unchanged={each.unchanged}
        unchangedShown={each.shown}
        separates={each.separates}
        hasUnchanged={around.hasUnchanged}
        onToggleEntire={bars.onToggleEntire}
        onUnchanged={bars.onUnchanged}
        onHeight={bars.onHeight}
        onRun={bars.onRun}
        onFileRun={onFileRun}
        onReviewed={onReviewed}
        onShow={bars.onShow}
        onReveal={bars.onReveal}
        onGone={bars.onGone}
        stuckBelow={barsBelow}
        theme={theme}
      />,
      <HunkArea
        key={`lines ${key}`}
        hunk={hunk}
        index={index}
        name={name}
        version={shownDiff.version}
        open={file}
        file={commented}
        view={view}
        fileIndex={fileIndex}
        selection={selected}
        pointed={pointed}
        requests={requests}
        focus={focus}
        after={around.runs[index + 1] ?? emptyRun}
        onUnfold={bars.onUnfold}
        window={window}
        ceiling={ceiling}
        onReveal={bars.onReveal}
        controls={controls}
        theme={theme}
      />,
    ];
  });

  const shown = [
    <Fragment key="before">
      {over}
      <LinesBefore
        run={around.runs[0] ?? emptyRun}
        onUnfold={bars.onUnfold}
        open={file}
        file={commented}
        view={view}
        fileIndex={fileIndex}
        requests={requests}
        focus={focus}
        window={window}
        ceiling={ceiling}
        controls={controls}
        theme={theme}
      />
    </Fragment>,
    ...hunks,
    <EndBar key="end" path={file.path} below={around.below} onPress={bars.onAfter} theme={theme} />,
  ];

  return (
    <HunksView
      view={view}
      scrolls={scrolls}
      bars={shownDiff.hunks.map((_, index) => 2 * index + 1)}
      onBox={bars.onBox}
      theme={theme}
    >
      {shown}
    </HunksView>
  );
}

// The diff's hunks, with those of the unchanged lines around them that show, and those with a line
// commented on, whether or not they're asked to show.
export function Hunks(props: HunksUnderProps): ReactElement {
  return (
    <UnchangedLinesShown diff={props.diff} query={props.entireQuery} file={props.file}>
      {(shown) => <HunksShown {...props} shown={shown} />}
    </UnchangedLinesShown>
  );
}
