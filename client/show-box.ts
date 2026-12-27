// Stryker disable all: this module imports react-native, which Vitest can't load.
import { createContext } from "react";
import { Platform } from "react-native";

import { boxOffset, wholeOffset } from "./box-offset";
import { rectOf, scrollIntoView, scrollToOffset } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
declare function requestAnimationFrame(task: () => void): void;

// What's under a line of a diff, by its element's id, and the line's, where it's under one.
export interface UnderLine {
  box: string;
  line: string | undefined;
  // Whether it's moved no further than it takes to show all of it, rather than to the view's middle.
  isNear?: boolean;
}

// What scrolls a view to show what's under a line of one of its diffs: until a diff gives its own, as in
// the sidebar, no further than it takes, for what's to be shown so.
export const ShowBoxContext = createContext<(shown: UnderLine) => void>(({ box, isNear }) => {
  if (isNear === true) {
    scrollIntoView(box);
  }
});

// The line what's rendered is under, by its element's id.
export const LineAboveContext = createContext<string | undefined>(undefined);

// How many frames what's shown is kept in place for, as the lines around it, whose heights are only
// guessed at until they're near the view, take their own.
const settlingFrames = 12;

// How far below the top of the element with the id `container` what's under a line is to show, below the
// margin at its top, which bars stuck there take.
function offsetOf(container: string, { box, line, isNear }: UnderLine, bars: number): number {
  const { y: start, height: room } = rectOf(container);
  const { y, height } = rectOf(box);

  if (isNear === true) {
    return wholeOffset({ room, bars, top: y - start, height });
  }

  return boxOffset({ room, bars, above: line === undefined ? 0 : y - rectOf(line).y, height });
}

// Scrolls the element with the id `container` to show what's under a line, and the line, below the
// margin at its top, which bars stuck there take, and keeps them there as the lines around them, and
// the bars, are measured.
export function scrollToBox(
  container: string,
  shown: UnderLine,
  margin: () => number,
  frames = settlingFrames,
): void {
  scrollToOffset(container, shown.box, offsetOf(container, shown, margin()));

  if (Platform.OS === "web" && frames > 0) {
    requestAnimationFrame(() => {
      scrollToBox(container, shown, margin, frames - 1);
    });
  }
}
