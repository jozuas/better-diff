import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { changedBy, noReview } from "../shared/review";
import { feedbackServer, keptTree } from "../test/feedback-server";
import type { ReviewComment } from "./comments";
import { changesAfter, feedbackTo } from "./feedback";
import type { FeedbackServer, Told } from "./feedback";

const comment: ReviewComment = { path: "a.txt", side: "new", line: 1, id: 1, body: "Why?" };
const sentAt = 1_700_000_000_000;

beforeEach(() => {
  vi.useFakeTimers({ now: sentAt });
});

afterEach(() => {
  vi.useRealTimers();
});

const tree = { tree: keptTree };

// A daemon that answers as given, and keeps the worktree once a minute has passed, and what it was
// asked to do with the worktree and the review, in turn.
function server(answers: Partial<FeedbackServer> = {}) {
  const done: string[] = [];
  const daemon = feedbackServer(answers);

  const noted: FeedbackServer = {
    ...daemon,
    keepWorktree: async () => {
      await vi.advanceTimersByTimeAsync(60_000);
      done.push("kept");

      const kept = await daemon.keepWorktree();

      return kept;
    },
    keepReviewed: async (kept) => {
      done.push(`reviewed ${kept}`);

      const reviewed = await daemon.keepReviewed(kept);

      return reviewed;
    },
    send: async (...sent) => {
      done.push("sent");
      await daemon.send(...sent);
    },
  };

  return { done, daemon: noted };
}

async function gone(): Promise<{ kept: boolean }> {
  await Promise.resolve();

  return { kept: false };
}

async function failing(): Promise<never> {
  await Promise.resolve();

  throw new Error("The disk is full.");
}

const reviewer = { id: "a", label: "Reviewer", state: "idle", active: 0 } as const;

async function told(
  daemon: FeedbackServer,
  comments: readonly ReviewComment[],
  starts = true,
): Promise<Told> {
  const to = { agent: reviewer };

  const said = await feedbackTo(daemon, "/repository", comments, to, {
    prompt: "Fix it.",
    starts,
    what: "review",
  });

  return said;
}

test("the worktree is kept before the review is sent, as it was when it was asked for, so that what the agent then changes is among the changes since, and is the one reviewed once it's been sent", async () => {
  const { done, daemon } = server();
  const said = await told(daemon, [comment]);

  expect(said.reviewed).toStrictEqual({ ...tree, sent: sentAt });
  expect(done).toStrictEqual(["kept", "sent", `reviewed ${keptTree}`]);
});

// How it went to the agent, once the worktree was kept, with the version its file was then.
const handing = {
  agent: "a",
  title: "Reviewer",
  after: 0,
  queued: false,
  sent: sentAt + 60_000,
  versions: new Map([["a.txt", "100644 a.txt"]]),
};

const sentAlone: Told = {
  message: "Feedback sent to Reviewer.",
  variant: "success",
  sent: [comment],
  reviewed: undefined,
  handing,
};

test("a review sent while an agent still has threads sent before is sent all the same, and leaves what's changed since as it was", async () => {
  const { done, daemon } = server();
  const said = await told(daemon, [comment], false);

  expect(said).toStrictEqual({
    ...sentAlone,
    reviewed: "still",
    handing: { ...handing, sent: sentAt },
  });
  expect(done).toStrictEqual(["sent"]);
});

test("a worktree that can't be kept keeps no review from being sent, and leaves none to tell the changes since by", async () => {
  const { done, daemon } = server({ keepWorktree: failing });

  await expect(told(daemon, [comment])).resolves.toStrictEqual(sentAlone);
  expect(done).toStrictEqual(["kept", "sent"]);
});

test.each<[string, FeedbackServer["keepReviewed"]]>([
  ["is no longer kept", gone],
  ["can't be said to be the one reviewed", failing],
])(
  "a worktree that %s once its review's been sent leaves none to tell the changes since by, though the review's sent",
  async (_, keepReviewed) => {
    const { daemon } = server({ keepReviewed });

    await expect(told(daemon, [comment])).resolves.toStrictEqual(sentAlone);
  },
);

test("the worktree isn't one reviewed where nothing was sent, or it couldn't be", async () => {
  const nothing = server();
  const refused = server({ send: failing });

  await expect(told(nothing.daemon, [{ ...comment, line: 7 }])).resolves.toMatchObject({
    variant: "warning",
    sent: [],
    reviewed: undefined,
    handing: undefined,
  });
  await expect(told(refused.daemon, [comment])).resolves.toMatchObject({
    variant: "error",
    sent: [],
    reviewed: undefined,
  });
  expect(nothing.done).toStrictEqual(["kept"]);
  expect(refused.done).toStrictEqual(["kept", "sent"]);
});

const before = { tree: "6666ffff", sent: sentAt - 60_000 };
const reviewed = { tree: "7777aaaa", sent: sentAt };

test.each([
  ["sent, is the worktree reviewed, in place of the one before", [comment], reviewed, { reviewed }],
  ["sent, but couldn't be kept, leaves none reviewed", [comment], undefined, {}],
  ["sent while the one before still is, leaves that", [comment], "still", { reviewed: before }],
] as const)("the worktree, as comments on it were %s", (_, sent, of, left) => {
  const said = { sent, reviewed: of };
  const pending = { ...noReview, comments: [comment], message: "Fix it.", reviewed: before };

  expect(changedBy(pending, changesAfter(said, "Fix it."))).toStrictEqual({
    ...noReview,
    ...left,
  });
});

test("a review sent of a worktree that couldn't be kept says nothing of one", () => {
  const said = { sent: [comment], reviewed: undefined };

  expect(changesAfter(said, "Fix it.")).toStrictEqual([
    { kind: "sent", comments: [comment] },
    { kind: "message", text: "", said: "Fix it." },
  ]);
});

test("the worktree reviewed stays the one it was where nothing was sent", () => {
  const said = { sent: [], reviewed };

  expect(changesAfter(said, "Fix it.")).toStrictEqual([]);
});
