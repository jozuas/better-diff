import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

import { diff, hideWhitespace } from "./diff";

// A commit's name, in full, which names nothing else to git, as an option would.
const hash = z.string().regex(/^[0-9a-f]+$/u);

// A branch, by its full name, as `refs/remotes/origin/main`, or a commit, by its hash: what a tab
// keeps of a base or a head it picked.
const picked = z.union([z.string().regex(/^refs\/./u), hash]);

// One of the two a comparison is of.
export const compared = z.object({
  // As the bar names it: a branch by its name, a remote one with its remote, as `origin/main`, and
  // a commit by its hash as git abbreviates it.
  name: z.string(),
  // A branch's full name. None for a commit, as a detached HEAD is at.
  ref: z.string().nullable(),
  // None while it has none, as HEAD has in a new repository or on an orphan branch.
  commit: hash.nullable(),
});

export type Compared = z.infer<typeof compared>;

export const comparisonRpc = defineRpc({
  name: "comparison.read",
  input: z.object({
    directory: z.string(),
    // What the tab picked of each, if anything: without one, the base is the default one and the
    // head is the worktree.
    base: picked.nullable(),
    head: picked.nullable(),
  }),
  output: z.object({
    // The worktree's HEAD: the branch checked out, or the commit it's detached at.
    worktree: compared,
    // The head picked, or none where it's the worktree: none was picked, the repository no longer
    // has the one picked, or it's the branch checked out.
    head: compared.nullable(),
    // The base picked, or else the default one, or none where the repository has neither.
    base: compared.nullable(),
    // Whether the base is the one picked, rather than the default one.
    basePicked: z.boolean(),
    // The base until one is picked: the first of those the repository has, other than the branch
    // checked out, of the one Paseo keeps for the worktree, the remote's default branch, and
    // `origin/main`, `origin/master`, `main` and `master`.
    defaultBase: compared.nullable(),
    // Where the comparison starts from, as `git diff base...head` does: none without a base, while
    // the head has no commit, or where the two have no common history.
    mergeBase: hash.nullable(),
    // How many commits the head has that the base hasn't, and the base that the head hasn't. Both 0
    // without a base, or while the head has no commit.
    ahead: z.int().nonnegative(),
    behind: z.int().nonnegative(),
  }),
});

const commit = z.object({
  hash,
  // As git abbreviates it.
  short: z.string(),
  subject: z.string(),
  // The author's name, as the repository's mailmap has it.
  author: z.string(),
  // When its author wrote it, in seconds since 1970, which `git log` dates a commit by: a commit
  // rebased or amended keeps it.
  authored: z.int(),
});

export type Commit = z.infer<typeof commit>;

// The commits a group lists: those the one has that the other hasn't, as `git log other..one` lists
// them, or all the one has, without another.
const range = { to: hash, not: hash.nullable() };

export const commitsRpc = defineRpc({
  name: "commits.list",
  input: z.object({
    directory: z.string(),
    ...range,
    // How many to list at most, from the newest.
    limit: z.int().positive(),
  }),
  output: z.object({
    commits: z.array(commit),
    // Whether the range has more than those listed.
    more: z.boolean(),
  }),
});

export const commitRpc = defineRpc({
  name: "commits.read",
  input: z.object({ directory: z.string(), hash, ...range }),
  output: z.object({
    // None where the range hasn't the commit, as once it's amended or rebased, or the repository
    // no longer has it.
    commit: commit
      .extend({
        // All of its message, without the newlines it ends with.
        message: z.string(),
        // The block of trailers git finds at the message's end, as `Co-Authored-By: …`, as the
        // message has it, or nothing where it ends with none.
        trailers: z.string(),
        // When it was committed, in seconds since 1970.
        committed: z.int(),
        // Its first parent, which its files' diffs go from: none for a commit without one, whose
        // files are all new.
        parent: hash.nullable(),
        // All of its parents, as git abbreviates them, the first first.
        parents: z.array(z.string()),
      })
      .nullable(),
  }),
});

