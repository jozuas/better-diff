import { execFileSync } from "node:child_process";
import { rmSync, utimesSync } from "node:fs";
import { join } from "node:path";

import { readFetched } from "../server/fetched";
import { fetchedRpc } from "../shared/comparison";
import { startOn } from "./commits";
import { inDirectory, inRepository, runGit } from "./repository";

// When the remote branch was last fetched, and from which remote, if anything says it was.
export async function lastFetched(
  directory: string,
  ref: string,
): Promise<Awaited<ReturnType<typeof readFetched>>["fetched"]> {
  const read = await readFetched(fetchedRpc.input.parse({ directory, ref }));

  return fetchedRpc.output.parse(read).fetched;
}

// Runs git at the time, in seconds since 1970, which its reflogs then have.
export function gitAt(repository: string, time: number, args: readonly string[]): void {
  execFileSync("git", args, {
    cwd: repository,
    env: { ...process.env, GIT_COMMITTER_DATE: `@${time} +0000` },
    stdio: "pipe",
  });
}

// Has the branch of the repository, a bare one, be at a new commit.
export function moveIn(remote: string, branch: string): void {
  const tree = runGit(remote, ["mktree"]).trim();
  const message = `Move ${branch} from ${runGit(remote, ["for-each-ref"])}`;
  const moved = runGit(remote, ["commit-tree", tree, "-m", message]).trim();

  runGit(remote, ["update-ref", `refs/heads/${branch}`, moved]);
}

// The path of the remote with the name in the directory of a repository's remotes.
export function remoteIn(remotes: string, name: string): string {
  return join(remotes, `${name}.git`);
}

// Runs the test in a repository that has each of the remotes, bare ones with a `main` and a `side`
// in a directory of theirs, and has fetched them, without anything saying so.
export async function withRemotes(
  names: readonly string[],
  run: (repository: string, remotes: string) => Promise<void>,
): Promise<void> {
  await inDirectory(async (directory) => {
    await inRepository(async (repository) => {
      startOn(repository, "work");

      for (const name of names) {
        runGit(repository, [
          "init",
          "--quiet",
          "--bare",
          "--initial-branch=main",
          remoteIn(directory, name),
        ]);
        moveIn(remoteIn(directory, name), "main");
        moveIn(remoteIn(directory, name), "side");
        runGit(repository, ["remote", "add", name, remoteIn(directory, name)]);
        runGit(repository, ["-c", "core.logAllRefUpdates=false", "fetch", "--quiet", name]);
      }

      rmSync(join(repository, ".git", "FETCH_HEAD"));
      await run(repository, directory);
    });
  });
}

// Has what the last fetch in the worktree wrote be written at the time, in seconds since 1970.
export function writtenAt(worktree: string, time: number): void {
  const path = runGit(worktree, [
    "rev-parse",
    "--path-format=absolute",
    "--git-path",
    "FETCH_HEAD",
  ]);

  utimesSync(path.trim(), time, time);
}

// Has nothing but the reflogs say what was fetched when.
export function forget(repository: string): void {
  rmSync(join(repository, ".git", "FETCH_HEAD"), { force: true });
}
