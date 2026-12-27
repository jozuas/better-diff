import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import type { Cursor } from "./line-cursor";
import { isMarked, markedLines } from "./marked-lines";
import type { Side } from "./side-by-side";

const sides = fc.constantFrom<Side | undefined>(undefined, "old", "new");

const cursors: fc.Arbitrary<Cursor> = fc.record({
  anchor: fc.nat(4),
  head: fc.nat(4),
  side: sides,
});

// Lines marked one after another, and some of those that no longer are, in the order they stop being.
const marking = fc
  .array(cursors, { maxLength: 4 })
  .chain((marks) => fc.tuple(fc.constant(marks), fc.shuffledSubarray([...marks.keys()])));

test("the lines marked are the last marked of those that still are", () => {
  fc.assert(
    fc.property(marking, ([marks, unmarked]) => {
      const marked = markedLines();
      const unmark = marks.map((lines) => marked.mark(lines));

      for (const at of unmarked) {
        unmark[at]?.();
      }

      expect(marked.lines()).toBe(marks.findLast((_, at) => !unmarked.includes(at)));
    }),
  );
});

test("each time others are marked is heard, once they are, until it isn't listened to any more", () => {
  const marked = markedLines();
  const heard: (Cursor | undefined)[] = [];
  const later = vi.fn<() => void>();
  const lines: Cursor = { anchor: 1, head: 3, side: undefined };

  const stop = marked.subscribe(() => {
    heard.push(marked.lines());
  });

  const unmark = marked.mark(lines);

  unmark();
  stop();
  marked.subscribe(later);
  marked.mark(lines);

  expect(heard).toStrictEqual([lines, undefined]);
  expect(later).toHaveBeenCalledTimes(1);
});

test("a line is marked where it's between the two ends, or either of them, on their side", () => {
  fc.assert(
    fc.property(cursors, fc.nat(4), sides, (lines, index, side) => {
      const [, between] = [lines.anchor, lines.head, index].toSorted((one, other) => one - other);
      const isThere = [between, lines.side].every((each, at) => each === [index, side][at]);

      expect(isMarked(lines, index, side)).toBe(isThere);
      expect(isMarked(undefined, index, side)).toBe(false);
    }),
  );
});
