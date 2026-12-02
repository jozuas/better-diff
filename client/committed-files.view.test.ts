import * as fc from "fast-check";
import { expect, test } from "vitest";

import { committedFile, comparisonOf, selectedCommit } from "../test/compared";
import { filePath } from "../test/file-names";
import {
  betweenKey,
  commitAbove,
  committedInput,
  committedOf,
  committedView,
  fileViewKey,
  leftOutText,
} from "./committed-files";
import type { Between } from "./committed-files";
import { fileGroups } from "./groups";
import type { OpenFile } from "./groups";

const commit = selectedCommit();
const inCommit = committedOf(comparisonOf(), { kind: "commit", group: "commits", commit }, []);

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

test("a committed file opened on its own has the commit selected above it", () => {
  expect(commitAbove("committed", inCommit)).toBe(commit);
});

test.each([
  [
    "a committed file with no commit selected",
    "committed",
    committedOf(comparisonOf(), { kind: "all" }, []),
  ],
  ["a committed file not listed yet", "committed", undefined],
  ["one of the worktree's files", "modified", inCommit],
  ["a staged file", "staged", inCommit],
] as const)("%s has no commit above it", (_, group, committed) => {
  expect(commitAbove(group, committed)).toBeUndefined();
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

test("a view of a committed file is told apart by the commits its diff goes between", () => {
  fc.assert(
    fc.property(filePath, between, between, (path, one, other) => {
      const key = fileViewKey({ group: "committed", path }, committedBetween(one));

      expect(fileViewKey({ group: "committed", path }, committedBetween(other)) === key).toBe(
        same(one, other),
      );
    }),
    { examples: [["a", { from: null, to: "aaaa" }, { from: "aaaa", to: "aaaa" }]] },
  );
});

test("a view of one of the worktree's files is the same whatever the commits compared", () => {
  fc.assert(
    fc.property(
      fc.constantFrom("modified", "untracked", "staged"),
      filePath,
      between,
      between,
      (group, path, one, other) => {
        expect(fileViewKey({ group, path }, committedBetween(one))).toBe(
          fileViewKey({ group, path }, committedBetween(other)),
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

test("diffs read with how the review numbers their lines are told apart from those read without, between the same commits, as once another branch at HEAD's commit is picked as the head", () => {
  fc.assert(
    fc.property(between, fc.boolean(), fc.boolean(), (given, one, other) => {
      fc.pre(given !== undefined);

      expect(
        betweenKey(committedBetween(given, one)) === betweenKey(committedBetween(given, other)),
      ).toBe(one === other);
    }),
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
    commentable: true,
  });
  expect(committedInput(committed, "sub")).toStrictEqual({
    from: "aaaa",
    to: "bbbb",
    file: sub,
    commentable: true,
  });
  expect(committedInput({ ...committed, commentable: false }, "sub")?.commentable).toBe(false);
});

test("a committed file no longer listed is read as one neither renamed nor a submodule", () => {
  fc.assert(
    fc.property(filePath, (path) => {
      expect(committedInput(committedBetween({ from: null, to: "bbbb" }), path)).toStrictEqual({
        from: null,
        to: "bbbb",
        file: { path, renamedFrom: null, submodule: false },
        commentable: true,
      });
    }),
  );
});

test("no committed file's diff is read while the diffs go between nothing", () => {
  expect(committedInput(undefined, "a")).toBeUndefined();
  expect(committedInput(committedBetween(), "a")).toBeUndefined();
});
