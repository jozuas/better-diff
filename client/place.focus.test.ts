import * as fc from "fast-check";
import { expect, test } from "vitest";

import { lineHeight, offsetOfLine, scrolledTo } from "../test/kept-place";
import type { ScrolledView } from "../test/kept-place";
import { uniqueLines } from "../test/line-texts";
import type { ShownFile } from "./place";

const boxHeight = 100;

interface Boxed extends ScrolledView {
  // Where the box is in the view.
  before: number;
  // Shows the lines instead, with cards as tall as given over them, and the box where it's now.
  put: (above: readonly string[], below: readonly string[], cards?: readonly number[]) => ShownFile;
}

// A view scrolled into the lines `above` a box, which has focus, by so many pixels, with others `below`
// it, and more than it can show.
function boxed(above: readonly string[], below: readonly string[], into: number): Boxed {
  const lines = [...above, ...below];
  const view = scrolledTo(lines, lines[0] ?? "", 0);
  const { page, kept, change, render } = view;

  function put(
    over: readonly string[],
    under: readonly string[],
    cards: readonly number[] = [],
  ): ShownFile {
    const file = change([...over, ...under]);
    // Under the bar of its hunk.
    const split = over.length + 1;

    page.rows = [
      ...cards.map((height) => ({ height })),
      ...page.rows.slice(0, split),
      { id: "box", height: boxHeight },
      ...page.rows.slice(split),
      { height: 10_000 },
    ];

    return file;
  }

  put(above, below);
  page.focused = "box";
  render();
  page.scrollBy(into);
  kept.moved();

  return { ...view, put, before: page.offsetOf("box") ?? 0 };
}

test("the box that has focus stays in place, whatever lines and threads arrive above it and under it", () => {
  fc.assert(
    fc.property(
      fc.record({
        above: uniqueLines("above"),
        below: uniqueLines("below"),
        addedAbove: uniqueLines("added above"),
        addedBelow: uniqueLines("added below"),
        cards: fc.array(fc.integer({ min: 1, max: 300 }), { maxLength: 3 }),
        into: fc.nat({ max: 200 }),
      }),
      ({ above, below, addedAbove, addedBelow, cards, into }) => {
        const { page, before, put, render } = boxed(["first", ...above], below, into);

        put([...addedAbove, "first", ...above], [...addedBelow, ...below], cards);
        render();

        expect(page.offsetOf("box")).toBe(before);
      },
    ),
  );
});

test("once the box that had focus is gone, or something else has it, the line at the view's top stays in place", () => {
  for (const focused of [undefined, "bar of a.txt"]) {
    const { page, put, render } = boxed(["a", "b", "c"], ["d"], lineHeight + 5);

    page.focused = focused;

    const file = put(["a", "b", "x", "y", "c"], ["d"]);

    render();

    expect(offsetOfLine(page, file, "b")).toBe(-5);
  }
});

// The box's place in the view, and the line at its top.
const lines = [["a", "b", "c"], ["d"]] as const;

test("the box stays in place in the frames after, as a thread that has arrived above it is measured, but not for good", () => {
  const { page, before, put, settle, frame } = boxed(...lines, 0);

  put(...lines, [10]);
  settle();

  for (const height of [40, 90, 60]) {
    put(...lines, [height]);
    expect(frame()).toBe(true);
    expect(page.offsetOf("box")).toBe(before);
  }

  let frames = 3;

  while (frame()) {
    frames += 1;
  }

  put(...lines, [100]);

  expect(frames).toBeLessThan(60);
  expect(frame()).toBe(false);
  expect(page.offsetOf("box")).toBe(before + 40);
});

test("a view that hears itself scroll goes on keeping the box in place, from where it was", () => {
  const { page, before, put, kept, settle, frame } = boxed(...lines, 0);

  put(...lines, [10]);
  settle();
  put(...lines, [40]);
  kept.moved();
  frame();

  expect(page.offsetOf("box")).toBe(before);
});

test("a view that's scrolled as it keeps the box in place lets go of it, and keeps it where it is then as more changes", () => {
  const { page, before, put, kept, settle, frame, render } = boxed(...lines, 0);

  put(...lines, [100]);
  settle();
  page.scrollBy(-30);
  put(...lines, [140]);
  frame();

  expect(page.offsetOf("box")).toBe(before + 70);

  kept.moved();
  put(...lines, [200]);
  render();

  expect(page.offsetOf("box")).toBe(before + 70);
});

test("as focus moves on while the box is kept in place, what has it then is, from where it was then", () => {
  const { page, put, kept, settle, frame } = boxed(...lines, 0);

  put(...lines, [100]);
  settle();
  page.focused = "bar of a.txt";
  put(...lines, [120]);
  kept.moved();

  const before = page.offsetOf("bar of a.txt");

  frame();

  expect(page.offsetOf("bar of a.txt")).toBe(before);

  settle();
  put(...lines, [150]);
  frame();

  expect(page.offsetOf("bar of a.txt")).toBe(before);
});

test("focus that moves as the view's rendered, before it settles, doesn't change what it keeps in place", () => {
  const { page, before, put, kept, render } = boxed(...lines, 0);

  kept.settle(false);
  put(...lines, [100]);
  kept.moved();
  render();

  expect(page.offsetOf("box")).toBe(before);
});

