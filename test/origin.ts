import { join } from "node:path";

import { branchAt, commit, hashOf, startOn } from "./commits";
import { runGit, writeFile } from "./repository";

// Has the repository's `origin` be an empty one on disk, which it can push to and fetch from. Gives
// where that is.
export function addOrigin(repository: string): string {
  const remote = join(repository, ".git", "origin.git");

  runGit(repository, ["init", "--quiet", "--bare", remote]);
  runGit(repository, ["remote", "add", "origin", remote]);

  return remote;
}

// Commits as many files as the count on the branch checked out, each new and by a name no other call's
// have, and gives the last commit's hash.
export function commitFiles(repository: string, name: string, count: number): string {
  for (let at = 0; at < count; at += 1) {
    writeFile(repository, `${name}-${at}.txt`, `${name} ${at}\n`);
    commit(repository, `${name} ${at}`);
  }

  return hashOf(repository, "HEAD");
}

// Has someone else push the revision over the branch in `origin`, which the repository hasn't heard of
// until it fetches.
export function pushedByAnother(repository: string, branch: string, revision: string): void {
  const pushed = `+${hashOf(repository, revision)}:refs/heads/${branch}`;

  runGit(join(repository, ".git", "origin.git"), ["fetch", "--quiet", repository, pushed]);
}

// Has `work` be checked out off `main`, with as many commits as each of the counts, those of the first
// two pushed, as `kept` and `old`.
export function pushWork(repository: string, kept: number, old: number): void {
  startOn(repository, "main");
  commit(repository, "Start");
  addOrigin(repository);
  branchAt(repository, "work");
  commitFiles(repository, "kept", kept);
  runGit(repository, ["branch", "kept"]);
  runGit(repository, ["push", "--quiet", "--set-upstream", "origin", "work"]);
  commitFiles(repository, "old", old);
  runGit(repository, ["push", "--quiet"]);
  runGit(repository, ["branch", "old"]);
}

// Has what's on the branch checked out from `kept` on be as many other commits, after as many more of
// the base's. Gives how many commits it has that it hadn't, as those kept are others on the base's.
export function rewrite(repository: string, count: number, onBase: number): number {
  const branch = runGit(repository, ["branch", "--show-current"]).trim();

  runGit(repository, ["checkout", "--quiet", "main"]);
  commitFiles(repository, "base", onBase);
  runGit(repository, ["checkout", "--quiet", branch]);
  runGit(repository, ["reset", "--quiet", "--hard", "kept"]);
  runGit(repository, ["rebase", "--quiet", "main"]);
  commitFiles(repository, "new", count);

  return Number(runGit(repository, ["rev-list", "--count", "kept..HEAD", "^main"]));
}
