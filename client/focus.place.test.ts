import * as fc from "fast-check";
import { expect, test } from "vitest";

import { places, recorded } from "../test/keyboard-focus";
import { fileBar, modeBar } from "./focus";
import type { BarAt } from "./focus";

// A place's order in the view, as one number.
function order([file, bar]: BarAt): number {
  return file * 100 + bar;
}

// What's done as focus moves on from a place that's gone, among bars at the others.
function movedOn(all: readonly BarAt[], gone: BarAt): string[] {
  const hunks = all
    .filter(([, bar]) => bar >= 0)
    .toSorted((one, other) => order(one) - order(other));

  const next = hunks.find((at) => order(at) >= order(gone)) ?? hunks.at(-1);

  return next === undefined ? [] : [`focus ${next.join(",")}`];
}

const place = fc.tuple(fc.nat(3), fc.integer({ min: fileBar, max: 3 }));

test("once what had focus is gone, focus moves at once to the hunk in its place, or the first after it, or else the last there is, without showing it", () => {
  fc.assert(
    fc.property(places, place, (all, gone) => {
      const { done, focus, add } = recorded();

      add(...all);
      focus.toPlace(gone);

      expect(done).toStrictEqual(movedOn(all, gone));
    }),
  );
});

test("focus moves on from what's gone to the bar of a file shown without hunks, and not to that of one whose diff isn't read yet", () => {
  const { done, focus, stop } = recorded();

  focus.addStop({ ...stop([0, fileBar]), bare: false });
  focus.addStop({ ...stop([1, fileBar]), bare: true });
  focus.toPlace([0, modeBar]);

  expect(done).toStrictEqual(["focus 1,-2"]);
});

test("focus moves on from what's gone in place of to a file keys opened once that shows", () => {
  const { done, focus, add, stop } = recorded();
  const file = { group: "modified", path: "late" } as const;

  add([0, 0]);
  focus.toFile(file, () => {});
  focus.toPlace([0, 1]);
  focus.addStop(stop([1, 0], "late"));
  focus.shown(file, "uncommitted");

  expect(done).toStrictEqual(["focus 0,0"]);
});
