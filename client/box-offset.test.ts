import * as fc from "fast-check";
import { expect, test } from "vitest";

import { boxOffset } from "./box-offset";

// What the ring around a box that has focus takes.
const ring = 4;

const heights = fc.record({
  room: fc.integer({ min: 200, max: 1200 }),
  bars: fc.integer({ min: 0, max: 120 }),
  above: fc.integer({ min: 0, max: 700 }),
  height: fc.integer({ min: 40, max: 2000 }),
});

test("a box and its line both show whole below the bars, as far from them as from the view's end, wherever they fit", () => {
  fc.assert(
    fc.property(heights, (given) => {
      const { room, bars, above, height } = given;

      fc.pre(above + height + 2 * ring <= room - bars);

      const box = boxOffset(given);

      expect(box - above - bars).toBe(room - (box + height));
    }),
  );
});

test("a box too tall to show whole shows from its line, right under the bars, where that leaves it half of the room or more", () => {
  fc.assert(
    fc.property(heights, (given) => {
      const { room, bars, above, height } = given;

      fc.pre(above + height > room - bars);
      fc.pre(2 * above <= room - bars);

      expect(boxOffset(given)).toBe(bars + above + ring);
    }),
    { examples: [[{ room: 220, bars: 20, above: 100, height: 101 }]] },
  );
});

test("a box too far below its line to show with it shows as one that has none does", () => {
  fc.assert(
    fc.property(heights, (given) => {
      const { room, bars, above, height } = given;

      fc.pre(above + height > room - bars);
      fc.pre(2 * above > room - bars);

      expect(boxOffset(given)).toBe(boxOffset({ ...given, above: 0 }));
    }),
  );
});

test.each([
  ["whole, with its line", { room: 800, bars: 80, above: 20, height: 100 }, 400],
  ["from its line, where it's taller", { room: 800, bars: 80, above: 20, height: 900 }, 104],
  ["whole, without a line far above", { room: 800, bars: 80, above: 700, height: 200 }, 340],
])("a box shows %s", (_, given, offset) => {
  expect(boxOffset(given)).toBe(offset);
});
