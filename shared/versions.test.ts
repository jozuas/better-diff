import * as fc from "fast-check";
import { expect, test } from "vitest";

import { committedEarlier } from "../test/comments";
import { backward, betweenKept, forward } from "./versions";

// The number the other version has the nearest of the lines at, from the index on, or back from it, that
// it has, or else where its lines end that way.
function keptFrom(
  from: readonly string[],
  to: readonly string[],
  at: number,
  step: 1 | -1,
): number {
  for (let index = at; index >= 0 && index < from.length; index += step) {
    const kept = to.indexOf(from[index] ?? "");

    if (kept !== -1) {
      return kept + 1;
    }
  }

  return step === 1 ? to.length + 1 : 0;
}

test("a line of the version a diff goes from is between the nearest lines either side of it that the version it goes to still has, or at the one it is there, and before all of them, or after, where it has none", () => {
  fc.assert(
    fc.property(committedEarlier, ({ commit, toHead, since: { versions } }) => {
      const { head } = versions;
      const numbers = commit.map((_, at) => at + 1);

      expect(
        numbers.map((line) => betweenKept(toHead, { before: line, after: line })),
      ).toStrictEqual(
        commit.map((_, at) => ({
          before: keptFrom(commit, head, at, -1),
          after: keptFrom(commit, head, at, 1),
        })),
      );
    }),
  );
});

test("what's between two lines is between the nearest that are left of those before it, and of those after it, up to the file's ends", () => {
  fc.assert(
    fc.property(
      committedEarlier,
      fc.nat(24),
      fc.nat(3),
      ({ commit, toHead, since: { versions } }, some, more) => {
        const { head } = versions;
        const before = some % (commit.length + 1);
        const after = Math.min(commit.length + 1, before + 1 + more);

        expect(betweenKept(toHead, { before, after })).toStrictEqual({
          before: keptFrom(commit, head, before - 1, -1),
          after: keptFrom(commit, head, after - 1, 1),
        });
      },
    ),
  );
});

test("a line removed with nothing in its place is between the two either side of it, which are next to each other", () => {
  const removed = [{ oldStart: 2, newStart: 1, lines: [{ kind: "removed" as const }] }];

  expect([1, 2, 3].map((line) => forward(removed, line))).toStrictEqual([1, undefined, 2]);
  expect([1, 2].map((line) => backward(removed, line))).toStrictEqual([1, 3]);
  expect(betweenKept(removed, { before: 2, after: 2 })).toStrictEqual({ before: 1, after: 2 });
});
