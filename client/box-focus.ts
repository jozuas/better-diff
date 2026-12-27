import { createContext } from "react";

import { added } from "./added";
import type { CommentKey } from "./focus-into";

// Where in a text box the caret is, or what's selected in it starts and ends.
export interface Caret {
  start: number;
  end: number;
}

// A box under a line: that of what's being written, of which a view has one, or a comment, a reply or a
// thread, by its key, and the element's id, as more than one can have the same.
interface UnderLine {
  key: CommentKey;
  id: string;
}

// How focus was in a box as that went from the page: with the caret there, in what's being written, or as
// it was the last to have it in the panel, while it's away from there, as on Paseo's own button that
// commits.
interface Leaving {
  caret: Caret | undefined;
  isAway: boolean;
}

// What had focus as it went from the page, and how.
export interface Gone extends Leaving {
  key: CommentKey;
}

// Which box under a line focus is in, in the panel, or was in as it left that: while it is, what the view
// shows stays, and once the box goes from the page with it, other than by the person's own doing, as an
// agent's commit takes its line from the diff that shows, it's lost, until a box takes focus again, or
// that's given up. What's typed on meanwhile is typed into what's being written, where that had it.
export interface BoxFocus {
  subscribe: (listener: () => void) => () => void;
  // Whether the box of what's being written shows.
  isShown: () => boolean;
  // Whether focus is in a box, or lost, as it's back in it once that shows again.
  isHeld: () => boolean;
  lost: () => Gone | undefined;
  shows: () => void;
  // The box goes from the page, and how focus was in it, where it was.
  goes: (box: UnderLine, leaving: Leaving | undefined) => void;
  // Focus is in the box, or the person has moved it on, or left the box, or getting it back is given up.
  enter: (box: UnderLine) => void;
  leave: () => void;
  // The person has the view show something else, which leaves any box but that of what's being written.
  opens: () => void;
  // Where the caret was, while focus is lost, which what's typed meanwhile moves.
  caret: () => Caret | undefined;
  moves: (caret: Caret) => void;
}

interface State {
  isShown: boolean;
  isIn: UnderLine | undefined;
  lost: Gone | undefined;
}

export function boxFocus(): BoxFocus {
  const listeners = new Set<() => void>();
  let now: State = { isShown: false, isIn: undefined, lost: undefined };

  function put(next: Partial<State>): void {
    now = { ...now, ...next };

    for (const listener of listeners) {
      listener();
    }
  }

  function leave(): void {
    put({ isIn: undefined, lost: undefined });
  }

  return {
    subscribe: (listener) => added(listeners, listener),
    isShown: () => now.isShown,
    isHeld: () => now.isIn !== undefined || now.lost !== undefined,
    lost: () => now.lost,
    shows: () => {
      put({ isShown: true });
    },
    goes: ({ key, id }, leaving) => {
      const isShown = now.isShown && key !== "draft";

      if (now.isIn?.id === id) {
        put({ isShown, isIn: undefined, lost: leaving && { key, ...leaving } });
      } else {
        put({ isShown });
      }
    },
    enter: (box) => {
      put({ isIn: box, lost: undefined });
    },
    leave,
    opens: () => {
      if ((now.isIn ?? now.lost)?.key !== "draft") {
        leave();
      }
    },
    caret: () => now.lost?.caret,
    moves: (caret) => {
      put({ lost: now.lost && { ...now.lost, caret } });
    },
  };
}

// The panel's, around all that shows what's being written.
export const BoxFocusContext = createContext(boxFocus());

// Where the caret goes in a text as its start is taken out from before it, and that's left: undefined where
// the text didn't end with that.
export function caretLeft(text: string, { start, end }: Caret, left: string): Caret | undefined {
  const cut = text.length - left.length;

  return text.endsWith(left)
    ? { start: Math.max(0, start - cut), end: Math.max(0, end - cut) }
    : undefined;
}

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
