import * as fc from "fast-check";
import { expect, test } from "vitest";

import { steppedTo, tabbedBy, tabbedTo } from "./tabbing";

const unheld = { code: "Tab", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };

test("focus moves on with Tab, and back with Shift too, and neither another key nor one with another held does", () => {
  const tab = { ...unheld, key: "Tab" };

  expect([tabbedBy(tab), tabbedBy({ ...tab, shiftKey: true })]).toStrictEqual([1, -1]);
  expect(
    [
      { ...tab, key: "Enter" },
      { ...tab, altKey: true },
      { ...tab, ctrlKey: true },
      { ...tab, metaKey: true },
    ].map(tabbedBy),
  ).toStrictEqual([undefined, undefined, undefined, undefined]);
});

// Where that many presses go, one after another, from nothing inside.
function reached(
  inside: readonly number[],
  stopsOn: ReadonlySet<number>,
  by: 1 | -1,
  times: number,
): (number | undefined)[] {
  const each: (number | undefined)[] = [];

  while (each.length < times) {
    each.push(tabbedTo(inside, (item) => stopsOn.has(item), each.at(-1) ?? null, by));
  }

  return each;
}

test("the next press after the last thing Tab stops on goes to the first again, once it's been to each, whatever's between them, and Shift+Tab goes back through them", () => {
  fc.assert(
    fc.property(fc.array(fc.boolean(), { maxLength: 8 }), (others) => {
      const stopping = [true, ...others];
      const inside = [...stopping.keys()];
      const stops = inside.filter((item) => stopping[item] === true);
      const times = stops.length + 1;

      expect(reached(inside, new Set(stops), 1, times)).toStrictEqual([...stops, stops[0]]);
      expect(reached(inside, new Set(stops), -1, times)).toStrictEqual([
        ...stops.toReversed(),
        stops.at(-1),
      ]);
    }),
  );
});

const inside = ["message", "row", "its button", "footer"];

function isStop(item: string): boolean {
  return item !== "its button";
}

test("from what it doesn't stop on, as a button in a row, Tab goes to what's after it, and Shift+Tab to the row it's in", () => {
  expect([
    tabbedTo(inside, isStop, "its button", 1),
    tabbedTo(inside, isStop, "its button", -1),
  ]).toStrictEqual(["footer", "row"]);
});

test("where there's nothing to stop on, neither goes anywhere", () => {
  expect([
    tabbedTo(["its button"], isStop, "its button", 1),
    tabbedTo(["its button"], isStop, null, -1),
  ]).toStrictEqual([undefined, undefined]);
});

// Where a step on, 1, or back, -1, goes from each of them.
function stepped(by: 1 | -1): (string | undefined)[] {
  return inside.map((item) => steppedTo(inside, isStop, item, by));
}

test("stepping goes to what's before or after what has focus, of what's stopped on, and past neither end", () => {
  expect(stepped(1)).toStrictEqual(["row", "footer", "footer", undefined]);
  expect(stepped(-1)).toStrictEqual([undefined, "message", "row", "row"]);
});
