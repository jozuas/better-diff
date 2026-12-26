import { join } from "node:path";

import { commit } from "./commits";
import type { PullWorld } from "./pull-world";
import { deleteFile, makeExecutable, runGit, writeFile } from "./repository";

// Files by their paths, with what each has, and none for one that isn't there.
export type Files = Readonly<Record<string, string | Buffer | undefined>>;

export function put(repository: string, files: Files): void {
  for (const [path, content] of Object.entries(files)) {
    if (content === undefined) {
      deleteFile(repository, path);
    } else {
      writeFile(repository, path, content);
    }
  }
}

// Commits the files, and then those the pull request changes, and gives the pull request's commit, which
// HEAD is at, and its base's.
export function pulled(
  repository: string,
  files: Files,
  changed: Files,
): Pick<PullWorld, "base" | "head"> {
  put(repository, files);

  const base = commit(repository, "Base");

  put(repository, changed);

  return { base, head: commit(repository, "Pull request") };
}

// The numbers up to the count, a line each, with some of the lines, by their numbers, as they're given.
export function lines(count: number, changed: Readonly<Record<number, string>> = {}): string {
  return Array.from({ length: count }, (_, at) => `${changed[at + 1] ?? at + 1}\n`).join("");
}

// Runs the shell's commands as git reads the index for the command, as another program does meanwhile:
// the first time it does, or each time.
export function meanwhile(
  repository: string,
  command: "diff" | "status",
  commands: string,
  times: "once" | "always" = "once",
): void {
  const script = [
    "#!/bin/sh",
    `ps -ww -o args= -p $PPID | grep -q ' ${command} ' || exit 1`,
    ...(times === "once" ? ["mkdir .git/ran 2> .git/errors || exit 1"] : []),
    commands,
    "exit 1",
  ];

  writeFile(repository, ".git/monitor", script.join("\n"));
  makeExecutable(repository, ".git/monitor");
  runGit(repository, ["config", "core.fsmonitor", join(repository, ".git", "monitor")]);
}
