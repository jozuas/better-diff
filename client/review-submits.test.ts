import { expect, test } from "vitest";

import { postable } from "../test/posting";
import type { Hint } from "./key-hints";
import type { CommandIn } from "./keymap";
import type { ListPlace } from "./list-focus";
import type { PostQuestion } from "./post-question";
import { canPress, inReview, orderOf, submitReview, writingHints } from "./review-submits";
import type { ReviewView } from "./review-view";

type Submitting = Pick<ReviewView, "primary" | "secondary" | "asks" | "postSays">;

const question: PostQuestion = {
  key: "",
  verdict: "REQUEST_CHANGES",
  alone: undefined,
  review: postable(),
  said: "",
  warnings: [],
};

const { asked: unasked } = { asked: undefined };

// A review that's posted first, and can be sent to an agent too.
const toPull: Submitting = {
  primary: "post",
  secondary: "agent",
  asks: question,
  postSays: "Request changes\u2026",
};

const toAgent: Submitting = { ...toPull, primary: "agent", secondary: "post" };
const toAgentAlone: Submitting = { ...toAgent, secondary: undefined };
const nowhere: Submitting = { ...toPull, primary: undefined, secondary: undefined };

function pressed(
  command: CommandIn<"review">,
  view: Submitting,
  asked: PostQuestion | undefined,
): string[] {
  const done: string[] = [];

  submitReview(command, view, asked, {
    onPost: () => {
      done.push("post");
    },
    onAgent: () => {
      done.push("agent");
    },
  });

  return done;
}

test("one key does as the review's first button does, and another as its second, and neither anything while there's no such button", () => {
  expect(
    [toPull, toAgent, toAgentAlone, nowhere].map((view) => [
      pressed("submit", view, unasked),
      pressed("submitOther", view, unasked),
    ]),
  ).toStrictEqual([
    [["post"], ["agent"]],
    [["agent"], ["post"]],
    [["agent"], []],
    [[], []],
  ]);
});

test("while the review asks before it's posted, the first key answers that, and the second only where it's what asked, and sends it to no agent", () => {
  expect(
    [toPull, toAgent, toAgentAlone].map((view) => [
      pressed("submit", view, question),
      pressed("submitOther", view, question),
    ]),
  ).toStrictEqual([
    [["post"], []],
    [["post"], ["post"]],
    [["post"], []],
  ]);
});

test("keys move through the verdict, where the review takes one, before what it lists, and its buttons last, where any can be pressed", () => {
  expect([orderOf(true, [1], true), orderOf(false, [1], false)]).toStrictEqual([
    ["verdict", 1, "footer"],
    [1],
  ]);
});

const never: Submitting = { ...toPull, asks: "never" };

test("a button of the review's can be pressed while it can be posted, sent, or discarded, or asks before it's posted", () => {
  const sendable = { asked: unasked, isSendable: true };
  const unsendable = { asked: unasked, isSendable: false };

  expect([
    canPress(toPull, unsendable, false),
    canPress(never, sendable, false),
    canPress(never, unsendable, true),
    canPress(never, { asked: question, isSendable: false }, false),
  ]).toStrictEqual([true, true, true, true]);
  expect([
    canPress(never, unsendable, false),
    canPress({ ...never, primary: "agent", secondary: "post" }, unsendable, false),
    canPress({ ...nowhere, asks: question }, sendable, false),
  ]).toStrictEqual([false, false, false]);
});

function said(hints: readonly Hint[]): string[] {
  return hints.map(({ keys, does }) => `${keys}: ${does}`);
}

// The keys said anywhere in the review, and what Escape does.
function saidAnywhere(view: Submitting, change: Partial<Parameters<typeof inReview>[1]>): string[] {
  const { submits, leaves } = inReview(
    view,
    { asked: unasked, isSendable: true, ...change },
    false,
  );

  return [...said(submits), leaves];
}

test("the keys that work anywhere in the review press its buttons, said by what those say, while they can be pressed, and close it, and while the question's asked, answer it and take it back", () => {
  expect(saidAnywhere(toPull, {})).toStrictEqual([
    "Ctrl+Enter: Request changes\u2026",
    "Ctrl+Shift+Enter: Send to agent\u2026",
    "Close",
  ]);
  expect(saidAnywhere(toAgent, { isSendable: false })).toStrictEqual([
    "Ctrl+Shift+Enter: Request changes\u2026",
    "Close",
  ]);
  expect(saidAnywhere(toPull, { asked: question })).toStrictEqual([
    "Ctrl+Enter: Request changes",
    "Cancel",
  ]);
});

// The keys said in the review's message, or on its verdict, by what's under it.
function saidIn(place: "message" | "verdict", next?: ListPlace, asked?: PostQuestion): string[] {
  return said(writingHints(place, toPull, { asked, isSendable: false, next }, false));
}

test("where the user writes or chooses the verdict, the keys say what's under it, if anything, and while the question's asked, what answers it and takes it back", () => {
  expect(
    [saidIn("message", "verdict"), saidIn("message", 1), saidIn("verdict", "footer")].map((each) =>
      each.find((hint) => hint.startsWith("\u2193")),
    ),
  ).toStrictEqual(["\u2193: Verdict", "\u2193: Comments", "\u2193: Buttons"]);
  expect(saidIn("message")).toStrictEqual([
    "Enter: Request changes\u2026",
    "Shift+Enter: New line",
    "Esc: Close",
  ]);
  expect(saidIn("verdict", 1, question)).toStrictEqual(["Enter: Request changes", "Esc: Cancel"]);
  expect(
    [true, false].map((hasNotices) =>
      said(
        writingHints(
          "message",
          toPull,
          { asked: unasked, isSendable: false, hasNotices, next: 1 },
          false,
        ),
      ).filter((hint) => hint.startsWith("\u2191")),
    ),
  ).toStrictEqual([["\u2191: Notice"], []]);
});
