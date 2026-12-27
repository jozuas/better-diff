import type { Paths, Versions } from "./pull-world";

// The paths of a file as the pull request has it, in the review's merge base and in HEAD.
type Moved = [pull: string, base: string, head: string];

function pathsOf([pull, base, head]: Moved): Paths {
  return {
    pullBase: pull,
    common: pull,
    made: pull,
    pull,
    reviewBase: base,
    head,
    index: head,
    worktree: head,
  };
}

// Lines no other has, by their numbers.
function linesOf(numbers: readonly number[]): string[] {
  return numbers.map((number) => `line ${10 + number}`);
}

// The lines of the versions of a file the pull request adds two lines to, so that its diff shows them
// all, with those the review's merge base and HEAD have.
function versionsOf(base: readonly number[], head: readonly number[]): Versions {
  const before = linesOf([1, 2, 3, 5, 6, 7, 9, 10]);
  const here = linesOf(head);

  return {
    pullBase: before,
    common: before,
    made: before,
    pull: linesOf([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
    reviewBase: linesOf(base),
    head: here,
    index: here,
    worktree: here,
  };
}

const alike = [1, 2, 3, 5, 6, 7, 9, 10];

// A file that has moved between the pull request, the review's merge base and HEAD, and been rewritten so
// much between two of those that git takes it for another there, though not between the others.
export const rewrittenMoves: [Versions, Paths][] = [
  // HEAD's is the merge base's, moved from the pull request's, which HEAD's isn't taken for.
  [versionsOf(alike, [9, 10, 20, 21, 22, 23, 24, 25]), pathsOf(["a", "b", "b"])],
  // The same, moved again by the branch.
  [
    versionsOf([5, 6, 7, 9, 10, 20, 21, 22], [9, 10, 20, 21, 22, 23, 24, 25]),
    pathsOf(["a", "b", "c"]),
  ],
  // HEAD's is the pull request's, moved from there or not, as the merge base's is, which HEAD's isn't
  // taken for.
  [versionsOf([1, 2, 3, 5, 6, 7, 30, 31], [5, 6, 7, 8, 9, 10, 40, 41]), pathsOf(["a", "b", "c"])],
  [versionsOf([1, 2, 3, 5, 6, 7, 30, 31], [5, 6, 7, 8, 9, 10, 40, 41]), pathsOf(["a", "b", "a"])],
];
