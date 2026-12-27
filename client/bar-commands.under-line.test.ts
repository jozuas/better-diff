import * as fc from "fast-check";
import { expect, test } from "vitest";

import { recorded, shown } from "../test/keyboard-focus";
import { underLineCommand } from "./bar-commands";
import { fileBar } from "./focus";
import type { BarAt } from "./focus";

// How many hunks each of a view's files shows, and one of the files.
const view = fc
  .array(fc.nat({ max: 3 }), { minLength: 1, maxLength: 4 })
  .chain((hunks) => fc.record({ hunks: fc.constant(hunks), fileIndex: fc.nat(hunks.length - 1) }));

// The bars of a view's files, each with its file's bar and that many hunks.
function barsOf(hunks: readonly number[]): BarAt[] {
  return hunks.flatMap((count, file) => [
    [file, fileBar] as const,
    ...Array.from({ length: count }, (_, hunk) => [file, hunk] as const),
  ]);
}

test("under a line of a file, ⌥↓ moves focus to the next file's bar, if there's one, and ⌥↑ to its own file's, however many hunks each has", () => {
  fc.assert(
    fc.property(view, ({ hunks, fileIndex }) => {
      const down = recorded();
      const up = recorded();
      const file = { fileIndex, onReviewed: undefined };

      down.add(...barsOf(hunks));
      up.add(...barsOf(hunks));

      expect(underLineCommand("fileDown", file, down.focus)).toBe(true);
      expect(underLineCommand("fileUp", file, up.focus)).toBe(true);
      expect(down.done).toStrictEqual(
        hunks.slice(fileIndex + 1, fileIndex + 2).flatMap(() => shown([fileIndex + 1, fileBar])),
      );
      expect(up.done).toStrictEqual(shown([fileIndex, fileBar]));
    }),
  );
});

test("under a line, V marks its file as reviewed, where it can be, and moves focus nowhere", () => {
  const { done, focus, add } = recorded();
  const marked: string[] = [];

  function onReviewed(): void {
    marked.push("marked");
  }

  add([0, fileBar], [0, 0]);

  expect(underLineCommand("reviewed", { fileIndex: 0, onReviewed }, focus)).toBe(true);
  expect(underLineCommand("reviewed", { fileIndex: 0, onReviewed: undefined }, focus)).toBe(false);
  expect(marked).toStrictEqual(["marked"]);
  expect(done).toStrictEqual([]);
});
