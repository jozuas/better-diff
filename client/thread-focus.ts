import { createContext } from "react";

// The thread of the pull request that has focus, by its ID, under its line or in the sidebar, until
// focus goes to something else in the panel, and what hears it change.
export interface ThreadFocus {
  state: () => string | undefined;
  subscribe: (listener: () => void) => () => void;
  // Focus is on what's of the thread, or on what's of none.
  on: (thread: string | undefined) => void;
}

export function threadFocus(): ThreadFocus {
  const listeners = new Set<() => void>();
  let focused: string | undefined;

  return {
    state: () => focused,
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    on: (thread) => {
      if (thread !== focused) {
        focused = thread;

        for (const listener of listeners) {
          listener();
        }
      }
    },
  };
}

// The panel's, around all that shows threads.
export const ThreadFocusContext = createContext(threadFocus());

// What focus can be on, as the page has it.
export interface Marked {
  closest?: (selectors: string) => Marked | null;
  readonly dataset?: Readonly<Record<string, string | undefined>>;
}

const threadMark = "thread:";

// The ID of the thread that what focus is on is of, if any, by what marks it, as marked.ts has that:
// its key.
export function markedThread(target: Marked | null): string | undefined {
  return target
    ?.closest?.(`[data-visit^="${threadMark}"]`)
    ?.dataset?.["visit"]?.slice(threadMark.length);
}
