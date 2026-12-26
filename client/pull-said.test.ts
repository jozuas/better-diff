import { expect, test } from "vitest";

import type { GitHubFailure } from "../shared/github";
import { threadsRead } from "../test/pull-threads";
import { pullNotice, pullTitle } from "./pull-said";

const pullRequest = {
  number: 12,
  branch: "work",
  base: "main",
  repository: "octo/sample",
  host: "github.example.com",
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
