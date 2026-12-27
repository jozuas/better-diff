import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { readComparison } from "../server/comparison";
import { readVersion } from "../server/versions";
import { comparisonRpc } from "../shared/comparison";
import type { Pickable, PullCommits } from "../shared/comparison";
import type { Bases } from "../shared/kept-base";
import type { PullRequest } from "../shared/pull-request";
import { commit } from "./commits";
import { runGit } from "./repository";

// Reads the comparison of what's picked, or else of the default base and the worktree, with the
// bases the workspace keeps and its pull request, if any, and where that is on GitHub, as the RPC's
// schemas take and give it.
export async function compare(
  directory: string,
  {
    base = "default",
    head = "worktree",
    bases = {},
    pullRequest = null,
    pullCommits = null,
  }: {
    base?: Pickable;
    head?: Pickable;
    bases?: Bases;
    pullRequest?: PullRequest | null;
    pullCommits?: PullCommits | null;
  } = {},
): ReturnType<typeof readComparison> {
  const given = { bases, pullRequest, pullCommits };
  const input = comparisonRpc.input.parse({ directory, base, head, ...given });
  const comparison = await readComparison(input);

  return comparisonRpc.output.parse(comparison);
}

// The version changes.watch tells of for the repository's commits and branches, as they are now.
export async function commitsNow(directory: string): Promise<string> {
  const { commits } = await readVersion({ directory });

  return commits;
}

// A commit's hash as git abbreviates it.
export function shortOf(repository: string, revision: string): string {
  return runGit(repository, ["rev-parse", "--short", revision]).trim();
}

// Writes what Paseo keeps of a worktree it made, in the worktree's git directory.
export function keepForPaseo(repository: string, kept: string): void {
  const path = resolve(
    repository,
    runGit(repository, ["rev-parse", "--git-path", "paseo/worktree.json"]).trim(),
  );

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, kept);
}

// Has Paseo keep the branch, by its full name, as the worktree's base.
export function keepPaseoBase(repository: string, baseRef: string): void {
  keepForPaseo(repository, JSON.stringify({ version: 2, baseRefName: "kept", baseRef }));
}

// The branches a default base can be, in the order they're tried: the one Paseo keeps, the one the
// remote's HEAD names, and the usual ones.
export const baseCandidates = [
  "refs/remotes/origin/kept-by-paseo",
  "refs/remotes/origin/trunk",
  "refs/remotes/origin/main",
  "refs/remotes/origin/master",
  "refs/heads/main",
  "refs/heads/master",
];

// Sets up a repository with the branches at commits of their own, `work` checked out, Paseo keeping
// the first of the candidates as the worktree's base, and the remote's HEAD naming the second.
export function withCandidates(repository: string, branches: readonly string[]): void {
  runGit(repository, ["symbolic-ref", "HEAD", "refs/heads/work"]);
  commit(repository, "Shared");

  for (const ref of branches) {
    runGit(repository, ["update-ref", ref, commit(repository, ref)]);
  }

  runGit(repository, ["reset", "--quiet", "--hard", `HEAD~${branches.length}`]);
  keepPaseoBase(repository, "refs/remotes/origin/kept-by-paseo");
  runGit(repository, ["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk"]);
}
