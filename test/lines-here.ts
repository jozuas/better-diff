import type { CommentTarget, MergeBase } from "../shared/review";
import { lineAt } from "./line-at";
import type { Tree, Versions } from "./pull-world";

// The versions here that a comment can be on a line of.
type Commentable = Extract<Tree, "worktree" | "head" | "reviewBase">;

// A line here, with its text, and the target of a comment on it.
export interface LineHere {
  version: Commentable;
  text: string;
  target: CommentTarget;
}

// The lines of the version, each as a comment on it at the path is kept.
function linesOf(
  version: Commentable,
  lines: readonly string[],
  on: Pick<CommentTarget, "path" | "side" | "base">,
): LineHere[] {
  return lines.map((text, at) => ({ version, text, target: { ...on, ...lineAt(lines, at) } }));
}

// Every line of the worktree, HEAD and the review's merge base, in turn, as a comment on it is kept:
// at the path the worktree has the file at, and on HEAD's or the merge base's, at the one HEAD has.
export function linesHere(
  versions: Versions,
  paths: Pick<Record<Tree, string>, "head" | "worktree">,
  base: MergeBase,
): LineHere[] {
  return [
    ...linesOf("worktree", versions.worktree, { path: paths.worktree, side: "new" }),
    ...linesOf("head", versions.head, { path: paths.head, side: "old" }),
    ...linesOf("reviewBase", versions.reviewBase, { path: paths.head, side: "old", base }),
  ];
}

// Several lines here, by the first and the last, and the target of a comment on them.
interface RangeHere {
  first: LineHere;
  last: LineHere;
  target: CommentTarget;
}

function rangeOf(first: LineHere, last: LineHere): RangeHere {
  const { path: _, ...start } = first.target;

  return { first, last, target: { ...last.target, start } };
}

// Every two of the lines as the first and the last a comment's on, those of one version in their order,
// and those of two in either.
export function rangesOf(lines: readonly LineHere[]): RangeHere[] {
  return lines.flatMap((first) =>
    lines.flatMap((last) =>
      first.version === last.version && first.target.line >= last.target.line
        ? []
        : [rangeOf(first, last)],
    ),
  );
}
