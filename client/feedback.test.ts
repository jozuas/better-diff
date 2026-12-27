import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import type { diffRpc } from "../shared/diff";
import { changedBy, noReview } from "../shared/review";
import { diffHunks, reviewComments } from "../test/comments";
import { everyDiff, feedbackServer, startedAgent } from "../test/feedback-server";
import { agentNow } from "../test/handed";
import { reviewOf } from "./attachment";
import type { ListedAgent, NewAgent, Recipient, ReviewComment, SentReview } from "./comments";
import { agentsIn, changesAfter, feedbackTo } from "./feedback";
import type { FeedbackServer, Told } from "./feedback";
import type { ReviewAttachment } from "./located";
import type { CommentedFile } from "./numbering";

type Diff = RpcOutput<typeof diffRpc>;

type Diffs = (diff: CommentedFile["diff"], path: string) => { diff: Diff } | undefined;

// How a page that's last says so: that it has no more after it, that it has no cursor to the next,
// or both.
interface LastPage {
  hasMore: boolean;
  nextCursor: string | null;
}

const lastPage = fc.constantFrom<LastPage>(
  { hasMore: false, nextCursor: null },
  { hasMore: false, nextCursor: "past the end" },
  { hasMore: true, nextCursor: null },
);

// What the daemon was asked: for each page of agents, by its cursor, for each file's diff, to send
// each agent a message, and when, and to start each new agent with one.
interface Asked {
  pages: (string | undefined)[];
  reads: string[];
  sends: Parameters<FeedbackServer["send"]>[];
  starts: [NewAgent, string, ReviewAttachment[]][];
}

function keyOf({ diff, path }: CommentedFile): string {
  return JSON.stringify([diff, path]);
}

// The diff of the file the comment is on, if it has one.
function diffIn(diffs: Diffs): (file: CommentedFile) => Diff | undefined {
  return ({ diff, path }) => diffs(diff, path)?.diff;
}

interface Daemon {
  // The agents it lists, a page at a time, each page's cursor its index, and what the last says.
  pages: readonly ListedAgent[][];
  last: LastPage;
  // The diffs it reads, failing to read a file without one.
  diffs: Diffs;
  // What sends an agent a message, once it's noted, if not one that does nothing.
  send?: FeedbackServer["send"] | undefined;
}

// A daemon that answers as the daemon says, of agents doing nothing, and notes what it's asked.
function server({ pages, last, diffs, send }: Daemon, asked: Asked): FeedbackServer {
  return feedbackServer({
    listAgents: async (cursor) => {
      asked.pages.push(cursor);
      await Promise.resolve();

      const at = cursor === undefined ? 0 : Number(cursor);
      const more = at < pages.length - 1;

      return {
        entries: pages[at] ?? [],
        pageInfo: more ? { hasMore: true, nextCursor: String(at + 1) } : last,
      };
    },
    readAgent: async () => {
      await Promise.resolve();

      return agentNow();
    },
    readDiff: async (file) => {
      asked.reads.push(keyOf(file));
      await Promise.resolve();

      const diff = diffIn(diffs)(file);

      if (diff === undefined) {
        throw new Error("Unreadable");
      }

      return diff;
    },
    send: async (agent, prompt, review, delivery) => {
      asked.sends.push([agent, prompt, review, delivery]);
      await send?.(agent, prompt, review, delivery);
    },
    start: async (template, prompt, review) => {
      asked.starts.push([template, prompt, review]);
      await Promise.resolve();

      return startedAgent;
    },
  });
}

function asking(): Asked {
  return { pages: [], reads: [], sends: [], starts: [] };
}

const updatedAt = "2026-11-12T10:00:00Z";

function agentIn(workspace: string, id: string): ListedAgent {
  return {
    agent: {
      id,
      provider: "claude",
      title: `Agent ${id}`,
      workspaceId: workspace,
      status: "idle",
      updatedAt,
      pendingPermissions: [],
      model: id,
      currentModeId: null,
    },
  };
}

// Pages of agents, each with an ID of its own, in the workspace "w", or another.
const agentPages = fc
  .array(fc.array(fc.tuple(fc.constantFrom("w", "elsewhere"), fc.nat(1000))), {
    minLength: 1,
    maxLength: 4,
  })
  .map((pages) =>
    pages.map((page, at) =>
      page.map(([workspace, id]) => agentIn(workspace, `${String(at)}-${String(id)}`)),
    ),
  )
  .filter(
    (pages) => new Set(pages.flat().map(({ agent }) => agent.id)).size === pages.flat().length,
  );

