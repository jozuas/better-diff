import type { ReactElement } from "react";
import { useContext } from "react";

import { startedOn } from "./commenting";
import type { NumberedFile } from "./comments";
import { diffHintsIn } from "./diff-hints";
import { KeyboardFocusContext } from "./focus";
import type { BarAt } from "./focus";
import type { OpenFile } from "./groups";
import { ListShownContext } from "./hint-store";
import { isTallerThanView } from "./in-sight";
import type { Hint } from "./key-hints";
import { Hinted } from "./key-strip";
import { kindsOf, reachOf } from "./line-cursor";
import { numberLines } from "./lines";
import type { RunShown } from "./lines";
import { markingText, MarksContext } from "./marks";
import { unchangedAction } from "./runs";
import type { LineRange } from "./selection";
import type { Bar } from "./shortcuts";
import { waysThat } from "./ways";
import { onMac } from "./web";

interface HunkHintsProps {
  focused: boolean;
  hunk: Parameters<typeof numberLines>[0];
  // Its file, with how the review numbers its lines, or undefined while they can't be commented on.
  commented: NumberedFile | undefined;
  // Where its bar is, that bar and the view, by their ids, and how far below the view's top the bar
  // stays, under its file's, if it does.
  at: BarAt;
  bar: string;
  view: string;
  stuckBelow: number | undefined;
  // The lines selected in it, if any.
  selection: LineRange | undefined;
  // Its actions, those of its lines selected, while it has any, and its file's.
  bars: { hunk: Bar; lines: Bar | undefined; file: Bar | undefined };
  // How many unchanged lines are before it, and how they show, and whether there are any in the file.
  unchanged: number;
  unchangedShown: RunShown;
  hasUnchanged: boolean;
  // What marks its file as reviewed, while it can be marked.
  onReviewed: (() => void) | undefined;
  file: OpenFile;
}

// A hunk's bar's hints, or its selected lines' while it has any.
export function HunkHints(props: HunkHintsProps): ReactElement {
  const { focused, hunk, commented, at, selection, bars, file } = props;
  const { unchanged, unchangedShown, hasUnchanged, onReviewed } = props;
  const list = useContext(ListShownContext);
  const focus = useContext(KeyboardFocusContext);
  const { marked } = useContext(MarksContext);

  const keys = {
    file: bars.file,
    list,
    mark: onReviewed && markingText(marked, file.group, [file.path]),
    more: unchangedAction(unchanged, unchangedShown) !== undefined,
    moreFile: hasUnchanged,
  };

  function ofHunk(): Hint[] {
    return diffHintsIn.hunkBar(
      {
        ...keys,
        part: bars.hunk,
        moves: focus.leadsOn(at, "bar"),
        files: focus.leadsOn(at, "file"),
        isTall: isTallerThanView(props),
      },
      onMac(),
    );
  }

  function ofLines(lines: Bar, selected: LineRange): Hint[] {
    const { widens, moves, crosses } = reachOf(kindsOf(hunk), selected);
    const hunks = focus.leadsOn(at, "hunk");

    return diffHintsIn.lines(
      {
        ...keys,
        part: lines,
        moves: waysThat((way) => moves.includes(way) || hunks.includes(way)),
        files: focus.leadsOn(at, "file"),
      },
      {
        commentable: startedOn(commented, numberLines(hunk), selected) !== undefined,
        widens,
        crosses,
      },
      onMac(),
    );
  }

  return (
    <Hinted
      focused={focused}
      hints={() =>
        bars.lines === undefined || selection === undefined
          ? ofHunk()
          : ofLines(bars.lines, selection)
      }
    />
  );
}
