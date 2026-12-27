import * as fc from "fast-check";
import { expect, test } from "vitest";

import { defaultWidth, draggedWidth, fileListWidth, fittedWidth } from "./resize";

const width = fc.integer({ min: -2000, max: 4000 });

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
    fc.property(width, width, width, (wanted, more, panel) => {
      expect(fileListWidth(Math.max(wanted, more), panel)).toBeGreaterThanOrEqual(
        fileListWidth(wanted, panel),
      );
    }),
  );
});

test("starts the file list 280 wide", () => {
  expect(defaultWidth).toBe(280);
});

test.each([
  [150, 330],
  [40, 220],
  [100, 280],
])(
  "wants the width at a drag's start, 280 at 100, plus how far it's gone, to %i: %i",
  (x, wanted) => {
    expect(draggedWidth({ x: 100, width: 280 }, 300, x)).toBe(wanted);
  },
);

test("wants the width as it is without a drag", () => {
  expect(draggedWidth(null, 300, 150)).toBe(300);
});

test.each([
  [300, 1000, 300],
  [500, 1000, 500],
  [501, 1000, 500],
  [900, 1001, 500],
  [900, Number.POSITIVE_INFINITY, 900],
])(
  "a list of commits that takes %i to show uncut, fit in a panel %i wide, wants %i: no more than half the panel",
  (fitting, panel, wanted) => {
    expect(fittedWidth(fitting, panel, "commits")).toBe(wanted);
  },
);

test("a list of commits, or a pull request, fit to what it lists leaves the diff half the panel at least, and is never wider than what it lists takes", () => {
  const prose = fc.constantFrom("commits" as const, "pull" as const);

  fc.assert(
    fc.property(fc.nat(4000), fc.nat(4000), prose, (fitting, panel, tab) => {
      const wanted = fittedWidth(fitting, panel, tab);

      expect(wanted).toBeLessThanOrEqual(fitting);
      expect(panel - wanted).toBeGreaterThanOrEqual(panel / 2);
      expect([fitting, Math.floor(panel / 2)]).toContain(wanted);
    }),
  );
});

test("a list of files fit to what it lists, as that of a sidebar without tabs, wants the width its paths take to show whole, however wide the panel", () => {
  fc.assert(
    fc.property(fc.nat(4000), fc.nat(4000), (fitting, panel) => {
      expect(fittedWidth(fitting, panel, "files")).toBe(fitting);
      expect(fittedWidth(fitting, panel)).toBe(fitting);
    }),
  );
});
