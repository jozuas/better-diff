import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commitsHeight, defaultWidth, draggedSize, fileListWidth } from "./resize";

const size = fc.integer({ min: -2000, max: 4000 });

// A panel wide enough for both, and a width wanted between the file list's narrowest and what
// leaves the diff its own.
const roomy = fc
  .integer({ min: 400, max: 4000 })
  .chain((panel) => fc.tuple(fc.integer({ min: 160, max: panel - 240 }), fc.constant(panel)));

test("gives the file list the width wanted while it's between 160 and what leaves the diff 240", () => {
  fc.assert(
    fc.property(roomy, ([wanted, panel]) => {
      expect(fileListWidth(wanted, panel)).toBe(wanted);
    }),
    { examples: [[[160, 400]], [[760, 1000]]] },
  );
});

test.each([
  [100, 1000, 160],
  [900, 1000, 760],
  [300, 300, 160],
])("gives the file list %i wide in a panel %i wide %i", (wanted, panel, given) => {
  expect(fileListWidth(wanted, panel)).toBe(given);
});

test("widens the file list no less as more is wanted", () => {
  fc.assert(
    fc.property(size, size, size, (wanted, more, panel) => {
      expect(fileListWidth(Math.max(wanted, more), panel)).toBeGreaterThanOrEqual(
        fileListWidth(wanted, panel),
      );
    }),
  );
});

test("starts the file list 280 wide", () => {
  expect(defaultWidth).toBe(280);
});

// Room under the filter for both, and a height wanted between the commits' shortest and what leaves
// the files theirs.
const tallEnough = fc
  .integer({ min: 160, max: 4000 })
  .chain((room) => fc.tuple(fc.integer({ min: 80, max: room - 80 }), fc.constant(room)));

test("gives the commits' pane the height wanted while it's between 80 and what leaves the files 80", () => {
  fc.assert(
    fc.property(tallEnough, ([wanted, room]) => {
      expect(commitsHeight(wanted, room)).toBe(wanted);
    }),
    { examples: [[[80, 160]], [[520, 600]]] },
  );
});

test.each([
  [40, 600, 80],
  [700, 600, 520],
  [100, 100, 80],
])("gives the commits' pane %i tall wanted in room %i tall %i", (wanted, room, given) => {
  expect(commitsHeight(wanted, room)).toBe(given);
});

test("heightens the commits' pane no less as more is wanted", () => {
  fc.assert(
    fc.property(size, size, size, (wanted, more, room) => {
      expect(commitsHeight(Math.max(wanted, more), room)).toBeGreaterThanOrEqual(
        commitsHeight(wanted, room),
      );
    }),
  );
});

test.each([
  [150, 330],
  [40, 220],
  [100, 280],
])(
  "wants what grows along the page the size at a drag's start, 280 at 100, plus how far it's gone, to %i: %i",
  (at, wanted) => {
    expect(draggedSize({ at: 100, size: 280 }, 300, at, "along")).toBe(wanted);
  },
);

test.each([
  [150, 230],
  [40, 340],
  [100, 280],
])(
  "wants what grows back up the page the size at a drag's start, 280 at 100, less how far it's gone, to %i: %i",
  (at, wanted) => {
    expect(draggedSize({ at: 100, size: 280 }, 300, at, "back")).toBe(wanted);
  },
);

test("wants the size as it is without a drag, whichever way what's resized grows", () => {
  fc.assert(
    fc.property(
      size,
      size,
      fc.constantFrom("along" as const, "back" as const),
      (now, at, grows) => {
        expect(draggedSize(null, now, at, grows)).toBe(now);
      },
    ),
  );
});

test("a drag there and back wants the size at its start, whichever way what's resized grows", () => {
  fc.assert(
    fc.property(
      size,
      size,
      size,
      fc.constantFrom("along" as const, "back" as const),
      (from, to, start, grows) => {
        const there = draggedSize({ at: from, size: start }, start, to, grows);

        expect(draggedSize({ at: to, size: there }, there, from, grows)).toBe(start);
      },
    ),
  );
});
