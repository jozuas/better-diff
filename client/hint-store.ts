import { createContext } from "react";

import { viewSettings } from "../shared/settings";
import type { Hint, InReview, Needed } from "./key-hints";
import type { SidebarTab } from "./tab-state";

// Which of what some keys act on the panel has.
type Having = Readonly<Partial<Record<Needed, boolean>>>;

// The hints the panel shows: those of the place focus is in, by what showed them, but for those of
// keys that act on what it hasn't, and what hears them change.
export interface KeyHints {
  // Shows the hints of the owner with the id, in place of any others.
  show: (owner: string, shown: readonly Hint[]) => void;
  // Shows none, if the hints shown are those of the owner with the id.
  hide: (owner: string) => void;
  // Tells whether the panel has some of what some keys act on now: none of it until it's told.
  having: (now: Having) => void;
  // Tells which button asks its question now, if one does, and the hints of what takes that back, which
  // show after that of the key that presses the button again, before the others, while they've one.
  asking: (button: string | undefined, keeping: readonly Hint[]) => void;
  // The hints shown, the same list until they change.
  state: () => readonly Hint[];
  // Calls the listener each time the hints change, until the returned function is called.
  subscribe: (listener: () => void) => () => void;
}

const none: readonly Hint[] = [];

// The hints of keys that do something while the panel has that.
function holding(hints: readonly Hint[], having: Having): readonly Hint[] {
  return hints.filter(({ needs }) => needs === undefined || having[needs] === true);
}

function written(shown: readonly Hint[]): string {
  return JSON.stringify(shown.map(({ keys, does, needs, button }) => [keys, does, needs, button]));
}

// The hints while the button asks its question: first the one of the key that presses it again, if it's
// among them, and then what takes the question back, in place of what else its keys do.
function answering(
  hints: readonly Hint[],
  asking: string | undefined,
  keeping: readonly Hint[],
): readonly Hint[] {
  const again = hints.filter(({ button }) => button !== undefined && button === asking);

  if (again.length === 0) {
    return hints;
  }

  const first = [...again, ...keeping];

  return [...first, ...hints.filter(({ keys }) => first.every((each) => each.keys !== keys))];
}

export function keyHints(): KeyHints {
  let shownBy: string | undefined;
  let hints = none;
  let has: Having = {};
  // The button that asks its question, and what takes that back.
  let armed: string | undefined;
  let keeps = none;
  // Those of the hints that hold, as they show.
  let shown = none;
  const listeners = new Set<() => void>();

  function change(next: readonly Hint[]): void {
    shown = next;

    for (const listener of listeners) {
      listener();
    }
  }

  function shownNow(): readonly Hint[] {
    return answering(holding(hints, has), armed, keeps);
  }

  // Shows those that hold now, if they aren't the ones shown.
  function settle(): void {
    const now = shownNow();

    if (written(now) !== written(shown)) {
      change(now);
    }
  }

  return {
    show: (owner, next) => {
      if (shownBy !== owner || written(hints) !== written(next)) {
        shownBy = owner;
        hints = next;
        change(shownNow());
      }
    },
    hide: (owner) => {
      if (shownBy === owner) {
        shownBy = undefined;
        hints = none;
        change(none);
      }
    },
    having: (now) => {
      has = { ...has, ...now };
      settle();
    },
    asking: (button, keeping) => {
      armed = button;
      keeps = keeping;
      settle();
    },
    state: () => shown,
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// Which of the sidebar's tabs keys show, of those it has, by which shows, if it has them: the others,
// and while it's hidden, that one too. Without tabs, it lists what Files does.
export function tabsToShow(
  { list, hidden }: { list: SidebarTab | undefined; hidden: boolean },
  hasPull: boolean,
): Record<SidebarTab, boolean> {
  const hasTabs = list !== undefined;
  const shows = hidden ? undefined : (list ?? "files");

  return {
    files: shows !== "files",
    commits: hasTabs && shows !== "commits",
    pull: hasTabs && hasPull && shows !== "pull",
  };
}

// The panel's, which the places focus is in show their hints with.
export const KeyHintsContext = createContext(keyHints());

// The keys that work from anywhere in the review, which it gives what's in it.
// Stryker disable next-line ObjectLiteral,StringLiteral: what reads them shows in the review, which gives its own.
export const InReviewContext = createContext<InReview>({ submits: none, leaves: "Close" });

// Whether the panel shows its strip of keys, as the settings say, and until they do, as they start.
export const KeysShownContext = createContext(viewSettings.schema.parse({}).showKeys);

// Which of the sidebar's tabs shows, while it has them, which the hints name what it lists by.
export const ListShownContext = createContext<SidebarTab | undefined>(undefined);
