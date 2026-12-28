import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import type { AgentItem } from "./agent-items";
import {
  besidePosition,
  choiceOf,
  cornerOf,
  nextChoice,
  pointedChoice,
  rowsShown,
  sendMenuWidth,
} from "./send-choice";

function itemOf(given: Partial<AgentItem> = {}): AgentItem {
  return {
    label: "Docs pass",
    icon: "Bot",
    onPress: () => {},
    disabled: false,
    knows: false,
    ...given,
  };
}

// Some items, and the places of those that can be chosen.
const items = fc.array(fc.boolean(), { maxLength: 6 }).map((all) => ({
  all: all.map((disabled) => itemOf({ disabled })),
  enabled: all.flatMap((disabled, at) => (disabled ? [] : [at])),
}));

const { nothing } = { nothing: undefined };

test("the menu's items are each at their place among them all, in the sections that have any", () => {
  const [one, two, three] = [itemOf(), itemOf(), itemOf()];

  expect(rowsShown([[one, two], [], [three]])).toStrictEqual([
    {
      start: 0,
      rows: [
        { at: 0, item: one },
        { at: 1, item: two },
      ],
    },
    { start: 2, rows: [{ at: 2, item: three }] },
  ]);
});

test("the first agent that can be chosen is highlighted as the menu opens, and chosen, and else the one moved to", () => {
  const pressed = [vi.fn<() => void>(), vi.fn<() => void>(), vi.fn<() => void>()] as const;

  const all = pressed.map((onPress, at) => itemOf({ onPress, disabled: at === 0 }));

  expect(choiceOf(all, nothing).highlighted).toBe(1);

  choiceOf(all, nothing).choose?.();
  choiceOf(all, 2).choose?.();

  expect(choiceOf(all, 2).highlighted).toBe(2);
  expect(pressed.map(({ mock }) => mock.calls.length)).toStrictEqual([0, 1, 1]);
});

test("the agent that knows what's sent is highlighted as the menu opens, wherever it's listed, unless it can't be chosen, and else the one moved to", () => {
  const all = [false, true, false].map((knows) => itemOf({ knows }));

  expect(choiceOf(all, nothing).highlighted).toBe(1);
  expect(choiceOf(all, 0).highlighted).toBe(0);
  expect(
    choiceOf([itemOf(), itemOf({ knows: true, disabled: true }), itemOf()], nothing).highlighted,
  ).toBe(0);
  expect(nextChoice(all, choiceOf(all, nothing).highlighted, "down")).toBe(2);
});

test("nothing's highlighted, nor chosen, where nothing can be", () => {
  const none = { highlighted: nothing, choose: nothing };

  expect(choiceOf([], nothing)).toStrictEqual(none);
  expect(choiceOf([itemOf({ disabled: true }), itemOf({ disabled: true })], nothing)).toStrictEqual(
    none,
  );
  expect(nextChoice([], nothing, "down")).toBeUndefined();
  expect(nextChoice([itemOf({ disabled: true })], nothing, "up")).toBeUndefined();
});

test("with nothing highlighted yet, ↓ highlights the first agent that can be chosen", () => {
  expect(nextChoice([itemOf(), itemOf(), itemOf()], nothing, "down")).toBe(0);
});

test("the pointer highlights the agent it moves on, where that can be chosen, and the arrows go on from there", () => {
  const all = [false, true, false].map((disabled) => itemOf({ disabled }));

  expect([0, 1, 2, 3].map((at) => pointedChoice(all, 0, at))).toStrictEqual([0, 0, 2, 0]);
  expect(nextChoice(all, pointedChoice(all, nothing, 2), "down")).toBe(0);
});

test("the arrows highlight each agent that can be chosen in turn, round and back, and none that can't", () => {
  fc.assert(
    fc.property(items, ({ all, enabled }) => {
      const { highlighted: first } = choiceOf(all, nothing);
      const passed: (number | undefined)[] = [];
      let now = first;

      for (const _ of enabled) {
        passed.push(now);

        const next = nextChoice(all, now, "down");

        expect(nextChoice(all, next, "up")).toBe(now);

        now = next;
      }

      expect(passed).toStrictEqual(enabled);
      expect(now).toBe(first);
    }),
  );
});

test("a menu opened from anywhere in the panel goes above its bottom right corner, over the bar there", () => {
  const panel = { x: 320, y: 100, width: 1000, height: 700 };
  const { x, y, ...size } = cornerOf(panel);

  expect(size).toStrictEqual({ width: 0, height: 0 });
  expect({ right: x + sendMenuWidth, y }).toStrictEqual({ right: 1308, y: 760 });
});

const window = { width: 1000, height: 800 };

const menu = { width: 380, height: 200 };

test("the menu goes under what it's of, from its left edge, while there's room, and above it where there's more there", () => {
  const of = { x: 100, y: 200, width: 600, height: 300 };

  expect(besidePosition(of, menu, window)).toStrictEqual({ left: 100, top: 504 });
  expect(besidePosition({ ...of, y: 220 }, menu, window)).toStrictEqual({ left: 100, top: 524 });
  expect(besidePosition({ ...of, y: 400 }, menu, window)).toStrictEqual({ left: 100, top: 196 });
  expect(besidePosition({ ...of, y: 230, height: 291 }, menu, window)).toStrictEqual({
    left: 100,
    top: 525,
  });
});

test("the menu goes under what it's of where there's as much room as above it", () => {
  const of = { x: 100, y: 250, width: 600, height: 300 };

  expect(besidePosition(of, menu, window)).toStrictEqual({ left: 100, top: 554 });
});

test("the menu stays on the side it's on as it grows, and in the window", () => {
  const length = fc.integer({ min: 0, max: 600 });

  fc.assert(
    fc.property(
      fc.record({ x: length, y: length, width: length, height: length }),
      fc.record({ width: length, height: length }),
      (of, size) => {
        const { left, top } = besidePosition(of, size, window);

        expect(left).toBeGreaterThanOrEqual(8);
        expect(top).toBeGreaterThanOrEqual(8);
        expect(left + size.width).toBeLessThanOrEqual(992);
        expect(top + size.height).toBeLessThanOrEqual(792);
      },
    ),
  );
  expect(
    [200, 260].map(
      (height) =>
        besidePosition({ x: 0, y: 500, width: 100, height: 200 }, { ...menu, height }, window).top,
    ),
  ).toStrictEqual([296, 236]);
});
