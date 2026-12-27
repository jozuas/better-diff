import type { Cursor } from "./line-cursor";
import type { Side } from "./side-by-side";

// Which of a hunk's lines are marked, if any, as those of a thread on several of them are while it
// has focus or the pointer, and what hears each time that changes. Only the lines marked before and
// after are rendered again for it.
export interface MarkedLines {
  // The same object until others are.
  lines: () => Cursor | undefined;
  // Marks the lines, rather than any marked before, until the returned function is called.
  mark: (lines: Cursor) => () => void;
  subscribe: (listener: () => void) => () => void;
}

export function markedLines(): MarkedLines {
  let marks: readonly Cursor[] = [];
  const listeners = new Set<() => void>();

  function change(next: readonly Cursor[]): void {
    marks = next;

    for (const listener of listeners) {
      listener();
    }
  }

  return {
    lines: () => marks.at(-1),
    mark: (lines) => {
      change([...marks, lines]);

      return () => {
        change(marks.filter((each) => each !== lines));
      };
    },
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// The lines a thread or a comment is on, of a hunk's, and what marks them there.
export interface LinesOn {
  marked: MarkedLines;
  lines: Cursor;
}

// Whether the line at the index is one of the lines marked, on the side it shows on, or inline.
export function isMarked(marked: Cursor | undefined, index: number, side?: Side): boolean {
  return (
    marked !== undefined &&
    marked.side === side &&
    index >= Math.min(marked.anchor, marked.head) &&
    index <= Math.max(marked.anchor, marked.head)
  );
}
