import { expect, test } from "vitest";

import { mergeBase, branchOf } from "../test/merge-base";
import { reviewBaseOf } from "./branch-review";

test("where the branch left its base is none for a branch without one, and unknown until it's read", () => {
  const { branch: unread } = { branch: undefined };

  expect([branchOf(), null, unread].map(reviewBaseOf)).toStrictEqual([mergeBase, null, undefined]);
});
