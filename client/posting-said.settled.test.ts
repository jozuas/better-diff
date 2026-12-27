import { expect, test } from "vitest";

import { pullRequest } from "../test/posting";
import { cameSaid } from "./posting-said";

test("once it's known what came of a try GitHub didn't answer, it says what got there, by its verdict", () => {
  const came = { kind: "posted" as const, comments: 2, replies: 1, resolved: 0, unresolved: [] };

  expect(cameSaid({ ...came, verdict: "COMMENT", hasMessage: true }, pullRequest)).toStrictEqual({
    severity: "done",
    said: "It got there: posted 2 comments, 1 reply and your message.",
    toast: "Your review got to pull request #12: posted 2 comments, 1 reply and your message.",
    unresolved: [],
  });
  expect(
    cameSaid({ ...came, verdict: "REQUEST_CHANGES", hasMessage: false }, pullRequest).said,
  ).toBe("It got there: requested changes with 2 comments and 1 reply.");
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

  expect(cameSaid({ ...came, since: "added" }, pullRequest)).toMatchObject({
    severity: "done",
    said: "It got there: posted 1 comment and your message. What you've written since is still here.",
    toast:
      "Your review got to pull request #12: posted 1 comment and your message. What you've written since is still in the review.",
  });
  expect(cameSaid({ ...came, since: "changed" }, pullRequest).said).toBe(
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
    cameSaid(
      { ...came, unresolved: [{ thread: "t2", why: { kind: "written", by: "grace" } }] },
      pullRequest,
    ),
  ).toStrictEqual({
    severity: "warning",
    said: "It got there: posted 2 replies, and resolved 1 thread. 1 thread wasn't resolved: grace has written since.",
    toast:
      "Your review got to pull request #12: posted 2 replies, and resolved 1 thread. 1 thread wasn't resolved: grace has written since.",
    unresolved: ["t2"],
  });
});

test("once it's known that a try GitHub didn't answer posted nothing, it says so, and where it isn't known, that it's over", () => {
  expect(cameSaid({ kind: "nothing" }, pullRequest)).toStrictEqual({
    severity: "warning",
    said: "It didn't get there, and nothing was posted.",
    toast: "Your review didn't get to pull request #12, and nothing was posted.",
  });

  const over = "It's settled: what's still pending here wasn't posted.";

  expect(cameSaid(null, pullRequest)).toStrictEqual({
    severity: "warning",
    said: over,
    toast: over,
  });
});
