import { expect, test } from "vitest";

import type { ThreadChange } from "../shared/pull-threads";
import { placeRemoved } from "../shared/removed";
import { idleReview } from "../test/commenting";
import { asNumbered, numberedFile } from "../test/comments";
import { mergeBase } from "../test/merge-base";
import { pullThread, threadComment, underLines } from "../test/pull-threads";
import { commentedBy, commentsOn, rowComments } from "./commenting";
import type { Commented } from "./commenting";
import type { CommentTarget, NumberedFile } from "./comments";
import type { NumberedLine } from "./lines";
import { markedLines } from "./marked-lines";
import type { Numbering } from "./numbering";
import { pointedLine } from "./pointed";
import type { Review } from "./review-context";
import { numberKeys, shownIn, threadAt } from "./under-line";
import type { LinesPlace, ThreadOnLines } from "./under-line";

const inWorktree = { path: "a.txt", side: "new", line: 5 } as const;
const inHead = { path: "a.txt", side: "old", line: 4 } as const;
const inBase = { path: "a.txt", side: "old", line: 3, base: mergeBase } as const;

const was = [
  { text: "one", isKept: true },
  { text: "two", isKept: false },
];

// A change of the lines a thread was on, with what's in their place in the worktree and in HEAD, but
// for what's given.
function changed(given: Partial<ThreadChange> = {}): ThreadChange {
  return { how: "changed", by: null, instead: [inWorktree, inHead], was, ...given };
}

// The thread, of the ID, on each of the lines it shows under in some diff, as the panel has it: its own,
// and those in their place.
function threadOn(
  on: CommentTarget[],
  change?: ThreadChange,
  given: Partial<Pick<ThreadOnLines, "thread" | "inCommits">> = {},
): ThreadOnLines[] {
  const place: LinesPlace = { kind: "lines", on, ...(change && { change }) };
  const { thread = pullThread(), inCommits } = given;

  return [...on, ...(change?.instead ?? [])].map((target) => ({
    thread,
    place,
    inCommits,
    target,
    holdsLines: true,
  }));
}

// The numbering of a diff that has only the versions' lines given of those they have, HEAD's in the
// column.
function having(versions: readonly ("head" | "worktree")[], column: "old" | "new"): Numbering {
  return {
    head: { ...asNumbered.head, column, has: () => versions.includes("head") },
    worktree: { ...asNumbered.worktree, has: () => versions.includes("worktree") },
  };
}

// The file's diff, which has only the versions' lines given.
function diffWith(
  versions: readonly ("head" | "worktree")[],
  column: "old" | "new" = "old",
): NumberedFile {
  return { path: "a.txt", numbering: having(versions, column) };
}

// The lines of the file's diff a thread shows under, each with the lines it was on, where the diff
// shows those with it.
function shownUnder(threads: readonly ThreadOnLines[], file: NumberedFile) {
  return [...shownIn(underLines({ threads }), file).pullThreads.values()]
    .flat()
    .map(({ target, original }) => [target, original]);
}

const both = ["head", "worktree"] as const;

test("a thread shows under its own lines in a diff that has any of them, in each version that has them, without what it was on", () => {
  const unchanged = threadOn([inHead, { ...inWorktree, line: 4 }]);

  expect(shownUnder(unchanged, diffWith(both))).toStrictEqual([
    [inHead, []],
    [{ ...inWorktree, line: 4 }, []],
  ]);
  expect(
    shownUnder(
      threadOn([inHead], changed({ by: "uncommitted", instead: [inWorktree] })),
      diffWith(both),
    ),
  ).toStrictEqual([[inHead, []]]);
});

test("a thread shows under what's in its lines' place in a diff that has none of them, in HEAD in one that goes to that, and in the worktree in another, or where that has none of the worktree's, in HEAD, with what it was on", () => {
  const gone = threadOn([], changed());

  expect(shownUnder(gone, diffWith(both))).toStrictEqual([[inWorktree, was]]);
  expect(shownUnder(gone, diffWith(both, "new"))).toStrictEqual([[inHead, was]]);
  expect(shownUnder(gone, diffWith(["head"]))).toStrictEqual([[inHead, was]]);
  expect(shownUnder(gone, diffWith(["worktree"], "new"))).toStrictEqual([[inWorktree, was]]);
  expect(shownUnder(gone, diffWith([]))).toStrictEqual([]);
});

test("a thread on a line of HEAD the worktree's has replaced shows under that in a diff that hasn't HEAD's, with what it was on", () => {
  expect(
    shownUnder(threadOn([inHead], changed({ instead: [inWorktree] })), diffWith(["worktree"])),
  ).toStrictEqual([[inWorktree, was]]);
});

test("a thread on lines of the merge base shows under them only in a diff that has those, and under another file's, in none", () => {
  const onBase = threadOn([inBase]);

  const branch: NumberedFile = {
    path: "a.txt",
    numbering: { ...asNumbered, mergeBase: { ...asNumbered.head, base: mergeBase } },
  };

  expect(shownUnder(onBase, branch)).toStrictEqual([[inBase, []]]);
  expect(shownUnder(onBase, diffWith(both))).toStrictEqual([]);
  expect(shownUnder(onBase, diffWith(both, "new"))).toStrictEqual([]);
  expect(shownUnder(threadOn([inHead]), numberedFile("b.txt"))).toStrictEqual([]);
});

