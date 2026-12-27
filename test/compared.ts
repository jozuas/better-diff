import type { SinceReview } from "../client/committed-files";
import { commitsReadOf, comparedOf } from "../client/compared-model";
import type { Compared as ComparedRead, Read, Reads } from "../client/compared-model";
import type { Comparison, SelectedCommit, SelectedRange } from "../client/comparison";
import type { ReviewMade } from "../client/review-starts";
import type { Uncommitted } from "../client/selecting";
import type { Selected } from "../client/tab-state";
import type { Branch, Compared, CommittedFile, ListedCommit } from "../shared/comparison";

// The branch the worktree has checked out, and the commit it's at.
export const fixLogin: Compared = {
  name: "fix-login",
  ref: "refs/heads/fix-login",
  commit: "aaaa1111",
};

export const originMain: Compared = {
  name: "origin/main",
  ref: "refs/remotes/origin/main",
  commit: "bbbb2222",
};

// Where fix-login is pushed.
export const originFixLogin: Compared = {
  name: "origin/fix-login",
  ref: "refs/remotes/origin/fix-login",
  commit: "eeee5555",
};

// Another branch, which a tab can pick as its head.
export const feature: Compared = {
  name: "feature",
  ref: "refs/heads/feature",
  commit: "dddd4444",
};

// Where fix-login left origin/main.
export const mergeBase = "cccc3333";

// A review sent to an agent.
export const reviewSent: ReviewMade = {
  how: "review",
  at: 1_700_000_000_000,
  start: { tree: "7777aaaa" },
};

// What's changed since that review, as read, with a file marked since.
export const sinceSent: SinceReview = {
  reviewed: reviewSent,
  kept: "7777aaaa",
  from: "1111eeee",
  now: "8888bbbb",
};

// A commit, as one of the two compared.
export function comparedCommit(hash: string): Compared {
  return { name: hash.slice(0, 7), ref: null, commit: hash };
}

// The comparison of the worktree, on fix-login, with the default base, origin/main, which it left 2
// commits ago, and which has 1 since, but for what's given.
export function comparisonOf(given: Partial<Comparison> = {}): Comparison {
  return {
    worktree: fixLogin,
    head: null,
    base: originMain,
    picked: { base: "default", head: "worktree" },
    defaultBase: originMain,
    defaultFrom: "remote",
    pullRequest: null,
    pushed: null,
    mergeBase,
    ahead: 2,
    behind: 1,
    version: "commits at first",
    ...given,
  };
}

// A commit, as a row lists it, but for what's given.
export function commitOf(given: Partial<ListedCommit> = {}): ListedCommit {
  return {
    hash: "a1b2c3d4e5f6",
    short: "a1b2c3d",
    subject: "Fix the login",
    author: "Ada",
    authored: 1_700_000_000,
    follows: [],
    outside: 0,
    outsideBefore: 0,
    unpushed: false,
    ...given,
  };
}

// A commit, as read once it's selected, but for what's given.
export function selectedCommit(given: Partial<SelectedCommit> = {}): SelectedCommit {
  return {
    ...commitOf(),
    message: "Fix the login\n\nFor good.",
    trailers: "",
    committed: 1_700_000_000,
    parent: "9f8e7d6c5b4a",
    parents: ["9f8e7d6"],
    ...given,
  };
}

// A range of three commits, as read once it's selected, but for what's given.
export function selectedRange(given: Partial<SelectedRange> = {}): SelectedRange {
  return {
    older: { hash: "1111aaaa2222", short: "1111aaa" },
    newer: { hash: "3333cccc4444", short: "3333ccc" },
    parent: { hash: "0000ffff0000", short: "0000fff" },
    commits: [
      { hash: "3333cccc4444", short: "3333ccc", subject: "Third" },
      { hash: "2222bbbb3333", short: "2222bbb", subject: "Second" },
      { hash: "1111aaaa2222", short: "1111aaa", subject: "First" },
    ],
    ...given,
  };
}

// A local branch with the name, as a picker lists it, but for what's given.
export function branchOf(name: string, given: Partial<Branch> = {}): Branch {
  return {
    ref: `refs/heads/${name}`,
    name,
    commit: "eeee5555",
    subject: `Work on ${name}`,
    committed: 1_700_000_000,
    worktree: null,
    ...given,
  };
}

// A committed file at the path that's neither renamed nor a submodule.
export function committedFile(path: string): CommittedFile {
  return { path, renamedFrom: null, submodule: false };
}

// The worktree's uncommitted changes, listed at the commit fix-login is at: a partly staged file
// among them.
export const uncommittedChanges = {
  modified: ["m", "both"],
  untracked: ["u"],
  staged: ["s", "both"],
  head: fixLogin.commit,
};

// The files the branch's commits change, one of them changed again since.
export const committedFiles = [committedFile("src/Login.ts"), committedFile("both")];

// What a query has once it's read the data.
export function readOf<Data>(data: Data): Read<Data> {
  return { isPending: false, data, error: null };
}

// What a query has once it's failed to read anything, for the reason given.
export function failedRead(message: string): Read<never> {
  return { isPending: false, data: undefined, error: new Error(message) };
}

// What's read of the commits of a comparison of the worktree with its base, all of it, with
// nothing selected yet, but for what's given.
export function readsOf(given: Partial<Reads> = {}): Reads {
  return {
    comparison: readOf(comparisonOf()),
    narrowing: readOf({ kind: "all" }),
    files: readOf(committedFiles),
    selected: undefined,
    ...given,
  };
}

// What's given of what's read of a comparison: its commits, the worktree's changes, and how many
// files changed since the last review.
type Given = Partial<Reads> & { changes?: Uncommitted; since?: number };

// What's compared, once all that's given is read, with its commits as they show while nothing's
// read of them before.
export function readCompared({
  changes = uncommittedChanges,
  since,
  ...given
}: Given = {}): ComparedRead {
  const { read, otherwise } = commitsReadOf(readsOf(given));
  const compared = comparedOf(changes, read ?? otherwise, since);

  if (compared === undefined) {
    throw new Error("What's compared isn't read.");
  }

  return compared;
}

// What a comparison with these uncommitted and committed files has, of all the branch's commits,
// with what's given selected.
export function comparedWith(
  uncommitted: { modified: string[]; untracked: string[]; staged: string[] },
  committed: readonly string[],
  selected: Selected,
): ComparedRead {
  return readCompared({
    changes: { ...uncommitted, head: fixLogin.commit },
    files: { isPending: false, data: committed.map(committedFile) },
    selected,
  });
}
