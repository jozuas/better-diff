import { createContext } from "react";

import { asideFor, isLeftBehind } from "../shared/aside";
import type { AsideMessage } from "../shared/aside";
import { pullPage } from "../shared/pull-request";
import { bodyOf } from "../shared/review";
import type { Addressee, ReviewChange } from "../shared/review";
import type { ListPlace, MessageKey } from "./list-focus";
import type { PullRead } from "./pull-context";
import { replyKey } from "./replying";
import type { KeptReplies } from "./replying";
import type { ReviewState } from "./workspace-review";

// Which pull request the branch has, so far as it's known, and it as read.
type Pull = Pick<PullRead, "isKnown" | "pullRequest" | "read" | "before">;

// A reply or a message written for a pull request whose review the panel doesn't show.
export interface LeftItem {
  place: MessageKey | ReturnType<typeof replyKey>;
  kind: "reply" | "message";
  body: string;
  onDelete: () => void;
}

// Those written for one pull request, by its number.
export interface LeftGroup {
  number: string;
  // What they're listed under, and the pull request's page, where that's known.
  heading: string;
  page: string | undefined;
  items: LeftItem[];
}

// The same, for any, and how many of them are replies, and what has the review, while it has no message,
// have the one set aside for its own pull request, if one is.
export interface LeftBehind {
  groups: readonly LeftGroup[];
  replies: number;
  takesBack: ReviewChange | undefined;
}

export const nothingLeft: LeftBehind = { groups: [], replies: 0, takesBack: undefined };

// The panel's, and none outside it.
export const LeftBehindContext = createContext(nothingLeft);

// The panel's: hears whom what the review's message box says is for, while it's being typed in, or nobody.
export const TypingToContext = createContext<(to?: Addressee) => void>(() => {});

// Whether the change writes the review's message anew, rather than emptying it once it's sent.
function writesMessage(change: ReviewChange): boolean {
  return change.kind === "restore" || (change.kind === "message" && change.said === undefined);
}

// The review as the branch's pull request has it, or a branch without one: with no message where the one
// that's kept is for another pull request, which writing one then sets aside. It's the same as it is
// while that isn't known, as the message may be for the one the branch has, and while the message is being
// typed to the one it's for, so that what's typed on isn't for another.
export function reviewHere(
  review: ReviewState,
  { isKnown, pullRequest }: Pull,
  typingTo?: Addressee,
): ReviewState {
  const { messageTo, message, aside, onChange } = review;

  if (!isKnown || !isLeftBehind(messageTo, pullRequest?.number) || messageTo === typingTo) {
    return review;
  }

  return {
    ...review,
    message: "",
    messageTo: undefined,
    aside: [...aside, { to: messageTo, text: message }],
    onChange: (...changes) => {
      onChange(
        ...(changes.some(writesMessage) ? [{ kind: "setAside", to: messageTo } as const] : []),
        ...changes,
      );
    },
  };
}

// The number of the pull request with the page, as its address ends with it.
function numberOf(page: string): string {
  return page.slice(page.lastIndexOf("/") + 1);
}

// The first of the pull requests that has the number.
function numbered<One extends { number: number }>(
  number: string,
  pulls: readonly One[] = [],
): One | undefined {
  return pulls.find((each) => String(each.number) === number);
}

// What's become of the pull request with the number, which the branch doesn't have, so far as it's known.
function becameOf(number: string, { read, before }: Pull): string {
  if (numbered(number, read?.alsoOpen) !== undefined) {
    return "is open from this branch too";
  }

  const state = numbered(number, before)?.state;

  return state === undefined ? "this branch doesn't have now" : `is ${state}`;
}

// What's written for the pull request with the number is listed under.
function headingOf(number: string, pull: Pull): string {
  const isElsewhere = pull.isKnown && String(pull.pullRequest?.number) !== number;

  return isElsewhere ? `For #${number}, which ${becameOf(number, pull)}` : `For #${number}`;
}

// The page of the pull request with the number, by those that the workspace's branches have or have had.
function pageOf(number: string, { pullRequest, before }: Pull): string | undefined {
  const its = numbered(number, pullRequest === undefined ? before : [pullRequest, ...before]);

  return its === undefined ? undefined : pullPage(its);
}

// What has the review have the message set aside for the pull request the branch has again.
function takingBack(
  { message, aside }: Pick<ReviewState, "message" | "aside">,
  { isKnown, pullRequest }: Pull,
): ReviewChange | undefined {
  const own = isKnown ? asideFor(aside, pullRequest?.number) : undefined;

  return own === undefined || bodyOf(message) !== undefined
    ? undefined
    : { kind: "takeBack", to: own.to };
}

// What the workspace keeps that's written for a pull request, and isn't in the review: the replies to
// threads of any but the one that's read, and the messages set aside, by the pull request they're for.
export function leftBehind(
  { replies, onChange: onReplies }: KeptReplies,
  review: Pick<ReviewState, "message" | "aside" | "onChange">,
  pull: Pull,
): LeftBehind {
  const { aside, onChange } = review;
  const left = replies.filter(({ pullRequest }) => pullRequest !== pull.read?.url);

  const items = [
    ...left.map(({ id, pullRequest, body }) => ({
      number: numberOf(pullRequest),
      place: replyKey(id),
      kind: "reply" as const,
      body,
      onDelete: () => {
        onReplies({ kind: "delete", id });
      },
    })),
    ...aside.map((message: AsideMessage) => ({
      number: String(message.to),
      place: `message:${message.to}:${message.text}` as const,
      kind: "message" as const,
      body: message.text,
      onDelete: () => {
        onChange({ kind: "forget", message });
      },
    })),
  ];

  return {
    groups: [...new Set(items.map(({ number }) => number))].map((number) => ({
      number,
      heading: headingOf(number, pull),
      page:
        left.find(({ pullRequest }) => numberOf(pullRequest) === number)?.pullRequest ??
        pageOf(number, pull),
      items: items.flatMap(({ number: its, ...item }) => (its === number ? [item] : [])),
    })),
    replies: left.length,
    takesBack: takingBack(review, pull),
  };
}

// The places keys move focus through in what's left behind, in the order it's listed in.
export function leftPlaces(groups: readonly LeftGroup[]): ListPlace[] {
  return groups.flatMap(({ items }) => items.map(({ place }) => place));
}

// What each is called.
export const kindSaid: Record<LeftItem["kind"], string> = { reply: "Reply", message: "Message" };

// What a screen reader calls one, for the pull request with the number.
export function leftSaid({ kind }: Pick<LeftItem, "kind">, number: string): string {
  return `${kindSaid[kind]} for #${number}`;
}
