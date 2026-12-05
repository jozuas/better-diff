import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commitOf } from "../test/compared";
import { lastBefore } from "./commit-lists";

// A few commits, and more that a group lists after them once it's asked.
const listedAndMore = fc
  .uniqueArray(fc.stringMatching(/^[0-9a-f]{7}$/u), { minLength: 2, maxLength: 8 })
  .chain((hashes) =>
    fc.tuple(
      fc.constant(hashes.map((hash) => commitOf({ hash }))),
      fc.integer({ min: 1, max: hashes.length - 1 }),
    ),
  );

test("once a group asked for more lists more, focus moves to the last commit it listed as it was asked, just above the first of the new ones", () => {
  fc.assert(
    fc.property(listedAndMore, ([commits, asked]) => {
      expect(lastBefore(commits, asked)).toBe(commits.slice(0, asked).at(-1));
    }),
  );
});

test("focus moves nowhere until a group asked for more lists more than it did, nor unless it was asked", () => {
  fc.assert(
    fc.property(listedAndMore, ([commits, asked]) => {
      expect(lastBefore(commits.slice(0, asked), asked)).toBeUndefined();
      expect(lastBefore(commits.slice(0, asked - 1), asked)).toBeUndefined();
      expect(lastBefore(commits)).toBeUndefined();
    }),
  );
});