// The diffs of every file, as the daemon has them.
function ofEvery(side: CommentedFile["diff"]) {
  return { diff: everyDiff(side) };
}

function lastPageOf(): LastPage {
  return { hasMore: false, nextCursor: null };
}

const comment: ReviewComment = {
  path: "a.txt",
  side: "new",
  line: 1,
  id: 1,
  body: "Why?",
};

const reviewer: Recipient = { id: "a", label: "Reviewer", state: "idle", active: 0 };

// The agents of the pages in the workspace "w".
function inW(pages: readonly ListedAgent[][]): ListedAgent["agent"][] {
  return pages.flatMap((page) =>
    page.flatMap(({ agent }) => (agent.workspaceId === "w" ? [agent] : [])),
  );
}

// What a new agent starts as, by the agents of the pages, each of whose model is its ID: as the one
// last active in "w", or else on the host, or nothing where there's none.
function likeLast(pages: readonly ListedAgent[][]): NewAgent | undefined {
  const like = inW(pages)[0] ?? pages.flat()[0]?.agent;

  return like === undefined
    ? undefined
    : { provider: "claude", model: like.id, mode: null, thinking: null };
}

test("the workspace's agents are listed a page at a time, in order, until a page says it's the last, with what a new agent starts as", async () => {
  await fc.assert(
    fc.asyncProperty(agentPages, lastPage, async (pages, last) => {
      const asked = asking();
      const agents = await agentsIn(server({ pages, last, diffs: ofEvery }, asked), "w");
      const inWorkspace = inW(pages);

      expect(agents).toStrictEqual({
        recipients: inWorkspace.map(({ id, title }) => ({
          id,
          label: title,
          state: "idle",
          active: Date.parse(updatedAt),
        })),
        template: likeLast(pages),
      });
      expect(asked.pages).toStrictEqual([
        undefined,
        ...pages.slice(1).map((_, at) => String(at + 1)),
      ]);
    }),
  );
});

// What sending the review says, but how: the comments sent, if any, which no longer pend.
function toldOf({
  attachments,
  sent,
}: ReturnType<typeof reviewOf>): Pick<Told, "variant" | "sent"> {
  return attachments.length === 0 ? { variant: "warning", sent: [] } : { variant: "success", sent };
}

// What sending the review sends the reviewer, which isn't at work: what it's asked, and the review,
// if there is one, at once.
function sendsOf({ attachments }: ReturnType<typeof reviewOf>, prompt: string): Asked["sends"] {
  return attachments.length === 0 ? [] : [["a", prompt, attachments, "steer"]];
}

// Each diff of each file the comments are on, by its key, both its unstaged and staged ones.
function bothDiffs(comments: readonly ReviewComment[]): string[] {
  return [
    ...new Set(
      comments.flatMap(({ path }) => [
        keyOf({ diff: "unstaged", path }),
        keyOf({ diff: "staged", path }),
      ]),
    ),
  ];
}

// A message, and what the agent's asked with it: what it says, without whitespace at either end,
// or what Paseo's own diff asks where it says nothing.
const messages = fc.constantFrom(
  ["", "Please address this code review."],
  [" \n\t", "Please address this code review."],
  ["Fix these.", "Fix these."],
  ["  Fix these,\r\nthen test é.\n", "Fix these,\r\nthen test é."],
);

test("comments are sent with the message, or what Paseo's own diff asks, on the lines their diffs have as read now, each of their files' diffs read once", async () => {
  await fc.assert(
    fc.asyncProperty(
      reviewComments,
      fc.func(fc.option(diffHunks, { nil: undefined })),
      messages,
      async (comments, diffs, [message, prompt]) => {
        const asked = asking();
        const daemon = server({ pages: [], last: lastPageOf(), diffs }, asked);

        const result = await feedbackTo(
          daemon,
          "/repository",
          comments,
          { agent: reviewer },
          { message, starts: true, what: "review" },
        );

        const review = reviewOf("/repository", comments, diffIn(diffs), null);

        expect(result).toMatchObject(toldOf(review));
        expect(asked.sends).toStrictEqual(sendsOf(review, prompt));
        expect(asked.reads.toSorted()).toStrictEqual(bothDiffs(comments).toSorted());
      },
    ),
  );
});

