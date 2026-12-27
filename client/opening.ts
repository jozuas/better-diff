import type { AgentsShown } from "./agent-items";

// What opens something that's shown once what it lists has been read.
export interface Opening {
  // Reads it, and shows it, unless it's been given up since, or it's being opened again.
  open: <Read>(read: () => Promise<Read>, onRead: (read: Read) => void) => Promise<void>;
  giveUp: () => void;
}

export function opening(): Opening {
  let last = new AbortController();

  return {
    open: async (read, onRead) => {
      last.abort();

      const own = new AbortController();

      last = own;

      const found = await read();

      if (!own.signal.aborted) {
        onRead(found);
      }
    },
    giveUp: () => {
      last.abort();
    },
  };
}

// What can be measured where it shows, as a view can.
interface Measured {
  measureInWindow: (onMeasured: (x: number, y: number, width: number) => void) => void;
}

// Where what opens above a button goes, at its top right corner, and when that was, if there is one.
export type Place = Pick<AgentsShown, "point" | "now">;

export async function placeAbove(button: Measured | null): Promise<Place | undefined> {
  if (button === null) {
    return undefined;
  }

  const place = await new Promise<Place>((resolve) => {
    button.measureInWindow((x, y, width) => {
      resolve({ point: { x: x + width, y }, now: Date.now() });
    });
  });

  return place;
}
