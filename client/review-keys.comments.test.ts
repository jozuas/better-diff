import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { CommentKey } from "./focus-into";
import type { NumberedLine } from "./lines";
import { visitAfter, visitOf, visitable } from "./review-keys";
import type { Visitable, Visited } from "./review-keys";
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

  return { comment: { ...target, id, body: "" }, target, placed, base: null };
}

// The key of a comment, a thread or a reply, of a few IDs, so that one of each often has the same.
const key: fc.Arbitrary<CommentKey> = fc.oneof(
  fc.integer({ min: 1, max: 9 }),
  fc.integer({ min: 1, max: 9 }).map((id) => `thread:${id}` as const),
  fc.integer({ min: 1, max: 9 }).map((id) => `reply:${id}` as const),
);

const openFile = fc.record({
  group: fc.constantFrom("modified", "untracked", "staged", "committed"),
  path: fc.constantFrom("a.txt", "b.txt", "c.txt"),
});

// What the review lists, in no order of its keys, each shown by a diff or not, and the keys of
// those one shows.
const listed = fc
  .uniqueArray(fc.record({ key, file: fc.option(openFile, { nil: undefined }) }), {
    maxLength: 8,
    selector: (each) => each.key,
  })
  .map((all) => ({
    all,
    showing: all.filter(({ file }) => file !== undefined).map((each) => each.key),
  }));

// The same, with the key of one a diff shows.
const listedWithOne = listed
  .filter(({ showing }) => showing.length > 0)
  .chain(({ all, showing }) =>
    fc.record({ all: fc.constant(all), one: fc.constantFrom(...showing) }),
  );

// The keys of what as many steps visit, each from the one before, from the one visited first, if
// any.
function walked(
  all: readonly Visitable[],
  steps: readonly (1 | -1)[],
  from?: Visited,
): (CommentKey | undefined)[] {
  let visited = from;

  return steps.map((by) => {
    visited = visitAfter(all, visited, by);

    return visited?.key;
  });
}

function times<Step>(count: number, step: Step): Step[] {
  return Array.from({ length: count }, () => step);
}

test("the keys N and T visit each comment, or thread, a diff shows once, in the review's order, and then the first again, and with Shift each going back from the last, and neither one no diff shows", () => {
  fc.assert(
    fc.property(listed, ({ all, showing }) => {
      const round = times(showing.length, 1 as const);

      expect(walked(all, round)).toStrictEqual(showing);
      expect(walked(all, [...round, ...round])).toStrictEqual([...showing, ...showing]);
      expect(walked(all, times(showing.length, -1 as const))).toStrictEqual(showing.toReversed());
    }),
  );
});

test("pressing Shift+N takes back what N does, and N what Shift+N does, from any one a diff shows", () => {
  fc.assert(
    fc.property(listedWithOne, ({ all, one }) => {
      const from = visitOf(all, one);

      expect(walked(all, [1, -1], from).at(-1)).toBe(one);
      expect(walked(all, [-1, 1], from).at(-1)).toBe(one);
    }),
  );
});

test("once the one visited last is gone, as a comment deleted or a thread resolved is, N goes on to the one after it, and Shift+N to the one before it, as they'd have done from it", () => {
  fc.assert(
    fc.property(listedWithOne, ({ all, one }) => {
      const from = visitOf(all, one);
      const left = all.filter((each) => each.key !== one);

      fc.pre(walked(all, [1], from)[0] !== one);

      expect(walked(left, [1], from)).toStrictEqual(walked(all, [1], from));
      expect(walked(left, [-1], from)).toStrictEqual(walked(all, [-1], from));
    }),
  );
});

test("a comment is visited by its ID, in the file whose diff has its line, in the group that lists it, and not where no diff has its line, no group lists its file, or the files aren't listed yet", () => {
  const comments = [
    on(["a.txt", 4, { line, diff: "staged" }]),
    on(["a.txt", 5, "gone"]),
    on(["b.txt", 6, "unread"]),
    on(["unlisted.txt", 7, { line, diff: "unstaged" }]),
  ];

  expect(visitable(comments, files)).toStrictEqual([
    { key: 4, file: { group: "staged", path: "a.txt" } },
    { key: 5, file: undefined },
    { key: 6, file: undefined },
    { key: 7, file: undefined },
  ]);
  expect(visitable(comments.slice(0, 1))).toStrictEqual([{ key: 4, file: undefined }]);
});

test("the one visited has its place among those listed, and the file it's visited in", () => {
  const staged = { key: 4, file: { group: "staged", path: "a.txt" } } as const;

  expect(visitAfter([{ key: 3, file: undefined }, staged], undefined, 1)).toStrictEqual({
    ...staged,
    index: 1,
  });
});