test("a box that opens stays in place from then on, as lines are added between it and the view's top, before the view has settled and after", () => {
  const { page, before, put, kept, settle, frame } = boxed(...lines, 0);

  page.focused = undefined;
  kept.moved();
  kept.settle(false);
  put(["x", "a", "b", "c"], ["d"]);
  page.focused = "box";
  kept.moved();
  settle();

  expect(page.offsetOf("box")).toBe(before);

  put(["x", "a", "y", "b", "c"], ["d"]);
  frame();

  expect(page.offsetOf("box")).toBe(before);

  put(["x", "a", "y", "z", "b", "c"], ["d"]);
  settle();

  expect(page.offsetOf("box")).toBe(before);
});

test("a box that's gone and then back, as its line shows in another diff, is back where it was", () => {
  const { page, before, put, settle } = boxed(...lines, 0);

  page.focused = undefined;
  settle();
  page.focused = "box";
  put(["a", "x", "b", "c"], ["d"]);
  settle();

  expect(page.offsetOf("box")).toBe(before);
});

test("a box shown anew stays in place, though the view was scrolled up as the one before it went from the page", () => {
  fc.assert(
    fc.property(
      fc.record({
        added: uniqueLines("added"),
        into: fc.integer({ min: 1, max: 80 }),
        up: fc.integer({ min: 1, max: 80 }),
      }),
      ({ added, into, up }) => {
        const { page, before, put, settle } = boxed(["first", ...lines[0]], lines[1], into);

        put(["first", ...added, ...lines[0]], lines[1]);
        page.element += 1;
        page.scrollBy(-up);
        settle();

        expect(page.offsetOf("box")).toBe(before);
      },
    ),
  );
});

test("a box that's gone and then shown anew stays in place, though the view was scrolled up meanwhile", () => {
  const { page, before, put, settle } = boxed(...lines, 50);

  page.focused = undefined;
  settle();
  page.focused = "box";
  put(["a", "x", "b", "c"], ["d"]);
  page.element += 1;
  page.scrollBy(-20);
  settle();

  expect(page.offsetOf("box")).toBe(before);
});

test("a view that keeps a box shown anew in place lets go of it once it's scrolled up", () => {
  const { page, before, put, settle, frame } = boxed(...lines, 50);

  put(["a", "x", "b", "c"], ["d"]);
  page.element += 1;
  settle();
  page.scrollBy(-10);
  frame();

  expect(page.offsetOf("box")).toBe(before + 10);
});

test("a view scrolled up to show a box that opens stays there, whether something else had focus before or nothing", () => {
  for (const focused of ["bar of a.txt", undefined]) {
    const { page, put, kept, settle } = boxed(...lines, 50);

    page.focused = focused;
    kept.moved();
    put(["a", "x", "b", "c"], ["d"]);
    page.element += 1;
    page.focused = "box";
    page.scrollBy(-20);

    const shown = page.offsetOf("box");

    settle();

    expect(page.offsetOf("box")).toBe(shown);
  }
});

test("a view scrolled as it keeps the box in place keeps it where that puts it from then on, whatever changes before the next frame", () => {
  const { page, before, put, kept, settle, frame } = boxed(...lines, 0);

  put(...lines, [100]);
  settle();
  page.scrollBy(-30);
  kept.moved();
  put(...lines, [140]);
  frame();
  settle();

  expect(page.offsetOf("box")).toBe(before + 30);
});

test("a view that hears focus move once it no longer keeps the box in place keeps it where it is by then", () => {
  const { page, before, put, kept, render } = boxed(...lines, 0);

  put(...lines, [40]);
  kept.moved();
  put(...lines, [90]);
  render();

  expect(page.offsetOf("box")).toBe(before + 40);
});

test("a view that keeps the line at its top in place, with focus on nothing in it, goes on as it hears itself scroll", () => {
  const { page, put, kept, settle, frame } = boxed(["a", "b", "c"], ["d"], lineHeight + 5);

  page.focused = undefined;
  kept.moved();
  put(["a", "b", "c"], ["d"], [100]);
  settle();
  kept.moved();

  const file = put(["a", "b", "c"], ["d"], [140]);

  frame();

  expect(offsetOfLine(page, file, "b")).toBe(-5);
});

// How many frames a view keeps a box in place for once it has settled so many times before the first.
function framesAfter(settled: number): number {
  const { settle, frame } = boxed(...lines, 0);

  for (let time = 0; time < settled; time += 1) {
    settle();
  }

  let frames = 0;

  while (frame()) {
    frames += 1;
  }

  return frames;
}

test("the box stays in place for as many frames though the view settles again before the first of them", () => {
  expect(framesAfter(2)).toBe(framesAfter(1));
});

test("a view that shows nothing for a while as it keeps a box in place is at its top after", () => {
  const { page, put, kept, settle, frame } = boxed(...lines, 50);

  put(...lines, [100]);
  settle();
  page.rows = [];
  kept.moved();
  frame();
  put(...lines);
  settle();

  expect(page.scrollTop()).toBe(0);
});

test("a view rendered again while it keeps the box in place goes on doing so, in one frame at a time", () => {
  const { page, before, put, settle, frame } = boxed(...lines, 0);
  const scrolled = page.scrollTop();

  put(...lines, [100]);
  settle();
  put(...lines, [130]);
  settle();
  put(...lines, [170]);
  frame();

  expect(page.offsetOf("box")).toBe(before);
  expect(page.scrollTop()).toBe(scrolled + 170);
});

test("while an action runs, the view lets go of the box", () => {
  const { page, before, put, settle, frame } = boxed(...lines, 0);

  put(...lines, [100]);
  settle();
  settle(true);
  put(...lines, [100 + lineHeight]);
  frame();

  expect(page.offsetOf("box")).toBe(before + lineHeight);
});
