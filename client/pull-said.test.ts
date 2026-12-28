import { expect, test } from "vitest";

import type { GitHubFailure } from "../shared/github";
import { threadsRead } from "../test/pull-threads";
import {
  asOfSaid,
  failureSaid,
  isReading,
  isReviewable,
  noticeButtons,
  pullNamed,
  pullTitle,
  readingSaid,
  resolveRefused,
  toSeePull,
} from "./pull-said";
import type { FailureSaid } from "./pull-said";

const pullRequest = {
  number: 12,
  branch: "work",
  base: "main",
  repository: "octo/sample",
  host: "github.example.com",
  isGitHub: true,
};

const reason = "Offline";

test.each<[GitHubFailure, FailureSaid, string[]]>([
  [
    { kind: "missing" },
    {
      said: "GitHub's CLI isn't installed",
      advice: "Pull requests are read with `gh`. Install it where Paseo's daemon runs.",
      page: { name: "https://cli.github.com", url: "https://cli.github.com" },
    },
    ["retry"],
  ],
  [
    { kind: "signedOut" },
    {
      said: "Signed out of github.example.com",
      advice: "Sign in with GitHub's CLI where Paseo's daemon runs:",
      command: "gh auth login --hostname github.example.com",
    },
    ["copy", "retry"],
  ],
  [
    { kind: "unauthorized", url: "https://github.com/orgs/acme/sso" },
    {
      said: "Your sign-in to GitHub needs to be authorized for this organization",
      advice: "The organization uses single sign-on. Authorize `gh` for it, then try again:",
      page: { name: "Authorize on GitHub", url: "https://github.com/orgs/acme/sso" },
    },
    ["retry"],
  ],
  [
    { kind: "refused", reason },
    {
      said: "GitHub doesn't show you #12",
      advice: "Check that who `gh` is signed in as can see it.",
      reason,
    },
    ["retry"],
  ],
  [
    { kind: "limited", reason },
    {
      said: "GitHub is limiting how often you can ask",
      advice: "It's read again once GitHub allows that.",
      reason,
    },
    ["retry"],
  ],
  [
    { kind: "failed", reason },
    { said: "GitHub had an error", advice: "It's tried again every minute.", reason },
    ["retry"],
  ],
  [
    { kind: "unanswered", reason },
    { said: "GitHub couldn't be reached", advice: "It's tried again every minute.", reason },
    ["retry"],
  ],
])(
  "where the pull request can't be read, as %o, it's said why in the plugin's words, with what to do about it, and to try again",
  (failure, said, buttons) => {
    expect(failureSaid(pullRequest, failure)).toStrictEqual(said);
    expect(noticeButtons(said, { hasCommand: false, hasSince: false })).toStrictEqual(buttons);
  },
);

test("nothing's to be tried again of a pull request that was read, but what's changed since the viewer's review can be shown, as it can under why it couldn't be read since", () => {
  const since = { hasCommand: false, hasSince: true };

  expect(noticeButtons(undefined, { hasCommand: false, hasSince: false })).toStrictEqual([]);
  expect(noticeButtons(undefined, since)).toStrictEqual(["since"]);
  expect(noticeButtons({ command: "gh auth login" }, since)).toStrictEqual([
    "copy",
    "retry",
    "since",
  ]);
});

test("the command that has commits git has yet to fetch can be copied, as can one under why the pull request couldn't be read since", () => {
  const withCommand = { hasCommand: true, hasSince: false };

  expect(noticeButtons(undefined, withCommand)).toStrictEqual(["pull"]);
  expect(noticeButtons({ command: "gh auth login" }, withCommand)).toStrictEqual([
    "copy",
    "retry",
    "pull",
  ]);
});

test("a pull request is named by its number, and by its title once it's read", () => {
  expect(pullTitle(pullRequest)).toBe("Pull request #12");
  expect(pullNamed(pullRequest)).toStrictEqual({
    number: "#12",
    title: "",
    whole: "#12",
  });
  expect(pullNamed(pullRequest, { title: "Count requests" })).toStrictEqual({
    number: "#12",
    title: "Count requests",
    whole: "#12 Count requests",
  });
});

test("a pull request is being read until it's first read, or it's known why it can't be", () => {
  const unread = { read: undefined, failure: undefined };

  expect(readingSaid(pullRequest)).toBe("Reading #12…");
  expect([
    isReading(unread),
    isReading({ ...unread, read: threadsRead() }),
    isReading({ ...unread, failure: { kind: "missing" } }),
  ]).toStrictEqual([true, false, false]);
});

test("what was read before is as of its time, and on another day, of its date too", () => {
  const asked = Date.UTC(2026, 9, 7, 14, 32);
  const day = 24 * 60 * 60 * 1000;

  expect(asOfSaid(asked, asked + 60_000, "en-GB", "UTC")).toBe("As of 14:32");
  expect(asOfSaid(asked, asked + day, "en-GB", "UTC")).toBe("As of 7 Oct 2026, 14:32");
});

test("there's a review to open for a pull request that's read, or that couldn't be, and for no other", () => {
  const unread = { pullRequest, read: undefined, failure: undefined };
  const failure: GitHubFailure = { kind: "signedOut" };

  expect(isReviewable(unread)).toBe(false);
  expect(isReviewable({ ...unread, read: threadsRead() })).toBe(true);
  expect(isReviewable({ ...unread, failure })).toBe(true);
  expect(isReviewable({ pullRequest: undefined, read: threadsRead(), failure })).toBe(false);
  expect(
    [pullRequest, undefined].map((has) => isReviewable({ ...unread, pullRequest: has }, true)),
  ).toStrictEqual([true, false]);
});

test("a thread GitHub doesn't resolve, or unresolve, is said to show as it did, and why, or what to do about it", () => {
  function resolvedSaid(failure: GitHubFailure): string {
    return resolveRefused({ pullRequest, isResolved: true }, failure);
  }

  expect(resolvedSaid({ kind: "refused", reason: "The conversation is locked" })).toBe(
    "The thread wasn't resolved: The conversation is locked",
  );
  expect(resolvedSaid({ kind: "signedOut" })).toBe(
    "The thread wasn't resolved: Signed out of github.example.com",
  );
  expect(resolveRefused({ pullRequest, isResolved: false }, { kind: "missing" })).toBe(
    "The thread is still resolved: GitHub's CLI isn't installed",
  );
  expect(
    (["limited", "failed", "unanswered"] as const).map((kind) =>
      resolvedSaid({ kind, reason: 'Post "http://api.github.com/graphql": EOF' }),
    ),
  ).toStrictEqual([
    "The thread wasn't resolved: GitHub is limiting how often you can ask. Try again later",
    "The thread wasn't resolved: GitHub had an error. Try again later",
    "The thread wasn't resolved: GitHub couldn't be reached. Try again",
  ]);
});

test("what has a branch's pull request show is the command that signs in to its host, or where there's no gh, the page to get it from", () => {
  const { said, command } = toSeePull({ kind: "signedOut", host: "github.example.com" });
  const missing = toSeePull({ kind: "missing", host: "github.com" });

  expect([said, command]).toStrictEqual([
    "Sign in to `gh` where Paseo's daemon runs to see this branch's pull request here:",
    "gh auth login --hostname github.example.com",
  ]);
  expect(missing).toStrictEqual({
    said: "Install `gh`, GitHub's CLI, where Paseo's daemon runs, to see this branch's pull request here:",
    page: "https://cli.github.com",
  });
});