// What sending the comments to the reviewer says, by the diffs of their files, where they're not
// ofEvery's, with what sends it, if not one that does nothing, and as the review, or one of it.
async function told(
  comments: readonly ReviewComment[],
  send?: FeedbackServer["send"],
  diffs: Diffs = ofEvery,
  what: SentReview["what"] = "review",
): Promise<Told> {
  const daemon = server({ pages: [], last: lastPageOf(), diffs, send }, asking());

  const sent = await feedbackTo(
    daemon,
    "/repository",
    comments,
    { agent: reviewer },
    { message: "", starts: true, what },
  );

  return sent;
}

const offDiff = { ...comment, line: 7, id: 2 };

test("once comments are sent, the panel says who to, and how many weren't, as their lines are no longer in their diffs", async () => {
  await expect(told([comment])).resolves.toMatchObject({
    message: "Feedback sent to Reviewer.",
    variant: "success",
    sent: [comment],
  });
  await expect(told([comment, offDiff])).resolves.toMatchObject({
    message: "Feedback sent to Reviewer. 1 comment wasn't, as its line is no longer in its diffs.",
  });
  await expect(told([offDiff, comment, { ...offDiff, id: 3 }])).resolves.toMatchObject({
    message:
      "Feedback sent to Reviewer. 2 comments weren't, as their lines are no longer in their diffs.",
  });
  await expect(told([offDiff])).resolves.toMatchObject({
    message: "Nothing was sent. 1 comment wasn't, as its line is no longer in its diffs.",
    variant: "warning",
    sent: [],
  });
});

// ofEvery's diffs, but none of b.txt, which can't be read.
function unreadableB(side: CommentedFile["diff"], path: string): { diff: Diff } | undefined {
  return path === "b.txt" ? undefined : ofEvery(side);
}

test("the panel says how many comments weren't sent as their diffs couldn't be read", async () => {
  const unreadable = { ...comment, path: "b.txt", id: 4 };

  await expect(
    told([unreadable, offDiff, comment, { ...unreadable, id: 5 }], undefined, unreadableB),
  ).resolves.toMatchObject({
    message:
      "Feedback sent to Reviewer. 1 comment wasn't, as its line is no longer in its diffs. 2 comments weren't, as their diffs couldn't be read.",
  });
  await expect(told([unreadable], undefined, unreadableB)).resolves.toMatchObject({
    message: "Nothing was sent. 1 comment wasn't, as its diffs couldn't be read.",
  });
});

test("a send that fails says why, and has sent nothing", async () => {
  const gone = vi.fn<FeedbackServer["send"]>().mockRejectedValue(new Error("The agent is gone."));
  const other = vi.fn<FeedbackServer["send"]>().mockRejectedValue("gone");

  await expect(told([comment], gone)).resolves.toStrictEqual({
    message: "Couldn't send feedback: The agent is gone.",
    variant: "error",
    sent: [],
    reviewed: undefined,
    handing: undefined,
  });
  await expect(told([comment], other)).resolves.toMatchObject({
    message: "Couldn't send feedback: gone",
  });
});

test("a comment sent by itself is said to be, and to have failed, as one", async () => {
  const gone = vi.fn<FeedbackServer["send"]>().mockRejectedValue(new Error("Refused."));

  await expect(told([comment], undefined, ofEvery, "comment")).resolves.toMatchObject({
    message: "Comment sent to Reviewer.",
  });
  await expect(told([comment], gone, ofEvery, "comment")).resolves.toMatchObject({
    message: "Couldn't send the comment: Refused.",
  });
});

test("once a comment's been sent without the message, it no longer pends, and the message stays as it is", () => {
  const sent = { message: "", variant: "success", sent: [comment], reviewed: undefined } as const;
  const pending = { ...noReview, comments: [comment, offDiff], message: "Fix these." };
  const { sentWith } = { sentWith: undefined };

  expect(changedBy(pending, changesAfter(sent, sentWith))).toStrictEqual({
    ...pending,
    comments: [offDiff],
  });
});

test("once comments have been sent with the message, they no longer pend, and the message is empty again, unless it's changed since, and where none were sent, nothing changes", () => {
  const sent = { message: "", variant: "success", sent: [comment], reviewed: undefined } as const;
  const none = { message: "", variant: "warning", sent: [], reviewed: undefined } as const;
  const pending = { ...noReview, comments: [comment], message: "Fix these." };

  expect(changedBy(pending, changesAfter(sent, "Fix these."))).toStrictEqual(noReview);
  expect(
    changedBy({ ...pending, message: "Fix these, and test." }, changesAfter(sent, "Fix these.")),
  ).toStrictEqual({ ...noReview, message: "Fix these, and test." });
  expect(changesAfter(none, "Fix these.")).toStrictEqual([]);
});
