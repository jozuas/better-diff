import * as fc from "fast-check";
import { expect, test } from "vitest";

import { places, recorded } from "../test/keyboard-focus";
import { fileBar, modeBar } from "./focus";
import type { BarAt } from "./focus";

// What moving focus to what's in sight does in a view with the bars, where those the numbers say are,
// near the place, if it's given.
function toSight(added: readonly BarAt[], inSight: readonly BarAt[], near?: BarAt): string[] {
  const { done, focus, add } = recorded((place) =>
    inSight.some((each) => each.join(",") === place.join(",")),
  );

  add(...added);
  focus.toSight(near);

  return done;
}

const someInSight = places.chain((added) => fc.tuple(fc.constant(added), fc.subarray(added)));

test("focus moves to one bar in sight, wherever it's to be near, without scrolling to it, and to none while none is", () => {
  fc.assert(
    fc.property(someInSight, fc.option(places), ([added, inSight], near) => {
      const done = toSight(added, inSight, near?.[0]);

      expect(done).toHaveLength(Math.min(1, inSight.length));
      expect(inSight.map((place) => `focus ${place.join(",")}`)).toStrictEqual(
        expect.arrayContaining(done),
      );
    }),
  );
});

test("focus moves to the first hunk's bar in sight, past files' bars and mode changes', and to one of those only with no hunk's in sight", () => {
  const added: BarAt[] = [
    [1, 1],
    [1, 0],
    [1, modeBar],
    [1, fileBar],
    [0, 0],
    [0, fileBar],
  ];

  expect(toSight(added, added)).toStrictEqual(["focus 0,0"]);
  expect(
    toSight(
      added,
      added.filter(([file]) => file === 1),
    ),
  ).toStrictEqual(["focus 1,0"]);
  expect(
    toSight(added, [
      [1, modeBar],
      [1, fileBar],
    ]),
  ).toStrictEqual(["focus 1,-2"]);
});

test("focus moves to the bar of a file shown without hunks, as one that's binary, before a hunk's further down", () => {
  const { done, focus, stop } = recorded();

  focus.addStop(stop([1, 0]));
  focus.addStop({ ...stop([0, fileBar]), bare: true });
  focus.toSight();

  expect(done).toStrictEqual(["focus 0,-2"]);
});

test("near a hunk, focus moves to its bar, or its file's while that's out of sight, before those further up", () => {
  const added: BarAt[] = [
    [0, 0],
    [1, fileBar],
    [1, 0],
    [1, 1],
  ];

  expect(toSight(added, added, [1, 1])).toStrictEqual(["focus 1,1"]);
  expect(toSight(added, added.slice(0, 3), [1, 1])).toStrictEqual(["focus 1,-2"]);
  expect(toSight(added, added.slice(0, 1), [1, 1])).toStrictEqual(["focus 0,0"]);
});
