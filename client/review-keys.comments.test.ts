import * as fc from "fast-check";
import { expect, test } from "vitest";

import { byPlace } from "./file-place";
import type { FilePlace } from "./file-place";
import type { CommentKey } from "./focus-into";
import type { NumberedLine } from "./lines";
import { inPlaces, visitAfter, visitFrom, visitOf, visitable, visitsOf } from "./review-keys";
import type { Visitable, Visited } from "./review-keys";
import type { ListedComment } from "./review-list";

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

// The comment with the ID on the file at the path, and where its line is in the file's diffs, and
// among the file's lines, which is at its ID.
function on([path, id, placed]: readonly [string, number, ListedComment["placed"]]): ListedComment {
  const target = { path, side: "new" as const, line: 1 };

  return {
    comment: { ...target, id, body: "" },
    target,
    placed,
    text: "",
    order: id,
    base: null,
    change: undefined,
  };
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

// A place in one of few files, at one of few of its lines, or between two, so that several are often
// at the same.
const at: fc.Arbitrary<FilePlace> = fc.record({
  path: fc.constantFrom("a.txt", "b.txt", "c.txt"),
  line: fc.constantFrom(1, 1.5, 2, 3),
});

// What the review lists, in no order of its keys, each shown by a diff or not, and the keys of
// those one shows.
const listed = fc
  .uniqueArray(fc.record({ key, file: fc.option(openFile, { nil: undefined }), at }), {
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
    { key: 4, file: { group: "staged", path: "a.txt" }, at: { path: "a.txt", line: 4 } },
    { key: 5, file: undefined, at: { path: "a.txt", line: 5 } },
    { key: 6, file: undefined, at: { path: "b.txt", line: 6 } },
    { key: 7, file: undefined, at: { path: "unlisted.txt", line: 7 } },
  ]);
  expect(visitable(comments.slice(0, 1))).toStrictEqual([
    { key: 4, file: undefined, at: { path: "a.txt", line: 4 } },
  ]);
});

const place = { path: "a.txt", line: 1 };

test("the one visited has its place among those listed, and the file it's visited in", () => {
  const staged = { key: 4, file: { group: "staged", path: "a.txt" }, at: place } as const;

  expect(visitAfter([{ key: 3, file: undefined, at: place }, staged], undefined, 1)).toStrictEqual({
    ...staged,
    index: 1,
  });
});

// The key of what one step visits from where focus is, of those listed.
function stepped(
  all: readonly Visitable[],
  from: FilePlace,
  by: 1 | -1,
  keys: readonly string[] = [],
): CommentKey | undefined {
  return visitFrom(all, { ...from, keys }, by)?.key;
}

test("keys visit what's listed by file, by its path, and in the order of its lines, and on one line in the order listed", () => {
  fc.assert(
    fc.property(listed, ({ all }) => {
      const ordered = inPlaces(all);

      const kept = all.flatMap((one, index) =>
        all.slice(index + 1).map((other) => [one, other] as const),
      );

      expect(new Set(ordered)).toStrictEqual(new Set(all));

      for (const [one, other] of kept) {
        expect(ordered.indexOf(one) < ordered.indexOf(other)).toBe(byPlace(one.at, other.at) <= 0);
      }
    }),
  );
});

test("with focus in a file, or on a line, a key goes to the first from there on that a diff shows, as though that were listed where focus is, and with Shift to the last before it, from either end on to the other", () => {
  fc.assert(
    fc.property(listed, at, ({ all }, from) => {
      const focused = { key: 0, file: undefined, at: from };
      const ahead = inPlaces([focused, ...all]);

      expect(stepped(inPlaces(all), from, 1)).toBe(walked(ahead, [1], visitOf(ahead, 0))[0]);
      expect(stepped(inPlaces(all), from, -1)).toBe(walked(ahead, [-1], visitOf(ahead, 0))[0]);
    }),
  );
});

test("with focus in one of those listed, or in what's in it, keys go on from that, wherever others are", () => {
  fc.assert(
    fc.property(listedWithOne, at, ({ all, one }, from) => {
      const visited = visitOf(all, one);

      for (const by of [1, -1] as const) {
        expect(stepped(all, from, by, ["reply:0", String(one)])).toBe(
          walked(all, [by], visited)[0],
        );
      }
    }),
  );
});

test("with focus in something under a line that isn't one of those listed, as in a resolved thread, a key goes to the first on that line or after it, and with Shift to the last on it or before it", () => {
  const file = { group: "modified", path: "a.txt" } as const;

  const all = [1, 2, 2, 3].map((each, index) => ({
    key: index + 1,
    file,
    at: { path: "a.txt", line: each },
  }));

  expect(stepped(all, { path: "a.txt", line: 2 }, 1, ["thread:t9"])).toBe(2);
  expect(stepped(all, { path: "a.txt", line: 2 }, -1, ["thread:t9"])).toBe(3);
  expect(stepped(all, { path: "a.txt", line: 2.5 }, -1, ["thread:t9"])).toBe(3);
  expect(stepped(all, { path: "a.txt", line: 2 }, -1)).toBe(1);
  expect(stepped(all, { path: "a.txt", line: 9 }, 1, ["thread:t9"])).toBe(1);
});

test("keys go nowhere from anywhere where none are listed", () => {
  expect(stepped([], { path: "a.txt", line: 2 }, 1)).toBeUndefined();
});

test("there's any to visit exactly where a key moves to one, and others exactly where a key moves on from that to another", () => {
  fc.assert(
    fc.property(listed, ({ all }) => {
      const first = visitAfter(all, undefined, 1);

      expect(visitsOf(all)).toStrictEqual({
        any: first !== undefined,
        others: visitAfter(all, first, 1)?.key !== first?.key,
      });
    }),
  );
});
