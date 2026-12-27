import {
  commentDeleted,
  commentSetAside,
  discarded,
  messageTyped,
  saved,
} from "../client/comments";
import { changesAfter } from "../client/feedback";
import { leftBehind, reviewHere } from "../client/left-behind";
import type { LeftItem } from "../client/left-behind";
import type { Reviewing, ReviewState } from "../client/workspace-review";
import type { Reply } from "../shared/replies";
import type { Review } from "../shared/review";
import { finishedOf } from "../shared/unfinished";
import { pullRequest } from "./posting";

// What a user does to a review as it shows, with the pull request its branch has then, if it has one: `at`
// picks which of those there are, if it's of one.
export interface Doing {
  kind:
    | "type"
    | "empty"
    | "useLate"
    | "deleteLate"
    | "forget"
    | "add"
    | "edit"
    | "setAside"
    | "delete"
    | "discard"
    | "send";
  at: number;
  pull: number | null;
  text: string;
}

// The texts that did away with, and the one it made.
export interface Done {
  gone: string[];
  made: string[];
}

const { nothing } = { nothing: undefined };

// The review as the page shows it on a branch with the pull request.
function shownBy(review: Reviewing, pull: number | null) {
  const { messageTo, seen = [], aside = [], late = [], ...now } = review.value();

  const state: ReviewState = {
    ...now,
    messageTo,
    reviewed: nothing,
    seen,
    aside,
    late,
    onChange: (...changes) => {
      void review.change(...changes);
    },
  };

  const has = {
    isKnown: true,
    pullRequest: pull === null ? nothing : { ...pullRequest, number: pull },
    read: nothing,
    before: [],
  };

  const here = reviewHere(state, has);
  const { late: beside, groups } = leftBehind({ replies: [], onChange: () => {} }, here, has);

  return { ...here, beside, elsewhere: groups.flatMap(({ items }) => items) };
}

function deleting(items: readonly LeftItem[], at: number): Done {
  const item = items[at % Math.max(1, items.length)];

  item?.onDelete();

  return { gone: item === undefined ? [] : [item.body], made: [] };
}

// Has the user do it, with a text of its own by its number, and gives what comes of it.
export function reviewed(
  review: Reviewing,
  { kind, at, pull, text: words }: Doing,
  number: number,
): Done {
  const { comments, message, messageTo, onChange, beside, elsewhere } = shownBy(review, pull);
  const to = messageTo ?? pull ?? "agent";
  const text = `${number}${words}.`;

  if (kind === "type") {
    onChange(messageTyped(message, text, to));

    return { gone: [message], made: [text] };
  }

  if (kind === "empty") {
    onChange(messageTyped(message, "", to));

    return { gone: [message], made: [] };
  }

  if (kind === "useLate") {
    beside[at % Math.max(1, beside.length)]?.onUse();

    return { gone: [], made: [] };
  }

  if (kind === "deleteLate") {
    return deleting(beside, at);
  }

  if (kind === "forget") {
    return deleting(elsewhere, at);
  }

  if (kind === "add") {
    const target = { path: "a.txt", side: "new", line: 3 } as const;
    const made = saved(comments, { target, id: nothing }, text);

    onChange(...(made === undefined ? [] : [made]));

    return { gone: [], made: [text] };
  }

  const picked = comments[at % Math.max(1, comments.length)];

  if (kind === "discard") {
    onChange(...discarded(comments, message));

    return { gone: [message, ...comments.map(({ body }) => body)], made: [] };
  }

  if (kind === "send") {
    const sent = finishedOf(comments);

    onChange(...changesAfter({ sent, reviewed: nothing }, message));

    return { gone: sent.length === 0 ? [] : [message, ...sent.map(({ body }) => body)], made: [] };
  }

  if (picked === undefined) {
    return { gone: [], made: [] };
  }

  if (kind === "delete") {
    onChange(commentDeleted(picked));

    return { gone: [picked.body], made: [] };
  }

  const editing = { target: picked, id: picked.id, said: picked.body };
  const set = commentSetAside(comments, editing, text);
  const change = saved(comments, editing, text);

  onChange(...(kind === "setAside" || change === undefined ? set : [change]));

  return { gone: [picked.body], made: [text] };
}

// All that the review and the replies say, and the versions marked as reviewed, in the order of the words.
export function textsIn(
  { comments, message, marks, aside = [], late = [] }: Review,
  replies: readonly Reply[],
): string[] {
  return [
    ...[...comments, ...replies].map(({ body }) => body),
    ...[...aside, ...late].map(({ text }) => text),
    ...marks.map(({ version }) => version),
    message,
  ]
    .filter((text) => text !== "")
    .toSorted();
}
