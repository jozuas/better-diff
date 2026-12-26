import * as fc from "fast-check";
import { expect, test } from "vitest";

import { attemptOf, markerOf } from "./review-marker";

test("a review's mark is known again by its attempt, whatever space GitHub leaves around it", () => {
  fc.assert(
    fc.property(fc.uuid(), fc.constantFrom("", " ", "\n", "\r\n"), (attempt, space) => {
      expect(attemptOf(`${space}${markerOf(attempt)}${space}`)).toBe(attempt);
    }),
  );
});

test("a review that says anything else, or anything more, isn't Better Diff's", () => {
  fc.assert(
    fc.property(fc.string({ unit: "grapheme", minLength: 1 }), fc.uuid(), (said, attempt) => {
      fc.pre(said.trim() !== "");

      expect(attemptOf(said)).toBeUndefined();
      expect(attemptOf(`${said}${markerOf(attempt)}`)).toBeUndefined();
      expect(attemptOf(`${markerOf(attempt)}${said}`)).toBeUndefined();
    }),
  );
});

test("a review's mark is a comment of HTML's, which GitHub shows nobody", () => {
  expect(markerOf("1a")).toBe("<!-- better-diff:1a -->");
});
