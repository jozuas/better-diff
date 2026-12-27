import * as fc from "fast-check";
import { expect, test } from "vitest";

import { barPosition, ceilingUnder } from "./menu";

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

test("shows a bar where the pointer let go of a selection inside its area, above the point by the gap where it's room under the area's top and the ceiling, and else below it", () => {
  fc.assert(
    fc.property(shownBar, fc.boolean(), ({ area, bar, point, origin, ceiling, gap }, centred) => {
      const { left, top } = barPosition({ point, area, origin, ceiling, centred }, bar, gap);
      const room = point.y - gap - bar.height >= Math.max(area.y, ceiling);

      expect(origin.x + left).toBeGreaterThanOrEqual(area.x);
      expect(origin.x + left + bar.width).toBeLessThanOrEqual(area.x + area.width);
      expect(origin.y + top + bar.height === point.y - gap).toBe(room);
      expect(origin.y + top === point.y + gap).toBe(!room);
    }),
  );
});

test("shows a bar clear of what's said under the lines above the point, wherever the ceiling is", () => {
  const box = fc.record({
    x: fc.constant(0),
    y: fc.integer({ min: -500, max: 500 }),
    width: length,
    height: length,
  });

  fc.assert(
    fc.property(shownBar, fc.array(box), ({ area, bar, point, origin, ceiling, gap }, boxes) => {
      const above = boxes.filter(({ y, height }) => y + height <= point.y);
      const under = ceilingUnder(boxes, point, ceiling);
      const top = barPosition({ point, area, origin, ceiling: under, centred: true }, bar, gap).top;

      expect(above.every(({ y, height }) => y + height <= origin.y + top)).toBe(true);
      expect(under).toBeGreaterThanOrEqual(ceiling);
      expect(ceilingUnder([], point, ceiling)).toBe(ceiling);
    }),
  );
});

test("leaves a bar above the point though what's under its line, or lines below it, says something", () => {
  const point = { x: 0, y: 100 };

  expect(ceilingUnder([{ x: 0, y: 90, width: 9, height: 11 }], point, 7)).toBe(7);
  expect(ceilingUnder([{ x: 0, y: 90, width: 9, height: 10 }], point, 7)).toBe(100);
});

const placedIn = { x: 100, y: 50, width: 400, height: 300 };

// Where the bar is let go of at the point, in an area from its own corner.
function letGo(x: number, y: number, centred: boolean, area = placedIn) {
  return { point: { x, y }, area, origin: { x: area.x, y: area.y }, ceiling: 0, centred };
}

test("centres a bar on where the pointer let go of a selection, as far as its area leaves room", () => {
  const bar = { width: 60, height: 20 };

  expect(barPosition(letGo(300, 200, true), bar, 10)).toStrictEqual({ left: 170, top: 120 });
  expect(barPosition(letGo(110, 200, true), bar, 10).left).toBe(0);
  expect(barPosition(letGo(490, 200, true), bar, 10).left).toBe(340);
});

test("starts a bar shown for lines the keyboard selected at the start of the line's text, as far as its area leaves room", () => {
  const bar = { width: 60, height: 20 };

  expect(barPosition(letGo(130, 200, false), bar, 10)).toStrictEqual({ left: 30, top: 120 });
  expect(barPosition(letGo(480, 200, false), bar, 10).left).toBe(340);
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
