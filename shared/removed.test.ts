import * as fc from "fast-check";
import { expect, test } from "vitest";

import { placeRemoved } from "./removed";

const line = fc.nat({ max: 100_000 });
const nth = fc.integer({ min: 1, max: 1000 });

test("lines removed one after another come after the line before them, each after the one before it, and before the middle of the way to the next line", () => {
  fc.assert(
    fc.property(line, nth, (after, at) => {
      const [one, other] = [placeRemoved(after, at), placeRemoved(after, at + 1)];

      expect(one).toBeGreaterThanOrEqual(after + 0.25);
      expect(other).toBeGreaterThan(one);
      expect(other).toBeLessThan(after + 0.5);
    }),
  );
});
