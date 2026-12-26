import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { RequestListener } from "node:http";
import { join } from "node:path";

import { z } from "zod";

import { inDirectory, inRepository, runGit } from "./repository";

// The pull request's repository, as the plugin names it.
export const pullRequest = { host: "github.com", repository: "owner/name" };

// The URL the plugin fetches the pull request's commits from.
export const pullUrl = "https://github.com/owner/name.git";

// Has git take the URL of any repository on the host for one under the address.
export function insteadOfHost(repository: string, address: string): void {
  runGit(repository, ["config", `url.${address}.insteadOf`, "https://github.com/"]);
}

// Commits a tree of its own in the bare repository, after the parents, and gives its hash. No ref
// has it.
export function commitIn(remote: string, content: string, parents: readonly string[] = []): string {
  const blob = runGit(remote, ["hash-object", "-w", "--stdin"], content).trim();
  const tree = runGit(remote, ["mktree"], `100644 blob ${blob}\ta.txt\n`).trim();

  return runGit(remote, [
    "commit-tree",
    tree,
    ...parents.flatMap((parent) => ["-p", parent]),
    "-m",
    content,
  ]).trim();
}

// Runs the test with a bare repository that stands for the pull request's on the host, a repository
// whose git takes it for that, and the address of its host.
export async function withPullRemote(
  test: (remote: string, repository: string, address: string) => Promise<void>,
): Promise<void> {
  await inDirectory(async (directory) => {
    const remote = join(directory, "owner", "name.git");

    runGit(directory, ["init", "--quiet", "--bare", "--initial-branch=main", remote]);

    const address = `file://${directory}/`;

    await inRepository(async (repository) => {
      insteadOfHost(repository, address);
      await test(remote, repository, address);
    });
  });
}

// Every file of the repository's git directory, but its packs, with what it has, which fetching
// commits leaves as it is.
export function besidePacks(repository: string): Map<string, string> {
  const git = join(repository, ".git");

  const paths = readdirSync(git, { recursive: true, withFileTypes: true }).flatMap((entry) =>
    entry.isFile() ? [join(entry.parentPath, entry.name)] : [],
  );

  return new Map(
    paths
      .filter((path) => !path.startsWith(join(git, "objects", "pack")))
      .toSorted()
      .map((path) => [path.slice(git.length), readFileSync(path, "latin1")]),
  );
}

// The group of the test's own process, which a terminal it's run in belongs to.
export function processGroup(): string {
  return execFileSync("ps", ["-o", "pgid=", "-p", String(process.pid)], {
    encoding: "utf8",
  }).trim();
}

// Runs the test with an HTTP server that answers as told, at an address with a path after it, which
// git may ask for as long as the test runs.
export async function withServer(
  answer: RequestListener,
  test: (address: string) => Promise<void>,
): Promise<void> {
  const server = createServer(answer);

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const { port } = z.object({ port: z.int() }).parse(server.address());
  const allowed = process.env["GIT_ALLOW_PROTOCOL"];

  process.env["GIT_ALLOW_PROTOCOL"] = "file:ssh:http";

  try {
    await test(`http://127.0.0.1:${String(port)}/`);
  } finally {
    process.env["GIT_ALLOW_PROTOCOL"] = allowed;
    server.closeAllConnections();
    server.close();
  }
}
