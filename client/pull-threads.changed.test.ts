import { expect, test } from "vitest";

import type { FileChanged, PlaceBetween, ThreadChange, ThreadPlace } from "../shared/pull-threads";
import { mergeBase } from "../test/merge-base";
import { pullThread } from "../test/pull-threads";
import type { CommentTarget } from "./comments";
import type { FileInto } from "./focus-into";
import { hasChanged, listedThreads, placeOf, threadsOnLines } from "./pull-threads";
import type { ThreadsIn } from "./pull-threads";
import type { Opens, OpensNow } from "./review-list";

function inWorktree(line: number): CommentTarget {
  return { path: "a.txt", side: "new", line };
}

function inHead(line: number): CommentTarget {
  return { path: "a.txt", side: "old", line };
}

function inBase(line: number): CommentTarget {
  return { path: "a.txt", side: "old", line, base: mergeBase };
}

// Where a thread is that was on a line changed since, with what has its place, and what changed it, if
// that's known.
function changedTo(
  instead: CommentTarget[],
  still: CommentTarget[] = [],
  by: ThreadChange["by"] = null,
): ThreadPlace {
  const change: ThreadChange = {
    how: "changed",
    by,
    instead,
    was: [{ text: "a", isKept: false }],
  };

  return { kind: "lines", on: still, change };
}

const files: Opens = {
  modified: ["a.txt"],
  untracked: [],
  staged: [],
  committed: ["a.txt", "b.txt"],
  from: mergeBase.commit,
};

const uncommitted = { group: "modified", path: "a.txt" };

// The threads, by their IDs, as the sidebar lists them, with where each is.
function listedAt(places: Record<string, ThreadPlace>, opens = files, shown?: ThreadsIn) {
  return listedThreads(
    Object.keys(places).map((id) => pullThread({ id })),
    new Map(Object.entries(places)),
    opens,
    shown,
  );
}

test("a thread on a line changed since is listed at what's in its place, in the worktree, or else in HEAD, shows under that, and is reached in the diff that has it", () => {
  const instead = [inWorktree(5), inHead(4)];
  const listed = listedAt({ t1: changedTo(instead) });

  expect(listed).toMatchObject([
    { path: "a.txt", target: instead[0], file: { group: "committed", path: "a.txt" } },
  ]);
  expect(threadsOnLines(listed, new Set()).map(({ target }) => target)).toStrictEqual(instead);
  expect(listedAt({ t1: changedTo([inHead(4)], [inBase(9)]) })[0]?.target).toStrictEqual(inBase(9));
});

test("threads are listed in the order of the worktree's lines, those on lines it hasn't between those they're between, and one shown under a line of HEAD's that's before another's, before it", () => {
  const listed = listedAt({
    between: { kind: "lines", on: [inHead(9)], order: 2.5 },
    third: { kind: "lines", on: [inWorktree(3)] },
    second: { kind: "lines", on: [inWorktree(2)] },
    later: { kind: "lines", on: [inHead(20)], order: 7.5 },
    earlier: { kind: "lines", on: [inHead(19)], order: 7.5 },
    nowhere: { kind: "nowhere", why: "gone", path: null },
    whole: { kind: "nowhere", why: "file", path: null },
  });

  expect(listed.map(({ thread }) => thread.id)).toStrictEqual([
    "whole",
    "second",
    "between",
    "third",
    "earlier",
    "later",
    "nowhere",
  ]);
  expect(listed.map(placeOf).map(({ line }) => line)).toStrictEqual([
    0,
    2,
    2.5,
    3,
    7.5,
    7.5,
    Number.MAX_SAFE_INTEGER,
  ]);
});

const commit = { group: "commits", hash: "bbbb2222" } as const;
const between = { from: "aaaa1111", to: "bbbb2222" };

// The file whose diff shows a thread that's there, with what's given selected in Commits.
function shownWith(
  place: ThreadPlace,
  now: Partial<OpensNow>,
  inCommit?: PlaceBetween,
): FileInto | undefined {
  const opens = {
    ...files,
    now: { selected: "commits", files: ["a.txt", "b.txt"], between: undefined, ...now } as const,
  };

  const commits = {
    between,
    places: new Map(inCommit === undefined ? [] : [["t1", inCommit]]),
  };

  return listedAt({ t1: place }, opens, { commits })[0]?.file;
}

function on(...targets: CommentTarget[]): ThreadPlace {
  return { kind: "lines", on: targets };
}

test("a thread stays in the branch's diff, while that's what shows, where it has the thread's line, or what's in its place, in HEAD or the merge base it goes from", () => {
  const shows = "commits";
  const committed = { group: "committed", path: "a.txt", shows };

  expect(shownWith(on(inHead(4), inWorktree(5)), {})).toStrictEqual(committed);
  expect(shownWith(on(inWorktree(5), inBase(3)), {})).toStrictEqual(committed);
  expect(shownWith(changedTo([inWorktree(5), inHead(4)]), {})).toStrictEqual(committed);
});

