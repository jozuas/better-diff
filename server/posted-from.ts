import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";

import { git } from "./git";
import { ownPathOf } from "./snapshots";

// The file with a line for each review posted to GitHub from the worktree: its ID there, and the commit
// HEAD was at, which the review is of as far as whoever wrote it could read here.
async function listIn(directory: string): Promise<string> {
  const list = await ownPathOf(directory, "posted");

  return list;
}

// Keeps which commit HEAD is at, as the review with GitHub's ID is about to be posted.
export async function keepPostedFrom(directory: string, review: string): Promise<void> {
  const list = await listIn(directory);
  const head = await git(directory, "rev-parse", ["--verify", "HEAD"]);

  await mkdir(dirname(list), { recursive: true });
  await appendFile(list, `${review} ${head.toString()}`);
}

// The commit HEAD was at as the review with GitHub's ID was last posted from the worktree, if it was.
export async function postedFrom(directory: string, review: string): Promise<string | undefined> {
  // Stryker disable next-line StringLiteral: no review has the ID that's there instead.
  const list = await readFile(await listIn(directory), "utf8").catch(() => "");
  const posted = list.split("\n").map((line) => line.split(" "));

  return posted.findLast(([id]) => id === review)?.[1];
}
