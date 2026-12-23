import type { RpcOutput } from "@getpaseo/plugin";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { diffRpc } from "../shared/diff";
import { changedBy, noReview } from "../shared/review";
import type { ReviewComment } from "./comments";
import { changesAfter, feedbackTo } from "./feedback";
import type { FeedbackServer, Told } from "./feedback";

const added: RpcOutput<typeof diffRpc> = {
  version: "",
  kind: "text",
  added: 1,
  removed: 0,
  hunks: [
    { oldStart: 1, newStart: 1, lines: [{ kind: "added", text: "a", newline: true, runs: [] }] },
  ],
  contents: [],
  newLines: 1,
  review: { path: "a.txt", staged: [], unstaged: [] },
};

const comment: ReviewComment = { path: "a.txt", side: "new", line: 1, id: 1, body: "Why?" };
const sentAt = 1_700_000_000_000;

beforeEach(() => {
  vi.useFakeTimers({ now: sentAt });
});

afterEach(() => {
  vi.useRealTimers();
});

// A daemon that keeps the worktree as `keepWorktree` does, once a minute has passed, and what it
// was asked to do with the worktree and the review, in turn.
function server(keepWorktree: FeedbackServer["keepWorktree"]) {
  const done: string[] = [];

  const daemon: FeedbackServer = {
    listAgents: async () => {
      await Promise.resolve();

      return { entries: [], pageInfo: { hasMore: false, nextCursor: null } };
    },
    readAgent: async () => {
      await Promise.resolve();

      return null;
    },
    readDiff: async () => {
      await Promise.resolve();

      return added;
    },
    keepWorktree: async () => {
      await vi.advanceTimersByTimeAsync(60_000);
      done.push("kept");

      return keepWorktree();
    },
    send: async () => {
      done.push("sent");
      await Promise.resolve();
    },
    start: async () => {
      done.push("started");
      await Promise.resolve();
    },
  };

  return { done, daemon };
}

const reviewer = { id: "a", label: "Reviewer", state: "idle", active: 0 } as const;

async function told(daemon: FeedbackServer, comments: readonly ReviewComment[]): Promise<Told> {
  const said = await feedbackTo(daemon, "/repository", comments, { agent: reviewer }, "");

  return said;
}

test("the worktree is kept before the review is sent, as it was when it was asked for, so that what the agent then changes is among the changes since", async () => {
  const { done, daemon } = server(async () => {
    await Promise.resolve();

    return { tree: "7777aaaa" };
  });

  const said = await told(daemon, [comment]);

  expect(said.reviewed).toStrictEqual({ tree: "7777aaaa", sent: sentAt });
  expect(done).toStrictEqual(["kept", "sent"]);
});

test("a worktree that can't be kept keeps no review from being sent, and leaves none to tell the changes since by", async () => {
  const { done, daemon } = server(async () => {
    await Promise.resolve();

    throw new Error("The disk is full.");
  });

  await expect(told(daemon, [comment])).resolves.toStrictEqual({
    message: "Feedback sent to Reviewer.",
    variant: "success",
    sent: [comment],
    reviewed: undefined,
  });
  expect(done).toStrictEqual(["kept", "sent"]);
});

const before = { tree: "6666ffff", sent: sentAt - 60_000 };
const reviewed = { tree: "7777aaaa", sent: sentAt };

test.each([
  ["sent, is the worktree reviewed, in place of the one before", [comment], reviewed, { reviewed }],
  ["sent, but couldn't be kept, leaves none reviewed", [comment], undefined, {}],
] as const)("the worktree, as comments on it were %s", (_, sent, of, left) => {
  const said: Told = { message: "", variant: "success", sent, reviewed: of };
  const pending = { ...noReview, comments: [comment], message: "Fix it.", reviewed: before };

  expect(changedBy(pending, changesAfter(said, "Fix it."))).toStrictEqual({
    ...noReview,
    ...left,
  });
});

test("a review sent of a worktree that couldn't be kept says nothing of one", () => {
  const said: Told = { message: "", variant: "success", sent: [comment], reviewed: undefined };

  expect(changesAfter(said, "Fix it.")).toStrictEqual([
    { kind: "sent", comments: [comment] },
    { kind: "message", text: "", said: "Fix it." },
  ]);
});

test("the worktree reviewed stays the one it was where nothing was sent", () => {
  const said: Told = { message: "", variant: "warning", sent: [], reviewed };

  expect(changesAfter(said, "Fix it.")).toStrictEqual([]);
});
