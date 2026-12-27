import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { draggedFrom, dragMark, dragOver, dragStart, followPointer } from "./line-drag";
import type { Drag, DraggedPage, PointerPage } from "./line-drag";

// Lines of a hunk one under the other, by their indices in it, each with how far down the page its
// top is: what shows under one, such as a comment, makes the next lower.
const shownLines = fc
  .tuple(
    fc.array(fc.record({ skipped: fc.nat({ max: 3 }), height: fc.integer({ min: 1, max: 90 }) }), {
      maxLength: 40,
    }),
    fc.integer({ min: -400, max: 400 }),
  )
  .map(([shown, top]) => {
    const tops = new Map<number, number>();
    let line = -1;
    let y = top;

    for (const { skipped, height } of shown) {
      line += 1 + skipped;
      tops.set(line, y);
      y += height;
    }

    return tops;
  });

const heights = fc.integer({ min: -500, max: 4000 });

// Of the lines on the page, the last that starts above the height, or the first, above them all.
function lineAt(tops: ReadonlyMap<number, number>, y: number): number | undefined {
  const shown = [...tops];
  const [line] = shown.findLast(([, top]) => top <= y) ?? shown[0] ?? [];

  return line;
}

// What a drag from the first line to the last selects, and with no lines, nothing.
function selecting(anchor?: number, head?: number): string | undefined {
  return anchor === undefined ? undefined : `select ${anchor} to ${String(head)}`;
}

// A page showing the lines, and what a drag over them did on it, in order.
function pageOf(tops: ReadonlyMap<number, number>) {
  const did: string[] = [];

  const page: DraggedPage = {
    topOf: (line) => tops.get(line) ?? Number.NaN,
    select: (anchor, head) => {
      did.push(`select ${anchor} to ${head}`);
    },
    reveal: (line) => {
      did.push(`reveal ${line}`);
    },
    comment: () => {
      did.push("comment");
    },
  };

  return { page, did };
}

// Five lines, 20 tall, from 100 down the page.
const five = new Map([0, 1, 2, 3, 4].map((line) => [line, 100 + 20 * line]));

function dragFive(start: "number" | "comment", y: number) {
  const { page, did } = pageOf(five);

  return { drag: dragOver([...five.keys()], { start, y }, page), did };
}

test("a drag over a hunk of thousands of lines reads how far down the page only a few of them are", () => {
  const { page, did } = pageOf(new Map());
  const topOf = vi.fn<DraggedPage["topOf"]>((line) => line * 20);
  const lines = Array.from({ length: 5000 }, (_, line) => line);

  dragOver(lines, { start: "number", y: 61_007 }, { ...page, topOf });

  expect(did).toStrictEqual(["select 3050 to 3050"]);
  expect(topOf.mock.calls.length).toBeLessThan(15);
});

test("a drag from a number selects from the line it's pressed on to the one it's at, wherever it's been", () => {
  fc.assert(
    fc.property(shownLines, heights, fc.array(heights), heights, (tops, pressed, moves, last) => {
      const { page, did } = pageOf(tops);
      const drag = dragOver([...tops.keys()], { start: "number", y: pressed }, page);

      for (const y of [...moves, last]) {
        drag?.move(y);
      }

      expect(did.findLast((each) => each.startsWith("select"))).toBe(
        selecting(lineAt(tops, pressed), lineAt(tops, last)),
      );
    }),
  );
});

test("a drag from a number selects its line as it's pressed, and shows each other line it reaches, once, and nothing starts as it's let go", () => {
  const { drag, did } = dragFive("number", 125);

  drag?.move(139);
  drag?.move(141);
  drag?.move(150);
  drag?.move(500);
  drag?.move(126);
  drag?.letGo();

  expect(did).toStrictEqual([
    "select 1 to 1",
    "select 1 to 2",
    "reveal 2",
    "select 1 to 4",
    "reveal 4",
    "select 1 to 1",
    "reveal 1",
  ]);
});

