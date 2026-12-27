import { expect, test } from "vitest";

import { pullRequest } from "../test/posting";
import { checkingSaid, postingSaid, progressSaid } from "./posting-progress";

const { unchecked } = { unchecked: undefined };

test("the bar says that the review's being posted, or that it's being found out whether it was, or can't be, and else nothing", () => {
  const { pullRequest: none } = { pullRequest: undefined };
  const signedOut = { kind: "signedOut" } as const;

  expect(postingSaid(pullRequest)).toBe("Posting to #12\u2026");
  expect([
    progressSaid(pullRequest, { isPosting: true, settled: "checking", unchecked }),
    progressSaid(pullRequest, { isPosting: false, settled: "checking", unchecked }),
    progressSaid(pullRequest, { isPosting: false, settled: "checking", unchecked: signedOut }),
    progressSaid(pullRequest, { isPosting: false, settled: "settled", unchecked }),
    progressSaid(none, { isPosting: true, settled: "checking", unchecked }),
  ]).toStrictEqual([
    "Posting to #12\u2026",
    "Checking whether your review got to #12\u2026",
    "Can't check whether your review got to #12",
    undefined,
    undefined,
  ]);
});

test("while it's being found out whether the review was posted, that's said to be awaited", () => {
  expect(checkingSaid(pullRequest, unchecked)).toStrictEqual({
    severity: "waiting",
    said: "GitHub didn't answer. Checking whether your review got there: this can take two minutes.",
  });
});

test("where GitHub can't be asked whether the review was posted, that's said, with why, and what to do about it", () => {
  const cannot = "Can't check whether your review got there.";
  const url = "https://github.com/orgs/octo/sso?authorization_request=1";

  expect(checkingSaid(pullRequest, { kind: "signedOut" })).toStrictEqual({
    severity: "warning",
    said: `${cannot} Signed out of github.com. Sign in with GitHub's CLI where Paseo's daemon runs: \`gh auth login --hostname github.com\``,
  });
  expect(checkingSaid(pullRequest, { kind: "unauthorized", url })).toStrictEqual({
    severity: "warning",
    said: `${cannot} Your sign-in to GitHub needs to be authorized for this organization. The organization uses single sign-on. Authorize \`gh\` for it, then try again:`,
    url,
  });
  expect(checkingSaid(pullRequest, { kind: "unanswered", reason: "Timed out" })).toStrictEqual({
    severity: "warning",
    said: `${cannot} GitHub couldn't be reached. It's tried again every minute.`,
    reason: "Timed out",
  });
});
