import type { ThreadPlace, ThreadPosition } from "../shared/pull-threads";
import type { MergeBase } from "../shared/review";
import { linesHere } from "./lines-here";
import type { LineHere } from "./lines-here";
import { threadAt } from "./pull-places";
import type { PullWorld, Versions } from "./pull-world";

// Whether each version on the way here from GitHub's has a line with the text, which no other line of
// a version has: the index and HEAD, for one of the worktree.
function isOnTheWay({ version, text }: LineHere, { head, index }: Versions): boolean {
  return version !== "worktree" || (head.includes(text) && index.includes(text));
}

// Where a thread on a line with the text is by that alone, which no other line of a version has, of a
// file that every version has at one path.
export function foundByText(
  text: string,
  versions: Versions,
  path: string,
  base: MergeBase,
): ThreadPlace {
  const on = linesHere(versions, { head: path, worktree: path }, base)
    .filter((line) => line.text === text && isOnTheWay(line, versions))
    .map(({ target }) => target);

  return on.length === 0 ? { kind: "nowhere", why: "gone", path } : { kind: "lines", on };
}

// A thread, with the text of its line.
interface ThreadOn {
  text: string;
  position: ThreadPosition;
}

// A thread on each line that the pull request's commit has, and its merge base, as GitHub has it, and
// on each that the commit threads were made on has, which GitHub no longer has in the pull request.
export function threadsOn(
  { pull, pullBase, made }: Versions,
  path: string,
  { made: commit }: PullWorld,
): ThreadOn[] {
  const now = { LEFT: pullBase, RIGHT: pull };

  return [
    ...(["LEFT", "RIGHT"] as const).flatMap((side) =>
      now[side].map((text, at) => ({ text, position: threadAt({ path, side, line: at + 1 }) })),
    ),
    ...made.map((text, at) => ({
      text,
      position: {
        ...threadAt({ path, side: "RIGHT", line: at + 1 }),
        now: null,
        made: { commit, line: at + 1, start: null },
        text,
      },
    })),
  ];
}
