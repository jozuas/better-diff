// Stryker disable all: this module imports react-native, which Vitest can't load.
import { Platform } from "react-native";

import type { Point } from "./menu";
import { commentsMarked, isBackward, selectRange } from "./text-selection";
import type { PageNode, PageRange, PageSelection } from "./text-selection";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageFragment {
  readonly textContent: string | null;
  querySelectorAll: (selectors: string) => Iterable<{ remove: () => void }>;
}

interface HeldRange extends PageRange {
  readonly collapsed: boolean;
  cloneRange: () => HeldRange;
  cloneContents: () => PageFragment;
  getBoundingClientRect: () => { readonly left: number; readonly top: number };
}

interface HeldSelection extends PageSelection {
  getRangeAt: (index: number) => HeldRange;
}

declare const document: { getSelection: () => HeldSelection | null };

// The page's text selection, if it has any.
function someSelected(): HeldSelection | undefined {
  const selection = Platform.OS === "web" ? document.getSelection() : null;

  return selection === null || selection.isCollapsed || selection.rangeCount === 0
    ? undefined
    : selection;
}

// The page's text selection as it is, which tells it apart from another, as of lines that say the
// same: the text it has, as copying it copies it, and where it starts and ends. And where it is on
// the page, from which it can have moved by the time it's looked for again.
export interface SelectionMark {
  readonly text: string;
  readonly anchor: PageNode | null;
  readonly anchorOffset: number;
  readonly focus: PageNode | null;
  readonly focusOffset: number;
  readonly at: Point;
}

// The page's text selection as it is now, if it has any, though it can have no text, as one of
// empty lines has none.
export function selectionMark(): SelectionMark | undefined {
  const selection = someSelected();

  if (selection === undefined) {
    return undefined;
  }

  const { left, top } = selection.getRangeAt(0).getBoundingClientRect();

  return {
    text: selection.toString(),
    anchor: selection.anchorNode,
    anchorOffset: selection.anchorOffset,
    focus: selection.focusNode,
    focusOffset: selection.focusOffset,
    at: { x: left, y: top },
  };
}

// The mark of the page's text selection as it is now, if it's still as it was when marked, but for
// where on the page it is.
export function markedStill(mark: SelectionMark): SelectionMark | undefined {
  const now = selectionMark();

  return now !== undefined &&
    now.text === mark.text &&
    now.anchor === mark.anchor &&
    now.anchorOffset === mark.anchorOffset &&
    now.focus === mark.focus &&
    now.focusOffset === mark.focusOffset
    ? now
    : undefined;
}

// What the lines in the range say, with their numbers, but for the comments under them.
function linesIn(range: HeldRange): string | null {
  const lines = range.cloneContents();

  for (const comments of lines.querySelectorAll(commentsMarked)) {
    comments.remove();
  }

  return lines.textContent;
}

// The page's text selection as it is, which the returned function makes again, as once a text field
// that took focus, whose own is the page's then, is gone. Not once the lines it has say something
// else, as an action on them would act on others than were selected.
export function selectionReturner(): () => void {
  const selection = someSelected();

  if (selection === undefined) {
    return () => {};
  }

  // The page keeps it around what it has, as what's around that changes.
  const range = selection.getRangeAt(0).cloneRange();
  const backward = isBackward(selection, range);
  const lines = linesIn(range);

  return () => {
    if (!range.collapsed && linesIn(range) === lines) {
      selectRange(range, backward);
    }
  };
}
