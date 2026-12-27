import * as fc from "fast-check";
import { expect, test } from "vitest";

import { boxOffset, wholeOffset } from "./box-offset";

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

test("a box's line shows below the bars wherever both fit, however little room is left", () => {
  fc.assert(
    fc.property(heights, fc.nat({ max: 2 * ring }), (given, left) => {
      const { bars, above, height } = given;
      const box = boxOffset({ ...given, room: bars + above + height + left });

      expect(box - above).toBeGreaterThanOrEqual(bars);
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

// Where in a view a box is, some of it above or below what shows.
const placed = fc.tuple(heights, fc.integer({ min: -2000, max: 2000 })).map(([given, top]) => ({
  room: given.room,
  bars: given.bars,
  height: given.height,
  top,
}));

test("a box that opens shows whole, with the ring around it, moved no further than that takes, wherever it fits", () => {
  fc.assert(
    fc.property(placed, fc.nat({ max: 1200 }), (given, further) => {
      const { room, bars, height, top } = given;
      const highest = bars + ring;
      const lowest = room - ring - height;

      fc.pre(highest <= lowest);

      const offset = wholeOffset(given);
      // Another place it shows whole at.
      const other = highest + (further % (lowest - highest + 1));

      expect(offset).toBeGreaterThanOrEqual(highest);
      expect(offset).toBeLessThanOrEqual(lowest);
      expect(Math.abs(offset - top)).toBeLessThanOrEqual(Math.abs(other - top));
    }),
  );
});

test("a box that opens taller than there's room for shows from its top", () => {
  fc.assert(
    fc.property(placed, (given) => {
      const { room, bars, height } = given;

      fc.pre(bars + height + 2 * ring > room);

      expect(wholeOffset(given)).toBe(bars + ring);
    }),
  );
});

test.each([
  ["stays where it shows whole", 300, 300],
  ["comes down from under the bars", 60, 84],
  ["comes up from the view's end", 750, 696],
])("a box that opens %s", (_, top, offset) => {
  expect(wholeOffset({ room: 800, bars: 80, height: 100, top })).toBe(offset);
});
