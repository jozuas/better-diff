import { expect, test } from "vitest";

import type { GitHubFailure } from "../shared/github";
import { viewerQuestion, withGitHub } from "../test/github";
import { dataOf, failureOf } from "./github";

test("what needs an answer fails where none comes, and says why", async () => {
  await withGitHub(async () => {
    await expect(dataOf(viewerQuestion)).rejects.toThrow("GitHub gave no answer: signedOut");
  }, {});
});

function refusedFor(...messages: string[]): GitHubFailure {
  return failureOf({
    kind: "refused",
    errors: messages.map((message) => ({ message })),
    data: undefined,
  });
}

test("what GitHub refuses is told as it says, each reason once", () => {
  expect(refusedFor("Not yours", "Nor this", "Not yours")).toStrictEqual({
    kind: "refused",
    reason: "Not yours\nNor this",
  });
  expect(failureOf({ kind: "unanswered", reason: "EOF" })).toStrictEqual({
    kind: "unanswered",
    reason: "EOF",
  });
});

test.each([
  ["limited", "API rate limit already exceeded for user ID 1."],
  ["limited", "You have exceeded a secondary rate limit. Please wait a few minutes"],
  ["limited", "Comments was submitted too quickly"],
  [
    "failed",
    "Something went wrong while executing your query. This may be the result of a timeout",
  ],
  ["refused", "The branch went on: something went wrong"],
])("what's asked of GitHub is told to have %s where it says %j", (kind, reason) => {
  expect(refusedFor(reason)).toStrictEqual({ kind, reason });
});
