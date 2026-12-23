import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { Pickable } from "../shared/comparison";
import { committedFile, comparisonOf, fixLogin, mergeBase, selectedCommit } from "../test/compared";
import { filePath } from "../test/file-names";
import {
  betweenKey,
  aboveFile,
  committedInput,
  committedOf,
  committedView,
  fileViewKey,
  leftOutText,
} from "./committed-files";
import type { Between, Narrowing } from "./committed-files";
import { fileGroups } from "./groups";
import type { OpenFile } from "./groups";

const commit = selectedCommit();
const inCommit = committedOf(comparisonOf(), { kind: "commit", group: "commits", commit }, []);
const reviewed = { tree: "7777aaaa", sent: 1_700_000_000_000 };

// As many committed files, in the order the sidebar lists them.
function filesOf(count: number) {
  return Array.from({ length: count }, (_, index) => committedFile(`src/File ${index}.ts`));
}

test.each([
  [0, 0, 0],
  [3, 3, 0],
  [100, 100, 0],
  [101, 100, 1],
  [340, 100, 240],
])("a view of %i committed files shows the first %i, and leaves out %i", (count, shown, left) => {
  const files = filesOf(count);

  expect(committedView({ files }, undefined, "")).toStrictEqual({
    shown: files.slice(0, shown),
    left,
  });
});

test("a view shows no committed files until they're listed", () => {
  expect(committedView(undefined, undefined, "")).toStrictEqual({ shown: [], left: 0 });
  expect(committedView(undefined, ["a"], "")).toStrictEqual({ shown: [], left: 0 });
});

const paths = fc.uniqueArray(filePath, { minLength: 1, maxLength: 6 });

// A path, and some of it, in one case or the other: what a filter that has the path in it can be.
const pathAndPart = fc
  .tuple(filePath, fc.nat(), fc.nat(), fc.boolean())
  .map(([path, one, other, upper]): [string, string] => {
    const [start = 0, end = 0] = [one % (path.length + 1), other % (path.length + 1)].toSorted(
      (first, second) => first - second,
    );

    const part = path.slice(start, end);

    return [path, upper ? part.toUpperCase() : part.toLowerCase()];
  });

// What's typed in a filter, often some of a path, in either case.
const filters = fc.string({
  unit: fc.constantFrom("a", "A", "b", "B", "é", "É", "/", " ", "\n", "中"),
  maxLength: 3,
});

// Whether the path has the filter in it, whatever their case.
function has(path: string, filter: string): boolean {
  return path.toUpperCase().includes(filter.toUpperCase());
}

// The committed files at the paths, each once.
function filesAt(all: readonly string[]) {
  return [...new Set(all)].map((path) => committedFile(path));
}

test("a view shows the committed files with the filter in their paths, whatever its case", () => {
  fc.assert(
    fc.property(
      fc.array(filePath),
      pathAndPart,
      fc.array(filePath),
      (before, [path, part], after) => {
        const files = filesAt([...before, path, ...after]);
        const { shown, left } = committedView({ files }, undefined, part);

        expect(shown).toContainEqual(committedFile(path));
        expect(left).toBe(0);
        expect(files.filter((file) => shown.includes(file))).toStrictEqual(shown);
        expect(committedView({ files }, undefined, "").shown).toStrictEqual(files);
      },
    ),
  );
});

test("a view shows no committed file without the filter in its path", () => {
  fc.assert(
    fc.property(paths, filters, (all, filter) => {
      const files = filesAt(all);

      expect(committedView({ files }, undefined, filter).shown).toStrictEqual(
        files.filter(({ path }) => has(path, filter)),
      );
    }),
  );
});

test("a view shows the committed files selected, whatever the filter, as the sidebar orders them", () => {
  fc.assert(
    fc.property(
      paths.chain((all) => fc.tuple(fc.constant(all), fc.shuffledSubarray(all))),
      filters,
      ([all, selected], filter) => {
        const files = filesAt(all);
        const { shown, left } = committedView({ files }, selected, filter);

        expect(shown.map(({ path }) => path).toSorted()).toStrictEqual(selected.toSorted());
        expect(files.filter((file) => shown.includes(file))).toStrictEqual(shown);
        expect(left).toBe(0);
      },
    ),
  );
});

test("a view of more files selected than it shows leaves out the rest", () => {
  const files = filesOf(150);
  const selected = files.slice(10, 130).map(({ path }) => path);

  expect(committedView({ files }, selected, "no file has this")).toStrictEqual({
    shown: files.slice(10, 110),
    left: 20,
  });
});

test.each([
  [1, "1 more file: open it from the file list"],
  [2, "2 more files: open them from the file list"],
  [240, "240 more files: open them from the file list"],
])("a view that leaves out %i files says %s", (left, text) => {
  expect(leftOutText(left)).toBe(text);
});

const ofAll = committedOf(comparisonOf(), { kind: "all" }, []);

test.each([
  ["the commit selected", inCommit],
  ["what says which commits it's a file of, with none selected", ofAll],
  [
    "the review it changed since",
    committedOf(comparisonOf(), { kind: "sinceReview", reviewed, now: "8888bbbb" }, []),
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
    reviewed: undefined,
    range: undefined,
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
      .record({
        tree: fc.constantFrom("7777aaaa", "9999cccc"),
        sent: fc.constantFrom(1_700_000_000_000, 1_700_000_000_001),
        now: fc.constantFrom("8888bbbb", "0000dddd"),
      })
      .map(({ now, ...of }): Narrowing => ({ kind: "sinceReview", reviewed: of, now })),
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

// Whether the two are narrowed to the same: the same commit, the changes since the same review, or
// both to neither, and to what's new on the base or not.
function sameNarrowed(one: Narrowing, other: Narrowing): boolean {
  return (
    one.kind === other.kind &&
    one.commit?.hash === other.commit?.hash &&
    one.reviewed?.tree === other.reviewed?.tree &&
    one.reviewed?.sent === other.reviewed?.sent
  );
}

// Whether the two show the same: what they're narrowed to, and but for a commit or the changes since
// a review, of the same base and head picked.
function sameView(one: Viewed, other: Viewed): boolean {
  return (
    sameNarrowed(one.narrowing, other.narrowing) &&
    (["commit", "sinceReview"].includes(one.narrowing.kind) ||
      JSON.stringify(one.picked) === JSON.stringify(other.picked))
  );
}

test("a view of a committed file is told apart by the commit selected, the review it changed since, or else by what it's narrowed to, of the base and the head picked, and is the same as the commits they're at and the worktree move", () => {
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

test("no committed file's diff is read while the diffs go between nothing", () => {
  expect(committedInput(undefined, "a")).toBeUndefined();
  expect(committedInput(committedBetween(), "a")).toBeUndefined();
});
