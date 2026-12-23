import * as fc from "fast-check";
import { expect, test } from "vitest";

import { committedFile } from "../test/compared";
import { filePath } from "../test/file-names";
import { committedView, leftOutText } from "./committed-files";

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
