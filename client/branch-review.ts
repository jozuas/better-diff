import type { RpcOutput } from "@getpaseo/plugin";

import type { branchReviewRpc } from "../shared/branch-review";
import { squeezed } from "./anchors";
import type { Versions } from "./anchors";
import type { ReviewComment } from "./comments";
import { numberLines } from "./lines";
import type { NumberedLine } from "./lines";
import { locate } from "./located";
import type { Hunk, Located } from "./located";
import { numbered } from "./numbering";
import type { Numbering } from "./numbering";
import type { Side } from "./side-by-side";

// How the branch checked out changes the files comments are on, since it left its base.
export type Branch = NonNullable<RpcOutput<typeof branchReviewRpc>["branch"]>;

// The hunks of the branch's diff of the file at the path, if it goes to the version of the file in
// HEAD that the file's uncommitted diffs go from, and else none: it doesn't where HEAD has moved
// between the two being read, or the uncommitted changes have another of HEAD's files at the path.
export function branchHunks(
  branch: Branch | null | undefined,
  path: string,
  versions: Versions | undefined,
): Hunk[] {
  const files = branch?.files.filter((file) => file.path === path) ?? [];
  const hunks = files.flatMap((file) => file.hunks);

  const goes = hunks
    .flatMap(numberLines)
    .every(
      ({ newNumber, text }) =>
        newNumber === undefined || squeezed(text) === versions?.head?.[newNumber - 1],
    );

  return goes ? hunks : [];
}

// How a review of the branch against its base numbers the lines of the branch's diff: as it does. It
// goes from the commit the branch left its base at, where the review of the uncommitted changes has
// HEAD, to HEAD, where that has the worktree.
const asDiffed: Numbering = {
  head: { column: "old", number: (number) => number },
  // Stryker disable next-line StringLiteral: any column but the old one is read as the new one.
  worktree: { column: "new", number: (number) => number },
};

// A line's number in HEAD, on the old side, and in the worktree, on the new one, or not a number in
// one that doesn't have it.
type Numbers = Readonly<Record<Side, number>>;

// The number in the worktree of each line of HEAD's that has one, by its number in HEAD.
export type InWorktree = ReadonlyMap<number | undefined, number | undefined>;

// Where the worktree has each of HEAD's lines, by the lines of a diff of the uncommitted changes,
// each of the file's, as the diff numbers them.
export function inWorktreeBy(lines: readonly NumberedLine[], numbering: Numbering): InWorktree {
  return new Map(
    lines.map((line) => [numbered(line, "head", numbering), numbered(line, "worktree", numbering)]),
  );
}

// How many lines in a row, up to the one with the numbers, that one included, the uncommitted changes
// leave as HEAD has them.
function leftUpTo(last: Numbers, inWorktree: InWorktree): number {
  let count = 0;

  while (inWorktree.get(last.old - count) === last.new - count) {
    count += 1;
  }

  return count;
}

// The comment on its lines as HEAD numbers them, if the uncommitted changes leave all of them, from
// the first to the last, as HEAD has them, by where the last is in a diff of those changes.
function inHead(
  { target, line, numbering }: Located,
  inWorktree: InWorktree,
): ReviewComment | undefined {
  const { start, ...on } = target;

  const last = {
    old: Number(numbered(line, "head", numbering)),
    new: Number(numbered(line, "worktree", numbering)),
  };

  const before = start === undefined ? 0 : last[start.side] - start.line;

  if (before < leftUpTo(last, inWorktree)) {
    const comment = { ...on, side: "new", line: last.old } as const;

    return start === undefined
      ? comment
      : { ...comment, start: { ...start, side: "new", line: last.old - before } };
  }

  return undefined;
}

// Where the comment's line is in the branch's diff of its file, by its hunks, if the branch added the
// line, and the uncommitted changes leave the comment's lines as it did, by where the line is in one
// of their diffs, and where that has the worktree have HEAD's lines.
export function locatedInBranch(
  hunks: readonly Hunk[],
  located: Located,
  inWorktree: InWorktree,
): Located | undefined {
  const comment = inHead(located, inWorktree);

  const committed =
    comment === undefined
      ? undefined
      : locate({ hunks: [...hunks] }, { path: comment.path, numbering: asDiffed }, comment);

  return committed?.line.kind === "added" ? committed : undefined;
}
