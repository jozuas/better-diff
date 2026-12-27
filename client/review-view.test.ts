import { expect, test } from "vitest";

import { review } from "../shared/review";
import { placedComments, postable, pullRequest } from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { reviewPrompt } from "./comments";
import type { Whose } from "./destinations";
import type { PostState } from "./post-state";
import { reviewView, writtenIn } from "./review-view";
import type { ReviewView, Trying } from "./review-view";
import type { Unsaved } from "./unsaved";

const { last: none } = { last: undefined };

const idle: Trying = { sending: false, isPosting: false, last: none, verdict: "APPROVE" };

const ready: PostState = {
  kind: "ready",
  review: postable({ comments: placedComments(1), message: "Hello" }),
};

const other: Whose = { kind: "other", pullRequest, read: threadsRead() };

const own: Whose = { kind: "own", pullRequest, read: threadsRead({ isOwn: true }) };

function viewOf(given: Partial<Parameters<typeof reviewView>[0]> = {}): ReviewView {
  return reviewView({
    whose: other,
    state: ready,
    trying: idle,
    comments: [{ id: 1 }],
    replies: [],
    written: "",
    apart: undefined,
    uncommitted: 0,
    message: "",
    messageTo: undefined,
    listedFor: [],
    unsaved: undefined,
    hasLate: false,
    threads: [],
    ...given,
  });
}

test("a review of someone else's pull request takes a verdict, and is posted to it first", () => {
  expect(viewOf()).toMatchObject({
    primary: "post",
    secondary: "agent",
    pullRequest,
    takesVerdict: true,
    verdict: "APPROVE",
    postSays: "Approve\u2026",
    message: { label: "Message for pull request #12", hint: "Message for pull request #12" },
    notices: [],
  });
  expect(viewOf().asks).toMatchObject({ verdict: "APPROVE", warnings: [] });
  expect(viewOf({ apart: { behind: 0, ahead: 2 } }).asks).toMatchObject({
    warnings: ["2 commits aren't pushed yet"],
  });
});

test("a review of the viewer's own pull request takes no verdict, and goes to an agent first, while it has comments", () => {
  expect(viewOf({ whose: own })).toMatchObject({
    primary: "agent",
    takesVerdict: false,
    verdict: "COMMENT",
    postSays: "Post to #12\u2026",
    message: { label: "Message for the agent", hint: reviewPrompt },
  });
  expect(viewOf({ whose: own, uncommitted: 1 }).asks).toMatchObject({
    verdict: "COMMENT",
    warnings: ["1 file isn't committed"],
  });
  expect(viewOf({ whose: own, comments: [] })).toMatchObject({
    primary: "post",
    secondary: undefined,
    message: { label: "Message for pull request #12" },
  });
});

test("a review without a pull request has none to be posted to", () => {
  expect(viewOf({ whose: { kind: "none" }, state: { kind: "finding" } })).toMatchObject({
    primary: "agent",
    pullRequest: undefined,
    takesVerdict: false,
    asks: "never",
    postSays: "",
    message: { label: "Message for the agent" },
  });
});

const nothing: PostState = { kind: "ready", review: postable() };

const commenting: Trying = { ...idle, verdict: "COMMENT" };

const written: Unsaved = {
  writing: { target: { path: "a.txt", side: "new", line: 1 }, id: undefined, where: "line" },
  text: "Hm",
};

test("the review says why each verdict can't be chosen, and why it can't be posted with the one that is", () => {
  const { refusals, refused } = viewOf({ state: nothing });

  expect([refusals("COMMENT"), refusals("APPROVE"), refused]).toStrictEqual([
    "nothing",
    undefined,
    undefined,
  ]);
  expect(
    [
      { comments: [] },
      { comments: [], unsaved: written },
      { comments: [{ id: 1 }, { id: 2 }], unsaved: written },
    ].map((given) => viewOf({ state: nothing, trying: commenting, ...given }).refused),
  ).toStrictEqual([
    "Needs a comment or a message",
    "Finish your comment, or add a message",
    "None of the 2 comments can be posted: each says why",
  ]);
});

