import { createContext } from "react";

// What's been said, each apart from the others, so that what's said again is read out again.
interface Saying {
  id: number;
  text: string;
}

// What has a screen reader read out what happens, in the region opened last, as the review's is over the
// panel's, which it reads nothing out of meanwhile.
export interface Announcer {
  // Has the text read out, after what's being read.
  say: (text: string) => void;
  // Has what's said from then on read out in the region with the ID, until the returned function is called.
  open: (region: string) => () => void;
  // The last of what's been said in the region, the same list until more is.
  saidIn: (region: string) => readonly Saying[];
  // Calls the listener each time something's said, until the returned function is called.
  subscribe: (listener: () => void) => () => void;
}

// How much of what's been said a region keeps, as what's said at once, as that a comment's saved and the
// lines selected again then, is each read out.
const kept = 3;

const nothing: readonly Saying[] = [];

export function announcer(): Announcer {
  const regions = new Map<string, readonly Saying[]>();
  const listeners = new Set<() => void>();
  let last = 0;

  return {
    say: (text) => {
      const region = [...regions].at(-1);

      if (region !== undefined) {
        const [id, said] = region;

        // Stryker disable next-line AssignmentOperator: counted down, each is apart from the others too.
        last += 1;
        regions.set(id, [...said, { id: last, text }].slice(-kept));

        for (const listener of listeners) {
          listener();
        }
      }
    },
    open: (region) => {
      regions.set(region, nothing);

      return () => {
        regions.delete(region);
      };
    },
    saidIn: (region) => regions.get(region) ?? nothing,
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// The panel's.
export const AnnouncerContext = createContext(announcer());
