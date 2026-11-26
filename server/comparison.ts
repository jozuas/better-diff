import { readFile } from "node:fs/promises";

import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { z } from "zod";

import { compared } from "../shared/comparison";
import type { Compared, branchesRpc, comparisonRpc } from "../shared/comparison";
import { distanceBetween, hashOf, mergeBaseOf, namedCommit } from "./commits";
import { git } from "./git";
import { nameOf, refsOf, worktreeOf } from "./refs";
import type { Ref } from "./refs";
import { gitPathOf } from "./repository";

// What Paseo keeps of a worktree it made, in a file in the worktree's git directory, as its version
// 2 has it: the branch it made the worktree from, or the one picked as its base in Paseo since, by
// its full name.
const paseoWorktree = z.object({ version: z.literal(2), baseRef: z.string() });

// The base Paseo keeps for the worktree, if it keeps one: none for a worktree it didn't make, or
// where the file isn't as version 2 has it.
async function paseoBaseOf(directory: string): Promise<string | undefined> {
  try {
    const kept = await readFile(await gitPathOf(directory, "paseo/worktree.json"));

    return paseoWorktree.parse(JSON.parse(kept.toString())).baseRef;
  }
  // Stryker disable next-line BlockStatement: an empty catch has it return undefined all the same.
  catch {
    return undefined;
  }
}

// The branch checked out, by its full name, or none while HEAD names a commit.
async function checkedOut(directory: string): Promise<string | null> {
  const output = await git(directory, "symbolic-ref", ["--quiet", "HEAD"]);
  const printed = output.toString().trim();

  return printed === "" ? null : printed;
}

function comparedRef({ ref, commit }: Ref): Compared {
  return { name: nameOf(ref), ref, commit };
}

// The commit with the hash, as one of the two compared, if the repository has it.
async function comparedCommit(directory: string, hash: string): Promise<Compared | undefined> {
  const commit = await namedCommit(directory, hash);

  return commit === undefined ? undefined : { name: commit.short, ref: null, commit: commit.hash };
}

// The worktree's HEAD: the branch checked out, with the commit it's at, if it has one, or the
// commit HEAD names, which it does while it names no branch.
async function worktreeOn(directory: string): Promise<Compared> {
  const ref = await checkedOut(directory);

  if (ref === null) {
    return compared.parse(await comparedCommit(directory, "HEAD"));
  }

  const commit = await hashOf(directory, "HEAD");

  return { name: nameOf(ref), ref, commit: commit ?? null };
}

// What a tab picked, as one of the two compared, if the repository still has it: a branch by its
// full name, or a commit by its hash.
async function pickedOf(
  directory: string,
  refs: readonly Ref[],
  picked: string | null,
): Promise<Compared | undefined> {
  if (picked === null) {
    return undefined;
  }

  if (!picked.startsWith("refs/")) {
    const commit = await comparedCommit(directory, picked);

    return commit;
  }

  const ref = refs.find((branch) => branch.ref === picked);

  return ref === undefined ? undefined : comparedRef(ref);
}

// The branches the default base is the first of that the repository has, after the one Paseo keeps
// and the one the remote's HEAD names.
const usualBases = [
  "refs/remotes/origin/main",
  "refs/remotes/origin/master",
  "refs/heads/main",
  "refs/heads/master",
];

// The base until one is picked: the first of those the repository has, other than the branch
// checked out, of the one Paseo keeps for the worktree, the remote's default branch, and the usual
// ones.
function defaultBaseOf(
  refs: readonly Ref[],
  paseoBase: string | undefined,
  checkedOutRef: string | null,
): Compared | undefined {
  const remoteHead = refs.find(({ ref }) => ref === "refs/remotes/origin/HEAD");

  const [first] = [paseoBase, remoteHead?.names, ...usualBases].flatMap((candidate) =>
    candidate === checkedOutRef ? [] : refs.filter(({ ref }) => ref === candidate),
  );

  return first === undefined ? undefined : comparedRef(first);
}

// Where a comparison of the two starts from, and how many commits each has that the other hasn't:
// none, and no commits, while either has no commit.
async function between(directory: string, base: string | null, head: string | null) {
  if (base === null || head === null) {
    return { mergeBase: null, ahead: 0, behind: 0 };
  }

  const [mergeBase, distance] = await Promise.all([
    mergeBaseOf(directory, base, head),
    distanceBetween(directory, head, base),
  ]);

  return { mergeBase, ahead: distance.one, behind: distance.other };
}

// Whether the one picked is the branch the worktree has checked out.
function isCheckedOut({ ref }: Compared, worktree: Compared): boolean {
  return ref !== null && ref === worktree.ref;
}

// What the commits' groups and the two compared change with, besides HEAD: each branch's commit,
// and the base Paseo keeps for the worktree.
export async function comparedSources(directory: string): Promise<string> {
  const [refs, paseoBase] = await Promise.all([
    git(directory, "for-each-ref", [
      "--format=%(refname) %(objectname) %(symref)",
      "refs/heads",
      "refs/remotes",
    ]),
    paseoBaseOf(directory),
  ]);

  return JSON.stringify([refs.toString(), paseoBase]);
}

export async function readComparison({
  directory,
  base: pickedBase,
  head: pickedHead,
}: RpcInput<typeof comparisonRpc>): Promise<RpcOutput<typeof comparisonRpc>> {
  const [refs, worktree, paseoBase] = await Promise.all([
    refsOf(directory),
    worktreeOn(directory),
    paseoBaseOf(directory),
  ]);

  const [head, base] = await Promise.all([
    pickedOf(directory, refs, pickedHead),
    pickedOf(directory, refs, pickedBase),
  ]);

  // The branch checked out is the worktree.
  const otherHead = head === undefined || isCheckedOut(head, worktree) ? null : head;
  const defaultBase = defaultBaseOf(refs, paseoBase, worktree.ref) ?? null;
  const comparedWith = base ?? defaultBase;

  return {
    worktree,
    head: otherHead,
    base: comparedWith,
    basePicked: base !== undefined,
    defaultBase,
    ...(await between(directory, comparedWith?.commit ?? null, (otherHead ?? worktree).commit)),
  };
}

export async function listBranches({
  directory,
}: RpcInput<typeof branchesRpc>): Promise<RpcOutput<typeof branchesRpc>> {
  const refs = await refsOf(directory);

  return {
    // A remote's HEAD only names another branch.
    branches: refs
      .filter(({ names }) => names === "")
      .map((ref) => ({
        ref: ref.ref,
        name: nameOf(ref.ref),
        commit: ref.commit,
        subject: ref.subject,
        committed: ref.committed,
        worktree: worktreeOf(ref),
      })),
  };
}
