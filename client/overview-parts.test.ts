import { expect, test } from "vitest";

import { pullReview } from "../test/pull-reviews";
import { threadsRead } from "../test/pull-threads";
import { linkIn, overDiffsOf, partId, shownPartsOf } from "./overview-parts";

const pullRequest = {
  number: 12,
  branch: "fix-login",
  base: "main",
  repository: "octo/sample",
  host: "github.com",
  isGitHub: true,
};

const failure = { kind: "unanswered", reason: "Offline" } as const;
const read = threadsRead();

test("over all the branch's diffs shows its pull request as it's read, though it can't be read again, and that it's being read until it is", () => {
  expect([
    overDiffsOf({ pullRequest, read, failure: undefined }, false),
    overDiffsOf({ pullRequest, read, failure }, false),
    overDiffsOf({ pullRequest, read: undefined, failure: undefined }, false),
  ]).toStrictEqual([
    { kind: "all", pullRequest, read },
    { kind: "all", pullRequest, read },
    { kind: "reading", pullRequest },
  ]);
});

test("nothing of a pull request shows over the branch's diffs where it has none, or it can't be read", () => {
  expect([
    overDiffsOf({ pullRequest: undefined, read: undefined, failure: undefined }, false),
    overDiffsOf({ pullRequest: undefined, read: undefined, failure: undefined }, true),
    overDiffsOf({ pullRequest: undefined, read, failure: undefined }, false),
    overDiffsOf({ pullRequest, read: undefined, failure }, false),
  ]).toStrictEqual([
    { kind: "nothing" },
    { kind: "nothing" },
    { kind: "nothing" },
    { kind: "nothing" },
  ]);
});

test("over a file of its own, the pull request is on a line, once it's read", () => {
  expect([
    overDiffsOf({ pullRequest, read, failure: undefined }, true),
    overDiffsOf({ pullRequest, read: undefined, failure: undefined }, true),
  ]).toStrictEqual([{ kind: "line", pullRequest, read }, { kind: "nothing" }]);
});

test("the places kept of an overview are those of the pull request and of each message, by its review", () => {
  const { path, lines, ids } = shownPartsOf("over", [
    pullReview({ id: "r2" }),
    pullReview({ id: "r1" }),
  ]);

  expect({ path, lines }).toStrictEqual({ path: "", lines: ["", "r2", "r1"] });
  expect(ids).toStrictEqual([partId("over", 0), partId("over", 1), partId("over", 2)]);
  expect(new Set([...ids, linkIn(partId("over", 0)), linkIn(partId("over", 1))]).size).toBe(5);
});