test("the review says what it needs before its first button does anything, where its verdicts don't", () => {
  const stopped: PostState = { kind: "stopped", notice: { severity: "warning", said: "Locked." } };
  const locked: Whose = { ...own, read: threadsRead({ isOwn: true, isLocked: true }) };
  const without: Whose = { kind: "none" };

  expect([
    viewOf({ whose: own, comments: [], state: nothing }).needs,
    viewOf({ whose: own, comments: [], state: nothing, unsaved: written }).needs,
    viewOf({ whose: own, comments: [] }).needs,
    viewOf({ whose: own }).needs,
    viewOf({ whose: own, comments: [], messageTo: "agent" }).needs,
    viewOf({ whose: own, comments: [], messageTo: "agent", unsaved: written }).needs,
    viewOf({ whose: locked, comments: [], state: stopped }).needs,
    viewOf({ state: nothing, trying: commenting }).needs,
    viewOf({ whose: { kind: "unknown" }, messageTo: 12 }).needs,
    viewOf({ whose: { kind: "unknown" } }).needs,
    viewOf({ whose: without, messageTo: "agent" }).needs,
  ]).toStrictEqual([
    "Needs a comment or a message",
    "Finish your comment, or add a message",
    undefined,
    undefined,
    "Comment on a line to send it to an agent",
    "Finish your comment to send it to an agent",
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});

test("a message goes first to whom it was started for, whatever's pending since", () => {
  expect(viewOf({ whose: own, messageTo: 12 })).toMatchObject({
    primary: "post",
    secondary: "agent",
    messageTo: 12,
    message: { to: "To #12" },
  });
  expect(viewOf({ messageTo: "agent" })).toMatchObject({
    primary: "agent",
    secondary: "post",
    messageTo: "agent",
    message: { to: "To an agent" },
    asks: { warnings: ["With your message to an agent"] },
  });
  expect(viewOf({ whose: { kind: "unknown" }, messageTo: 12 })).toMatchObject({
    primary: undefined,
    secondary: "agent",
    message: { to: "To #12" },
  });
  expect([viewOf(), viewOf({ whose: own })].map(({ messageTo }) => messageTo)).toStrictEqual([
    12,
    "agent",
  ]);
});

test("a message kept without whom it's for, as 2.0 kept each, is for an agent, whosever the pull request is, once that's known", () => {
  const { message, messageTo } = review.parse({ comments: [], message: "Please fix these." });
  const earlier = { message, messageTo };

  for (const whose of [other, own, { kind: "unread", pullRequest } as const]) {
    expect(viewOf({ ...earlier, whose, comments: [] })).toMatchObject({
      primary: "agent",
      secondary: "post",
      messageTo: "agent",
      message: { to: "To an agent" },
    });
  }

  expect(viewOf(earlier).asks).toMatchObject({ warnings: ["With your message to an agent"] });
  expect(viewOf({ ...earlier, messageTo: 12 }).messageTo).toBe(12);
  expect(viewOf({ message: " \n" }).messageTo).toBe(12);
  expect(viewOf({ ...earlier, whose: { kind: "unknown" } })).toMatchObject({
    primary: undefined,
    messageTo: undefined,
    message: { to: "To an agent" },
  });
});

test("before it goes to an agent, the review says what the agent gets that's not for it, and what stays", () => {
  const replies = [replyOf(), replyOf({ id: 2 })];

  expect(viewOf({ whose: own }).agentNotes).toStrictEqual([]);
  expect(viewOf({ whose: own, replies: [replyOf()] }).agentNotes).toStrictEqual([
    "1 reply stays pending for #12",
  ]);
  expect(viewOf({ replies, messageTo: 12, unsaved: written }).agentNotes).toStrictEqual([
    "Send 1 comment to",
    "Taken out of your review of #12",
    "With your message to #12",
    "2 replies stay pending for #12",
    "1 comment you haven't finished isn't part of it",
  ]);
  expect(viewOf({ whose: { kind: "none" }, replies, messageTo: "agent" }).agentNotes).toStrictEqual(
    [],
  );
});

test("before comments on someone else's pull request go to an agent, the review says what they leave, however many they are", () => {
  const comments = [{ id: 1 }, { id: 2 }, { id: 3, unfinished: true as const }];

  expect(viewOf({ comments }).agentNotes).toStrictEqual([
    "Send 2 comments to",
    "Taken out of your review of #12",
    "1 comment you haven't finished isn't part of it",
  ]);
  expect(viewOf({ comments: [] }).agentNotes).toStrictEqual([]);
});

test("a review goes without the comments and replies that aren't finished, which it says, and isn't sent to an agent with those alone", () => {
  const unfinished = { id: 2, unfinished: true } as const;
  const replies = [replyOf(), replyOf({ id: 2, unfinished: true })];
  const some = viewOf({ comments: [{ id: 1 }, unfinished], replies, unsaved: written });
  const alone = viewOf({ whose: own, state: nothing, comments: [unfinished] });

  expect(some).toMatchObject({
    title: "REVIEW OF #12 · 1 comment, 1 reply, 3 unfinished",
    hasComments: true,
    agentNotes: [
      "Send 1 comment to",
      "Taken out of your review of #12",
      "1 reply stays pending for #12",
      "2 comments and 1 reply you haven't finished aren't part of it",
    ],
  });
  expect(some.asks).toMatchObject({
    warnings: ["2 comments and 1 reply you haven't finished aren't part of it"],
  });
  expect(alone).toMatchObject({
    title: "REVIEW OF #12 · 1 unfinished",
    hasComments: false,
    primary: "post",
    needs: "Finish your comment, or add a message",
  });
});

test("a message that came late isn't part of a review sent to an agent, or posted, which each says", () => {
  const left = viewOf({ hasLate: true });
  const said = ["What's also written in another window isn't part of it"];

  expect(left.agentNotes).toStrictEqual([...viewOf().agentNotes, ...said]);
  expect(left.asks).toMatchObject({ warnings: said });
});

test("while the review's on its way, it says where to, and asks nothing", () => {
  const last = { severity: "error", said: "Nothing was posted." } as const;
  const posting = viewOf({ trying: { ...idle, sending: true, isPosting: true, last } });

  const elsewhere = viewOf({
    whose: { kind: "none" },
    trying: { ...idle, sending: true, isPosting: true },
  });

  const sending = viewOf({ trying: { ...idle, sending: true, last } });

  expect(posting.notices).toStrictEqual([{ severity: "waiting", said: "Posting to #12\u2026" }]);
  expect(elsewhere.notices).toStrictEqual([{ severity: "waiting", said: "Posting\u2026" }]);
  expect(sending.notices).toStrictEqual([
    { severity: "waiting", said: "Sending to the agent\u2026" },
  ]);
  expect([posting.asks, sending.asks]).toStrictEqual(["never", "never"]);
});

test("the review needs nothing while it's on its way, though what it had is gone by then", () => {
  const trying = { ...commenting, sending: true };
  const emptied = { comments: [], state: nothing, trying };

  expect(
    [
      viewOf(emptied),
      viewOf({ ...emptied, whose: own }),
      viewOf({ ...emptied, whose: own, messageTo: "agent" }),
    ].map(({ refused, needs }) => [refused, needs]),
  ).toStrictEqual([
    [undefined, undefined],
    [undefined, undefined],
    [undefined, undefined],
  ]);
});

test("the review says what came of the last try, over what keeps it from being posted", () => {
  const last = {
    severity: "warning",
    said: "2 comments are still pending.",
    left: [1, 2],
  } as const;

  const notice = { severity: "warning", said: "You have one pending." } as const;
  const trying = { ...idle, last };

  expect(viewOf({ trying }).notices).toStrictEqual([last]);
  expect(viewOf({ trying, state: { kind: "stopped", notice } }).notices).toStrictEqual([
    last,
    notice,
  ]);
});

test("what's being written in the review is told apart by what it's of", () => {
  const target = { path: "a.txt", side: "new", line: 1 } as const;
  const editing = { target, id: 1, where: "list" } as const;
  const { pullRequest: page } = replyOf();
  const replying = { pullRequest: page, thread: "t1", id: 1, said: "", where: "list" } as const;
  const { value: unwritten } = { value: undefined };

  const each = [
    writtenIn(unwritten, unwritten),
    writtenIn({ editing }, { replying: unwritten }),
    writtenIn({ editing: { ...editing, id: 2 } }, unwritten),
    writtenIn({ editing: unwritten }, { replying }),
    writtenIn(unwritten, { replying: { ...replying, id: 2 } }),
  ];

  expect(new Set(each).size).toBe(each.length);
  expect(writtenIn({ editing: unwritten }, { replying: unwritten })).toBe(each[0]);
});
