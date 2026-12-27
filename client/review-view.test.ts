import { expect, test } from "vitest";

import { placedComments, postable, pullRequest } from "../test/posting";
import { pullThread, threadsRead } from "../test/pull-threads";
import { reviewPrompt } from "./comments";
import type { Whose } from "./destinations";
import type { PostQuestion } from "./post-question";
import type { PostState } from "./post-state";
import { orderOf, reviewView, submitHints, submitReview, writtenIn } from "./review-view";
import type { ReviewView, Trying } from "./review-view";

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
    comments: 1,
    written: "",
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
  expect(viewOf({ whose: own, comments: 0 })).toMatchObject({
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

test("the review says why each verdict can't be chosen", () => {
  const { refusals } = viewOf({ state: { kind: "ready", review: postable() } });

  expect([refusals("COMMENT"), refusals("APPROVE")]).toStrictEqual(["nothing", undefined]);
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

test("the review says what came of the last try for as long as that's so", () => {
  const last = { severity: "warning", said: "2 comments are still pending.", left: 2 } as const;
  const trying = { ...idle, last };

  expect(viewOf({ trying, comments: 2 }).notices).toStrictEqual([last]);
  expect(viewOf({ trying, comments: 1 }).notices).toStrictEqual([]);

  const ofPending = {
    severity: "warning",
    said: "You have one pending.",
    isOfPending: true,
  } as const;

  const known = { ...other, read: threadsRead({ pending: "https://github.com/x" }) };

  expect(viewOf({ trying: { ...idle, last: ofPending } }).notices).toStrictEqual([ofPending]);
  expect(viewOf({ whose: known, trying: { ...idle, last: ofPending } }).notices).toStrictEqual([]);
});

test("the review says that a thread wasn't resolved until it is", () => {
  const last = {
    severity: "warning",
    said: "1 thread wasn't resolved.",
    unresolved: ["t1"],
  } as const;

  const trying = { ...idle, last };
  const resolved = { ...other, read: threadsRead({ threads: [pullThread({ isResolved: true })] }) };

  expect(viewOf({ trying }).notices).toStrictEqual([last]);
  expect(viewOf({ whose: { kind: "unread", pullRequest }, trying }).notices).toStrictEqual([last]);
  expect(viewOf({ whose: resolved, trying }).notices).toStrictEqual([]);
});

test("what's being written in the review is told apart by what it's of", () => {
  const target = { path: "a.txt", side: "new", line: 1 } as const;
  const editing = { target, id: 1, where: "list" } as const;
  const replying = { thread: "t1", id: 1, said: "", where: "list", keyed: false } as const;
  const { value: nothing } = { value: undefined };

  const each = [
    writtenIn(nothing, nothing),
    writtenIn({ editing }, { replying: nothing }),
    writtenIn({ editing: { ...editing, id: 2 } }, nothing),
    writtenIn({ editing: nothing }, { replying }),
    writtenIn(nothing, { replying: { ...replying, id: 2 } }),
  ];

  expect(new Set(each).size).toBe(each.length);
  expect(writtenIn({ editing: nothing }, { replying: nothing })).toBe(each[0]);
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
    submitted(viewOf({ whose: { kind: "unread", pullRequest }, state: { kind: "finding" } })),
  ]).toStrictEqual([["post"], ["post"], ["agent"], ["post"], ["agent"], [], ["post"]]);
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
