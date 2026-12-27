import type { ThreadChange, ThreadPlace, ThreadPosition } from "../shared/pull-threads";
import { placeRemoved } from "../shared/removed";
import type { CommentTarget, MergeBase } from "../shared/review";
import { lineAt } from "./line-at";
import { threadAt } from "./pull-places";
import type { PullWorld, Versions } from "./pull-world";

// A thread, with the texts of its lines, none of which another line of its version has, and those of all
// the lines of the version GitHub has it in.
interface ThreadOn {
  texts: readonly string[];
  source: readonly string[];
  position: ThreadPosition;
}

// The threads on each of the lines, some from a line or two before it.
function threadsIn(
  source: readonly string[],
  positionAt: (lines: NonNullable<ThreadPosition["now"]>) => ThreadPosition,
  side: ThreadPosition["side"],
): ThreadOn[] {
  return source.map((_, at) => {
    const first = Math.max(0, at - (at % 3));
    const start = first === at ? null : { line: first + 1, side };

    return {
      texts: source.slice(first, at + 1),
      source,
      position: positionAt({ line: at + 1, start }),
    };
  });
}

// A thread on each line that the pull request's commit has, and its merge base, as GitHub has it, and
// on each that the commit threads were made on has, which GitHub no longer has in the pull request.
export function threadsOn(
  { pull, pullBase, made }: Versions,
  path: string,
  { made: commit }: PullWorld,
): ThreadOn[] {
  const on = { path, line: 1 };

  return [
    ...threadsIn(pullBase, (now) => ({ ...threadAt({ ...on, side: "LEFT" }), now }), "LEFT"),
    ...threadsIn(pull, (now) => ({ ...threadAt({ ...on, side: "RIGHT" }), now }), "RIGHT"),
    ...threadsIn(
      made,
      (lines) => ({
        ...threadAt({ ...on, side: "RIGHT" }),
        now: null,
        made: { commit, ...lines },
        text: made[lines.line - 1] ?? null,
      }),
      "RIGHT",
    ),
  ];
}

// What a version has of a line of another: the lines between the nearest ones either side of it that
// each version on the way there still had, which is the line itself, where they all had it, and how many
// of its lines come before those.
interface Left {
  isKept: boolean;
  lines: readonly string[];
  before: number;
}

// Follows the line with the text from the first of the versions to the last.
function followed(versions: readonly (readonly string[])[], text: string): Left {
  const [source = [], ...others] = versions;
  let current = source;
  let first = source.indexOf(text);
  let last = first;
  let isKept = true;

  for (const next of others) {
    const before = current
      .slice(0, isKept ? first + 1 : first)
      .findLast((one) => next.includes(one));

    const after = current.slice(isKept ? last : last + 1).find((one) => next.includes(one));

    isKept &&= next.includes(text);
    first = before === undefined ? 0 : next.indexOf(before) + (isKept ? 0 : 1);
    last = (after === undefined ? next.length : next.indexOf(after)) - (isKept ? 0 : 1);
    current = next;
  }

  return { isKept, lines: current.slice(first, last + 1), before: first };
}

// A version here, the versions on the way there from GitHub's, and how a comment on it is kept.
interface Here {
  way: readonly (readonly string[])[];
  on: Pick<CommentTarget, "side" | "base">;
}

function lineOf({ way, on }: Here, index: number) {
  return { ...on, ...lineAt(way.at(-1) ?? [], index) };
}

// Where a thread is by the texts of its lines alone, which no other line of a version has, of a file that
// every version has at one path.
export function foundByText(
  { texts, source, position }: ThreadOn,
  { reviewBase, head, index, worktree }: Versions,
  path: string,
  base: MergeBase,
): ThreadPlace {
  const inWorktree: Here = { way: [source, head, index, worktree], on: { side: "new" } };
  const inHead: Here = { way: [source, head], on: { side: "old" } };
  const inBase: Here = { way: [source, reviewBase], on: { side: "old", base } };
  const here = [inWorktree, inHead, inBase];
  const [first = "", last = ""] = [texts[0], texts.at(-1)];

  // On the line of the version at the index, from the first of the versions from it on that has the
  // thread's first line, or else what's in its place there.
  function onLine(version: Here, at: number, starts: readonly Here[]): CommentTarget {
    const start = starts.find(({ way }) => followed(way, first).isKept) ?? version;
    const firstAt = followed(start.way, first).before;
    const isBefore = start !== version || firstAt < at;

    return {
      path,
      ...lineOf(version, at),
      ...(texts.length > 1 && isBefore && { start: lineOf(start, firstAt) }),
    };
  }

  const on = here.flatMap((version, at) => {
    const { isKept, before } = followed(version.way, last);

    return isKept ? [onLine(version, before, here.slice(at))] : [];
  });

  const instead = [inWorktree, inHead].flatMap((version) => {
    const { isKept, lines, before } = followed(version.way, last);
    const has = version.way.at(-1) ?? [];

    return isKept || has.length === 0
      ? []
      : [onLine(version, Math.max(0, before + lines.length - 1), [])];
  });

  // The lines the version has from where it has the first of the thread's to where it has the last.
  function hasOf({ way }: Here): readonly string[] {
    const { before, lines } = followed(way, last);

    return way.at(-1)?.slice(followed(way, first).before, before + lines.length) ?? [];
  }

  function hasAll(version: Here): boolean {
    return (
      texts.every((text) => followed(version.way, text).isKept) &&
      hasOf(version).length === texts.length
    );
  }

  const isRemoved =
    position.side === "LEFT" && !hasAll(inHead) && followed(inBase.way, last).isKept;

  const change: ThreadChange | undefined =
    hasAll(inWorktree) || isRemoved
      ? undefined
      : {
          how: hasOf(inWorktree).length === 0 ? "removed" : "changed",
          by: hasAll(inHead) ? "uncommitted" : null,
          instead,
          was: texts
            .map((text) => ({ text, isKept: followed(inWorktree.way, text).isKept }))
            .slice(-4),
        };

  if (on.length === 0 && (change === undefined || instead.length === 0)) {
    return { kind: "nowhere", why: "gone", path };
  }

  const { isKept, lines, before } = followed(inWorktree.way, last);

  const removed = source.slice(0, source.indexOf(last) + 1).filter((text) => {
    const { isKept: isLeft, before: at } = followed(inWorktree.way, text);

    return !isLeft && at === before;
  });

  const order =
    on.length > 0 ? placeRemoved(before, removed.length) : Math.max(1, before + lines.length);

  return { kind: "lines", on, ...(change && { change }), ...(!isKept && { order }) };
}
