import type { RpcOutput } from "@getpaseo/plugin";

import type { FeedbackServer } from "../client/feedback";
import type { CommentedFile } from "../client/numbering";
import type { diffRpc } from "../shared/diff";
import { reviewed } from "./comments";

type Diff = RpcOutput<typeof diffRpc>;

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

// The diffs of every file: an unstaged one, which adds one line, and a staged one, which changes
// nothing.
export function everyDiff(side: CommentedFile["diff"]): Diff {
  return side === "unstaged" ? added : { ...added, kind: "unchanged", added: 0, hunks: [] };
}

// The tree the worktree's kept as.
export const keptTree = "7777aaaa";

// An agent started, which isn't called anything yet.
export const startedAgent = { id: "new", title: null };

// A daemon that feedback's sent through, which answers as given, and else has no agents, every
// file's diffs as everyDiff has them, a branch without a base, and the worktree kept, with each file a version of its own, and sends
// anything it's asked to.
export function feedbackServer(answers: Partial<FeedbackServer> = {}): FeedbackServer {
  return {
    listAgents: async () => {
      await Promise.resolve();

      return { entries: [], pageInfo: { hasMore: false, nextCursor: null } };
    },
    readAgent: async () => {
      await Promise.resolve();

      return null;
    },
    readDiff: async ({ diff }) => {
      await Promise.resolve();

      return everyDiff(diff);
    },
    readBranch: async () => {
      await Promise.resolve();

      return null;
    },
    keepWorktree: async () => {
      await Promise.resolve();

      return { tree: keptTree };
    },
    keepReviewed: async () => {
      await Promise.resolve();

      return { kept: true };
    },
    readVersions: async (paths) => {
      await Promise.resolve();

      return { versions: paths.map((path) => `100644 ${path}`) };
    },
    send: async () => {
      await Promise.resolve();
    },
    start: async () => {
      await Promise.resolve();

      return startedAgent;
    },
    ...answers,
  };
}
