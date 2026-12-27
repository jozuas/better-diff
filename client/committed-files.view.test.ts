import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { Pickable } from "../shared/comparison";
import {
  comparisonOf,
  fixLogin,
  mergeBase,
  selectedCommit,
  selectedRange,
  sinceSent,
} from "../test/compared";
import { filePath } from "../test/file-names";
import {
  aboveFile,
  betweenKey,
  committedInput,
  committedOf,
  diffedBetween,
  fileViewKey,
} from "./committed-files";
import type { Between, Narrowing } from "./committed-files";
import { fileGroups } from "./groups";
import type { OpenFile } from "./groups";

const commit = selectedCommit();
const inCommit = committedOf(comparisonOf(), { kind: "commit", group: "commits", commit }, []);

const ofAll = committedOf(comparisonOf(), { kind: "all" }, []);

// What narrows the committed files to the range of commits between the two, selected from its older
// end, or from its newer.
function rangeOf(older: string, newer: string, fromOlder = true): Narrowing {
  const [anchor, reached] = fromOlder ? [older, newer] : [newer, older];

  return {
    kind: "range",
    selected: { group: "commits", anchor, reached },
    commits: selectedRange({
      older: { hash: older, short: older },
      newer: { hash: newer, short: newer },
    }),
  };
}

test.each([
  ["the commit selected", inCommit],
  ["the range of commits selected", committedOf(comparisonOf(), rangeOf("aaaa", "bbbb"), [])],
  ["what says which commits it's a file of, with none selected", ofAll],
  [
    "the review it changed since",
    committedOf(comparisonOf(), { kind: "sinceReview", ...sinceSent }, []),
  ],
])("a committed file opened on its own has %s above it, as its files' view has", (_, committed) => {
  expect(aboveFile("committed", committed)).toBe(committed);
});

test.each([
  ["a committed file not listed yet", "committed", undefined],
  ["one of the worktree's files", "modified", inCommit],
  ["a staged file", "staged", ofAll],
] as const)("%s has nothing of the committed files above it", (_, group, committed) => {
  expect(aboveFile(group, committed)).toStrictEqual({
    commit: undefined,
    commits: undefined,
    reviewed: undefined,
    range: undefined,
    branch: undefined,
  });
});

const between: fc.Arbitrary<Between | undefined> = fc.option(
  fc.record({
    from: fc.option(fc.constantFrom("aaaa", "bbbb")),
    to: fc.constantFrom("aaaa", "bbbb", "cccc"),
  }),
  { nil: undefined },
);

// The committed files, as far as what their diffs go between, and whether they're read with how
// the review numbers their lines.
function committedBetween(given?: Between, commentable = true) {
  return { ...inCommit, between: given, commentable };
}

const openFile = fc.record({ group: fc.constantFrom(...fileGroups), path: filePath });

// Whether the two are between the same commits, or both between nothing.
function same(one: Between | undefined, other: Between | undefined): boolean {
  return (
    (one === undefined) === (other === undefined) &&
    one?.from === other?.from &&
    one?.to === other?.to
  );
}

// The committed files, until they're listed.
const unlisted = undefined;

// Whether the two are the same file of the same group.
function sameFile(one: OpenFile, other: OpenFile): boolean {
  return one.group === other.group && one.path === other.path;
}

test("a view of one file is told apart by its group and its path", () => {
  fc.assert(
    fc.property(openFile, openFile, between, (one, other, given) => {
      const committed = committedBetween(given);

      expect(fileViewKey(one, committed) === fileViewKey(other, committed)).toBe(
        sameFile(one, other),
      );
      expect(fileViewKey(one, unlisted) === fileViewKey(other, unlisted)).toBe(
        sameFile(one, other),
      );
    }),
  );
});

// What a view of the committed files is of, as the tab has it, and the commits HEAD and the merge
// base are at, and the tree of the worktree, which move as an agent works.
const viewed = fc.record({
  narrowing: fc.oneof(
    fc.constant<Narrowing>({ kind: "all" }),
    fc.constant<Narrowing>({ kind: "newOnBase" }),
    fc.constantFrom("aaaa1111", "bbbb2222").map((hash): Narrowing => ({
      kind: "commit",
      group: "commits",
      commit: selectedCommit({ hash }),
    })),
    fc
      .tuple(
        fc.constantFrom("aaaa1111", "bbbb2222"),
        fc.constantFrom("cccc1111", "dddd2222"),
        fc.boolean(),
      )
      .map(([older, newer, fromOlder]) => rangeOf(older, newer, fromOlder)),
    fc
      .record({
        how: fc.constantFrom("review" as const, "approved" as const),
        at: fc.constantFrom(1_700_000_000_000, 1_700_000_000_001),
        // Where the pull request's base has moved on, as it's read again.
        base: fc.constantFrom("2222aaaa", "4444cccc"),
        kept: fc.constantFrom("7777aaaa", "9999cccc"),
        from: fc.constantFrom("1111eeee", "3333ffff"),
        now: fc.constantFrom("8888bbbb", "0000dddd"),
      })
      .map(({ how, at, base, kept, from, now }): Narrowing => ({
        kind: "sinceReview",
        reviewed: {
          how,
          at,
          start: { review: "PRR_1", commit: "5555eeee", base, head: "3333cccc" },
        },
        kept,
        from,
        now,
      })),
  ),
  picked: fc.record({
    base: fc.constantFrom<Pickable>("default", "refs/remotes/origin/main"),
    head: fc.constantFrom<Pickable>("worktree", "refs/heads/feature"),
  }),
  head: fc.constantFrom("dddd4444", "eeee5555"),
  mergeBase: fc.constantFrom(mergeBase, "ffff6666"),
});

