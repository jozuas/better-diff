import { expect, test } from "vitest";

import { pendingIn } from "./kept-review";
import type { ReviewComment } from "./review";

const comment: ReviewComment = { path: "a.txt", side: "new", line: 3, id: 2, body: "Why?" };

test("a workspace whose metadata keeps no review the plugin can read has no comments pending, whatever other plugins keep there", () => {
  expect(pendingIn({})).toBe(0);
  expect(pendingIn({ other: { comments: [comment] } })).toBe(0);
  expect(pendingIn({ "better-diff.review": { comments: "none" }, other: { kept: true } })).toBe(0);
});

test("a workspace whose metadata keeps a review has its comments pending, whatever other plugins keep there", () => {
  expect(
    pendingIn({
      "better-diff.review": {
        review: { comments: [comment, { ...comment, id: 3 }], message: "" },
        taken: [["a", 2]],
      },
      other: { kept: true },
    }),
  ).toBe(2);
});
