import type { CommentTarget } from "../client/comments";

// What a comment on the line at the index of a version's lines is on there: its number, and what
// tells it apart from the others, its text and those of up to three lines either side of it.
export function lineAt(
  lines: readonly string[],
  index: number,
): Required<Pick<CommentTarget, "line" | "anchor">> {
  return {
    line: index + 1,
    anchor: {
      text: lines[index] ?? "",
      before: lines.slice(Math.max(0, index - 3), index),
      after: lines.slice(index + 1, index + 4),
    },
  };
}
