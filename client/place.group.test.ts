import * as fc from "fast-check";
import { expect, test } from "vitest";

import { filePath } from "../test/file-names";
import {
  barHeight,
  fakePage,
  fileOf,
  intoLine,
  lineHeight,
  offsetOfLine,
  rowsOf,
  scrollToElement,
  scrollToLine,
  showGroup,
  viewOn,
} from "../test/kept-place";
import { uniqueLines } from "../test/line-texts";
import { overDiffsPath } from "./place";

// A group's files by their paths and lines, before and after an agent's change to the files above
// the one whose line is at the top of its view, which can add a file among them.
const filesAbove = fc
  .record({
    paths: fc.uniqueArray(filePath, { minLength: 3, maxLength: 3 }),
    before: uniqueLines("before"),
    after: uniqueLines("after"),
    added: fc.option(uniqueLines("added"), { nil: undefined }),
    lines: uniqueLines("top", { minLength: 1 }),
    index: fc.nat(),
  })
  .map(({ paths: [above = "", path = "", joining = ""], before, after, added, lines, index }) => ({
    shown: [
      [above, before],
      [path, lines],
    ] as const,
    changed: [
      [above, after] as const,
      ...(added === undefined ? [] : [[joining, added] as const]),
      [path, lines] as const,
    ],
    top: lines[index % lines.length] ?? "",
  }));

test("in a group's view, the line at its top stays in place as an agent's change to the files above it adds lines or a file, or takes them away", () => {
  fc.assert(
    fc.property(filesAbove, intoLine, ({ shown, changed, top }, pixels) => {
      const page = fakePage();
      const view = viewOn(page);
      const [, file] = showGroup(page, view, shown);

      view.render();
      scrollToLine(page, file, top, pixels);
      view.kept.moved();

      const moved = showGroup(page, view, changed).at(-1);

      view.render();

      expect(offsetOfLine(page, moved, top)).toBe(0 - pixels);
    }),
  );
});

// A group's files by their paths and lines, before and after an agent's change that takes away the
// one whose line is at the top of its view, with those after it up to the next, and adds lines to the
// one above it.
const fileLeaving = fc
  .record({
    paths: fc.uniqueArray(filePath, { minLength: 5, maxLength: 5 }),
    before: uniqueLines("before"),
    after: uniqueLines("after"),
    lines: uniqueLines("top", { minLength: 1 }),
    index: fc.nat(),
    leaving: fc.array(uniqueLines("leaving", { minLength: 1 }), { maxLength: 2 }),
    next: uniqueLines("next"),
  })
  .map(
    ({ paths: [above = "", path = "", ...others], before, after, lines, index, leaving, next }) => {
      const nextPath = others.at(-1) ?? "";

      return {
        shown: [
          [above, before] as const,
          [path, lines] as const,
          ...leaving.map((leavingLines, file) => [others[file] ?? "", leavingLines] as const),
          [nextPath, next] as const,
        ],
        changed: [[above, after] as const, [nextPath, next] as const],
        top: lines[index % lines.length] ?? "",
      };
    },
  );

test("in a group's view, once the file at its top leaves it, the start of the next file's diff still there takes its place", () => {
  fc.assert(
    fc.property(fileLeaving, intoLine, ({ shown, changed, top }, pixels) => {
      const page = fakePage();
      const view = viewOn(page);
      const [, file] = showGroup(page, view, shown);

      view.render();
      scrollToLine(page, file, top, pixels);
      view.kept.moved();
      showGroup(page, view, changed);
      view.render();

      expect(page.offsetOf("start:1")).toBe(0 - pixels);
    }),
  );
});

test("in a group's view, once the view shows none of the lines of the file at its top, the start of its diff takes their place", () => {
  const page = fakePage();
  const { kept, render } = viewOn(page);
  const above = fileOf("view:0", "a.txt", ["a"]);
  const file = fileOf("view:1", "b.txt", ["b", "c"]);
  const changed = fileOf("view:0", "a.txt", ["a", "added"]);

  page.rows = [...rowsOf(above, "start:0"), ...rowsOf(file, "start:1")];
  kept.show("view:0", above);

  const stop = kept.show("view:1", file);

  kept.showStarts(
    new Map([
      ["a.txt", "start:0"],
      ["b.txt", "start:1"],
    ]),
  );
  render();
  scrollToLine(page, file, "c", 5);
  kept.moved();

  page.rows = [
    ...rowsOf(changed, "start:0"),
    { height: barHeight },
    { id: "start:1", height: 0 },
    { height: 1000 },
  ];
  kept.show("view:0", changed);
  stop();
  render();

  expect(page.offsetOf("start:1")).toBe(-5);
});

test("in a group's view, the start of a file's diff at its top stays in place as an agent's change adds lines above it", () => {
  const page = fakePage();
  const view = viewOn(page);

  showGroup(page, view, [
    ["a.txt", ["a"]],
    ["b.txt", ["b"]],
    ["c.txt", ["c"]],
  ]);
  view.render();
  scrollToElement(page, "start:1", 10);
  view.kept.moved();
  showGroup(page, view, [
    ["a.txt", ["a", "added"]],
    ["b.txt", ["b"]],
    ["c.txt", ["c"]],
  ]);
  view.render();

  expect(page.offsetOf("start:1")).toBe(-10);
});

