import { createContext } from "react";

import { isLeftBehind } from "../shared/aside";
import type { AsideMessage } from "../shared/aside";
import type { ReviewChange } from "../shared/review";
import type { ListPlace, MessageKey } from "./list-focus";
import type { PullRead } from "./pull-context";
import { replyKey } from "./replying";
import type { KeptReplies } from "./replying";
import type { ReviewState } from "./workspace-review";

// Which pull request the branch has, so far as it's known, and it as read.
type Pull = Pick<PullRead, "isKnown" | "pullRequest" | "read">;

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
  // What they're listed under.
  heading: string;
  items: LeftItem[];
}

// The same, for any, and how many of them are replies.
export interface LeftBehind {
  groups: readonly LeftGroup[];
  replies: number;
}

export const nothingLeft: LeftBehind = { groups: [], replies: 0 };

// The panel's, and none outside it.
export const LeftBehindContext = createContext(nothingLeft);

// Whether the change writes the review's message anew, rather than emptying it once it's sent.
function writesMessage(change: ReviewChange): boolean {
  return change.kind === "restore" || (change.kind === "message" && change.said === undefined);
}

// The review as the branch's pull request has it, or a branch without one: with no message where the one
// that's kept is for another pull request, which writing one then sets aside. It's the same as it is
// while that isn't known, as the message may be for the one the branch has.
export function reviewHere(review: ReviewState, { isKnown, pullRequest }: Pull): ReviewState {
  const { messageTo, message, aside, onChange } = review;

  if (!isKnown || !isLeftBehind(messageTo, pullRequest?.number)) {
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

// What's written for the pull request with the number is listed under.
function headingOf(number: string, { isKnown, pullRequest }: Pull): string {
  const isElsewhere = isKnown && String(pullRequest?.number) !== number;

  return isElsewhere ? `For #${number}, which this branch doesn't have now` : `For #${number}`;
}

// What the workspace keeps that's written for a pull request, and isn't in the review: the replies to
// threads of any but the one that's read, and the messages set aside, by the pull request they're for.
export function leftBehind(
  { replies, onChange: onReplies }: KeptReplies,
  { aside, onChange }: Pick<ReviewState, "aside" | "onChange">,
  pull: Pull,
): LeftBehind {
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
      items: items.flatMap(({ number: its, ...item }) => (its === number ? [item] : [])),
    })),
    replies: left.length,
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
