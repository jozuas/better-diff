import * as fc from "fast-check";

import { comparedOf } from "../client/compared-model";
import type { Compared as Read, Reads } from "../client/compared-model";
import type { Comparison, SelectedCommit } from "../client/comparison";
import type { Selected } from "../client/tab-state";
import type { Branch, Commit, Compared, CommittedFile } from "../shared/comparison";

// The branch the worktree has checked out, and the commit it's at.
export const fixLogin: Compared = {
  name: "fix-login",
  ref: "refs/heads/fix-login",
  commit: "aaaa1111",
};

const originMain: Compared = {
  name: "origin/main",
  ref: "refs/remotes/origin/main",
  commit: "bbbb2222",
};

// Another branch, which a tab can pick as its head.
export const feature: Compared = {
  name: "feature",
  ref: "refs/heads/feature",
  commit: "dddd4444",
};

// Where fix-login left origin/main.
export const mergeBase = "cccc3333";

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
    basePicked: false,
    defaultBase: originMain,
    mergeBase,
    ahead: 2,
    behind: 1,
    version: "commits at first",
    ...given,
  };
}

// A commit, as a row lists it, but for what's given.
export function commitOf(given: Partial<Commit> = {}): Commit {
  return {
    hash: "a1b2c3d4e5f6",
    short: "a1b2c3d",
    subject: "Fix the login",
    author: "Ada",
    authored: 1_700_000_000,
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

const hash = fc.stringMatching(/^[0-9a-f]{4,8}$/u);

// One of the two compared: a branch, a commit, or a branch without a commit.
export const compared: fc.Arbitrary<Compared> = fc.record({
  name: fc.string({ unit: "binary" }),
  ref: fc.option(fc.constantFrom("refs/heads/a", "refs/heads/b", "refs/remotes/origin/a")),
  commit: fc.option(hash),
});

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

// What's read of a comparison of the worktree with its base, all of it, with nothing selected yet,
// but for what's given.
export function readsOf(given: Partial<Reads> = {}): Reads {
  return {
    changes: uncommittedChanges,
    comparison: { isPending: false, data: comparisonOf() },
    narrowing: { kind: "all" },
    files: { isPending: false, data: committedFiles },
    selected: undefined,
    ...given,
  };
}

// What's compared, once all that's given is read.
export function readCompared(given: Partial<Reads> = {}): Read {
  const read = comparedOf(readsOf(given));

  if (read === undefined) {
    throw new Error("What's compared isn't read.");
  }

  return read;
}

// What a comparison with these uncommitted and committed files has, of all the branch's commits,
// with what's given selected.
export function comparedWith(
  uncommitted: { modified: string[]; untracked: string[]; staged: string[] },
  committed: readonly string[],
  selected: Selected,
): Read {
  return readCompared({
    changes: { ...uncommitted, head: fixLogin.commit },
    files: { isPending: false, data: committed.map(committedFile) },
    selected,
  });
}
