import * as fc from "fast-check";
import { expect, test } from "vitest";

import { barPosition, roomAround } from "./menu";

const length = fc.integer({ min: 0, max: 2000 });

// An area on the page, a bar no wider than it, where the pointer let go in it, the highest the page
// shows the area's lines from, a gap, and the corner of what the bar is placed in.
const shownBar = fc
  .record({
    x: fc.integer({ min: -500, max: 500 }),
    y: fc.integer({ min: -500, max: 500 }),
    width: length,
    height: length,
  })
  .chain((area) =>
    fc.record({
      area: fc.constant(area),
      bar: fc.record({ width: fc.integer({ min: 0, max: area.width }), height: length }),
      point: fc.record({
        x: fc.integer({ min: area.x, max: area.x + area.width }),
        y: fc.integer({ min: area.y, max: area.y + area.height }),
      }),
      origin: fc.record({
        x: fc.integer({ min: -900, max: 900 }),
        y: fc.integer({ min: -900, max: 900 }),
      }),
      ceiling: fc.integer({ min: -600, max: 600 }),
      gap: fc.integer({ min: 1, max: 20 }),
    }),
  );

const { nothing } = { nothing: undefined };

test("shows a bar where the pointer let go of a selection above the point by the gap where it's room under the area's top and the ceiling, and else below it", () => {
  fc.assert(
    fc.property(shownBar, fc.boolean(), ({ area, bar, point, origin, ceiling, gap }, centred) => {
      const from = { point, area, origin, ceiling, under: nothing, centred };
      const { top } = barPosition(from, bar, gap);
      const room = point.y - gap - bar.height >= Math.max(area.y, ceiling);

      expect(origin.y + top + bar.height === point.y - gap).toBe(room);
      expect(origin.y + top === point.y + gap).toBe(!room);
    }),
  );
});

test("keeps a bar 8 clear of its area's left and right edges, or in the middle of an area with less room than that", () => {
  // An area, by how much wider than the bar it is.
  const spare = fc.oneof(fc.integer({ min: 0, max: 20 }), length);

  fc.assert(
    fc.property(shownBar, spare, fc.boolean(), ({ area, bar, ...from }, wider, centred) => {
      const width = bar.width + wider;
      const at = { ...from, area: { ...area, width }, under: nothing, centred };
      const before = from.origin.x + barPosition(at, bar, from.gap).left - area.x;
      const after = wider - before;

      expect(Math.min(before, after)).toBeGreaterThanOrEqual(Math.min(8, wider / 2));
    }),
  );
});

test("shows a bar clear of what's said under the lines above the point and below it, wherever the ceiling is, or level with the point where it would cover either", () => {
  const said = fc
    .array(fc.record({ y: fc.integer({ min: -500, max: 1500 }), height: fc.nat(300) }))
    .map((boxes) => boxes.toSorted((one, other) => one.y - other.y));

  fc.assert(
    fc.property(shownBar, said, ({ area, bar, point, origin, ceiling, gap }, spans) => {
      const boxes = spans.map((span) => ({ ...area, ...span }));
      const room = roomAround(point, area, boxes, ceiling);
      const from = { point, area, origin, ...room, centred: true };
      const top = origin.y + barPosition(from, bar, gap).top;
      const foot = top + bar.height;
      const above = boxes.filter(({ y, height }) => y + height <= point.y);
      const below = boxes.filter(({ y }) => y > point.y);

      const isClear = [
        above.every(({ y, height }) => y + height <= top),
        below.every(({ y }) => foot <= y),
      ];

      const isLevel = [
        top === point.y - bar.height / 2,
        below.some(({ y }) => y < point.y + gap + bar.height),
      ];

      expect([isClear, isLevel]).toContainEqual([true, true]);
      expect(room.ceiling).toBeGreaterThanOrEqual(ceiling);
    }),
  );
});

test("what's said spanning the point takes none of the room around it, as what's under its line", () => {
  const point = { x: 0, y: 100 };
  const area = { x: 0, y: 0, width: 9, height: 900 };
  const spanning = { x: 0, y: 90, width: 9, height: 11 };

  expect(roomAround(point, area, [spanning], 7)).toStrictEqual({ ceiling: 7, under: undefined });
  expect(roomAround(point, area, [{ ...spanning, height: 10 }], 7).ceiling).toBe(100);
  expect(roomAround(point, area, [{ ...spanning, y: 100 }], 7).under).toBeUndefined();
});

