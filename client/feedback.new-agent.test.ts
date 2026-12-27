import { expect, test } from "vitest";

import { everyDiff, feedbackServer, keptTree, startedAgent } from "../test/feedback-server";
import { reviewOf } from "./attachment";
import type { NewAgent, ReviewComment } from "./comments";
import { canSendTo, configOf, feedbackTo, newAgentLabel } from "./feedback";
import type { FeedbackServer } from "./feedback";
import type { ReviewAttachment } from "./located";

const comment: ReviewComment = { path: "a.txt", side: "new", line: 1, id: 1, body: "Why?" };

const template: NewAgent = { provider: "claude", model: "opus", mode: "plan", thinking: "high" };

// What the daemon was asked of what agents are doing, to send an agent, and to start a new one with.
interface Asked {
  doing: string[];
  sends: unknown[];
  starts: [NewAgent, string, ReviewAttachment[]][];
}

function server(asked: Asked): FeedbackServer {
  return feedbackServer({
    readAgent: async (agent) => {
      asked.doing.push(agent);
      await Promise.resolve();

      return null;
    },
    send: async (...sent) => {
      asked.sends.push(sent);
      await Promise.resolve();
    },
    start: async (...started) => {
      asked.starts.push(started);
      await Promise.resolve();

      return startedAgent;
    },
  });
}

test("feedback sent to a new agent starts one in the workspace as the template says, with the message and the review, and says so", async () => {
  const asked: Asked = { doing: [], sends: [], starts: [] };

  const told = await feedbackTo(
    server(asked),
    "/repository",
    [comment],
    { template },
    { message: "Fix it.", starts: true, what: "review" },
  );

  const { attachments } = reviewOf("/repository", [comment], ({ diff }) => everyDiff(diff));

  expect(told).toMatchObject({
    message: "Feedback sent to a new agent.",
    variant: "success",
    sent: [comment],
    reviewed: { tree: keptTree },
  });
  expect(asked.starts).toStrictEqual([[template, "Fix it.", attachments]]);
  expect(asked.doing).toStrictEqual([]);
  expect(asked.sends).toStrictEqual([]);
});

test("feedback can be sent once the agents are listed, while there's an agent in the workspace, or a new one can be started", () => {
  const reviewer = { id: "a", label: "Reviewer", state: "idle", active: 0 } as const;

  expect(canSendTo({ recipients: [reviewer], template: undefined })).toBe(true);
  expect(canSendTo({ recipients: [], template })).toBe(true);
  expect(canSendTo({ recipients: [], template: undefined })).toBe(false);
  expect(canSendTo()).toBe(false);
});

test("a new agent is called by its provider and model, as Paseo writes them, and started with its mode and thinking option, where they aren't the provider's own", () => {
  expect(newAgentLabel(template)).toBe("claude/opus");
  expect(configOf(template)).toStrictEqual({
    provider: "claude/opus",
    modeId: "plan",
    thinkingOptionId: "high",
  });
  expect(configOf({ ...template, mode: null, thinking: null })).toStrictEqual({
    provider: "claude/opus",
  });
});