test("a thread goes to the uncommitted changes from the branch's diff where that hasn't its line, or its file, or goes from another merge base than its line's", () => {
  expect(shownWith(on(inWorktree(5)), {})).toStrictEqual(uncommitted);
  expect(shownWith(on(inHead(4), inWorktree(5)), { files: ["b.txt"] })).toStrictEqual(uncommitted);
  expect(
    shownWith(on(inWorktree(5), { ...inBase(3), base: { ref: "main", commit: "9999ffff" } }), {}),
  ).toStrictEqual(uncommitted);
});

test("a thread stays in the changes since the last review, while those show, where the worktree has its line, or what's in its place", () => {
  const selected = "sinceReview";
  const since = { group: "committed", path: "a.txt", shows: selected };

  expect(shownWith(on(inHead(4), inWorktree(5)), { selected })).toStrictEqual(since);
  expect(shownWith(on(inHead(4)), { selected })).toStrictEqual(uncommitted);
});

test("a thread stays in the diff of the commit selected where that has its line, at the path the commit has the file at", () => {
  const place = { path: "b.txt", side: "old", line: 7, isChanged: false } as const;
  const nowhere: ThreadPlace = { kind: "nowhere", why: "gone", path: null };
  const shown = { group: "committed", path: "b.txt", shows: commit };

  expect(shownWith(on(inWorktree(5)), { selected: commit, between }, place)).toStrictEqual(shown);
  expect(shownWith(nowhere, { selected: commit, between }, place)).toStrictEqual(shown);
  expect(shownWith(on(inWorktree(5), inHead(5)), { selected: commit, between })).toStrictEqual(
    uncommitted,
  );
  expect(
    shownWith(on(inWorktree(5)), { selected: commit, between, files: ["a.txt"] }, place),
  ).toStrictEqual(uncommitted);
});

test("a thread is known by where it is in the commits selected only while those have it", () => {
  const place = { path: "a.txt", side: "old", line: 7, isChanged: false } as const;

  const commits = { between, places: new Map([["t1", place]]) };

  const listed = listedAt({ t1: on(inWorktree(5)), t2: on(inWorktree(6)) }, files, { commits });

  expect(listed.map(({ inCommits }) => inCommits)).toStrictEqual([
    { ...place, between },
    undefined,
  ]);
});

// Where a thread's line was, in HEAD, and what has its place now, once it's changed so.
function changedBy(by: ThreadChange["by"], line = 5): ThreadPlace {
  return by === "uncommitted"
    ? changedTo([inWorktree(line)], [inHead(line)], by)
    : changedTo([inWorktree(line), inHead(line)], [], by);
}

// What the diffs of the commits selected, or of what's changed since the last review, have of the thread.
function having(isChanged: boolean, path = "a.txt") {
  return { between, places: new Map([["t1", { path, side: "old" as const, line: 7, isChanged }]]) };
}

const listing = ["a.txt", "b.txt"];

// What each is once selected in Commits.
const selections = {
  uncommitted: undefined,
  commits: { selected: "commits", files: listing, between: undefined },
  sinceReview: { selected: "sinceReview", files: listing, between: undefined },
  commit: { selected: commit, files: listing, between },
} as const;

type Selecting = keyof typeof selections;

// The file whose diff the thread opens in, with that selected.
function opensIn(place: ThreadPlace, selected: Selecting, shown: ThreadsIn, opens = files) {
  return listedAt({ t1: place }, { ...opens, now: selections[selected] }, shown)[0]?.file;
}

const inSince = { group: "committed", path: "a.txt", shows: "sinceReview" };
const inBranch = { group: "committed", path: "a.txt", shows: "commits" };

test.each<[Selecting, ThreadChange["by"]]>([
  ["commits", "uncommitted"],
  ["commits", "unpushed"],
  ["commits", null],
  ["commit", "uncommitted"],
  ["commit", "unpushed"],
  ["sinceReview", "uncommitted"],
  ["uncommitted", "unpushed"],
])(
  "with %s selected, which don't show how a thread's line changed, %s, it opens in the changes since the last review that do, at the path those have its file at",
  (selected, by) => {
    const shown = { commits: having(false), since: having(true, "moved.txt") };

    expect(opensIn(changedBy(by), selected, shown)).toStrictEqual({
      ...inSince,
      path: "moved.txt",
    });
  },
);

test.each<Selecting>(["commits", "commit", "sinceReview"])(
  "with %s selected, a thread whose line uncommitted changes changed opens in those where the changes since the last review don't show it",
  (selected) => {
    const shown = { ...uncommitted, shows: "uncommitted" };

    expect(opensIn(changedBy("uncommitted"), selected, {})).toStrictEqual(shown);
    expect(
      opensIn(changedBy("uncommitted"), selected, { commits: having(false), since: having(false) }),
    ).toStrictEqual(shown);
  },
);

test.each<Selecting>(["uncommitted", "commits", "commit", "sinceReview"])(
  "with %s selected, a thread whose line commits here changed opens in the branch's diff where the changes since the last review don't show it",
  (selected) => {
    expect(opensIn(changedBy("unpushed"), selected, { since: having(false) })).toStrictEqual(
      inBranch,
    );
    expect(opensIn(changedBy(null), selected, {})).toStrictEqual(inBranch);
  },
);

