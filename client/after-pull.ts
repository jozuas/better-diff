import type { CommentPlace } from "../shared/posting";
import type { PullApart } from "../shared/pull-apart";
import type { ThreadPlace, ThreadsRead } from "../shared/pull-threads";

// The pull request's, once it's read.
type State = ThreadsRead["state"] | undefined;

// How far the pull request's branch on GitHub and HEAD are apart, as long as that says what to pull or
// push: not once a merged one's branch has gone on here, nor by force to a closed one, as GitHub doesn't
// open that again then.
export function apartAfter(
  read: Pick<ThreadsRead, "state"> | undefined,
  apart: PullApart | null | undefined,
): PullApart | null | undefined {
  const state = read?.state;

  const hasGoneOn =
    (state === "merged" && (apart?.ahead ?? 0) > 0) ||
    (state === "closed" && apart?.rewritten === "here");

  return hasGoneOn ? undefined : apart;
}

// Where a thread is here, but for what isn't pushed, once the pull request's merged, as pushing that
// wouldn't have it there.
export function threadAfter(state: State, place: ThreadPlace): ThreadPlace {
  if (state !== "merged") {
    return place;
  }

  if (place.file === "unpushed") {
    const { file: _, ...others } = place;

    return others;
  }

  // Stryker disable next-line ConditionalExpression: only one on lines has a change.
  return place.kind === "lines" && place.change?.by === "unpushed"
    ? { ...place, change: { ...place.change, by: null } }
    : place;
}

const mergedWithout: CommentPlace = { kind: "not", why: "merged" };

// Where a comment goes on the pull request, or why it can't: once that's merged, on none of the lines
// it doesn't have, which committing or pushing them wouldn't change.
export function commentAfter(state: State, place: CommentPlace): CommentPlace {
  if (state !== "merged") {
    return place;
  }

  // Stryker disable next-line ConditionalExpression: only one that can't be posted has a reason.
  if (place.kind !== "not") {
    return place;
  }

  return place.why === "uncommitted" || place.why === "unpushed" ? mergedWithout : place;
}
