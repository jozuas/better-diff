import { readFile } from "node:fs/promises";

import { z } from "zod";

import { gitPathOf, paseoWorktreeFile } from "./repository";

// What Paseo keeps of a worktree it made, in a file in the worktree's git directory, as its
// versions 1 and 2 have it: the branch it made the worktree from, or the one picked as its base in
// Paseo since, by its full name, and by its name without `refs/heads/`, or a remote's prefix, alone
// where Paseo kept the worktree before it kept the full name. Paseo writes version 1 as it makes a
// worktree, and version 2 once it gives it a port of its own. A branch of a remote other than
// `origin`, as `upstream/main`, it keeps by the name it was picked by, without `refs/remotes/`.
const version = z.literal([1, 2]);

const withBase = z.object({
  version,
  baseRef: z
    .string()
    .transform((ref) => (ref.startsWith("refs/") ? ref : `refs/remotes/${ref}`))
    .optional(),
  baseRefName: z
    .string()
    .transform((name) => `refs/heads/${name}`)
    .optional(),
});

// Where Paseo made it from a pull request, that one's number, and the branch it's checked out as, by the
// name that has now.
const madeFor = z.object({
  version,
  changeRequestLookupTarget: z.object({
    changeRequestNumber: z.int().positive(),
    localBranchName: z.string(),
  }),
});

// What of it the schema reads: nothing for a worktree Paseo didn't make, or where the file isn't as the
// schema has it.
async function keptByPaseo<T>(directory: string, schema: z.ZodType<T>): Promise<T | undefined> {
  try {
    const kept = await readFile(await gitPathOf(directory, paseoWorktreeFile));

    return schema.parse(JSON.parse(kept.toString()));
  }
  // Stryker disable next-line BlockStatement: an empty catch has it return undefined all the same.
  catch {
    return undefined;
  }
}

// The base Paseo keeps for the worktree, by its full name, if it keeps one. Kept by its name alone, it's
// the local branch of that name, as Paseo takes it.
export async function paseoBaseOf(directory: string): Promise<string | undefined> {
  const kept = await keptByPaseo(directory, withBase);

  return kept?.baseRef ?? kept?.baseRefName;
}

// The number of the pull request that Paseo made the worktree from, if it did, while the branch is the
// one it's checked out as.
export async function madeForPull(directory: string, branch: string): Promise<number | undefined> {
  const { changeRequestLookupTarget: made } = (await keptByPaseo(directory, madeFor)) ?? {};

  return made?.localBranchName === branch ? made.changeRequestNumber : undefined;
}
