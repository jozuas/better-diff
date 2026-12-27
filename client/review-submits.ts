import type { Destinations } from "./destinations";
import type { Hint, InReview } from "./key-hints";
import type { CommandIn } from "./keymap";
import type { ListPlace } from "./list-focus";
import type { PostQuestion } from "./post-question";
import { confirmLabel } from "./posting-said";
import { hintsInReview } from "./review-hints";
import type { ReviewView } from "./review-view";

// What the button says that asks which agent the review goes to.
export const sendLabel = "Send to agent\u2026";

// What the review can do now: what it asks before it's posted, while it does, and whether it can be sent
// to an agent.
interface Now {
  asked: PostQuestion | undefined;
  isSendable: boolean;
}

type Submitting = Pick<ReviewView, "primary" | "secondary" | "asks" | "postSays">;

// What the button of one of the review's destinations says, while it can be pressed.
function buttonSaid(
  { asks, postSays }: Submitting,
  destination: Destinations["primary"],
  isSendable: boolean,
): string | undefined {
  if (destination === "agent") {
    return isSendable ? sendLabel : undefined;
  }

  return destination === undefined || asks === "never" ? undefined : postSays;
}

// What the review's first button says, and its second, each while it can be pressed.
export interface Submits {
  first: string | undefined;
  second: string | undefined;
}

function submitsOf(view: Submitting, isSendable: boolean): Submits {
  return {
    first: buttonSaid(view, view.primary, isSendable),
    second: buttonSaid(view, view.secondary, isSendable),
  };
}

// Does as the review's first button does, or its second, or, while it asks before it's posted, in place
// of both, answers that, where that's the button that asked it, or its first.
export function submitReview(
  command: CommandIn<"review">,
  { primary, secondary }: Destinations,
  asked: PostQuestion | undefined,
  { onPost, onAgent }: { onPost: () => void; onAgent: () => void },
): void {
  const destination = command === "submit" ? primary : secondary;
  const posts = destination === "post" || (asked !== undefined && command === "submit");

  if (posts) {
    onPost();
  } else if (destination === "agent" && asked === undefined) {
    onAgent();
  }
}

// The places keys move focus through in the review after its message: its verdict, if it takes one, what
// it lists, and its buttons, while any can be pressed.
export function orderOf(
  takesVerdict: boolean,
  listed: readonly ListPlace[],
  hasButtons: boolean,
): ListPlace[] {
  return [
    ...(takesVerdict ? (["verdict"] as const) : []),
    ...listed,
    ...(hasButtons ? (["footer"] as const) : []),
  ];
}

// Whether any of the review's buttons can be pressed, by whether the one that discards it can.
export function canPress(
  view: Submitting,
  { asked, isSendable }: Now,
  discardable: boolean,
): boolean {
  const { first, second } = submitsOf(view, isSendable);

  return [asked, first, second].some((each) => each !== undefined) || discardable;
}

// The keys that work from anywhere in the review: those that press its buttons, and close it, or while the
// question's asked, those that answer it and take it back.
export function inReview(view: Submitting, { asked, isSendable }: Now, mac: boolean): InReview {
  return asked === undefined
    ? { submits: hintsInReview.submits(submitsOf(view, isSendable), mac), leaves: "Close" }
    : {
        submits: hintsInReview.submits(
          { first: confirmLabel(asked.verdict), second: undefined },
          mac,
        ),
        leaves: "Cancel",
      };
}

// What the strip of keys names of what's under a place, which has the place after it, if any.
function underSaid(next: ListPlace | undefined): string | undefined {
  if (next === undefined || next === "footer") {
    return next && "Buttons";
  }

  return next === "verdict" ? "Verdict" : "Comments";
}

// What the review has around what the user writes in it, or chooses: whether keys move to anything over
// its message, and the place after it, if any.
interface Around extends Now {
  hasNotices?: boolean;
  next: ListPlace | undefined;
}

// The keys that work in the review's message, or on its verdict: while the question's asked, those that
// answer it.
export function writingHints(
  place: "message" | "verdict",
  view: Submitting,
  { asked, isSendable, hasNotices, next }: Around,
  mac: boolean,
): Hint[] {
  if (asked !== undefined) {
    return hintsInReview.question(confirmLabel(asked.verdict), mac);
  }

  const submits = submitsOf(view, isSendable);
  const under = underSaid(next);

  return place === "message"
    ? hintsInReview.message(
        submits,
        { over: hasNotices === true ? "Notice" : undefined, under },
        mac,
      )
    : hintsInReview.verdict(submits, under, mac);
}
