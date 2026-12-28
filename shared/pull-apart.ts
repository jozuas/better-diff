import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

import { hash } from "./comparison";

// How many commits HEAD and the pull request's branch on GitHub each have that the other hasn't, but
// for those of its base.
const pullApart = z.object({
  // The branch's on GitHub that HEAD hasn't.
  behind: z.int().nonnegative(),
  // HEAD's that the branch on GitHub hasn't, nor had once they were pushed, as the remote's branch here
  // has it.
  ahead: z.int().nonnegative(),
  // Where the commits that differ are ones that were rewritten, as by an amend or a rebase: `here`, where
  // HEAD's branch has been at the one the branch on GitHub is at still, and has others in place of some
  // of its, or `onGitHub`, where the branch there was, as the remote's branch here had it, at commits HEAD
  // has.
  rewritten: z.enum(["here", "onGitHub"]).exactOptional(),
});

export type PullApart = z.infer<typeof pullApart>;

// The commits HEAD is at, and the remote's branch that the one checked out is pushed to, as last fetched
// or pushed: none where there's no such commit here.
const branchAt = z.object({
  // The one checked out, or being rebased, by its full name, if one is.
  branch: z.string().nullable(),
  here: hash.nullable(),
  pushed: hash.nullable(),
  // Whether that remote is `origin`, the only one Paseo fetches from by itself.
  isOrigins: z.boolean(),
});

export type BranchAt = z.infer<typeof branchAt>;

export const pullApartRpc = defineRpc({
  name: "pull-request.apart",
  // The commits the pull request's branch, and its base, are at on GitHub.
  input: z.object({ directory: z.string(), head: hash, base: hash }),
  output: z.object({
    // None where the repository hasn't the branch's commit.
    apart: pullApart.nullable(),
    at: branchAt,
  }),
});
