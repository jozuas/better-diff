import type { PullSide } from "../shared/github";
import type { CommentPlace, Unpostable } from "../shared/posting";
import type { LineHere } from "./lines-here";
import type { Versions } from "./pull-world";

// The lines on each side that GitHub shows, by their numbers.
type Shown = Record<PullSide, ReadonlySet<number>>;

function not(why: Unpostable): CommentPlace {
  return { kind: "not", why };
}

// Where a comment on the line goes by its text alone, which no other line of a version has, of a file
// that every version has at one path: where each version on the way to the pull request has a line with
// it.
export function placedByText(
  { version, text, target: { path } }: LineHere,
  { index, head, common, pull, pullBase }: Versions,
  shown: Shown,
): CommentPlace {
  function placeOn(side: PullSide, lines: readonly string[]): CommentPlace {
    const line = lines.indexOf(text) + 1;

    return shown[side].has(line)
      ? { kind: "postable", place: { path, side, line }, isWhole: true }
      : not("outside");
  }

  if (version === "reviewBase") {
    return pullBase.includes(text) ? placeOn("LEFT", pullBase) : not("notInBase");
  }

  if (version === "worktree" && !(index.includes(text) && head.includes(text))) {
    return not("uncommitted");
  }

  if (pull.includes(text)) {
    return placeOn("RIGHT", pull);
  }

  return not(common.includes(text) ? "changed" : "unpushed");
}

// Where a comment on several lines goes, from the first to the last, by their texts, and the diff git
// prints of the pull request, which has the lines GitHub shows in order.
export function rangeByText(
  first: LineHere,
  last: LineHere,
  versions: Versions,
  { shown, printed }: { shown: Shown; printed: readonly string[] },
): CommentPlace {
  // The row of the line, which has it as unchanged, or else as only its side has.
  function rowOf({ side }: { side: PullSide }, text: string): number {
    const mark = { LEFT: "-", RIGHT: "+" }[side];

    return printed.findIndex((row) => row === ` ${text}` || row === `${mark}${text}`);
  }

  const end = placedByText(last, versions, shown);
  const start = placedByText(first, versions, shown);

  if (end.kind === "not") {
    return end;
  }

  if (start.kind === "not") {
    return start.why === "outside" ? { ...end, isWhole: false } : start;
  }

  const { side, line } = start.place;

  return rowOf(start.place, first.text) < rowOf(end.place, last.text)
    ? { ...end, place: { ...end.place, start: { side, line } } }
    : { ...end, isWhole: false };
}
