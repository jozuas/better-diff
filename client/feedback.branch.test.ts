import { expect, test } from "vitest";

import { feedbackServer, startedAgent } from "../test/feedback-server";
import { hunkOf } from "../test/hunk-lines";
import { branchOf } from "../test/merge-base";
import type { Branch } from "./branch-review";
import type { NewAgent, Recipient, ReviewComment } from "./comments";
import { feedbackTo } from "./feedback";
import type { FeedbackServer } from "./feedback";
import type { ReviewAttachment } from "./located";

const agent: Recipient = { id: "agent", label: "Reviewer", state: "idle", active: 0 };

const template: NewAgent = { provider: "claude", model: "opus", mode: null, thinking: null };

const comments: ReviewComment[] = [
  { path: "a.txt", side: "new", line: 2, id: 1, body: "Why two?" },
  { path: "a.txt", side: "new", line: 1, id: 2, body: "Why one?" },
  { path: "b.txt", side: "new", line: 2, id: 3, body: "Why this?" },
];

// The branch having added the second line of a.txt.
const branch = branchOf({ path: "a.txt", hunks: [hunkOf(1, 1, [" one", "+two"])] });

interface Asked {
  paths: (readonly string[])[];
  sent: ReviewAttachment[][];
}

// A daemon with files of two lines, without uncommitted changes, which notes the paths the branch is
// read for, and the attachments of each message it's asked to send.
function server(readBranch: () => Promise<Branch>) {
  const asked: Asked = { paths: [], sent: [] };

  const daemon: FeedbackServer = feedbackServer({
    readDiff: async ({ path }) => {
      await Promise.resolve();

      return {
        version: "version",
        kind: "unchanged",
        added: 0,
        removed: 0,
        hunks: [],
        contents: ["one", "two"].map((text) => ({ text, runs: [] })),
        newLines: 2,
        review: { path, staged: [], unstaged: [] },
      };
    },
    readBranch: async (paths) => {
      asked.paths.push(paths);

      const read = await readBranch();

      return read;
    },
    send: async (_agent, _prompt, attachments) => {
      asked.sent.push(attachments);
      await Promise.resolve();
    },
    start: async (_template, _prompt, attachments) => {
      asked.sent.push(attachments);
      await Promise.resolve();

      return startedAgent;
    },
  });

  return { daemon, asked };
}

// What each attachment is of, and what its comments say.
function attached(attachments: readonly ReviewAttachment[]): unknown[] {
  return attachments.map((each) => [
    each.mode,
    each.baseRef,
    each.comments.map(({ body }) => body),
  ]);
}

test.each([
  ["an agent", { agent }],
  ["a new agent", { template }],
])(
  "%s is sent the comments on the lines the branch added beside the others, in one message, by the branch as it's read once for all of their files",
  async (_, to) => {
    const { daemon, asked } = server(async () => {
      await Promise.resolve();

      return branch;
    });

    const told = await feedbackTo(daemon, "/repository", comments, to, {
      prompt: "Fix it.",
      starts: true,
      what: "review",
    });

    expect(asked.paths).toStrictEqual([["a.txt", "b.txt"]]);
    expect(asked.sent.map(attached)).toStrictEqual([
      [
        ["uncommitted", null, ["Why one?", "Why this?"]],
        ["base", "origin/main", ["Why two?"]],
      ],
    ]);
    expect(told.sent.map(({ id }) => id)).toStrictEqual([2, 3, 1]);
  },
);

test("where the branch can't be read, all the comments are sent as of the uncommitted changes", async () => {
  const { daemon, asked } = server(async () => {
    await Promise.resolve();

    throw new Error("The host is unreachable.");
  });

  await expect(
    feedbackTo(
      daemon,
      "/repository",
      comments,
      { agent },
      { prompt: "Fix it.", starts: true, what: "review" },
    ),
  ).resolves.toMatchObject({
    message: "Feedback sent to Reviewer.",
    variant: "success",
  });
  expect(asked.sent.map(attached)).toStrictEqual([
    [["uncommitted", null, ["Why one?", "Why two?", "Why this?"]]],
  ]);
});
