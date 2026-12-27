import { expect, test } from "vitest";

import type { Came, Unposted } from "../shared/posting";
import { commentOn, pullRequest } from "../test/posting";
import type { ReviewComment } from "./comments";
import { cameSaid } from "./posting-said";
import type { Told } from "./posting-told";

function said(came: Came | null, comments: readonly ReviewComment[] = []): Told | undefined {
  return cameSaid(came, pullRequest, comments);
}

test("once it's known what came of a try GitHub didn't answer, it says what got there, by its verdict", () => {
  const came = { kind: "posted" as const, comments: 2, replies: 1, resolved: 0, unresolved: [] };

  expect(said({ ...came, verdict: "COMMENT", hasMessage: true })).toStrictEqual({
    severity: "done",
    said: "It got there: posted 2 comments, 1 reply and your message.",
    toast: "Your review got to pull request #12: posted 2 comments, 1 reply and your message.",
    unresolved: [],
  });
  expect(said({ ...came, verdict: "REQUEST_CHANGES", hasMessage: false })?.said).toBe(
    "It got there: requested changes with 2 comments and 1 reply.",
  );
});

test("once it's known what came of a try GitHub didn't answer, it says that what's been written in its message since is still there", () => {
  const came = {
    kind: "posted" as const,
    verdict: "COMMENT" as const,
    comments: 1,
    replies: 0,
    hasMessage: true,
    resolved: 0,
    unresolved: [],
  };

  expect(said({ ...came, since: "added" })).toMatchObject({
    severity: "done",
    said: "It got there: posted 1 comment and your message. What you've written since is still here.",
    toast:
      "Your review got to pull request #12: posted 1 comment and your message. What you've written since is still in the review.",
  });
  expect(said({ ...came, since: "changed" })?.said).toBe(
    "It got there: posted 1 comment and your message as it was. What you've changed it to is still here.",
  );
});

test("once it's known what came of a try GitHub didn't answer, it says which threads it resolved, and which it didn't", () => {
  const came = {
    kind: "posted",
    verdict: "COMMENT",
    comments: 0,
    replies: 2,
    hasMessage: false,
    resolved: 1,
  } as const;

  expect(
    said({ ...came, unresolved: [{ thread: "t2", why: { kind: "written", by: "grace" } }] }),
  ).toStrictEqual({
    severity: "warning",
    said: "It got there: posted 2 replies, and resolved 1 thread. 1 thread wasn't resolved: grace has written since.",
    toast:
      "Your review got to pull request #12: posted 2 replies, and resolved 1 thread. 1 thread wasn't resolved: grace has written since.",
    unresolved: ["t2"],
  });
});

test("once it's known that a try GitHub didn't answer posted nothing, it says so, and where it isn't known, that it's over", () => {
  expect(said({ kind: "nothing" })).toStrictEqual({
    severity: "warning",
    said: "It didn't get there, and nothing was posted.",
    toast: "Your review didn't get to pull request #12, and nothing was posted.",
  });

  const over = "It's settled: what's still pending here wasn't posted.";

  expect(said(null)).toStrictEqual({
    severity: "warning",
    said: over,
    toast: over,
  });
});

test("what's another attempt's to say, as where that approved first, isn't said", () => {
  expect(said({ kind: "another" })).toBeUndefined();
});

const refused = { kind: "refused", reason: "Not now" } as const;

test("once it's known why a try posted nothing, it says that as the review does as it's posted, and a toast that it didn't get there, and why", () => {
  expect(said({ kind: "nothing", why: refused })).toStrictEqual({
    severity: "error",
    said: "Nothing was posted, as GitHub refused the review.",
    toast:
      "Your review didn't get to pull request #12. Nothing was posted, as GitHub refused the review: Not now",
    reason: "Not now",
  });
  expect(
    said({ kind: "nothing", why: { kind: "stopped", why: "edited", url: null } }),
  ).toMatchObject({
    severity: "warning",
    said: "Nothing was posted, as the review was changed meanwhile. Look it over, and post it again.",
  });
});

test("where GitHub refused the line of the only comment that pends, it says which that is", () => {
  const reason = "Line could not be resolved";

  expect(
    said({ kind: "nothing", why: { ...refused, reason } }, [commentOn({ path: "a.txt", line: 3 })]),
  ).toStrictEqual({
    severity: "error",
    said: "GitHub refused the comment's line, a.txt:3. Nothing was posted.",
    toast:
      "Your review didn't get to pull request #12. GitHub refused the comment's line, a.txt:3. Nothing was posted.",
  });
});

test.each<Unposted>([
  { kind: "signedOut" },
  { kind: "stopped", why: "pending", url: "https://github.com/octo/sample/pull/12#1" },
  { kind: "stopped", why: "unsettled", url: null },
])("once a try posted nothing, it doesn't say why where that's read again: %o", (why) => {
  expect(said({ kind: "nothing", why })).toStrictEqual(said({ kind: "nothing" }));
});
