import { createContext } from "react";

import { added } from "./added";
import { fileCrossing } from "./file-crossing";
import type { FileCrossing } from "./file-crossing";
import { crossing, isInto, isListing, isOf, sameFile } from "./focus-into";
import type { CommentKey, FileInto, Into, IntoBar, Pending, Showing } from "./focus-into";
import {
  after,
  compared,
  inOrder,
  isHunk,
  landings,
  moveTo,
  overDiffs,
  toComment,
} from "./focus-stops";
import type { ShownComment, Stop } from "./focus-stops";
import type { GroupName, Open, OpenFile } from "./groups";
import { placeFocus } from "./place-focus";
import type { PlaceFocus } from "./place-focus";
import { rowFocus } from "./row-focus";
import type { RowFocus } from "./row-focus";
import { tabFocus } from "./tab-focus";
import type { TabFocus } from "./tab-focus";
import type { Selected } from "./tab-state";
import { waysThat } from "./ways";
import type { Way } from "./ways";

// Where a bar is in the view's order: its file's index in the view, and then its own in the file's
// diff, the file's bar first, then its mode change's, and then each hunk's by the hunk's index.
export type BarAt = readonly [number, number];

// A file's bar's own index in its file's diff, and its mode change's.
export const fileBar = -2;
export const modeBar = -1;

// Which line of a hunk a selection starts at once keys move it into the hunk.
export type HunkEnd = "first" | "last";

// Where keys move focus to in a panel: the sidebar's tabs, and its filter, headings and rows, and the
// bars of the diffs it shows, as they're added until the functions adding them return are called.
export interface KeyboardFocus extends TabFocus, RowFocus, PlaceFocus, FileCrossing {
  addStop: (stop: Stop) => () => void;
  // Moves focus to the file's first hunk, or its bar if it has none, and shows it, or while the view
  // doesn't show the file, opens it with `open`, and moves focus there once it shows.
  toFile: (file: OpenFile, open: () => void) => void;
  // Moves focus into the view of the group, to the first hunk of its first file that's not marked as
  // reviewed, or that file's bar if it has none, or where it has no files, to what's over them, and shows it: at once while the view
  // shows it, or else once it does. With what it's to show of what's selected in Commits, `shows`,
  // into the view that shows that, rather than what it showed before, as the committed files of the
  // commit selected before, which it shows while those of the commit selected are read. Without a
  // group, into a view of any group, or file, that shows that. `isCrossing` where that takes the place of
  // what had focus, which shows from its top then, if there's room there for the bar focus moves to.
  toGroup: (group: GroupName | undefined, shows?: Selected, isCrossing?: boolean) => void;
  // Moves focus into the view of all the branch's commits, to what it shows first, its pull request's
  // overview, and shows that: at once while the view shows them, or else once it does.
  toOverview: () => void;
  // Adds the comment, thread or reply, as a diff shows it.
  addComment: (key: CommentKey, comment: ShownComment) => () => void;
  // Moves focus to it, at once while a diff shows it, or else once one does, after opening its file's
  // diff with `open`, unless that's what shows, or where what the file's to show of what's selected in
  // Commits isn't what the view does, or with `alone`, only once the view of just that file does. Where
  // the view shows only the file's bar, as it's marked as reviewed, that shows its diff instead. Where
  // the diff shows without it, as a collapsed one does, focus moves to its first hunk, or
  // its file's bar if it has none, until the diff shows it.
  toComment: (key: CommentKey, file: FileInto, open: () => void, alone?: boolean) => void;
  // Has the view of just the file show it, leaving focus where it is, once: at once while that shows it,
  // or else once it does, unless the returned function is called before.
  showComment: (key: CommentKey, file: FileInto) => () => void;
  // Moves focus to it, where it is in the view, once a diff shows it, or shows it again, as once it's
  // written, or an edit of it ends.
  backToComment: (key: CommentKey) => void;
  // Moves focus to it so at once while a diff shows it, and says whether one does, or else once one
  // does.
  stayOnComment: (key: CommentKey) => boolean;
  // Whether focus waits to move to it, once it shows.
  isAwaited: (key: CommentKey) => boolean;
  // Moves focus to the bar after the one at the place, 1, or before it, -1, and shows it. Past the
  // view's last bar, or before its first, while it crosses files, opens the next file, with focus
  // on its bar, or the one before, with focus on its last bar once it shows.
  toBarBy: (at: BarAt, step: 1 | -1) => void;
  // Moves focus to the next file's bar after the place, or the one before it, and shows it. Past
  // either end, while the view crosses files, opens the next file or the one before, with focus on
  // its bar.
  toFileBy: (at: BarAt, step: 1 | -1) => void;
  // Moves focus on from the hunk at the place to the next, 1, selecting its first line, or to the
  // one before, -1, selecting its last. Nothing past either end.
  toLinesBy: (at: BarAt, step: 1 | -1) => void;
  // Which ways focus moves on from the bar at the place, by a bar, a file or a hunk, as those move it.
  leadsOn: (at: BarAt, by: "bar" | "file" | "hunk") => readonly Way[];
  // Moves focus to the bar at the place, without scrolling the view to it, as once the pointer is
  // pressed on its hunk's lines.
  toBarAt: (at: BarAt) => void;
  // Moves focus to what's in sight, without scrolling the view: near the place, where it's given, to the
  // bar there, or its file's, and else to the first hunk's bar, or that of a file shown without any, or
  // else to the first of its bars, whichever it is.
  toSight: (near?: BarAt) => void;
  // Gives up moving focus to a file or group keys opened once it shows, as once the pointer is
  // pressed.
  abandon: () => void;
  // Tells that the view of what's open shows, with its bars, once its diffs are read, or why they
  // can't be, and what it shows of what's selected in Commits, until the returned function is
  // called, as once it no longer does.
  // With what scrolls it to its top, where it can be asked to, and says whether that shows all of the bar
  // with focus.
  shown: (view: Open, shows?: Selected, toTop?: () => boolean) => () => void;
  // Has the view asked for show its top, where it shows already, whatever else it was to show, or focus
  // was to move to, once that shows.
  showTop: (view: Into) => void;
  // Whether focus waits to move on: to the place held, once the action settles, or to a file keys
  // in the view opened past its bars, once it shows.
  waiting: () => boolean;
}

