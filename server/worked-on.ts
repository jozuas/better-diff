import { readFile } from "node:fs/promises";

import { gitPathOf } from "./repository";
import { detached } from "./status-fields";

const branches = "refs/heads/";

// Where git keeps the branch it rebases, by its full name, with each of the two ways it does.
const rebasedIn = ["rebase-merge/head-name", "rebase-apply/head-name"];

async function readName(directory: string, name: string): Promise<string> {
  const read = await readFile(await gitPathOf(directory, name), "utf8").catch(() => "");

  return read.trim();
}

// The branch the worktree's work is on, by its full name, given what HEAD names as git status's header
// has it: the one checked out, or while that's rebased, which has HEAD name a commit, still that one.
// None while HEAD is detached otherwise.
export async function workedOn(directory: string, named: string): Promise<string | null> {
  if (named !== detached) {
    return `${branches}${named}`;
  }

  const names = await Promise.all(
    rebasedIn.map(async (name) => {
      const read = await readName(directory, name);

      return read;
    }),
  );

  return names.find((name) => name.startsWith(branches)) ?? null;
}