test("a thread on several lines, some of which changed, is shown with what it was on under the last of them, but in the diff that has the change, uncommitted, or beside those the merge base had", () => {
  const one = [{ text: "two", isKept: false }];
  const file = diffWith(both);

  expect(shownUnder(threadOn([inWorktree], changed({ instead: [] })), file)).toStrictEqual([
    [inWorktree, was],
  ]);
  expect(
    shownUnder(threadOn([inWorktree], changed({ instead: [], was: one })), file),
  ).toStrictEqual([[inWorktree, []]]);
  expect(
    shownUnder(threadOn([inWorktree], changed({ instead: [], by: "uncommitted" })), file),
  ).toStrictEqual([[inWorktree, []]]);
  expect(
    shownUnder(threadOn([inBase], changed({ instead: [] })), {
      path: "a.txt",
      numbering: { ...having(both, "new"), mergeBase: { ...asNumbered.head, base: mergeBase } },
    }),
  ).toStrictEqual([[inBase, []]]);
});

const between = { from: "aaaa", to: "bbbb" };

const text = { newline: true, runs: [] };

// The commit's own diff, which changes a line the thread's on.
const inCommit: NumberedFile = { ...diffWith(both, "new"), between };

const kept: NumberedLine = { ...text, kind: "context", text: "one", oldNumber: 2, newNumber: 2 };

const removed: NumberedLine = {
  ...text,
  kind: "removed",
  text: "two",
  oldNumber: 3,
  newNumber: undefined,
};

const added: NumberedLine = {
  ...text,
  kind: "added",
  text: "TWO",
  oldNumber: undefined,
  newNumber: 3,
};

// The thread, whose lines are the commit's older version's third.
const inCommits = { path: "a.txt", side: "old", line: 3, between } as const;

// The threads that show under a line of the commit's own diff, on the side given, or on either.
function onOwn(threads: readonly ThreadOnLines[], line: NumberedLine, side?: "old" | "new") {
  const under = threadAt(shownIn(underLines({ threads }), inCommit), [], numberKeys(line, side));

  return under?.pullThreads.map(({ thread }) => thread.id);
}

test("a thread on lines of a commit's own diff shows under those there, on their side", () => {
  const threads = threadOn([], changed(), { inCommits });

  expect(onOwn(threads, removed)).toStrictEqual(["t1"]);
  expect(onOwn(threads, removed, "old")).toStrictEqual(["t1"]);
  expect(onOwn(threads, removed, "new")).toBeUndefined();
  expect(onOwn(threads, added)).toBeUndefined();
});

test("a thread on lines of a commit's own diff shows under none of those in their place there, and in another commit's diff, as though it weren't on that one's", () => {
  const threads = threadOn([], changed(), { inCommits });

  expect(shownUnder(threads, inCommit)).toStrictEqual([]);

  for (const other of [{ from: "cccc", to: "bbbb" }, { from: "aaaa", to: "cccc" }, undefined]) {
    expect(shownUnder(threads, { ...inCommit, between: other })).toStrictEqual([[inHead, was]]);
  }
});

test("a thread the commits selected have no line of shows in their diffs as in others", () => {
  expect(shownUnder(threadOn([], changed()), inCommit)).toStrictEqual([[inHead, was]]);
});

test("the threads on one line of a commit's own diff show in the order they were started", () => {
  const threads = [2, 1].flatMap((written) =>
    threadOn([], changed(), {
      inCommits,
      thread: pullThread({ id: `t${written}`, comments: [threadComment({ written })] }),
    }),
  );

  expect(onOwn(threads, removed)).toStrictEqual(["t1", "t2"]);
});

const review: Review = {
  commentsIn: () => underLines({ threads: threadOn([], changed(), { inCommits }) }),
  commentedOn: () => true,
  editing: undefined,
  revealing: undefined,
  ...idleReview(),
};

// What the commit's own diff has of the review, whose numbering has no line of the commit's older
// version.
function inOwnDiff(): Commented | undefined {
  const { numbering } = inCommit;
  const numbered = { ...numbering, head: { ...asNumbered.head, column: "new" as const } };

  return commentedBy(
    review,
    {
      file: { ...inCommit, numbering: numbered },
      lines: [kept, removed, added],
      pointed: pointedLine(),
      marked: markedLines(),
      onEnter: () => {},
    },
    { index: 1, side: undefined },
  );
}

test("a thread shows under a line a commit removes, which can't be commented on, with where that is among the worktree's lines", () => {
  const under = commentsOn(inOwnDiff(), { index: 1, line: removed });

  expect([under.pointer, under.onComment]).toStrictEqual([undefined, undefined]);
  expect(under.place).toBe(placeRemoved(2, 1));
  expect(under.thread?.pullThreads).toHaveLength(1);
  expect(under.onLines).toBeTypeOf("function");
});

test("side by side, a thread under a line a commit removes shows on the older side alone", () => {
  const row = rowComments(inOwnDiff(), {
    old: { index: 1, line: removed },
    new: { index: 2, line: added },
  });

  expect(row.old.thread?.pullThreads).toHaveLength(1);
  expect([row.new.thread, row.new.place]).toStrictEqual([undefined, undefined]);
});
