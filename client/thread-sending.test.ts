import { expect, test, vi } from "vitest";

import { feedbackServer } from "../test/feedback-server";
import { pullRequest } from "../test/posting";
import { pullThread, threadsRead } from "../test/pull-threads";
import type { AgentServer } from "./feedback";
import { listedThreads } from "./pull-threads";
import { threadsPrompt } from "./thread-prompt";
import { sentAlone, threadsTo, toSend, unresolvedThreads } from "./thread-sending";

const pull = { number: 12, url: threadsRead().url, viewer: "ada" };

const threads = listedThreads([pullThread(), pullThread({ id: "t3" })], new Map());

const one = threads.slice(0, 1);

const reviewer = {
  agent: { id: "a1", label: "Reviewer", state: "idle", active: 0 },
} as const;

const template = { provider: "claude", model: "opus", mode: null, thinking: null };

test("the threads that aren't resolved are sent, in the order they're listed", () => {
  const [first, second] = threads;
  const resolved = listedThreads([pullThread({ id: "t2", isResolved: true })], new Map());

  expect(unresolvedThreads({ listed: [...one, ...resolved, ...threads.slice(1)] })).toStrictEqual([
    first,
    second,
  ]);
});

test("a thread's sent alone, with where the review has it", () => {
  const [, second] = threads;

  expect(sentAlone({ listed: threads }, { id: "t3" })).toStrictEqual([second]);
});

test("there's no thread to send until they're read", () => {
  const { unread } = { unread: undefined };

  expect(unresolvedThreads(unread)).toStrictEqual([]);
  expect(sentAlone(unread, { id: "t3" })).toStrictEqual([]);
});

test("threads are sent of the branch's pull request, once it's read", () => {
  const read = threadsRead();
  const { missing } = { missing: undefined };

  expect(toSend({ pullRequest, read }, threads)).toStrictEqual({ pull, threads });
  expect(toSend({ pullRequest, read: missing }, threads)).toBeUndefined();
  expect(toSend({ pullRequest: missing, read }, threads)).toBeUndefined();
});

test("there's nothing to send without a thread", () => {
  expect(toSend({ pullRequest, read: threadsRead() }, [])).toBeUndefined();
});

test("an agent's sent the threads as a message, with no review", async () => {
  const send = vi.fn<AgentServer["send"]>();

  await expect(
    threadsTo(feedbackServer({ send }), { pull, threads }, reviewer),
  ).resolves.toStrictEqual({ message: "2 threads sent to Reviewer.", variant: "success" });
  await expect(
    threadsTo(feedbackServer({ send }), { pull, threads: one }, reviewer),
  ).resolves.toStrictEqual({ message: "Thread sent to Reviewer.", variant: "success" });
  expect(send.mock.calls).toStrictEqual([
    ["a1", threadsPrompt(pull, threads), [], "steer"],
    ["a1", threadsPrompt(pull, one), [], "steer"],
  ]);
});

test("threads sent to an agent at work are queued until its turn ends", async () => {
  const send = vi.fn<AgentServer["send"]>();

  const server = feedbackServer({
    send,
    readAgent: async () => {
      await Promise.resolve();

      return { status: "running", pendingPermissions: [] };
    },
  });

  await expect(threadsTo(server, { pull, threads }, reviewer)).resolves.toMatchObject({
    message: "2 threads queued for Reviewer until its turn ends.",
  });
  expect(send.mock.calls[0]?.[3]).toBe("queue");
});

test("a new agent starts with the threads", async () => {
  const start = vi.fn<AgentServer["start"]>();

  await expect(
    threadsTo(feedbackServer({ start }), { pull, threads }, { template }),
  ).resolves.toMatchObject({ message: "2 threads sent to a new agent." });
  expect(start.mock.calls).toStrictEqual([[template, threadsPrompt(pull, threads), []]]);
});

test("threads that can't be sent say so, and why", async () => {
  const send = vi
    .fn<AgentServer["send"]>()
    .mockRejectedValueOnce(new Error("Disconnected"))
    .mockRejectedValueOnce("Timed out");

  const server = feedbackServer({ send });

  await expect(threadsTo(server, { pull, threads }, reviewer)).resolves.toStrictEqual({
    message: "Couldn't send the 2 threads: Disconnected",
    variant: "error",
  });
  await expect(threadsTo(server, { pull, threads: one }, reviewer)).resolves.toStrictEqual({
    message: "Couldn't send the thread: Timed out",
    variant: "error",
  });
});
