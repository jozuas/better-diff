import type { RpcOutput } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import type { UseQueryOptions } from "@tanstack/react-query";
import type { ReactElement } from "react";
import {
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react";

import type { diffRpc } from "../shared/diff";
import { hasComments, linesCommented } from "./commenting";
import type { NumberedFile } from "./comments";
import { uncommittedSide } from "./groups";
import type { OpenFile } from "./groups";
import { aboveHunks, belowHunks, unchangedLines } from "./lines";
import type { Above, AtBar, Unchanged } from "./lines";
import { commentableDiff, numberedWith, reviewedFile } from "./numbering";
import type { CommentableDiff } from "./numbering";
import { covers, widened, windowAround } from "./rendering";
import type { LineWindow } from "./rendering";
import { DiffedBetweenContext, ReviewContext } from "./review-context";
import {
  atBar,
  atEnd,
  carriedOver,
  closedAbove,
  entireShown,
  linesShown,
  nothingCarried,
  openedAbove,
  runsShown,
  showsAny,
  toggledEntire,
} from "./runs";
import type { Carried, FoldOver, RunLines, ShownRuns, Stretch } from "./runs";
import type { KnownHunks } from "./same-hunks";
import { SinceReviewContext } from "./since-review";

type Diff = RpcOutput<typeof diffRpc>;

// The query of a file's diff with every line of the file.
export type EntireQuery = UseQueryOptions<Diff, Error, Diff, (string | boolean)[]>;

// How many of the new version's lines the entire file renders at first, around the line it's shown
// from, as many as a tall view shows, and how many more each time after that.
const firstLines = 200;
const moreLines = 1000;

// The lines of the file's new version, `total` of them, that the entire file renders: at first those
// around the line the returned function is given, and then more each time, in a transition that
// what the page hears comes before, so that the view shows the lines around the hunk the entire
// file is shown from at once, and scrolls and hears the pointer while it renders the others. No
// `total` while the entire file doesn't show.
function useLineWindow(total: number | undefined): [LineWindow, (line: number) => void] {
  const [window, setWindow] = useState(() => windowAround(1, firstLines));

  useEffect(() => {
    if (total !== undefined && !covers(window, total)) {
      startTransition(() => {
        setWindow(widened(window, total, moreLines));
      });
    }
  }, [window, total]);

  const around = useCallback((line: number) => {
    setWindow(windowAround(line, firstLines));
  }, []);

  return [window, around];
}

// The diff read with every line of the file, while it's wanted, once it's read.
function useEntireRead(query: EntireQuery, wanted: boolean): Diff | undefined {
  const whole = useQuery({ ...query, enabled: wanted });

  return wanted ? whole.data : undefined;
}

// The diff to show: read again with every line of the file while any of its unchanged lines are
// asked for, once that's read, as entireShown has it, and else as it is.
function useEntireDiff(diff: Diff, query: EntireQuery, wanted: boolean): Diff {
  const [showing, setShowing] = useState(false);
  const shown = entireShown(useEntireRead(query, wanted), diff.version, showing);

  if ((shown !== undefined) !== showing) {
    setShowing(!showing);
  }

  return shown ?? diff;
}

// The diff to show, as useEntireDiff has it, with every line of the file while any of its runs of
// unchanged lines show, or `commented` asks for them, and what its hunks are known by, and what's shown
// of those runs, carried over to its hunks each time they change, so that a run stays open above the
// hunk it was open above, whichever of the diff and the entire file is read first after a change. And
// what shows the entire file, or none of them, and shows lines of the run above the hunk at an index, or
// of the one after the last hunk, at the index after the hunks', or hides that run.
function useShownRuns(diff: Diff, query: EntireQuery, commented: boolean) {
  const prefix = useId();

  const [state, setState] = useState<Carried<Diff["hunks"]>>(() =>
    carriedOver(nothingCarried(prefix), diff.hunks),
  );

  const shownDiff = useEntireDiff(diff, query, showsAny(state.shown) || commented);
  const current = carriedOver(state, shownDiff.hunks);

  if (current !== state) {
    setState(current);
  }

  function show(change: (shown: ShownRuns) => ShownRuns): void {
    setState((now) => ({ ...now, shown: change(now.shown) }));
  }

  return {
    shownDiff,
    known: current.known,
    shown: current.shown,
    toggle: () => {
      show(toggledEntire);
    },
    open: (index: number, lines?: Stretch) => {
      show((shown) => openedAbove(shown, index, lines));
    },
    close: (index: number) => {
      show((shown) => closedAbove(shown, index));
    },
  };
}

// What the runs of unchanged lines around the hunks show until the diff with every line of the file is
// read, the same each time, so the view holds a hunk's place until they show.
const none: RunLines[] = [];

// What a file's diff shows of its unchanged lines, and what shows them.
export interface UnchangedShown {
  // The diff to show, with every line of the file once that's read while any are asked for, and its
  // file, with how the review numbers its lines, as that read numbers them, while they can be
  // commented on.
  shownDiff: Diff;
  file: NumberedFile | undefined;
  // What each of its hunks is known by, as the diff changes.
  known: KnownHunks;
  shown: ShownRuns;
  // The lines it renders of the file's new version, and what renders them around a line first.
  window: LineWindow;
  showAround: (line: number) => void;
  // The unchanged lines that show around the hunks, what each run of them shows, each hunk with what's
  // above it, and what the bar at the diff's end is for.
  unchanged: Unchanged;
  runs: readonly RunLines[];
  above: Above[];
  below: AtBar;
  // Whether there are any unchanged lines that aren't kept shown.
  hasUnchanged: boolean;
  // Shows the entire file, or only the hunks again, and the lines the bar of the hunk at the index
  // counts, from around it, or the bar at the diff's end, at the index after the hunks', from their
  // start, and hides the run there, and shows lines left out over others.
  toggle: (hunk: number) => void;
  open: (hunk: number) => void;
  close: (hunk: number) => void;
  unfold: (fold: FoldOver) => void;
}

// What says how many lines of the file's diff show for what's under the last of them, as a comment, or
// one being written, while its lines can be commented on, and it's known how the review numbers them.
// The same while what shows under the lines is, though the review changes otherwise, as while it shows
// a comment.
function useCommentedLines(file: NumberedFile | undefined) {
  const commentsIn = useContext(ReviewContext)?.commentsIn;

  return useMemo(() => linesCommented(commentsIn, file), [commentsIn, file]);
}

// The diff's file, with how the review numbers its lines, as the diff was read with it, while they
// can be commented on.
function useNumbered(commented: CommentableDiff | undefined, diff: Diff): NumberedFile | undefined {
  const between = useContext(DiffedBetweenContext);

  return useMemo(
    () => (commented === undefined ? undefined : reviewedFile(commented, diff, between)),
    [commented, diff, between],
  );
}

// The runs of unchanged lines around the diff's hunks that show, which the diff with every line of
// the file is read for: none until asked for, then the run above a hunk once its bar asks, or the
// one after the last once the bar at the diff's end does, until it asks to hide it, or the entire
// file once the toggle does, and whatever's asked, of each run the lines commented on, with a few
// either side, over and under which bars ask for the others. The diff's read for while a comment's on
// the file, or being written on it, so that the hunks show from the read that the comments are placed
// on the lines of, which the review reads too.
function useUnchangedShown(
  diff: Diff,
  query: EntireQuery,
  commented: CommentableDiff | undefined,
): UnchangedShown {
  const review = useContext(ReviewContext);
  const runs = useShownRuns(diff, query, hasComments(review, commented));
  const { shownDiff } = runs;
  const file = useNumbered(commented, shownDiff);
  const commentedLine = useCommentedLines(file);
  const whole = shownDiff !== diff;
  const [window, showAround] = useLineWindow(whole ? shownDiff.contents.length : undefined);
  const all = useMemo(() => (whole ? unchangedLines(shownDiff) : undefined), [shownDiff, whole]);

  const lines = useMemo(
    () => (all === undefined ? none : runsShown(all, runs.shown, commentedLine)),
    [all, runs.shown, commentedLine],
  );

  const unchanged = useMemo(() => linesShown(lines), [lines]);
  const above = useMemo(() => aboveHunks(shownDiff.hunks, lines.map(atBar)), [shownDiff, lines]);
  const below = belowHunks(shownDiff.hunks, shownDiff.newLines, atEnd(lines));

  function showAroundHunk(hunk: number): void {
    showAround(shownDiff.hunks[hunk]?.newStart ?? shownDiff.newLines - below.unchanged + 1);
  }

  return {
    shownDiff,
    file,
    known: runs.known,
    shown: runs.shown,
    window,
    showAround,
    unchanged,
    runs: lines,
    above,
    below,
    hasUnchanged: [
      ...[...above, below].map((bar) => bar.unchanged),
      ...lines.flatMap(({ over }) => over.map(({ count }) => count)),
    ].some((count) => count > 0),
    toggle: (hunk) => {
      runs.toggle();
      showAroundHunk(hunk);
    },
    open: (hunk) => {
      runs.open(hunk, lines[hunk]?.last?.opens);
      showAroundHunk(hunk);
    },
    close: runs.close,
    unfold: ({ run, line, opens }) => {
      runs.open(run, opens);
      showAround(line.newNumber ?? 1);
    },
  };
}

// The file the diff's lines are commented on as, of the file a group lists, while they can be
// commented on, as commentableDiff has it: an uncommitted diff's, one's since the last review, and a
// committed one's that was read with how the review numbers its lines, with the merge base of the
// branch the review is of.
function useCommented({ group, path }: OpenFile, { review }: Diff): CommentableDiff | undefined {
  const reviewing = useContext(ReviewContext);
  const commented = reviewing !== undefined;
  const base = reviewing?.base;
  const sinceReview = useContext(SinceReviewContext) !== undefined;
  const from = useContext(DiffedBetweenContext)?.from;
  const side = uncommittedSide(group);
  const { path: numberedAt, headPath, toBase } = numberedWith(review);

  return useMemo(() => {
    const read = numberedAt === undefined ? undefined : { path: numberedAt, headPath };

    return commented
      ? commentableDiff(path, { side, review: read, sinceReview, from, toBase, base })
      : undefined;
  }, [commented, base, sinceReview, from, toBase, side, path, numberedAt, headPath]);
}

interface UnchangedLinesShownProps {
  diff: Diff;
  query: EntireQuery;
  // The file whose diff it is, as its group lists it.
  file: OpenFile;
  children: (shown: UnchangedShown) => ReactElement;
}

// Renders what it's given with what the diff shows of its unchanged lines, those with a line
// commented on among them.
export function UnchangedLinesShown({
  diff,
  query,
  file,
  children,
}: UnchangedLinesShownProps): ReactElement {
  return <>{children(useUnchangedShown(diff, query, useCommented(file, diff)))}</>;
}
