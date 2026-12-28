import * as fc from "fast-check";
import { expect, test } from "vitest";

import { crossing, places, recorded } from "../test/keyboard-focus";
import type { BarAt, KeyboardFocus } from "./focus";

type By = Parameters<KeyboardFocus["leadsOn"]>[1];

const moves = { bar: "toBarBy", file: "toFileBy", hunk: "toLinesBy" } as const;

// A view's bars, and one of them, or a place it has none at.
const barsAndOne = places.chain((shown) =>
  fc.tuple(
    fc.constant(shown),
    fc.oneof({ weight: 5, arbitrary: fc.constantFrom(...shown) }, fc.constant<BarAt>([9, 9])),
  ),
);

// Which ways focus moves on from the place in a view that shows the bars, and which it says it does.
function moving(shown: readonly BarAt[], at: BarAt, by: By, crosses: boolean) {
  const { done, focus, add } = recorded();

  if (crosses) {
    crossing(focus, done);
  }

  add(...shown);

  const said = focus.leadsOn(at, by);

  expect(done).toStrictEqual([]);

  const moved = ([1, -1] as const).filter((way) => {
    const before = done.length;

    focus[moves[by]](at, way);

    return done.length > before;
  });

  return { said, moved };
}

test("focus leads on from a bar by a bar, a file or a hunk exactly the ways the keys that move it so move it, in the view or across files", () => {
  fc.assert(
    fc.property(
      barsAndOne,
      fc.constantFrom<By>("bar", "file", "hunk"),
      fc.boolean(),
      ([shown, at], by, crosses) => {
        const { said, moved } = moving(shown, at, by, crosses);

        expect(said).toStrictEqual(moved);
      },
    ),
    {
      examples: [
        [[[[0, -2]], [0, -2]], "bar", false],
        [[[[0, -2]], [0, -2]], "file", true],
        [[[[0, 0]], [0, 0]], "hunk", true],
        [
          [
            [
              [0, 0],
              [0, 1],
            ],
            [0, 0],
          ],
          "hunk",
          false,
        ],
        [
          [
            [
              [0, 0],
              [0, 1],
            ],
            [0, 1],
          ],
          "hunk",
          false,
        ],
      ],
    },
  );
});

test("focus leads on across no files while the sidebar lists none beside the view's", () => {
  const { focus, add } = recorded();
  const none: { group: "modified"; path: string }[] = [];

  add([0, 0]);
  focus.addCrossing();
  focus.addListed({ listed: () => none[0], open: () => {} });

  expect([focus.leadsOn([0, 0], "bar"), focus.leadsOn([0, 0], "file")]).toStrictEqual([[], []]);
});