test("a drag from a comment button starts a comment on the lines it selected once it's let go", () => {
  const { drag, did } = dragFive("comment", 165);

  drag?.move(0);
  drag?.letGo();

  expect(did).toStrictEqual(["select 3 to 0", "reveal 0", "comment"]);
});

test("a drag from a comment button back to its line starts a comment on that alone", () => {
  const { drag, did } = dragFive("comment", 165);

  drag?.move(145);
  drag?.move(165);
  drag?.letGo();

  expect(did.slice(2)).toStrictEqual(["select 3 to 3", "reveal 3", "comment"]);
});

test("a comment button let go of on its line is left to do what it does", () => {
  const { drag, did } = dragFive("comment", 165);

  drag?.move(170);
  drag?.letGo();

  expect(did).toStrictEqual([]);
});

test("there's no drag over no lines", () => {
  expect(dragOver([], { start: "number", y: 10 }, pageOf(new Map()).page)).toBeUndefined();
});

// An element inside one with the data- attributes, if any, that a selector would find it by.
function inside(dataset?: Readonly<Record<string, string>>) {
  return {
    closest: (selectors: string) =>
      selectors === "[data-drags]" && dataset !== undefined ? { dataset } : null,
  };
}

const press = { button: 0, ctrlKey: false, pointerType: "mouse" };

test("a press drags from the line's number or comment button it's in, and from nothing else", () => {
  expect(draggedFrom(inside(dragMark.number))).toBe("number");
  expect(draggedFrom(inside(dragMark.comment))).toBe("comment");
  expect(draggedFrom(inside({ drags: "else" }))).toBeUndefined();
  expect(draggedFrom(inside())).toBeUndefined();
});

test("a press on what isn't an element drags from nothing", () => {
  expect(draggedFrom(null)).toBeUndefined();
  expect(draggedFrom({})).toBeUndefined();
  expect(draggedFrom({ closest: () => ({}) })).toBeUndefined();
});

test("only the main button of a mouse or a pen starts a drag, without Ctrl", () => {
  const target = inside(dragMark.number);

  expect(dragStart({ ...press, target })).toBe("number");
  expect(dragStart({ ...press, target, pointerType: "pen" })).toBe("number");
  expect(dragStart({ ...press, target, pointerType: "touch" })).toBeUndefined();
  expect(dragStart({ ...press, target, button: 2 })).toBeUndefined();
  expect(dragStart({ ...press, target, ctrlKey: true })).toBeUndefined();
});

// A page the pointer's on, where what's under it keeps what it does to itself, but from what
// captures it, with what moves it there, and what a drag that follows it heard.
function pointer() {
  const listening: Parameters<PointerPage["addEventListener"]>[] = [];
  const heard: string[] = [];

  const page: PointerPage = {
    addEventListener: (...listened) => {
      listening.push(listened);
    },
  };

  const drag: Drag = {
    move: (y) => {
      heard.push(`move ${y}`);
    },
    letGo: () => {
      heard.push("let go");
    },
  };

  function send(type: string, clientY: number): void {
    for (const [heardType, listener, { capture, signal }] of listening) {
      if (heardType === type && capture && !signal.aborted) {
        listener({ clientY });
      }
    }
  }

  return { page, heard, drag, send };
}

test("a drag hears the pointer move, up to where it's let go, and nothing after", () => {
  const { page, heard, drag, send } = pointer();

  followPointer(page, () => drag);
  send("pointermove", 3);
  send("pointerup", 5);
  send("pointermove", 7);
  send("pointerup", 9);

  expect(heard).toStrictEqual(["move 3", "move 5", "let go"]);
});

test("a drag hears nothing once the browser takes the pointer over", () => {
  const { page, heard, drag, send } = pointer();

  followPointer(page, () => drag);
  send("pointercancel", 1);
  send("pointermove", 3);
  send("pointerup", 5);

  expect(heard).toStrictEqual([]);
});

test("the pointer moving and let go before there's a drag does nothing", () => {
  const { page, send } = pointer();
  const drag = vi.fn<() => Drag | undefined>();

  followPointer(page, drag);
  send("pointermove", 3);
  send("pointerup", 5);

  expect(drag).toHaveBeenCalledWith();
});
