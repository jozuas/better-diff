import { expect, test } from "vitest";

import { placedComments, postable, pullRequest } from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { reviewPrompt } from "./comments";
import type { Whose } from "./destinations";
import type { PostQuestion } from "./post-question";
import type { PostState } from "./post-state";
import { orderOf, reviewView, submitHints, submitReview, writtenIn } from "./review-view";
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
    messageTo: undefined,
    unsaved: undefined,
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
  expect(viewOf({ whose: own }).asks).toMatchObject({ verdict: "COMMENT" });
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
    "Add the comment you're writing, or a message",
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
    viewOf({ whose: without, messageTo: 12 }).needs,
    viewOf({ whose: { kind: "unknown" }, messageTo: 12 }).needs,
    viewOf({ whose: { kind: "unknown" } }).needs,
    viewOf({ whose: without, messageTo: "agent" }).needs,
  ]).toStrictEqual([
    "Needs a comment or a message",
    "Add the comment you're writing, or a message",
    undefined,
    undefined,
    "Comment on a line to send it to an agent",
    "Add the comment you're writing to send it to an agent",
    undefined,
    undefined,
    "Your message is for #12, which this branch doesn't have now",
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
  expect(viewOf({ whose: { kind: "none" }, messageTo: 12 })).toMatchObject({
    primary: undefined,
    secondary: "agent",
    message: { to: "To #12" },
  });
  expect([viewOf(), viewOf({ whose: own })].map(({ messageTo }) => messageTo)).toStrictEqual([
    12,
    "agent",
  ]);
});

test("before it goes to an agent, the review says what the agent gets that's not for it, and what stays", () => {
  const replies = [replyOf(), replyOf({ id: 2 })];

  expect(viewOf().agentNotes).toStrictEqual([]);
  expect(viewOf({ replies: [replyOf()] }).agentNotes).toStrictEqual([
    "1 reply stays pending for #12",
  ]);
  expect(viewOf({ replies, messageTo: 12, unsaved: written }).agentNotes).toStrictEqual([
    "With your message to #12",
    "2 replies stay pending for #12",
    "1 comment you're still writing isn't part of it",
  ]);
  expect(viewOf({ whose: { kind: "none" }, replies, messageTo: "agent" }).agentNotes).toStrictEqual(
    [],
  );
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

test("the review says what came of the last try, unless something keeps it from being posted", () => {
  const last = {
    severity: "warning",
    said: "2 comments are still pending.",
    left: [1, 2],
  } as const;

  const notice = { severity: "warning", said: "You have one pending." } as const;
  const trying = { ...idle, last };

  expect(viewOf({ trying }).notices).toStrictEqual([last]);
  expect(viewOf({ trying, state: { kind: "stopped", notice } }).notices).toStrictEqual([notice]);
});

test("what's being written in the review is told apart by what it's of", () => {
  const target = { path: "a.txt", side: "new", line: 1 } as const;
  const editing = { target, id: 1, where: "list" } as const;
  const replying = { thread: "t1", id: 1, said: "", where: "list", keyed: false } as const;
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

test("keys move through the verdict, where the review takes one, before what it lists", () => {
  expect([orderOf(true, [1]), orderOf(false, [1])]).toStrictEqual([["verdict", 1], [1]]);
});

const { asks } = viewOf();

const asked = asks === "never" || asks === "finding" ? undefined : asks;

const { asked: unasked } = { asked: undefined };

function submitted(view: ReviewView, question?: PostQuestion): string[] {
  const done: string[] = [];

  submitReview(view, question, {
    onPost: () => {
      done.push("post");
    },
    onAgent: () => {
      done.push("agent");
    },
  });

  return done;
}

test("pressing Enter does as the review's first button does, or answers what's asked, and does nothing until it's known which that is", () => {
  expect(asked).toBeDefined();
  expect([
    submitted(viewOf()),
    submitted(viewOf(), asked),
    submitted(viewOf({ whose: own })),
    submitted(viewOf({ whose: own }), asked),
    submitted(viewOf({ whose: { kind: "none" } })),
    submitted(viewOf({ whose: { kind: "unknown" } })),
    submitted(viewOf({ whose: { kind: "none" }, messageTo: 12 })),
    submitted(viewOf({ whose: { kind: "unread", pullRequest }, state: { kind: "finding" } })),
  ]).toStrictEqual([["post"], ["post"], ["agent"], ["post"], ["agent"], [], [], ["post"]]);
});

// What the strip of keys says Enter does, and ↓.
function hinted(
  view: ReviewView,
  given: Partial<Parameters<typeof submitHints>[2]> = {},
  place: "message" | "verdict" = "message",
): (string | undefined)[] {
  const hints = submitHints(
    place,
    view,
    { asked: unasked, isSendable: true, next: undefined, ...given },
    false,
  );

  return ["Enter", "\u2193"].map((key) => hints.find(({ keys }) => keys === key)?.does);
}

test("the strip of keys says what Enter does there, while it does anything, and what's under it", () => {
  const stopped: PostState = { kind: "stopped", notice: { severity: "warning", said: "No." } };

  expect([
    hinted(viewOf(), { next: "verdict" }),
    hinted(viewOf(), { next: 1 }, "verdict"),
    hinted(viewOf({ state: stopped })),
    hinted(viewOf({ whose: own })),
    hinted(viewOf({ whose: own }), { isSendable: false }),
    hinted(viewOf({ whose: { kind: "unknown" } })),
  ]).toStrictEqual([
    ["Approve", "Verdict"],
    ["Approve", "Comments"],
    [undefined, undefined],
    ["Send to agent", undefined],
    [undefined, undefined],
    [undefined, undefined],
  ]);
  expect(
    submitHints("message", viewOf(), { asked, isSendable: true, next: 1 }, false).map(
      ({ keys, does }) => [keys, does],
    ),
  ).toStrictEqual([
    ["Enter", "Approve"],
    ["Esc", "Cancel"],
  ]);
});
