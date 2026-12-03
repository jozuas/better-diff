import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { runGit } from "./repository";

// The hash of the commit the revision names.
export function hashOf(repository: string, revision: string): string {
  return runGit(repository, ["rev-parse", "--verify", `${revision}^{commit}`]).trim();
}

interface Committing {
  // Seconds since 1970.
  committed?: number;
  authored?: number;
  author?: string;
}

// Commits everything in the worktree, or nothing where nothing changed, with the message, and
// returns the commit's hash.
export function commit(
  repository: string,
  message = "Commit",
  { committed = 946_684_800, authored = 946_684_800, author = "Test" }: Committing = {},
): string {
  runGit(repository, ["add", "--all"]);
  execFileSync(
    "git",
    ["commit", "--quiet", "--allow-empty", "--allow-empty-message", "--message", message],
    {
      cwd: repository,
      env: {
        ...process.env,
        GIT_COMMITTER_DATE: `@${committed} +0000`,
        GIT_AUTHOR_DATE: `@${authored} +0000`,
        GIT_AUTHOR_NAME: author,
      },
      stdio: "pipe",
    },
  );

  return hashOf(repository, "HEAD");
}

// Has the repository's first commit be on the branch with the name, rather than on the one git
// starts it on.
export function startOn(repository: string, name: string): void {
  runGit(repository, ["symbolic-ref", "HEAD", `refs/heads/${name}`]);
}

// Checks out a new branch with the name, at the revision.
export function branchAt(repository: string, name: string, revision = "HEAD"): void {
  runGit(repository, ["checkout", "--quiet", "-B", name, revision]);
}

// Has the remote branch, as a fetch leaves it, at the revision.
export function remoteBranch(repository: string, name: string, revision = "HEAD"): void {
  runGit(repository, ["update-ref", `refs/remotes/${name}`, hashOf(repository, revision)]);
}

// Commits the index with the subject, as the repository's first commit, under a signature nothing
// can check, and returns the commit's hash.
export function signedCommit(repository: string, subject: string): string {
  const tree = runGit(repository, ["write-tree"]).trim();
  const person = "Test <test@example.com> 946684800 +0000";

  const object = [
    `tree ${tree}`,
    `author ${person}`,
    `committer ${person}`,
    "gpgsig -----BEGIN SSH SIGNATURE-----",
    " unchecked",
    " -----END SSH SIGNATURE-----",
    "",
    subject,
    "",
  ].join("\n");

  const hash = runGit(repository, ["hash-object", "-t", "commit", "-w", "--stdin"], object).trim();

  runGit(repository, ["update-ref", "HEAD", hash]);

  return hash;
}

// Has the branch, by its full name, name a commit the repository hasn't, as one whose objects are
// lost does, and returns the hash it names. git itself refuses to make one.
export function danglingBranch(repository: string, ref: string): string {
  const hash = "1".repeat(40);
  const path = resolve(repository, runGit(repository, ["rev-parse", "--git-path", ref]).trim());

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${hash}\n`);

  return hash;
}