test("side by side, only what's said on the point's side takes room around it, or where the pointer let go past them, on the nearer one", () => {
  const area = { x: 100, y: 0, width: 800, height: 900 };
  const left = { x: 100, y: 200, width: 400, height: 50 };
  const right = { ...left, x: 501, y: 300 };
  const said = [left, right];

  const under = [50, 100, 500, 501, 900, 950].map(
    (x) => roomAround({ x, y: 80 }, area, said, 0).under,
  );

  expect(under).toStrictEqual([left, left, left, right, right, right]);
  expect(roomAround({ x: 700, y: 280 }, area, said, 0).ceiling).toBe(0);
  expect(roomAround({ x: 300, y: 280 }, area, said, 0).ceiling).toBe(250);
});

const placedIn = { x: 100, y: 50, width: 400, height: 300 };

// Where the bar is let go of at the point, in an area from its own corner.
function letGo(x: number, y: number, centred: boolean, area = placedIn) {
  const origin = { x: area.x, y: area.y };

  return { point: { x, y }, area, origin, ceiling: 0, under: nothing, centred };
}

test("a bar with no room above the point nor below it is level with it, at the end of what's said there", () => {
  const under = { x: 100, y: 230, width: 300, height: 60 };
  const from = { ...letGo(120, 200, false), ceiling: 190 };
  const bar = { width: 60, height: 20 };

  expect(barPosition({ ...from, under }, bar, 10)).toStrictEqual({ left: 20, top: 160 });
  expect(barPosition({ ...from, under: { ...under, y: 229 } }, bar, 10)).toStrictEqual({
    left: 240,
    top: 140,
  });
});

test("centres a bar on where the pointer let go of a selection, as far as its area leaves room", () => {
  const bar = { width: 60, height: 20 };

  expect(barPosition(letGo(300, 200, true), bar, 10)).toStrictEqual({ left: 170, top: 120 });
  expect(barPosition(letGo(110, 200, true), bar, 10).left).toBe(8);
  expect(barPosition(letGo(490, 200, true), bar, 10).left).toBe(332);
});

test("starts a bar shown for lines the keyboard selected at the start of the line's text, as far as its area leaves room", () => {
  const bar = { width: 60, height: 20 };

  expect(barPosition(letGo(130, 200, false), bar, 10)).toStrictEqual({ left: 30, top: 120 });
  expect(barPosition(letGo(480, 200, false), bar, 10).left).toBe(332);
});

test("places a bar from the corner of what it's in", () => {
  const at = { ...letGo(300, 200, true), origin: { x: 20, y: -30 } };

  expect(barPosition(at, { width: 60, height: 20 }, 10)).toStrictEqual({ left: 250, top: 200 });
});

test("shows a bar for a selection let go of past its area as at the area's edge", () => {
  const area = { x: 0, y: 100, width: 400, height: 300 };
  const bar = { width: 60, height: 20 };

  expect(barPosition(letGo(200, 900, true, area), bar, 10).top).toBe(270);
  expect(barPosition(letGo(200, 400, true, area), bar, 10).top).toBe(270);
  expect(barPosition(letGo(200, 20, true, area), bar, 10).top).toBe(10);
  expect(barPosition(letGo(200, 100, true, area), bar, 10).top).toBe(10);
});

test("shows a bar wider than its area from the area's left edge", () => {
  const area = { x: 100, y: 0, width: 40, height: 200 };

  expect(barPosition(letGo(150, 100, true, area), { width: 60, height: 20 }, 4).left).toBe(0);
});

test("shows a bar that just fits above where the pointer let go there", () => {
  const area = { x: 0, y: 40, width: 400, height: 300 };
  const bar = { width: 60, height: 20 };

  expect(barPosition({ ...letGo(200, 70, true, area), ceiling: 30 }, bar, 10).top).toBe(0);
  expect(barPosition({ ...letGo(200, 70, true, area), ceiling: 41 }, bar, 10).top).toBe(40);
});
