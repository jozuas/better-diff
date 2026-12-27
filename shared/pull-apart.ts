import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

import { hash } from "./comparison";

// How many commits HEAD and the pull request's branch on GitHub each have that the other hasn't, but
// for those of its base.
const pullApart = z.object({
  // The branch's on GitHub that HEAD hasn't.
  behind: z.int().nonnegative(),
  // HEAD's that the branch on GitHub hasn't.
  ahead: z.int().nonnegative(),
});

export type PullApart = z.infer<typeof pullApart>;

export const pullApartRpc = defineRpc({
  name: "pull-request.apart",
  // The commits the pull request's branch, and its base, are at on GitHub.
  input: z.object({ directory: z.string(), head: hash, base: hash }),
  // None where the repository hasn't the branch's commit.
  output: z.object({ apart: pullApart.nullable() }),
});
