import * as fc from "fast-check";

import { fileBar, keyboardFocus } from "../client/focus";
import type { BarAt, KeyboardFocus } from "../client/focus";
import { overDiffs } from "../client/focus-stops";
import type { GroupName } from "../client/groups";
import type { SidebarTab } from "../client/tab-state";

// A bar of a diff, as the panel's keyboard focus has it.
type Stop = Parameters<KeyboardFocus["addStop"]>[0];

// A panel's keyboard focus, and what's done to what it moves focus to.
interface Recorded {
  done: string[];
  focus: KeyboardFocus;
  // A bar at the place, of the file at the path in the group.
  stop: (place: BarAt, path?: string, group?: GroupName) => Stop;
  // Adds bars at the places, of files named by their indices.
  add: (...places: BarAt[]) => (() => void)[];
  // Adds what's over the view's diffs, in so many parts.
  addOver: (parts: number) => void;
  // A row, heading or filter by the name, which is done once focus moves to it.
  named: (name: string) => { focus: () => void };
}

// A panel's keyboard focus, and what's been done to what it moves focus to, in order: each bar's by
// its place, and each row's, heading's and filter's by its name. The bars are in sight, unless
// it's given which are.
export function recorded(inSight: (place: BarAt) => boolean = () => true): Recorded {
  const done: string[] = [];
  const focus = keyboardFocus();

  function stop(place: BarAt, path = String(place[0]), group: GroupName = "modified"): Stop {
    const name = place.join(",");

    return {
      file: { group, path },
      at: place,
      focus: () => {
        done.push(`focus ${name}`);
      },
      focusInSight: () => {
        const isInSight = inSight(place);

        if (isInSight) {
          done.push(`focus ${name}`);
        }

        return isInSight;
      },
      show: () => {
        done.push(`show ${name}`);
      },
      enter: (end) => {
        done.push(`enter ${name} ${end}`);
      },
    };
  }

  function add(...places: BarAt[]): (() => void)[] {
    return places.map((place) => focus.addStop(stop(place)));
  }

  function addOver(parts: number): void {
    for (const part of Array.from({ length: parts }).keys()) {
      const { at, focus: toPart, focusInSight, show } = stop([overDiffs, part]);

      focus.addStop({ at, focus: toPart, focusInSight, show });
    }
  }

  function named(name: string) {
    return {
      focus: () => {
        done.push(name);
      },
    };
  }

  return { done, focus, stop, add, addOver, named };
}

// Has the sidebar show the tab, Files unless it's given, hidden or not, with what's done to it recorded.
export function addSidebar(
  focus: KeyboardFocus,
  done: string[],
  tab: SidebarTab = "files",
  hidden = true,
): void {
  focus.addSidebar({
    tab,
    hidden,
    toOpen: () => {
      done.push(`open in ${tab}`);
    },
    toListed: (key) => {
      done.push(`listed ${key}`);
    },
    toButton: () => {
      done.push("button");
    },
    show: () => {
      done.push("show the sidebar");
    },
  });
}

// Has the view open the file the sidebar lists after a file, "next", or before it, "previous", as
// a view of one file does, with what it opens recorded.
export function crossing(focus: KeyboardFocus, done: string[]): void {
  focus.addCrossing();
  focus.addListed({
    listed: ({ group }, step) => ({ group, path: step === 1 ? "next" : "previous" }),
    open: ({ path }) => {
      done.push(`open ${path}`);
    },
  });
}

export function shown(place: BarAt): string[] {
  return [`focus ${place.join(",")}`, `show ${place.join(",")}`];
}

// The places of a view's bars, each a file's index and the bar's own in the file, in the order
// they're added: the file's bar, its mode change's and its hunks'.
export const places = fc.uniqueArray(fc.tuple(fc.nat(3), fc.integer({ min: fileBar, max: 3 })), {
  selector: (place) => place.join(","),
  minLength: 1,
});
