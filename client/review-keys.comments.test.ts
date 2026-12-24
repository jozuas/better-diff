import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { NumberedLine } from "./lines";
import { commentAfter, visitOf } from "./review-keys";
import type { Visited } from "./review-keys";
import type { ListedComment, Placed } from "./review-list";

const files = {
  modified: ["a.txt"],
  untracked: ["b.txt"],
  staged: ["a.txt"],
  committed: ["c.txt"],
};

const line: NumberedLine = {
  kind: "added",
  text: "",
  newline: true,
  runs: [],
  oldNumber: undefined,
  newNumber: 1,
};

// The comment with the ID on the file at the path, and where its line is in the file's diffs.
function on([path, id, placed]: readonly [string, number, Placed]): ListedComment {
  const target = { path, side: "new" as const, line: 1 };

  return { comment: { ...target, id, body: "" }, target, placed, committed: false };
}

const id = fc.integer({ min: 1, max: 40 });
const inDiff = fc.constant<Placed>({ line, diff: "unstaged" });

// A comment a diff of a file listed has to show, or one none has.
const comment = fc.oneof(
  fc.record({
    shows: fc.constant(true),
    listed: fc.tuple(fc.constantFrom("a.txt", "b.txt", "c.txt"), id, inDiff),
  }),
  fc.record({
    shows: fc.constant(false),
    listed: fc.oneof(
      fc.tuple(fc.constantFrom("a.txt", "b.txt"), id, fc.constantFrom<Placed>("gone", "unread")),
      fc.tuple(fc.constant("unlisted.txt"), id, inDiff),
    ),
  }),
);

// Comments as the review lists them, in no order of their IDs, and the IDs of those a diff shows.
const listed = fc
  .uniqueArray(comment, { maxLength: 8, selector: ({ listed: [, unique] }) => unique })
  .map((comments) => ({
    all: comments.map((each) => on(each.listed)),
    showing: comments.filter(({ shows }) => shows).map(({ listed: [, shown] }) => shown),
  }));

// The same, with the ID of one a diff shows.
const listedWithOne = listed
  .filter(({ showing }) => showing.length > 0)
  .chain(({ all, showing }) =>
    fc.record({ all: fc.constant(all), one: fc.constantFrom(...showing) }),
  );

// The IDs of the comments that as many steps visit, each from the one before, from the one visited
// first, if any.
function walked(
  all: readonly ListedComment[],
  steps: readonly (1 | -1)[],
  from?: Visited,
): (number | undefined)[] {
  let visited = from;

  return steps.map((by) => {
    visited = commentAfter(all, files, visited, by);

    return visited?.id;
  });
}

function times<Step>(count: number, step: Step): Step[] {
  return Array.from({ length: count }, () => step);
}

test("the key N visits each comment a diff shows once, in the review's order, and then the first again, and Shift+N each going back from the last, and neither one no diff shows", () => {
  fc.assert(
    fc.property(listed, ({ all, showing }) => {
      const round = times(showing.length, 1 as const);

      expect(walked(all, round)).toStrictEqual(showing);
      expect(walked(all, [...round, ...round])).toStrictEqual([...showing, ...showing]);
      expect(walked(all, times(showing.length, -1 as const))).toStrictEqual(showing.toReversed());
    }),
  );
});

test("pressing Shift+N takes back what N does, and N what Shift+N does, from any comment a diff shows", () => {
  fc.assert(
    fc.property(listedWithOne, ({ all, one }) => {
      const from = visitOf(all, one);

      expect(walked(all, [1, -1], from).at(-1)).toBe(one);
      expect(walked(all, [-1, 1], from).at(-1)).toBe(one);
    }),
  );
});

test("once the comment visited last is deleted, N goes on to the one after it, and Shift+N to the one before it, as they'd have done from it", () => {
  fc.assert(
    fc.property(listedWithOne, ({ all, one }) => {
      const from = visitOf(all, one);
      const left = all.filter((each) => each.comment.id !== one);

      fc.pre(walked(all, [1], from)[0] !== one);

      expect(walked(left, [1], from)).toStrictEqual(walked(all, [1], from));
      expect(walked(left, [-1], from)).toStrictEqual(walked(all, [-1], from));
    }),
  );
});

test("a comment is visited in the file whose diff has its line, in the group that lists it, and none while the files aren't listed", () => {
  const staged = on(["a.txt", 4, { line, diff: "staged" }]);

  expect(commentAfter([staged], files, undefined, 1)).toStrictEqual({
    id: 4,
    index: 0,
    file: { group: "staged", path: "a.txt" },
  });
  expect(commentAfter([staged], undefined, undefined, 1)).toBeUndefined();
});
