import type { BarAt } from "./focus";
import { settled } from "./focus-held";
import { compared, inOrder, landings } from "./focus-stops";
import type { Stop } from "./focus-stops";

// Where focus moves on to in a view once the bar that had it is gone, as an action or an agent's change
// takes away what that was of: what takes its place, or else the last there is, without scrolling the view
// to it.
export interface PlaceFocus {
  // Holds the place, in the order of the hunks, and of the bars of files shown without any, of the
  // first one at the place or after it, as an action runs from a bar there.
  hold: (at: BarAt) => void;
  // Once no action is `busy` and the view shows a hunk or a bar to move focus to, moves focus to the
  // one in the place held, or the last, if nothing has focus, as once the bar of what the action
  // ran on is gone, and lets go of the place. In a view that `isEmpty`, and so never shows any, as once
  // the action left no changes, moves it to the sidebar.
  settle: (busy: boolean, unfocused: boolean, isEmpty?: boolean) => void;
  // Moves focus at once to the first such one at the place or after it, or the last, if there's one.
  toPlace: (at: BarAt) => void;
}

// Among the bars the view shows. Has `abandon` give up moving focus anywhere else first, as it moves at
// once, and `toSidebar` move it there.
export function placeFocus(
  stops: ReadonlySet<Stop>,
  abandon: () => void,
  toSidebar: () => void,
): PlaceFocus & { isHeld: () => boolean } {
  // The index of the place held among the landings, while one is.
  let held: number | undefined;

  function landed(): Stop[] {
    return landings(inOrder(stops));
  }

  return {
    hold: (at) => {
      held = landed().filter((stop) => compared(stop.at, at) < 0).length;
    },
    settle: (busy, unfocused, isEmpty = false) => {
      const shown = landed();
      const sidebar = isEmpty ? { focus: toSidebar } : undefined;

      held = settled(
        held,
        { busy, unfocused },
        {
          // The one in the place held, or the last, while the view shows any.
          find: (index) => shown.at(Math.min(index, shown.length - 1)) ?? sidebar,
          land: (stop) => {
            stop.focus();
          },
        },
      );
    },
    toPlace: (at) => {
      const shown = landed();

      abandon();
      (shown.find((stop) => compared(stop.at, at) >= 0) ?? shown.at(-1))?.focus();
    },
    isHeld: () => held !== undefined,
  };
}
