import { pullPage } from "../shared/pull-request";
import { isForAnother } from "../shared/review";
import type { ReviewChange, ReviewComment } from "../shared/review";
import type { Editing } from "./comments";
import type { PullRead } from "./pull-context";

type Pull = Pick<PullRead, "pullRequest">;

// The page of the pull request the branch has, so far as it's known, if it has one.
export function pageHere({ pullRequest }: Pull): string | undefined {
  return pullRequest && pullPage(pullRequest);
}

// The number of the pull request with the page, as its address ends with it.
export function numberOf(page: string): string {
  return page.slice(page.lastIndexOf("/") + 1);
}

// What's said of a comment, pending or being written, that's for another pull request than the one with the
// page, where the branch has one: which that is.
export function forAnother(
  comment: Pick<ReviewComment, "pullRequest"> | undefined,
  page: string | undefined,
): string | undefined {
  const its = comment?.pullRequest;

  return its === undefined || page === undefined || !isForAnother({ pullRequest: its }, page)
    ? undefined
    : `For #${numberOf(its)}`;
}

// The comments pending that are in the review of the pull request the branch has: all but those that are for
// another, or while it has none, or that isn't known, all, as they're for an agent then. The same while it
// has them all.
export function commentsHere(
  pending: readonly ReviewComment[],
  pull: Pull,
): readonly ReviewComment[] {
  const page = pageHere(pull);
  const here = pending.filter((comment) => forAnother(comment, page) === undefined);

  return here.length === pending.length ? pending : here;
}

// What's written, for the pull request with the page, unless it was started for one.
export function writtenFor(editing: Editing, page: string | undefined): Editing {
  return page === undefined ? editing : { pullRequest: page, ...editing };
}

// The comments made in a view before it's known which pull request the branch has.
export interface Unclaimed {
  // Hears of the changes that make them.
  made: (changes: readonly ReviewChange[]) => void;
  // What has them be for the pull request with the page, now that it's known which the branch has, if it has
  // one, but for those that are for one by then, once.
  claims: (pending: readonly ReviewComment[], page: string | undefined) => ReviewChange[];
}

export function unclaimed(): Unclaimed {
  const ids = new Set<number>();

  return {
    made: (changes) => {
      for (const change of changes) {
        if (change.kind === "add") {
          ids.add(change.comment.id);
        }
      }
    },
    claims: (pending, page) => {
      const own = pending.filter(({ id, pullRequest }) => ids.has(id) && pullRequest === undefined);

      ids.clear();

      return page === undefined
        ? []
        : own.map(({ id }) => ({ kind: "move", id, pullRequest: page }));
    },
  };
}
