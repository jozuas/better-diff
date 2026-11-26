import { basename } from "node:path";

import { z } from "zod";

import { git } from "./git";
import { recordsOf } from "./records";

// A branch, local or remote, as `git for-each-ref` lists it.
export interface Ref {
  // Its full name, as `refs/remotes/origin/main`.
  ref: string;
  commit: string;
  // The ref it only names, as a remote's `HEAD` names the remote's default branch, or empty.
  names: string;
  // The path of the worktree that has it checked out, or empty.
  worktree: string;
  // Its last commit's subject, and when it was committed, in seconds since 1970.
  subject: string;
  committed: number;
}

// What `git for-each-ref` prints of each branch, each after a NUL, so that the newline it ends each
// branch with ends the last, a number, which reads the same with it.
const fields = [
  "refname",
  "objectname",
  "symref",
  "worktreepath",
  "contents:subject",
  "committerdate:unix",
] as const;

const format = fields.map((field) => `%00%(${field})`).join("");

const printedRef = z
  .tuple([z.string(), z.string(), z.string(), z.string(), z.string(), z.coerce.number()])
  .transform(([ref, commit, names, worktree, subject, committed]) => ({
    ref,
    commit,
    names,
    worktree,
    subject,
    committed,
  }));

// The repository's branches, local and remote ones, the most recently committed to first.
export async function refsOf(directory: string): Promise<Ref[]> {
  const output = await git(directory, "for-each-ref", [
    "--sort=-committerdate",
    `--format=${format}`,
    "refs/heads",
    "refs/remotes",
  ]);

  // Before the first NUL is nothing.
  return recordsOf(output.toString().split("\0").slice(1), fields.length, printedRef);
}

const prefixes = ["refs/heads/", "refs/remotes/"];

// A branch's name, from its full one: a remote one's with its remote, as `origin/main`.
export function nameOf(ref: string): string {
  const prefix = prefixes.find((start) => ref.startsWith(start));

  return prefix === undefined ? ref : ref.slice(prefix.length);
}

// The name of the directory of the worktree that has the branch checked out, if one has.
export function worktreeOf({ worktree }: Ref): string | null {
  return worktree === "" ? null : basename(worktree);
}
