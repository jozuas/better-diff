// Stryker disable all: this module imports react-native, which Vitest can't load.
import { createContext } from "react";
import { Platform } from "react-native";

import { rectOf, scrollToOffset } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
declare function requestAnimationFrame(task: () => void): void;

// What scrolls a view to show what's under a line of one of its diffs, by its element's id: until a
// diff gives its own, nothing.
export const ShowBoxContext = createContext<(id: string) => void>(() => {});

// How far below the bars stuck at a view's top what's taller than the view shows from, so that the
// ring around it does too.
const ringRoom = 4;

// How many frames what's shown is kept in place for, as the lines around it, whose heights are only
// guessed at until they're near the view, take their own.
const settlingFrames = 12;

// Scrolls the element with the id `container` to show the element with the id `target` in the middle
// of what's below the margin at its top, which bars stuck there take, or from its top, where it's
// taller than that, and keeps it there as the lines around it, and the bars, are measured.
export function scrollToMiddle(
  container: string,
  target: string,
  margin: () => number,
  frames = settlingFrames,
): void {
  const { height: room } = rectOf(container);
  const { height } = rectOf(target);
  const top = margin();

  scrollToOffset(container, target, top + Math.max(ringRoom, (room - top - height) / 2));

  if (Platform.OS === "web" && frames > 0) {
    requestAnimationFrame(() => {
      scrollToMiddle(container, target, margin, frames - 1);
    });
  }
}
