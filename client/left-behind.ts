import { createContext } from "react";

import { asideFor, eachOnce, isLeftBehind } from "../shared/aside";
import type { AsideMessage, LateMessage } from "../shared/aside";
import { pullPage } from "../shared/pull-request";
import { bodyOf } from "../shared/review";
import type { Addressee, ReviewChange, ReviewComment } from "../shared/review";
import { numberOf } from "./comment-pulls";
import { commentDeleted } from "./comments";
import type { ListPlace, MessageKey } from "./list-focus";
import type { PullRead } from "./pull-context";
import { replyDeleted, replyKey } from "./replying";
import type { KeptReplies } from "./replying";
import type { ReviewState } from "./workspace-review";

// Which pull request the branch has, so far as it's known, and it as read.
type Pull = Pick<PullRead, "isKnown" | "pullRequest" | "read" | "before">;

interface Left {
  body: string;
  onDelete: () => void;
}

// A comment written on a pull request that the branch doesn't have now, and what makes it one on the one it
// has, with the number.
export interface LeftComment extends Left {
  kind: "comment";
  place: number;
  comment: ReviewComment;
  to: number;
  onMove: () => void;
}

// A reply or a message written for a pull request whose review the panel doesn't show.
interface LeftOther extends Left {
  kind: "reply" | "message";
  place: MessageKey | ReturnType<typeof replyKey>;
}

export type LeftItem = LeftComment | LeftOther;

// Those written for one pull request, by its number.
export interface LeftGroup {
  number: string;
  // What they're listed under, and the pull request's page, where that's known.
  heading: string;
  page: string | undefined;
  items: LeftItem[];
}

// A message for whom the review's is for, or may be, that came late, as another had been written on another
// client by then.
export interface LateItem extends LeftOther {
  // Has it be the review's, and that be listed in its place.
  onUse: () => void;
}

// The same, for any, and how many of them are comments or replies, and the messages that came late, and what
// has the review, while it has no message, have the one set aside for its own pull request, if one is.
export interface LeftBehind {
  groups: readonly LeftGroup[];
  pending: number;
  late: readonly LateItem[];
  takesBack: ReviewChange | undefined;
}

export const nothingLeft: LeftBehind = { groups: [], pending: 0, late: [], takesBack: undefined };

// The panel's, and none outside it.
export const LeftBehindContext = createContext(nothingLeft);

// The panel's: hears whom what the review's message box says is for, while it's being typed in, or nobody.
export const TypingToContext = createContext<(to?: Addressee) => void>(() => {});

// The review as the branch's pull request has it, and all the comments pending, those for another, which
// aren't in it, among them.
export interface ReviewHere extends ReviewState {
  pending: readonly ReviewComment[];
}

// Whether the change writes the review's message anew, rather than emptying it.
function writesMessage(change: ReviewChange): boolean {
  return (
    change.kind === "restore" ||
    change.kind === "useLate" ||
    (change.kind === "message" && change.text !== "")
  );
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

// Whether a message is for a pull request that the branch doesn't have, so far as that's known.
function isLeft({ isKnown, pullRequest }: Pull) {
  return (message: LateMessage): message is AsideMessage =>
    isKnown && isLeftBehind(message.to, pullRequest?.number);
}

// The comments pending that aren't in the review, each with the number of the pull request it's for.
function commentsLeft(
  { pending, comments, onChange }: Pick<ReviewHere, "pending" | "comments" | "onChange">,
  pull: Pull,
): (LeftComment & { number: string })[] {
  const { pullRequest: own } = pull;

  return pending.flatMap((comment) => {
    const { id, pullRequest: page } = comment;

    return own === undefined || page === undefined || comments.includes(comment)
      ? []
      : [
          {
            number: numberOf(page),
            kind: "comment",
            place: id,
            body: comment.body,
            comment,
            to: own.number,
            onMove: () => {
              onChange({ kind: "move", id, pullRequest: pullPage(own) });
            },
            onDelete: () => {
              onChange(commentDeleted(comment));
            },
          },
        ];
  });
}

// What the workspace keeps that isn't in the review: the comments written on another pull request than the
// branch has, the replies to threads of any but the one that's read, and the messages set aside, by the pull
// request they're for, and those that came late.
export function leftBehind(
  { replies, onChange: onReplies }: KeptReplies,
  review: Pick<ReviewHere, "comments" | "pending" | "message" | "aside" | "late" | "onChange">,
  pull: Pull,
): LeftBehind {
  const { aside, late, onChange } = review;
  const comments = commentsLeft(review, pull);
  const left = replies.filter(({ pullRequest }) => pullRequest !== pull.read?.url);

  const pages = [...comments.map(({ comment }) => comment), ...left].flatMap(
    ({ pullRequest }) => pullRequest ?? [],
  );

  const isElsewhere = isLeft(pull);

  const items = [
    ...comments,
    ...left.map((reply) => ({
      number: numberOf(reply.pullRequest),
      place: replyKey(reply.id),
      kind: "reply" as const,
      body: reply.body,
      onDelete: () => {
        onReplies(replyDeleted(reply));
      },
    })),
    ...eachOnce([...aside, ...late.filter(isElsewhere)]).map((message) => ({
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
      page: pages.find((each) => numberOf(each) === number) ?? pageOf(number, pull),
      items: items.flatMap(({ number: its, ...item }) => (its === number ? [item] : [])),
    })),
    pending: comments.length + left.length,
    takesBack: takingBack(review, pull),
    late: late
      .filter((message) => !isElsewhere(message))
      .map((message) => ({
        place: `late:${message.to ?? ""}:${message.text}`,
        kind: "message",
        body: message.text,
        onUse: () => {
          onChange({ kind: "useLate", message });
        },
        onDelete: () => {
          onChange({ kind: "deleteLate", message });
        },
      })),
  };
}

// What those that came late are listed under, and what a screen reader calls one.
export const lateHeading = "Also written in another window";
export const lateName = "Message written in another window";

// The places keys move focus through in what's left behind, in the order it's listed in.
export function leftPlaces(lists: readonly (readonly LeftItem[])[]): ListPlace[] {
  return lists.flatMap((items) => items.map(({ place }) => place));
}

// What each is called.
export const kindSaid: Record<LeftItem["kind"], string> = {
  comment: "Comment",
  reply: "Reply",
  message: "Message",
};

// What a screen reader calls one, for the pull request with the number.
export function leftSaid({ kind }: Pick<LeftItem, "kind">, number: string): string {
  return `${kindSaid[kind]} for #${number}`;
}
