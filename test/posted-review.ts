import type { RpcOutput } from "@getpaseo/plugin";

import { git } from "../server/git";
import { storesFrom } from "../server/snapshots";
import type { Mark } from "../shared/review";
import type { reviewedRpc, ReviewStart } from "../shared/snapshots";
import { branchAt, commit, hashOf, startOn } from "./commits";
import { bothPaths, listFiles } from "./committed";
import { put } from "./pulled";
import type { Files } from "./pulled";
import { runGit } from "./repository";
import { readSince } from "./snapshots";

// What the changes since the first of the reviews that can be read go between, with those marked
// since.
export async function sinceOf(
  directory: string,
  starts: ReviewStart[],
  marks: Mark[] = [],
): Promise<RpcOutput<typeof reviewedRpc>["since"]> {
  const { since } = await readSince({ directory, starts, marks });

  return since;
}

// A review of the commit, of a pull request into `main`, whose branch is at the commit on GitHub, or
// at another, where one's given.
export function reviewOf(
  directory: string,
  reviewed: string,
  head = reviewed,
  review = "PRR_1",
): ReviewStart {
  return { review, commit: reviewed, base: hashOf(directory, "main"), head };
}

// The files changed since the review of the commit, both paths of a renamed one, or null where what's
// changed since it can't be read.
export async function changedSince(
  directory: string,
  reviewed: string,
  head?: string,
  review?: string,
): Promise<string[] | null> {
  const since = await sinceOf(directory, [reviewOf(directory, reviewed, head, review)]);
  const files = since === null ? null : await listFiles(directory, since.from, since.now);

  return files && bothPaths(files);
}

// The file as what's changed since the review of the commit goes from has it: none where it has none.
export async function fromReview(
  directory: string,
  reviewed: string,
  path: string,
  marks?: Mark[],
): Promise<string | undefined> {
  const since = await sinceOf(directory, [reviewOf(directory, reviewed)], marks);
  const from = String(since?.from);
  const alternates = await storesFrom(directory, from);

  const [content] = await Promise.allSettled([
    git(directory, "cat-file", ["blob", `${from}:${path}`], [], { alternates }),
  ]);

  return content.status === "fulfilled" ? content.value.toString() : undefined;
}

// Commits the files on `main`, and then what the pull request changes of them on `branch`, and gives
// the commit it's reviewed at.
export function reviewedAt(repository: string, files: Files, changed: Files): string {
  startOn(repository, "main");
  put(repository, files);
  commit(repository);
  branchAt(repository, "branch");
  put(repository, changed);

  return commit(repository);
}

// Commits the changes on `main`, and has `branch` be there, with the changes in one commit, as once
// it's rebased and they're squashed.
export function rebase(repository: string, onMain: Files, changed: Files): void {
  runGit(repository, ["checkout", "--quiet", "main"]);
  put(repository, onMain);
  commit(repository);
  branchAt(repository, "branch");
  put(repository, changed);
  commit(repository);
}