type Viewed = typeof viewed extends fc.Arbitrary<infer Each> ? Each : never;

function committedViewed({ narrowing, picked, head, mergeBase: from }: Viewed) {
  const worktree = { ...fixLogin, commit: head };

  return committedOf(comparisonOf({ worktree, picked, mergeBase: from }), narrowing, []);
}

// Whether the two are narrowed to the same: the same commit, the range between the same two, the
// changes since the same review, or both to neither, and to what's new on the base or not.
function sameNarrowed(one: Narrowing, other: Narrowing): boolean {
  return (
    one.kind === other.kind &&
    one.commit?.hash === other.commit?.hash &&
    one.commits?.older.hash === other.commits?.older.hash &&
    one.commits?.newer.hash === other.commits?.newer.hash &&
    one.reviewed?.how === other.reviewed?.how &&
    one.reviewed?.at === other.reviewed?.at
  );
}

// Whether the two show the same: what they're narrowed to, and but for a commit, a range of them or
// the changes since a review, of the same base and head picked.
function sameView(one: Viewed, other: Viewed): boolean {
  return (
    sameNarrowed(one.narrowing, other.narrowing) &&
    (["commit", "range", "sinceReview"].includes(one.narrowing.kind) ||
      JSON.stringify(one.picked) === JSON.stringify(other.picked))
  );
}

test("a view of a committed file is told apart by the commit or the range of commits selected, the review it changed since, or else by what it's narrowed to, of the base and the head picked, and is the same as the commits they're at and the worktree move", () => {
  fc.assert(
    fc.property(filePath, viewed, viewed, (path, one, other) => {
      const key = fileViewKey({ group: "committed", path }, committedViewed(one));

      expect(fileViewKey({ group: "committed", path }, committedViewed(other)) === key).toBe(
        sameView(one, other),
      );
    }),
  );
});

test("a view of one of the worktree's files is the same whatever the commits compared", () => {
  fc.assert(
    fc.property(
      fc.constantFrom("modified", "untracked", "staged"),
      filePath,
      viewed,
      viewed,
      (group, path, one, other) => {
        expect(fileViewKey({ group, path }, committedViewed(one))).toBe(
          fileViewKey({ group, path }, committedViewed(other)),
        );
      },
    ),
  );
});

test("the committed files' diffs are told apart by the commits they go between", () => {
  fc.assert(
    fc.property(between, between, (one, other) => {
      expect(betweenKey(committedBetween(one)) === betweenKey(committedBetween(other))).toBe(
        same(one, other),
      );
    }),
    {
      examples: [
        [
          { from: null, to: "aaaa" },
          { from: "aaaa", to: "aaaa" },
        ],
      ],
    },
  );
});

test("diffs that go between nothing are told apart from the others, listed or not", () => {
  const none = betweenKey(unlisted);

  expect(none).toBeTypeOf("string");
  expect(betweenKey(committedBetween())).toBe(none);
  expect(betweenKey(committedBetween(undefined, false))).toBe(none);
  expect(betweenKey(committedBetween({ from: null, to: "aaaa" }))).not.toBe(none);
});

test("diffs between the same commits are told apart by nothing else, as whether their lines can be commented on", () => {
  const given = { from: "aaaa", to: "bbbb" };

  expect(betweenKey(committedBetween(given, true))).toBe(
    betweenKey(committedBetween(given, false)),
  );
});

test("a committed file's diff is read between the commits, of the file as listed", () => {
  const renamed = { path: "new name", renamedFrom: "old name", submodule: false };
  const sub = { path: "sub", renamedFrom: null, submodule: true };
  const committed = { ...committedBetween({ from: "aaaa", to: "bbbb" }), files: [renamed, sub] };

  expect(committedInput(committed, "new name")).toStrictEqual({
    from: "aaaa",
    to: "bbbb",
    file: renamed,
  });
  expect(committedInput(committed, "sub")).toStrictEqual({ from: "aaaa", to: "bbbb", file: sub });
});

test("a committed file no longer listed is read as one neither renamed nor a submodule", () => {
  fc.assert(
    fc.property(filePath, (path) => {
      expect(committedInput(committedBetween({ from: null, to: "bbbb" }), path)).toStrictEqual({
        from: null,
        to: "bbbb",
        file: { path, renamedFrom: null, submodule: false },
      });
    }),
  );
});

test("the committed files' diffs go between the commits they're read between, and while they're not, between nothing", () => {
  const given = [
    { from: "aaaa", to: "bbbb" },
    { from: null, to: "bbbb" },
  ];

  expect(given.map((each) => diffedBetween(committedBetween(each)))).toStrictEqual(given);
  expect([committedBetween(), undefined].map(diffedBetween)).toStrictEqual([undefined, undefined]);
});

test("no committed file's diff is read while the diffs go between nothing", () => {
  expect(committedInput(undefined, "a")).toBeUndefined();
  expect(committedInput(committedBetween(), "a")).toBeUndefined();
});