// The commits a committed diff goes between: from none, every file the other has is new.
const between = { from: hash.nullable(), to: hash };

const committedFile = z.object({
  path: z.string(),
  // The path it was renamed from, where git finds the rename.
  renamedFrom: z.string().nullable(),
  // Whether it's a submodule in either of the two, whose change is of the commit it's at.
  submodule: z.boolean(),
});

export type CommittedFile = z.infer<typeof committedFile>;

export const committedFilesRpc = defineRpc({
  name: "commits.files",
  input: z.object({ directory: z.string(), ...between }),
  // The files that differ between the two, as `git diff` lists them, a renamed one once, by its new
  // path.
  output: z.object({ files: z.array(committedFile) }),
});

export const committedCountsRpc = defineRpc({
  name: "commits.counts",
  input: z.object({ directory: z.string(), ...between }),
  // How many files differ between the two, as commits.files lists them, and how many lines their
  // diffs add and remove, as `git diff --numstat` counts them: none of a binary file's.
  output: z.object({
    files: z.int().nonnegative(),
    added: z.int().nonnegative(),
    removed: z.int().nonnegative(),
  }),
});

// Whether to say how the review numbers the lines of the version the diffs go to, as their
// `uncommitted` has it: while the head compared is the worktree, whose lines can be commented on.
const commentable = z.boolean().optional();

// A committed file's diff, as diff.read reads an uncommitted one's, with how the review numbers the
// lines of the version it goes to, where that's asked for, and the diff goes to the commit HEAD is
// at.
export const committedDiffRpc = defineRpc({
  name: "commits.diff",
  input: z.object({
    directory: z.string(),
    ...between,
    file: committedFile,
    expand: z.boolean().optional(),
    entire: z.boolean().optional(),
    hideWhitespace,
    commentable,
  }),
  output: diff,
});

// The most committed files whose diffs one view reads.
export const mostCommittedFiles = 100;

// The diffs of the committed files, as diff.read-group reads a group's.
export const committedDiffsRpc = defineRpc({
  name: "commits.diffs",
  input: z.object({
    directory: z.string(),
    ...between,
    files: z.array(committedFile).max(mostCommittedFiles).readonly(),
    hideWhitespace,
    commentable,
  }),
  output: z.object({
    files: z.array(
      z.union([
        diff.extend({ path: z.string() }),
        z.object({ path: z.string(), error: z.string() }),
      ]),
    ),
  }),
});

const branch = z.object({
  // Its full name, as `refs/remotes/origin/main`.
  ref: z.string(),
  // Its name, a remote one's with its remote, as `origin/main`.
  name: z.string(),
  commit: hash,
  // Its last commit's subject, and when it was committed, in seconds since 1970.
  subject: z.string(),
  committed: z.int(),
  // The name of the directory of the worktree that has it checked out, if one has.
  worktree: z.string().nullable(),
});

export type Branch = z.infer<typeof branch>;

export const branchesRpc = defineRpc({
  name: "branches.list",
  input: z.object({ directory: z.string() }),
  // The repository's branches, local and remote ones, but for a remote's `HEAD`, which only names
  // another, the most recently committed to first.
  output: z.object({ branches: z.array(branch) }),
});

export const distanceRpc = defineRpc({
  name: "branches.distance",
  input: z.object({ directory: z.string(), of: hash, from: hash }),
  // How many commits the one has that the other hasn't, and the other that the one hasn't.
  output: z.object({ ahead: z.int().nonnegative(), behind: z.int().nonnegative() }),
});

export const resolveRpc = defineRpc({
  name: "commits.resolve",
  // What's typed in a picker, which can name a commit, as a hash, a tag or `HEAD~3` does.
  input: z.object({ directory: z.string(), text: z.string() }),
  // The commit it names, as `git rev-parse` reads it, if it names one.
  output: z.object({ commit: commit.nullable() }),
});
