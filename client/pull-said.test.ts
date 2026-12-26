import { expect, test } from "vitest";

import type { GitHubFailure } from "../shared/github";
import { threadsRead } from "../test/pull-threads";
import { isReviewable, pullNotice, pullTitle, resolveRefused } from "./pull-said";

const pullRequest = {
  number: 12,
  branch: "work",
  base: "main",
  repository: "octo/sample",
  host: "github.example.com",
  isGitHub: true,
};

test.each<[GitHubFailure, string]>([
  [{ kind: "missing" }, "Install GitHub's CLI, `gh`, to review pull request #12"],
  [
    { kind: "signedOut" },
    "Sign in with `gh auth login --hostname github.example.com` to review pull request #12",
  ],
  [
    { kind: "refused", reason: "Not Found" },
    "GitHub doesn't let you review pull request #12: Not Found",
  ],
  [{ kind: "unanswered", reason: "Offline" }, "Couldn't read pull request #12: Offline"],
])(
  "where the pull request can't be read, as %o, the review says what to do about it, or why, and that the threads read before may be out of date",
  (failure, said) => {
    expect(pullNotice({ pullRequest, read: undefined, failure })).toBe(said);
    expect(pullNotice({ pullRequest, read: threadsRead(), failure })).toBe(
      `These may be out of date. ${said}`,
    );
  },
);

test("the review names the pull request, and says nothing more of one that's read, or of none", () => {
  const { failure } = { failure: undefined };

  expect(pullTitle(pullRequest)).toBe("Pull request #12");
  expect(pullNotice({ pullRequest, read: threadsRead(), failure })).toBeUndefined();
  expect(
    pullNotice({ pullRequest: undefined, read: undefined, failure: { kind: "missing" } }),
  ).toBeUndefined();
});

test("there's a review to open for a pull request that's read, or that couldn't be, and for no other", () => {
  const unread = { pullRequest, read: undefined, failure: undefined };
  const failure: GitHubFailure = { kind: "signedOut" };

  expect(isReviewable(unread)).toBe(false);
  expect(isReviewable({ ...unread, read: threadsRead() })).toBe(true);
  expect(isReviewable({ ...unread, failure })).toBe(true);
  expect(isReviewable({ pullRequest: undefined, read: threadsRead(), failure })).toBe(false);
});

test("a thread GitHub doesn't resolve, or unresolve, is said to show as it did, and why, or what to do about it", () => {
  const refused = { kind: "refused", reason: "The conversation is locked" } as const;

  expect(resolveRefused({ pullRequest, isResolved: true }, refused)).toBe(
    "The thread wasn't resolved: The conversation is locked",
  );
  expect(resolveRefused({ pullRequest, isResolved: false }, { kind: "missing" })).toBe(
    "The thread is still resolved. Install GitHub's CLI, `gh`, to review pull request #12",
  );
});
