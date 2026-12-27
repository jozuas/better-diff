import { createContext } from "react";

import { added } from "./added";

// Where in a text box the caret is, or what's selected in it starts and ends.
export interface Caret {
  start: number;
  end: number;
}

// Whether the box of what's being written in a view, which has one, shows, and focus is in it: while
// it is, what the view shows stays, and once the box goes from the page with focus in it, other than by
// the person's own doing, as an agent's commit takes its line from the diff that shows, focus is lost,
// until the box shows again, or that's given up. What's typed on meanwhile is typed into what's being
// written.
export interface BoxFocus {
  subscribe: (listener: () => void) => () => void;
  isShown: () => boolean;
  // Whether focus is in the box, or lost, as it's back in it once that shows again.
  isHeld: () => boolean;
  isLost: () => boolean;
  shows: () => void;
  // The box goes from the page, with the caret there, where it has focus.
  goes: (caret: Caret | undefined) => void;
  // Focus is in the box, or the person has moved it on, or left the box, or getting it back is given up.
  enter: () => void;
  leave: () => void;
  // Where the caret was, while focus is lost, which what's typed meanwhile moves.
  caret: () => Caret | undefined;
  moves: (caret: Caret) => void;
}

interface State {
  isShown: boolean;
  isIn: boolean;
  lost: Caret | undefined;
}

export function boxFocus(): BoxFocus {
  const listeners = new Set<() => void>();
  let now: State = { isShown: false, isIn: false, lost: undefined };

  function put(next: Partial<State>): void {
    now = { ...now, ...next };

    for (const listener of listeners) {
      listener();
    }
  }

  return {
    subscribe: (listener) => added(listeners, listener),
    isShown: () => now.isShown,
    isHeld: () => now.isIn || now.lost !== undefined,
    isLost: () => now.lost !== undefined,
    shows: () => {
      put({ isShown: true });
    },
    goes: (caret) => {
      put({ isShown: false, isIn: false, lost: now.isIn ? caret : now.lost });
    },
    enter: () => {
      put({ isIn: true, lost: undefined });
    },
    leave: () => {
      put({ isIn: false, lost: undefined });
    },
    caret: () => now.lost,
    moves: (caret) => {
      put({ lost: now.lost && caret });
    },
  };
}

// The panel's, around all that shows what's being written.
export const BoxFocusContext = createContext(boxFocus());

// What a key that types a character does, or takes back the one before the caret, or what's selected,
// typed into a text with the caret there: the text then, and the caret in it. Undefined for any other.
export function typedInto(
  text: string,
  { start, end }: Caret,
  key: string,
): { text: string; caret: Caret } | undefined {
  const before = text.slice(0, start);
  const after = text.slice(end);

  if (/^.$/u.test(key)) {
    const at = start + key.length;

    return { text: before + key + after, caret: { start: at, end: at } };
  }

  if (key !== "Backspace") {
    return undefined;
  }

  const kept = start === end ? before.replace(/[^]$/u, "") : before;

  return { text: kept + after, caret: { start: kept.length, end: kept.length } };
}