export function keyboardFocus(): KeyboardFocus {
  const stops = new Set<Stop>();
  const comments = new Map<CommentKey, ShownComment>();
  let pending: Pending | undefined;
  let showing: Showing | undefined;
  // What a view's to show, leaving focus where it is, once its diff shows it.
  let unshown: { key: CommentKey; file: FileInto } | undefined;

  function abandon(): void {
    pending = undefined;
  }

  const rows = rowFocus(abandon);
  const { across, ...files } = fileCrossing(stops);

  function ofFile(file: OpenFile): Stop[] {
    return inOrder(stops).filter((stop) => sameFile(stop.file, file));
  }

  // The file's first hunk, or its bar if it has none.
  function entry(file: OpenFile): Stop | undefined {
    const shown = ofFile(file);

    return shown.find(isHunk) ?? shown.find(({ at: [, bar] }) => bar === fileBar);
  }

  // The first hunk of the view's first file whose diff it shows, or that file's bar if it has none, or
  // where it shows none's, as they're all marked as reviewed, the first's bar, or without files, what the
  // view shows first over them, if anything.
  function first(): Stop | undefined {
    const bars = inOrder(stops).filter(({ file }) => file !== undefined);
    const file = (bars.find(({ unfold }) => unfold === undefined) ?? bars[0])?.file;

    return file === undefined ? inOrder(stops)[0] : entry(file);
  }

  // Moves focus to the comment in the file's diff, which shows, or while that shows without it, to its
  // first hunk, or its bar if it has none, until it shows it.
  function untilComment(key: CommentKey, file: OpenFile): void {
    const comment = comments.get(key);

    pending = undefined;

    if (comment === undefined) {
      moveTo(entry(file));
      pending = { bar: "comment", key, file: undefined };
    } else {
      comment.focus();
    }
  }

  function backToComment(key: CommentKey): void {
    pending = { bar: "comment", key, file: undefined, isBack: true };
  }

  function stayOnComment(key: CommentKey): boolean {
    const comment = comments.get(key);

    if (comment === undefined) {
      backToComment(key);

      return false;
    }

    pending = undefined;
    toComment(comment, true);

    return true;
  }

  // Moves focus to the next bar, or past the view's ends from the one at the place, if there's none, with
  // focus on the bar of the file opened then once it shows.
  function moveOn(next: Stop | undefined, at: BarAt, step: 1 | -1, bar: "file" | "last"): void {
    pending = undefined;

    if (next !== undefined) {
      moveTo(next);

      return;
    }

    for (const { next: file, open } of across(at, step)) {
      pending = { file, bar };
      open(file);
    }
  }

  // Shows what the view's to show, where its diff shows it.
  function showUnshown(): void {
    if (unshown === undefined || showing === undefined || !isOf(unshown.file, showing)) {
      return;
    }

    const comment = comments.get(unshown.key);

    if (comment !== undefined) {
      unshown = undefined;
      comment.show?.();
    }
  }

  // What's after the place, or before it, in the view.
  const beside = {
    bar: (at: BarAt, step: 1 | -1) => after(inOrder(stops), at, step),
    file: (at: BarAt, step: 1 | -1) => {
      const bars = inOrder(stops).filter((stop) => stop.at[1] === fileBar);

      return step === 1
        ? bars.find((stop) => compared(stop.at, at) > 0)
        : bars.findLast((stop) => compared(stop.at, at) < 0);
    },
    hunk: (at: BarAt, step: 1 | -1) => after(inOrder(stops).filter(isHunk), at, step),
  };

  // Moves focus into the view that shows, to its first hunk, or to what's over its diffs, once it shows
  // anything there, as until what's compared is read again, it shows what was.
  function enter({ bar, isCrossing = false }: { bar: IntoBar } & Into): void {
    const top = inOrder(stops).find(({ at: [file] }) => file === overDiffs);

    if (bar === "top" && top === undefined) {
      return;
    }

    const stop = bar === "top" ? top : first();

    pending = undefined;
    stop?.focus();

    if (!isCrossing || showing?.toTop?.() !== true) {
      stop?.show();
    }
  }

  // Moves focus into the view, at once while it shows, or else once it does, as until then it can have
  // a file's bar without its hunks.
  function toInto(into: { bar: IntoBar } & Into): void {
    pending = into;

    if (showing !== undefined && isInto(into, showing)) {
      enter(into);
    }
  }

  function toGroup(group?: GroupName, shows?: Selected, isCrossing = false): void {
    toInto({ bar: "first", group, shows, isCrossing });
  }

  const tabs = tabFocus({
    toFilter: rows.toFilter,
    toRow: rows.toRow,
    toDraft: () => {
      stayOnComment("draft");
    },
    toFirst: () => {
      toGroup();
    },
    abandon,
  });

  const { isHeld, ...place } = placeFocus(stops, abandon, () => {
    tabs.toSidebar("fallback");
  });

  return {
    ...rows,
    ...files,
    ...place,
    addStop: (stop) => {
      const remove = added(stops, stop);

      if (pending?.bar === "file" && sameFile(stop.file, pending.file) && stop.at[1] === fileBar) {
        pending = undefined;
        moveTo(stop);
      }

      return remove;
    },

    ...tabs,
    toFile: (file, open) => {
      const target = entry(file);

      if (target === undefined) {
        pending = { file, bar: "entry" };
        open();
      } else {
        pending = undefined;
        moveTo(target);
      }
    },
    toGroup,
    toOverview: () => {
      toInto({ bar: "top", group: "committed", shows: "commits" });
    },
    addComment: (key, comment) => {
      comments.set(key, comment);

      if (pending?.bar === "comment" && pending.key === key) {
        const { isBack = false } = pending;

        pending = undefined;
        toComment(comment, isBack);
      }

      if (unshown?.key === key) {
        unshown = undefined;
        comment.show?.();
      }

      return () => {
        if (comments.get(key) === comment) {
          comments.delete(key);
        }
      };
    },
    toComment: (key, file, open, alone = false) => {
      const inFile = showing !== undefined && isOf(file, showing);
      const inView = !alone && (showing === undefined || isListing(file, showing));

      const folded = inView ? ofFile(file).find(({ unfold }) => unfold !== undefined) : undefined;

      if (inFile || folded !== undefined || (inView && comments.has(key))) {
        folded?.unfold?.();
        untilComment(key, file);
      } else {
        pending = { bar: "comment", key, file };
        open();
      }
    },
    showComment: (key, file) => {
      const asked = { key, file };

      unshown = asked;
      showUnshown();

      return () => {
        if (unshown === asked) {
          unshown = undefined;
        }
      };
    },
    backToComment,
    stayOnComment,
    isAwaited: (key) => pending?.bar === "comment" && pending.key === key,
    toBarBy: (at, step) => {
      moveOn(beside.bar(at, step), at, step, step === 1 ? "file" : "last");
    },
    toFileBy: (at, step) => {
      moveOn(beside.file(at, step), at, step, "file");
    },
    toLinesBy: (at, step) => {
      pending = undefined;
      const next = beside.hunk(at, step);

      next?.focus();
      next?.enter?.(step === 1 ? "first" : "last");
    },
    leadsOn: (at, by) =>
      waysThat(
        (way) => beside[by](at, way) !== undefined || (by !== "hunk" && across(at, way).length > 0),
      ),
    toBarAt: (at) => {
      pending = undefined;
      inOrder(stops)
        .find((stop) => compared(stop.at, at) === 0)
        ?.focus();
    },
    toSight: (near) => {
      const bars = inOrder(stops);
      const nearby = near === undefined ? [] : [near, [near[0], fileBar] as const];
      const nearest = nearby.flatMap((at) => bars.filter((stop) => compared(stop.at, at) === 0));

      [...nearest, ...landings(bars), ...bars].some((stop) => stop.focusInSight());
    },
    abandon,
    waiting: () => isHeld() || crossing(pending),
    showTop: (view) => {
      pending = undefined;
      unshown = undefined;

      if (showing !== undefined && isInto(view, showing)) {
        showing.toTop?.();
      }
    },
    shown: (view, shows, toTop) => {
      const now = { view, shows, toTop };

      showing = now;
      showUnshown();

      if (pending?.bar === "last" || pending?.bar === "entry") {
        const { file, bar } = pending;

        if (sameFile(file, view)) {
          pending = undefined;
          moveTo(bar === "last" ? ofFile(file).at(-1) : entry(file));
        }
      }

      if (pending?.bar === "comment" && isOf(pending.file, now)) {
        untilComment(pending.key, pending.file);
      }

      if ((pending?.bar === "first" || pending?.bar === "top") && isInto(pending, now)) {
        enter(pending);
      }

      return () => {
        if (showing === now) {
          showing = undefined;
        }
      };
    },
  };
}

// The panel's, which its sidebar and diff share.
export const KeyboardFocusContext = createContext(keyboardFocus());
