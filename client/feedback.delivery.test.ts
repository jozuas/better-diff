import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { diffRpc } from "../shared/diff";
import { reviewed } from "../test/comments";
import type { AgentState, Doing, Recipient, ReviewComment } from "./comments";
import { feedbackTo } from "./feedback";
import type { FeedbackServer } from "./feedback";

type Diff = RpcOutput<typeof diffRpc>;

type Delivery = Parameters<FeedbackServer["send"]>[3];

const added: Diff = {
  version: "version",
  kind: "text",
  added: 1,
  removed: 0,
  hunks: [
    { oldStart: 0, newStart: 1, lines: [{ kind: "added", text: "", newline: true, runs: [] }] },
  ],
  contents: [],
  newLines: 0,
  review: reviewed,
};

const comment: ReviewComment = { path: "a.txt", side: "new", line: 1, id: 1, body: "Why?" };

// What the daemon was asked of what agents are doing, and when to send each agent a message.
interface Asked {
  doing: string[];
  sends: Delivery[];
}

// A daemon whose every file's diff adds a line, unstaged, and whose every agent is doing that, or
// that it no longer has, where it's null.
function server(doing: Doing | null, asked: Asked): FeedbackServer {
  return {
    listAgents: async () => {
      await Promise.resolve();

      return { entries: [], pageInfo: { hasMore: false, nextCursor: null } };
    },
    readAgent: async (agent) => {
      asked.doing.push(agent);
      await Promise.resolve();

      return doing;
    },
    readDiff: async ({ diff }) => {
      await Promise.resolve();

      return diff === "unstaged" ? added : { ...added, kind: "unchanged", added: 0, hunks: [] };
    },
    keepWorktree: async () => {
      await Promise.resolve();

      return { tree: "7777aaaa" };
    },
    send: async (_agent, _prompt, _review, delivery) => {
      asked.sends.push(delivery);
      await Promise.resolve();
    },
    start: async () => {
      await Promise.resolve();
    },
  };
}

const permission: Doing["pendingPermissions"][number] = {
  id: "p",
  provider: "claude",
  name: "Bash",
  kind: "tool",
};

const sent = "Feedback sent to Reviewer.";

const queued = "Feedback queued for Reviewer until its turn ends.";

const atWork = fc.constantFrom<Doing>(
  { status: "running", pendingPermissions: [] },
  { status: "running", pendingPermissions: [permission] },
  { status: "idle", pendingPermissions: [permission] },
);

const notAtWork = fc.constantFrom<Doing | null>(
  { status: "idle", pendingPermissions: [] },
  { status: "initializing", pendingPermissions: [] },
  { status: "error", pendingPermissions: [] },
  { status: "closed", pendingPermissions: [] },
  { status: "running", pendingPermissions: [], providerUnavailable: true },
  null,
);

// What an agent's doing as it's sent a review, or that the daemon no longer has it, where it's null,
// when it's sent it, once its turn ends, if it's at work, and else at once, and what the panel says.
const deliveries = fc.oneof(
  atWork.map((doing): [Doing | null, Delivery, string] => [doing, "queue", queued]),
  notAtWork.map((doing): [Doing | null, Delivery, string] => [doing, "steer", sent]),
);

const states = fc.constantFrom<AgentState>("idle", "working", "permission", "error", "unavailable");

test("an agent at work as it's sent the review, whatever the menu listed it as, is sent it once the turn it's taking ends, and the panel says it's queued for it, and any other is sent it at once, each read once, before it's sent", async () => {
  await fc.assert(
    fc.asyncProperty(states, deliveries, async (listed, [doing, delivery, message]) => {
      const asked: Asked = { doing: [], sends: [] };
      const agent: Recipient = { id: "a", label: "Reviewer", state: listed, active: 0 };

      const told = await feedbackTo(server(doing, asked), "/repository", [comment], { agent }, "");

      expect(told).toMatchObject({ message, variant: "success", sent: [comment] });
      expect(asked.doing).toStrictEqual(["a"]);
      expect(asked.sends).toStrictEqual([delivery]);
    }),
  );
});
