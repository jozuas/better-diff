import * as fc from "fast-check";

import { discarded, messageTyped, saved } from "../client/comments";
import type { Reviewing } from "../client/workspace-review";
import type { CommentTarget, ReviewChange } from "../shared/review";
import { commentBody, commentTarget } from "./comments";

// What a view does to the review, as it shows it then.
export type Action =
  | { kind: "add"; target: CommentTarget; body: string; pick: number }
  | { kind: "edit"; at: number; body: string }
  | { kind: "delete"; at: number }
  | { kind: "type"; text: string }
  | { kind: "useLate"; at: number }
  | { kind: "deleteLate"; at: number }
  | { kind: "discard" };

const body = commentBody.map((text) => `[${text}]`);

const pick = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });

export const adding = fc.record(
  { kind: fc.constant("add" as const), target: commentTarget, body, pick },
  { noNullPrototype: true },
);

export const action: fc.Arbitrary<Action> = fc.oneof(
  { weight: 3, arbitrary: adding },
  fc.record({ kind: fc.constant("edit" as const), at: fc.nat(), body }, { noNullPrototype: true }),
  fc.record({ kind: fc.constant("delete" as const), at: fc.nat() }, { noNullPrototype: true }),
  fc.record({ kind: fc.constant("type" as const), text: commentBody }, { noNullPrototype: true }),
  fc.record({ kind: fc.constant("useLate" as const), at: fc.nat() }, { noNullPrototype: true }),
  fc.record({ kind: fc.constant("deleteLate" as const), at: fc.nat() }, { noNullPrototype: true }),
  fc.constant({ kind: "discard" as const }),
);

const { nobody } = { nobody: undefined };

// The changes the action makes of the review as the view shows it.
export function changesOf(review: Reviewing, done: Action): ReviewChange[] {
  const { comments, message, late = [] } = review.value();

  if (done.kind === "add") {
    const made = saved(
      comments,
      { target: done.target, id: undefined },
      done.body,
      () => done.pick,
    );

    return made === undefined ? [] : [made];
  }

  if (done.kind === "type") {
    return [messageTyped(message, done.text, nobody)];
  }

  if (done.kind === "discard") {
    return discarded(comments, message);
  }

  if (done.kind === "useLate" || done.kind === "deleteLate") {
    const beside = late[done.at % Math.max(1, late.length)];

    return beside === undefined ? [] : [{ kind: done.kind, message: beside }];
  }

  const picked = comments[done.at % Math.max(1, comments.length)];

  if (picked === undefined) {
    return [];
  }

  if (done.kind === "delete") {
    return [{ kind: "delete", id: picked.id }];
  }

  const made = saved(comments, { target: picked, id: picked.id, said: picked.body }, done.body);

  return made === undefined ? [] : [made];
}
