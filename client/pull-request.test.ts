import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { pullRequestRpc } from "../shared/pull-request";
import {
  isPullRequestKept,
  isPullRequestKnown,
  isPullRequestOwn,
  pullRequestAsked,
  pullRequestQuery,
  pullRequestsBefore,
  readOn,
  unaskedIn,
} from "./pull-request";

type Read = RpcOutput<typeof pullRequestRpc>;

const pullRequest = {
  number: 12,
  branch: "fix-login",
  base: "next",
  repository: "ada/app",
  host: "github.com",
  isGitHub: true,
};

const found: Read = { read: true, pullRequest, isKept: false, before: [] };
const none: Read = { ...found, pullRequest: null };
const unread: Read = { ...none, read: false };

async function read(): Promise<Read> {
  await Promise.resolve();

  return found;
}

test("the pull request is read of the workspace", async () => {
  const inputs: unknown[] = [];

  const query = pullRequestQuery("w", "fix-login", async (input) => {
    inputs.push(input);
    await Promise.resolve();

    return found;
  });

  await expect(query.queryFn()).resolves.toBe(found);
  expect(inputs).toStrictEqual([{ workspace: "w" }]);
});

test("the pull request is read anew of another workspace, and once another branch is checked out, or none", () => {
  const of = fc.record({
    workspace: fc.constantFrom("one", "other"),
    branch: fc.constantFrom("one", "other", null),
  });

  fc.assert(
    fc.property(of, of, (one, other) => {
      const same = JSON.stringify(one) === JSON.stringify(other);
      const key = pullRequestQuery(one.workspace, one.branch, read).queryKey;
      const otherKey = pullRequestQuery(other.workspace, other.branch, read).queryKey;

      expect(JSON.stringify(key) === JSON.stringify(otherKey)).toBe(same);
    }),
  );

  expect(pullRequestQuery("w", null, read).queryKey[0]).toBe("pull request");
});

test("the pull request is asked for again each second until Paseo has read the worktree, and then, or after a read that failed, every ten", () => {
  const { refetchInterval, retry } = pullRequestQuery("w", "fix-login", read);

  expect([unread, found, none].map((data) => refetchInterval({ state: { data } }))).toStrictEqual([
    1000, 10_000, 10_000,
  ]);
  expect(refetchInterval({ state: { data: undefined } })).toBe(10_000);
  expect(retry).toBe(false);
});

test("while it's read of another branch, the pull request is the last one's", () => {
  const { placeholderData } = pullRequestQuery("w", "fix-login", read);

  expect(placeholderData(found)).toBe(found);
});

test.each([
  ["that's read", { data: found, error: null }, pullRequest],
  ["there's none of", { data: none, error: null }, null],
  ["Paseo hasn't read yet", { data: unread, error: null }, null],
  ["that hasn't been asked for", { data: undefined, error: null }, undefined],
  ["that can't be read", { data: undefined, error: new Error("Gone.") }, null],
  ["whose last read failed", { data: found, error: new Error("Gone.") }, pullRequest],
])("a pull request %s", (_, query, asked) => {
  expect(pullRequestAsked(query)).toStrictEqual(asked);
});

test("it's known which pull request the branch has, or that it has none, once Paseo has read the worktree, and while it's not the last branch's", () => {
  const { data: unasked } = { data: undefined };

  expect(
    [found, none, unread, unasked].map((data) => [
      isPullRequestKnown({ data, isPlaceholderData: false }),
      isPullRequestKnown({ data, isPlaceholderData: true }),
    ]),
  ).toStrictEqual([
    [true, false],
    [true, false],
    [false, false],
    [false, false],
  ]);
});

test.each([
  ["its branch is checked out", found, "refs/heads/fix-login"],
  ["what's checked out is yet to be listed", found, undefined],
  ["there's none, whatever's checked out", none, "refs/heads/other"],
  ["it hasn't been asked for", undefined, "refs/heads/other"],
])("the pull request is as Paseo gives it while %s", (_, data, branch) => {
  const asked = { data, error: new Error("Gone."), isPlaceholderData: true };

  expect(readOn(asked, branch)).toStrictEqual(asked);
});

test.each(["refs/heads/other", null])(
  "while Paseo gives another branch's than the one checked out, %s, or none is, it isn't known which it has",
  (branch) => {
    const before = [{ ...pullRequest, number: 13 }];
    const data = { ...found, isKept: true, before, isOwn: true };
    const asked = readOn({ data, error: null, isPlaceholderData: false }, branch);

    expect(pullRequestAsked(asked)).toBeNull();
    expect(isPullRequestKnown(asked)).toBe(false);
    expect([isPullRequestKept(asked), isPullRequestOwn(asked)]).toStrictEqual([false, undefined]);
    expect(pullRequestsBefore(asked)).toStrictEqual(before);
  },
);

test("the pull request is kept only where Paseo can't ask for it now", () => {
  const { data: unasked } = { data: undefined };

  expect(
    [{ ...found, isKept: true }, found, none, unasked].map((data) => isPullRequestKept({ data })),
  ).toStrictEqual([true, false, false, false]);
});

test("the pull requests the workspace's branches had before are known once they've been asked for", () => {
  const before = [{ ...pullRequest, number: 13 }];
  const { data: unasked } = { data: undefined };

  expect(pullRequestsBefore({ data: { ...found, before } })).toStrictEqual(before);
  expect(pullRequestsBefore({ data: unasked })).toStrictEqual([]);
});

test("whether the pull request is the viewer's is known once it's been read of GitHub", () => {
  const { data: unasked } = { data: undefined };

  expect(
    [{ ...found, isOwn: true }, { ...found, isOwn: false }, found, unasked].map((data) =>
      isPullRequestOwn({ data }),
    ),
  ).toStrictEqual([true, false, undefined, undefined]);
});

test("what it takes to know the pull request is what's read with there being none", () => {
  const needed = { kind: "signedOut", host: "github.com" } as const;
  const data = { ...found, pullRequest: null, unasked: needed };

  expect(unaskedIn({ data })).toBe(needed);
  expect(unaskedIn({ data: found })).toBeUndefined();
  expect(unaskedIn({ data: undefined })).toBeUndefined();
});
