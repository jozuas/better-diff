// Stryker disable all: this module imports react-native, which Vitest can't load.
import { createContext } from "react";
import { Platform } from "react-native";

import { boxOffset } from "./box-offset";
import { rectOf, scrollToOffset } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
declare function requestAnimationFrame(task: () => void): void;

// What's under a line of a diff, by its element's id, and the line's, where it's under one.
export interface UnderLine {
  box: string;
  line: string | undefined;
}

// What scrolls a view to show what's under a line of one of its diffs: until a diff gives its own,
// nothing.
export const ShowBoxContext = createContext<(shown: UnderLine) => void>(() => {});

// The line what's rendered is under, by its element's id.
export const LineAboveContext = createContext<string | undefined>(undefined);

// How many frames what's shown is kept in place for, as the lines around it, whose heights are only
// guessed at until they're near the view, take their own.
const settlingFrames = 12;

// Scrolls the element with the id `container` to show what's under a line, and the line, below the
// margin at its top, which bars stuck there take, and keeps them there as the lines around them, and
// the bars, are measured.
export function scrollToBox(
  container: string,
  shown: UnderLine,
  margin: () => number,
  frames = settlingFrames,
): void {
  const { box, line } = shown;
  const { height: room } = rectOf(container);
  const { y, height } = rectOf(box);
  const above = line === undefined ? 0 : y - rectOf(line).y;

  scrollToOffset(container, box, boxOffset({ room, bars: margin(), above, height }));

  if (Platform.OS === "web" && frames > 0) {
    requestAnimationFrame(() => {
      scrollToBox(container, shown, margin, frames - 1);
    });
  }
}
