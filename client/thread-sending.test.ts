import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { feedbackServer, keptTree } from "../test/feedback-server";
import { agentNow } from "../test/handed";
import { pullRequest } from "../test/posting";
import { pullThread, threadComment, threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import type { SinceReview } from "./committed-files";
import type { AgentServer, FeedbackServer } from "./feedback";
import { listedThreads } from "./pull-threads";
import { threadsPrompt } from "./thread-prompt";
import {
  noteKey,
  reviewAfter,
  sendingAlso,
  sendingBut,
  sentAlone,
  startsAnew,
  startsWith,
  threadsSaid,
  threadsTo,
  toSend,
} from "./thread-sending";

const pull = { number: 12, url: threadsRead().url, viewer: "ada", isOwn: false };

const comments = [threadComment(), threadComment({ id: "c2" })];

const threads = listedThreads([pullThread(), pullThread({ id: "t3", comments })], new Map());

const one = threads.slice(0, 1);

const reviewer = {
  agent: { id: "a1", label: "Reviewer", state: "idle", active: 0 },
} as const;

const template = { provider: "claude", model: "opus", mode: null, thinking: null };

const none: ReadonlyMap<string, string> = new Map();

const unsent = { sending: none, replies: [] };

// What's sent, with no reply pending to any.
const all = { pull, threads, replies: [] };

const alone = { ...all, threads: one };

const plain = { note: "", starts: true, before: { kept: [], viewer: "ada" } };

const now = Date.UTC(2026, 11, 1);

beforeEach(() => {
  vi.useFakeTimers({ now });
});

afterEach(() => {
  vi.useRealTimers();
});

test("a thread's sent alone, with where the review has it", () => {
  const [, second] = threads;

  expect(sentAlone({ listed: threads }, { id: "t3" })).toStrictEqual([second]);
});

test("there's no thread to send until they're read", () => {
  const { unread } = { unread: undefined };

  expect(sentAlone(unread, { id: "t3" })).toStrictEqual([]);
});

test("threads are sent of the branch's pull request, once it's read", () => {
  const read = threadsRead();
  const { missing } = { missing: undefined };

  expect(toSend({ pullRequest, read }, threads, unsent)).toStrictEqual(all);
  expect(toSend({ pullRequest, read: missing }, threads, unsent)).toBeUndefined();
  expect(toSend({ pullRequest: missing, read }, threads, unsent)).toBeUndefined();
  expect(
    toSend({ pullRequest, read: threadsRead({ isOwn: true }) }, threads, unsent)?.pull,
  ).toStrictEqual({ ...pull, isOwn: true });
});

test("threads are sent with the replies pending", () => {
  const replies = [replyOf()];

  expect(toSend({ pullRequest, read: threadsRead() }, one, { ...unsent, replies })).toStrictEqual({
    ...alone,
    replies,
  });
});

test("there's nothing to send without a thread that isn't being sent", () => {
  const read = threadsRead();
  const sending = sendingAlso(none, { threads: one }, reviewer);
  const both = sendingAlso(sending, { threads: threads.slice(1) }, { template });

  expect(toSend({ pullRequest, read }, [], unsent)).toBeUndefined();
  expect(toSend({ pullRequest, read }, threads, { ...unsent, sending })?.threads).toStrictEqual(
    threads.slice(1),
  );
  expect(toSend({ pullRequest, read }, threads, { ...unsent, sending: both })).toBeUndefined();
});

test("threads being sent are known by whom to, until they aren't any more", () => {
  const sending = sendingAlso(none, { threads: one }, reviewer);
  const both = sendingAlso(sending, { threads: threads.slice(1) }, { template });

  expect([...both]).toStrictEqual([
    ["t1", "Reviewer"],
    ["t3", "a new agent"],
  ]);
  expect([...sendingBut(both, { threads: one })]).toStrictEqual([["t3", "a new agent"]]);
});

test("a note's kept by the threads it's written to be sent with", () => {
  expect(noteKey({ threads })).toBe(noteKey({ threads: [...threads] }));
  expect(
    new Set([threads, one, threads.slice(1)].map((each) => noteKey({ threads: each }))),
  ).toHaveProperty("size", 3);
});

test("what's sent is said to be one or two threads, each by its file's name and its lines, if it has any, or how many", () => {
  const at = { path: "src/store.ts", side: "new", line: 5 } as const;
  const lines = { ...at, start: { side: "new", line: 3 } } as const;

  const onLine = one.map((each) => ({ ...each, path: at.path, target: at }));
  const onLines = one.map((each) => ({ ...each, path: at.path, target: lines }));

  expect(
    [onLine, onLines, one, [...onLine, ...one], [...threads, ...one]].map((sent) =>
      threadsSaid({ threads: sent }),
    ),
  ).toStrictEqual(["store.ts:5", "store.ts:3–5", "a.txt", "store.ts:5 and a.txt", "3 threads"]);
});

// A daemon with an agent that was last sent something a while ago, but for what's given.
function daemon(answers: Partial<FeedbackServer> = {}, status: "idle" | "running" = "idle") {
  return feedbackServer({
    readAgent: async () => {
      await Promise.resolve();

      return agentNow({ status, heard: 5000 });
    },
    ...answers,
  });
}

test("an agent's sent the threads as a message, with no review, and each is kept as sent to it then, up to its last comment, as is the worktree, for what changes since", async () => {
  const send = vi.fn<AgentServer["send"]>();
  const version = "100644 a.txt";
  const handed = { agent: "a1", title: "Reviewer", sent: now, after: 5000, queued: false, version };

  await expect(threadsTo(daemon({ send }), all, reviewer, plain)).resolves.toStrictEqual({
    message: "2 threads sent to Reviewer.",
    variant: "success",
    handed: [
      { ...handed, thread: "t1", last: "c1" },
      { ...handed, thread: "t3", last: "c2" },
    ],
    reviewed: { tree: keptTree, sent: now, of: "threads" },
  });
  await expect(threadsTo(daemon({ send }), alone, reviewer, plain)).resolves.toMatchObject({
    message: "Thread sent to Reviewer.",
    variant: "success",
  });
  expect(send.mock.calls).toStrictEqual([
    ["a1", threadsPrompt(all), [], "steer"],
    ["a1", threadsPrompt(alone), [], "steer"],
  ]);
});

test("threads sent to an agent that was sent nothing before are kept as such", async () => {
  const readAgent = vi.fn<AgentServer["readAgent"]>().mockResolvedValue(agentNow());

  await expect(threadsTo(daemon({ readAgent }), alone, reviewer, plain)).resolves.toMatchObject({
    handed: [{ agent: "a1", after: 0 }],
  });
});

test("threads are sent with a note, but for one that says nothing", async () => {
  const send = vi.fn<AgentServer["send"]>();
  const server = daemon({ send });

  await threadsTo(server, all, reviewer, { ...plain, note: "Keep the API.\n" });
  await threadsTo(server, all, reviewer, { ...plain, note: " \n" });

  expect(send.mock.calls.map(([, prompt]) => prompt)).toStrictEqual([
    threadsPrompt(all, "Keep the API."),
    threadsPrompt(all),
  ]);
});

test("threads sent to an agent at work are queued until its turn ends", async () => {
  const send = vi.fn<AgentServer["send"]>();

  await expect(threadsTo(daemon({ send }, "running"), all, reviewer, plain)).resolves.toMatchObject(
    {
      message: "2 threads queued for Reviewer until its turn ends.",
      handed: [{ queued: true }, { queued: true }],
    },
  );
  expect(send.mock.calls[0]?.[3]).toBe("queue");
});

test("a new agent starts with the threads, which are kept as sent to it, by what the host calls it, cut short", async () => {
  const start = vi.fn<AgentServer["start"]>();

  start
    .mockResolvedValueOnce({ id: "a2", title: null })
    .mockResolvedValueOnce({ id: "a3", title: "é".repeat(300) });

  const server = daemon({ start });

  await expect(threadsTo(server, alone, { template }, plain)).resolves.toMatchObject({
    message: "Thread sent to a new agent.",
    handed: [{ agent: "a2", title: "New agent", after: null, queued: false }],
  });
  await expect(threadsTo(server, alone, { template }, plain)).resolves.toMatchObject({
    handed: [{ agent: "a3", title: "é".repeat(100) }],
  });
  expect(start.mock.calls[0]).toStrictEqual([
    { ...template, title: "Follow-up on a.txt" },
    threadsPrompt(alone),
    [],
  ]);
});

test("a new agent's called after the file of the thread it's sent, cut short, or the pull request of several", async () => {
  const start = vi.fn<AgentServer["start"]>().mockResolvedValue({ id: "a2", title: null });
  const server = daemon({ start });
  const { position } = pullThread();

  const named = ["src/store.ts", "é".repeat(255)].map((path) =>
    listedThreads([pullThread({ position: { ...position, path } })], new Map()),
  );

  await Promise.all(
    [...named, threads].map(async (sent) => {
      await threadsTo(server, { ...all, threads: sent }, { template }, plain);
    }),
  );

  expect(start.mock.calls.map(([{ title }]) => title)).toStrictEqual([
    "Follow-up on store.ts",
    `Follow-up on ${"é".repeat(87)}`,
    "Follow-up on #12",
  ]);
});

test("the worktree's kept before the threads are sent, and as the one reviewed once they are, unless what's changed since goes on from before", async () => {
  const done: string[] = [];

  async function noted(what: string): Promise<void> {
    done.push(what);
    await Promise.resolve();
  }

  const server = daemon({
    keepWorktree: async () => {
      await noted("keep");

      return { tree: keptTree };
    },
    keepReviewed: async (tree) => {
      await noted(`reviewed ${tree}`);

      return { kept: true };
    },
    send: async () => {
      await noted("send");
    },
  });

  const told = await threadsTo(server, all, reviewer, plain);
  const later = await threadsTo(server, all, reviewer, { ...plain, starts: false });

  expect(done).toStrictEqual(["keep", "send", `reviewed ${keptTree}`, "send"]);
  expect(reviewAfter(told)).toStrictEqual([
    { kind: "sent", comments: [], reviewed: { tree: keptTree, sent: now, of: "threads" } },
  ]);
  expect([later.reviewed, reviewAfter(later)]).toStrictEqual([undefined, []]);
});

test("what's changed since threads are sent is what changes from then on, unless an agent has some sent before, and there's a worktree they were sent of", () => {
  const reviewed = { tree: keptTree, sent: 0 };

  expect([
    startsAnew(reviewed, { isWith: false, isOwn: true }),
    startsAnew(reviewed, { isWith: true, isOwn: true }),
    startsAnew("none", { isWith: true, isOwn: true }),
  ]).toStrictEqual([true, false, true]);
});

test("a comment, or a thread, sent by itself starts what's changed since only where there's none to read yet, and a review, or threads together, whatever there is", () => {
  const { unread } = { unread: undefined };

  const since: SinceReview = {
    reviewed: { how: "review", at: 0, start: { tree: keptTree } },
    kept: keptTree,
    from: keptTree,
    now: keptTree,
  };

  const each = [null, unread, since];

  expect(each.map((read) => startsWith(true, { isAlone: true, since: read }))).toStrictEqual([
    true,
    false,
    false,
  ]);
  expect(each.map((read) => startsWith(true, { isAlone: false, since: read }))).toStrictEqual([
    true,
    true,
    true,
  ]);
  expect(startsWith(false, { isAlone: true, since: null })).toBe(false);
});

test("nothing sent to an agent on someone else's pull request starts what's changed since anew, but before it's known whose it is", () => {
  const { nothing } = { nothing: undefined };

  expect([
    startsAnew("none", { isWith: false, isOwn: false }),
    startsAnew("none", { isWith: true, isOwn: false }),
    startsAnew("none", { isWith: false, isOwn: nothing }),
  ]).toStrictEqual([false, false, true]);
});

test("threads that can't be sent say so, and why, and aren't kept as sent", async () => {
  const send = vi
    .fn<AgentServer["send"]>()
    .mockRejectedValueOnce(new Error("Disconnected"))
    .mockRejectedValueOnce("Timed out");

  const server = daemon({ send });
  const { nothing } = { nothing: undefined };

  await expect(threadsTo(server, all, reviewer, plain)).resolves.toStrictEqual({
    message: "Couldn't send the 2 threads: Disconnected",
    variant: "error",
    handed: [],
    reviewed: nothing,
  });
  await expect(threadsTo(server, alone, reviewer, plain)).resolves.toMatchObject({
    message: "Couldn't send the thread: Timed out",
    variant: "error",
  });
});