test("in a group's view, the start of a file without lines at its top stays in place as an agent's change adds lines above it", () => {
  const page = fakePage();
  const { kept, render } = viewOn(page);
  const binary = [{ height: barHeight }, { id: "start:1", height: 0 }, { height: 1000 }];
  const shown = fileOf("view:0", "a.txt", ["a", "b", "c"]);
  const changed = fileOf("view:0", "a.txt", ["a", "b", "c", "added"]);

  page.rows = rowsOf(shown, "start:0");
  kept.show("view:0", shown);
  kept.showStarts(new Map([["a.txt", "start:0"]]));
  render();

  page.rows.push(...binary);
  kept.showStarts(
    new Map([
      ["a.txt", "start:0"],
      ["b.bin", "start:1"],
    ]),
  );
  render();
  scrollToElement(page, "start:1", 10);
  kept.moved();

  page.rows = [...rowsOf(changed, "start:0"), ...binary];
  kept.show("view:0", changed);
  render();

  expect(page.offsetOf("start:1")).toBe(-10);
});

// A group's view of a file, under what's over its diffs, which is as tall as `height` once it's read
// again.
function underOverview(height: number) {
  const page = fakePage();
  const view = viewOn(page);
  const file = fileOf("view:0", "a.txt", ["a", "b", "c"]);

  page.rows = [{ id: "over", height: 300 }, ...rowsOf(file, "start:0"), { height: 1000 }];
  view.kept.show("view:0", file);
  view.kept.showStarts(
    new Map([
      [overDiffsPath, "over"],
      ["a.txt", "start:0"],
    ]),
  );
  view.render();

  return {
    page,
    file,
    kept: view.kept,
    render: view.render,
    readAgain: () => {
      page.rows = [{ id: "over", height }, ...page.rows.slice(1)];
      view.render();
    },
  };
}

test("in a group's view, neither what's over the diffs nor a diff moves as what's over them is read again", () => {
  for (const height of [200, 400]) {
    const over = underOverview(height);
    const under = underOverview(height);

    scrollToElement(over.page, "over", 100);
    over.kept.moved();
    over.readAgain();
    scrollToLine(under.page, under.file, "b", 5);
    under.kept.moved();
    under.readAgain();

    expect(over.page.offsetOf("over")).toBe(-100);
    expect(offsetOfLine(under.page, under.file, "b")).toBe(-5);
  }
});

test("in a group's view with what's over the diffs at its top, the line that has focus stays in place as that grows, or with focus on none, the top does", () => {
  for (const height of [310, 700]) {
    const line = underOverview(height);
    const bar = underOverview(height);
    const none = underOverview(height);

    line.page.focused = line.file.ids[1];
    bar.page.focused = "bar of a.txt";

    for (const { kept, readAgain } of [line, bar, none]) {
      kept.moved();
      readAgain();
    }

    expect(offsetOfLine(line.page, line.file, "b")).toBe(300 + 2 * barHeight + lineHeight);
    expect(bar.page.offsetOf("bar of a.txt")).toBe(300 + barHeight);
    expect(none.page.offsetOf("over")).toBe(0);
  }
});

test("in a group's view with what's over the diffs at its top, the line a box is under stays in place as the box, which had focus, goes", () => {
  const { page, file, kept, render } = underOverview(300);
  const under = page.rows.findIndex(({ id }) => id === file.ids[1]) + 1;

  page.rows.splice(under, 0, { id: "box", height: 100 });
  page.focused = "box";
  scrollToElement(page, "over", 150);
  kept.moved();

  const before = offsetOfLine(page, file, "b");

  page.rows = page.rows.filter(({ id }) => id !== "box");
  render();

  expect(offsetOfLine(page, file, "b")).toBe(before);
});

test("in a group's view, the diffs stay in place as what's over them is read again, while a bar of theirs that's stuck over them at the view's top has focus", () => {
  for (const height of [200, 700]) {
    for (const focused of ["file bar", "bar of a.txt"]) {
      const { page, file, kept, readAgain } = underOverview(height);

      page.rows[1] = { id: "file bar", height: barHeight };
      page.focused = focused;
      page.shows = "stuck";
      scrollToElement(page, "file bar", 0);
      kept.moved();
      readAgain();

      expect(offsetOfLine(page, file, "a")).toBe(2 * barHeight);
    }
  }
});

test("in a group's view, what's over the diffs stays in place as it's read again, while what has focus is out of sight", () => {
  for (const height of [200, 700]) {
    const { page, file, kept, readAgain } = underOverview(height);

    page.focused = file.ids[2];
    page.shows = "hidden";
    scrollToElement(page, "over", 100);
    kept.moved();
    readAgain();

    expect(page.offsetOf("over")).toBe(-100);
  }
});

test.each([
  ["what has focus under it stays in place", "placed", { box: 0, line: -2 * lineHeight }],
  [
    "what has focus, stuck at the view's top, leaves it there",
    "stuck",
    { box: 2 * lineHeight, line: 0 },
  ],
] as const)(
  "in a group's view with a line at its top, %s, as lines are added between the two",
  (_, shows, moved) => {
    const { page, file, kept, render } = underOverview(300);
    const changed = fileOf("view:0", "a.txt", ["a", "b", "x", "y", "c"]);
    const rest = [{ id: "box", height: 100 }, { height: 1000 }];

    page.rows = [{ id: "over", height: 300 }, ...rowsOf(file, "start:0"), ...rest];
    page.focused = "box";
    page.shows = shows;
    scrollToLine(page, file, "b", 5);
    kept.moved();
    page.rows = [{ id: "over", height: 300 }, ...rowsOf(changed, "start:0"), ...rest];
    kept.show("view:0", changed);
    render();

    // As far below the line at the top as it was, under the line after that.
    expect(page.offsetOf("box")).toBe(-5 + 2 * lineHeight + moved.box);
    expect(offsetOfLine(page, changed, "b")).toBe(-5 + moved.line);
  },
);