test("a thread stays where what's selected shows how its line changed: the uncommitted changes, or the commits, though the changes since the last review do too", () => {
  const since = having(true);

  expect(opensIn(changedBy("uncommitted"), "uncommitted", { since })).toStrictEqual(uncommitted);
  expect(opensIn(changedBy("unpushed"), "commit", { commits: having(true), since })).toStrictEqual({
    group: "committed",
    path: "a.txt",
    shows: commit,
  });
});

// Where a thread's line is, which hasn't changed, though its file has since it was sent, and isn't
// committed, or pushed.
function inFile(file: FileChanged): ThreadPlace {
  return { kind: "lines", on: [inHead(5), inWorktree(5)], file };
}

test.each<[Selecting, FileChanged]>([
  ["commits", "uncommitted"],
  ["commits", "unpushed"],
  ["commit", "uncommitted"],
  ["sinceReview", "uncommitted"],
  ["uncommitted", "unpushed"],
])(
  "with %s selected, a thread whose file has changed since it was sent, %s, though its line hasn't, opens in the changes since the last review, where those have its file, and else in the diff that has that",
  (selected, file) => {
    const by = { uncommitted: { ...uncommitted, shows: "uncommitted" }, unpushed: inBranch };

    expect(opensIn(inFile(file), selected, { since: having(false, "moved.txt") })).toStrictEqual({
      ...inSince,
      path: "moved.txt",
    });
    expect(opensIn(inFile(file), selected, {})).toStrictEqual(by[file]);
  },
);

test("a thread whose file has changed since it was sent stays in the uncommitted changes where it's those that changed it, and in a commit that changes its file where they aren't", () => {
  const shown = { commits: having(false), since: having(false) };
  const inCommit = { group: "committed", path: "a.txt", shows: commit };

  expect(opensIn(inFile("uncommitted"), "uncommitted", shown)).toStrictEqual(uncommitted);
  expect(opensIn(inFile("unpushed"), "commit", shown)).toStrictEqual(inCommit);
  expect(opensIn(inFile("uncommitted"), "commit", shown)).toStrictEqual(inSince);
});

test("a thread on none of its file's lines opens nowhere, though the file has changed since it was sent", () => {
  const gone: ThreadPlace = { kind: "nowhere", why: "gone", path: "a.txt", file: "uncommitted" };

  expect(opensIn(gone, "uncommitted", {})).toBeUndefined();
});

test.each<[Selecting, FileInto]>([
  ["uncommitted", { group: "modified", path: "a.txt" }],
  ["commits", { group: "committed", path: "a.txt", shows: "commits" }],
  ["sinceReview", { group: "committed", path: "a.txt", shows: "sinceReview" }],
  ["commit", { group: "committed", path: "a.txt", shows: commit }],
])(
  "with %s selected, a thread on a file as a whole opens the file's diff there, but where uncommitted changes have changed it since it was sent, in those, and where it's not there, where it is",
  (selected, there) => {
    const whole: ThreadPlace = { kind: "nowhere", why: "file", path: "a.txt" };
    const untracked = { ...files, modified: [], untracked: ["c.txt"] };

    expect(opensIn(whole, selected, {})).toStrictEqual(there);
    expect(opensIn({ ...whole, file: "unpushed" }, selected, {})).toStrictEqual(there);
    expect(opensIn({ ...whole, file: "uncommitted" }, selected, {})).toStrictEqual(uncommitted);
    expect(opensIn({ ...whole, path: "c.txt" }, selected, {}, untracked)).toStrictEqual({
      group: "untracked",
      path: "c.txt",
    });
  },
);

test("a thread on a line that hasn't changed, or that only commits on GitHub change, stays where it shows", () => {
  const since = having(true);

  expect(opensIn(on(inHead(5), inWorktree(5)), "commits", { since })).toStrictEqual(inBranch);
  expect(opensIn(changedBy("unpulled"), "commits", { since })).toStrictEqual(inBranch);
});

test("a thread whose changed line none of the groups that would show it lists opens where it shows", () => {
  const { committed, ...worktree } = files;
  const none = { modified: [], untracked: [], staged: [], committed };

  expect(opensIn(changedBy("uncommitted"), "commits", {}, { ...files, ...none })).toStrictEqual(
    inBranch,
  );
  expect(
    opensIn(changedBy("unpushed"), "uncommitted", {}, { ...worktree, committed: [] }),
  ).toStrictEqual(uncommitted);
});

test("threads have changed once one of them is on lines that have, or its file has since it was sent", () => {
  const nowhere: ThreadPlace = { kind: "nowhere", why: "gone", path: null };
  const still = { t1: on(inHead(5)), t2: nowhere };

  expect(hasChanged(new Map(Object.entries(still)))).toBe(false);
  expect(hasChanged(new Map(Object.entries({ ...still, t3: changedBy(null) })))).toBe(true);
  expect(hasChanged(new Map(Object.entries({ ...still, t3: inFile("unpushed") })))).toBe(true);
});
