import type { ListPlace } from "./list-focus";
import { passing } from "./passing";
import type { PullFocus } from "./pull-focus";
import type { Beside } from "./pull-hints";
import type { PullPlace } from "./thread-sections";
import { waysThat } from "./ways";

// What moves focus from a place in the pull request's tab: to what's after it, 1, or before it, -1, and to
// the section's heading there.
interface MovesFrom {
  onStep: (by: 1 | -1) => void;
  onSection: (by: 1 | -1) => void;
}

// What keys move focus through the pull request's tab with.
export interface PullMoving {
  focus: PullFocus;
  movesFrom: (place: PullPlace) => MovesFrom;
  // Which ways those move it anywhere from the place.
  leadsFrom: (place: PullPlace) => Beside;
  // Moves focus to the place, showing what's there as keys that reach it do.
  to: (place: ListPlace) => void;
  // Shows what's at the place keys moved focus to last, if it's still to show, as once a key's let go,
  // and no longer does.
  flush: () => void;
  dispose: () => void;
}

// How many milliseconds after keys moved focus to what's listed it shows, though no key's let go.
const pause = 200;

// Moves focus through the tab, and has `onReach` show what it reaches once keys stop moving it on, as
// while one's held down.
export function pullMoving(focus: PullFocus, onReach: (place: ListPlace) => void): PullMoving {
  const passed = passing<ListPlace, ListPlace>(onReach, pause);

  function to(place: ListPlace | undefined): void {
    if (place !== undefined) {
      focus.to(place);
      passed.pass(place);
    }
  }

  return {
    focus,
    movesFrom: (place) => ({
      onStep: (by) => {
        to(focus.stepFrom(place, by));
      },
      onSection: (by) => {
        to(focus.headingFrom(place, by));
      },
    }),
    leadsFrom: (place) => ({
      moves: waysThat((by) => focus.stepFrom(place, by) !== undefined),
      sections: waysThat((by) => focus.headingFrom(place, by) !== undefined),
    }),
    to,
    flush: passed.flush,
    dispose: passed.dispose,
  };
}
