import { expect, test } from "vitest";

import type { Verdict } from "../shared/posting";
import { placedComments, postable, pullRequest } from "../test/posting";
import { replyOf } from "../test/replies";
import type { PostableReview } from "./posting";
import {
  confirmLabel,
  elsewhereSaid,
  messageText,
  misaddressed,
  postingSaid,
  postLabel,
  postQuestion,
  progressSaid,
  refusalSaid,
  verdictLabel,
} from "./posting-said";

const verdicts: readonly Verdict[] = ["COMMENT", "APPROVE", "REQUEST_CHANGES"];

test("each verdict is called as GitHub calls it", () => {
  expect(verdicts.map(verdictLabel)).toStrictEqual(["Comment", "Approve", "Request changes"]);
});

test("the button that asks to post the review says the verdict, or where it goes, and what confirms it says what it does", () => {
  const { verdict: none } = { verdict: undefined };

  expect(verdicts.map((verdict) => postLabel(pullRequest, verdict))).toStrictEqual([
    "Post comment\u2026",
    "Approve\u2026",
    "Request changes\u2026",
  ]);
  expect(postLabel(pullRequest, none)).toBe("Post to #12\u2026");
  expect(verdicts.map(confirmLabel)).toStrictEqual(["Post", "Approve", "Request changes"]);
});

function questions(review: PostableReview): string[] {
  return verdicts.map((verdict) => postQuestion(verdict, review, pullRequest, "ada"));
}

test("what's asked before a review's posted says how many of what are posted, where, and who as", () => {
  expect(questions(postable({ comments: placedComments(3) }))).toStrictEqual([
    "Post 3 comments to octo/sample #12, as ada?",
    "Approve octo/sample #12 with 3 comments, as ada?",
    "Request changes to octo/sample #12 with 3 comments, as ada?",
  ]);
  expect(questions(postable({ comments: placedComments(1), replies: [replyOf()] }))).toStrictEqual([
    "Post 1 comment and 1 reply to octo/sample #12, as ada?",
    "Approve octo/sample #12 with 1 comment and 1 reply, as ada?",
    "Request changes to octo/sample #12 with 1 comment and 1 reply, as ada?",
  ]);
  expect(
    questions(
      postable({
        comments: placedComments(2),
        replies: [replyOf(), replyOf({ id: 2 })],
        message: "Hello",
      }),
    )[1],
  ).toBe("Approve octo/sample #12 with 2 comments, 2 replies and the message, as ada?");
  expect(questions(postable({ message: "Hello" }))[0]).toBe(
    "Post the message to octo/sample #12, as ada?",
  );
});

test("what's asked says how many threads it resolves, but for those someone has written in since", () => {
  const resolving = [
    { thread: "t1", by: undefined },
    { thread: "t2", by: "grace" },
    { thread: "t3", by: undefined },
  ];

  expect(questions(postable({ replies: [replyOf()], resolving }))).toStrictEqual([
    "Post 1 reply to octo/sample #12, and resolve 2 threads, as ada?",
    "Approve octo/sample #12 with 1 reply, and resolve 2 threads, as ada?",
    "Request changes to octo/sample #12 with 1 reply, and resolve 2 threads, as ada?",
  ]);
});

test("an approval alone asks for only that, though it leaves comments, or has a message of whitespace", () => {
  expect(questions(postable({ left: [1], message: " " }))[1]).toBe(
    "Approve octo/sample #12, as ada?",
  );
});

test("the review says why it can't be posted with a verdict: that it's locked, that none of its comments can be, or what it needs", () => {
  const { unsaved: none } = { unsaved: undefined };

  const unsaved = {
    writing: { target: { path: "a.txt", side: "new", line: 1 }, id: undefined, where: "line" },
    text: "Hm",
  } as const;

  expect([
    refusalSaid("locked", 2, unsaved),
    refusalSaid("nothing", 0, none),
    refusalSaid("nothing", 0, unsaved),
    refusalSaid("nothing", 1, unsaved),
    refusalSaid("nothing", 4, none),
  ]).toStrictEqual([
    "The conversation is locked",
    "Needs a comment or a message",
    "Add the comment you're writing, or a message",
    "The comment can't be posted: it says why",
    "None of the 4 comments can be posted: each says why",
  ]);
});

test("the box for the message says whom it's for, and to an agent, what that's asked where it's left empty", () => {
  const { to: unknown } = { to: undefined };
  const toAgent = { to: "To an agent", label: "Message for the agent", hint: "Please." };

  expect([
    messageText(unknown, "Please."),
    messageText("agent", "Please."),
    messageText(12, "Please."),
  ]).toStrictEqual([
    toAgent,
    toAgent,
    {
      to: "To #12",
      label: "Message for pull request #12",
      hint: "Message for pull request #12",
    },
  ]);
});

test("where the review goes to another than its message was written to, that's said by whom that was", () => {
  const { messageTo: nobody } = { messageTo: undefined };

  expect([
    misaddressed(nobody, "agent"),
    misaddressed("agent", "agent"),
    misaddressed(12, 12),
    misaddressed(12, "agent"),
    misaddressed("agent", 12),
    misaddressed(12, 13),
  ]).toStrictEqual([
    [],
    [],
    [],
    ["With your message to #12"],
    ["With your message to an agent"],
    ["With your message to #12"],
  ]);
  expect(elsewhereSaid(12)).toBe("Your message is for #12, which this branch doesn't have now");
  expect([elsewhereSaid(nobody), elsewhereSaid("agent")]).toStrictEqual([undefined, undefined]);
});

test("the bar says that the review's being posted, or that it's being found out whether it was, and else nothing", () => {
  const { pullRequest: none } = { pullRequest: undefined };

  expect(postingSaid(pullRequest)).toBe("Posting to #12\u2026");
  expect([
    progressSaid(pullRequest, { isPosting: true, settled: "checking" }),
    progressSaid(pullRequest, { isPosting: false, settled: "checking" }),
    progressSaid(pullRequest, { isPosting: false, settled: "settled" }),
    progressSaid(none, { isPosting: true, settled: "checking" }),
  ]).toStrictEqual([
    "Posting to #12\u2026",
    "Checking whether your review got to #12\u2026",
    undefined,
    undefined,
  ]);
});
