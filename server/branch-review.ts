import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { z } from "zod";

import type { branchReviewRpc } from "../shared/branch-review";
import { compared, hash } from "../shared/comparison";
import { listCommittedFiles, readOfEach } from "./committed";
import { readComparison } from "./comparison";
import { diffOf } from "./diff";

// A comparison of the branch checked out with a base it left: the two have a commit in common.
const leftBase = z.object({
  base: compared,
  mergeBase: hash,
  worktree: z.object({ commit: hash }),
});

type LeftBase = z.infer<typeof leftBase>;

type Input = RpcInput<typeof branchReviewRpc>;

// The branch checked out compared with the base it's reviewed against, the default one, if it left
// it.
async function comparedToReview({
  directory,
  bases,
  pullRequest,
}: Omit<Input, "paths">): Promise<LeftBase | undefined> {
  const given = { directory, bases, pullRequest };

  // Stryker disable next-line StringLiteral: anything else that names neither a branch nor a commit is compared as the default base and the worktree are.
  const comparison = await readComparison({ ...given, base: "default", head: "worktree" });

  return leftBase.safeParse(comparison).data;
}

export async function readBranch({
  directory,
  paths,
  hideWhitespace,
  ...given
}: Input): Promise<RpcOutput<typeof branchReviewRpc>> {
  const comparison = await comparedToReview({ directory, ...given });

  if (comparison === undefined) {
    return { branch: null };
  }

  const { base, mergeBase: from, worktree } = comparison;
  const to = worktree.commit;
  const { files } = await listCommittedFiles({ directory, from, to });

  const read = await readOfEach(
    directory,
    { options: [from, to] },
    files.filter(({ path }) => paths.includes(path)),
    hideWhitespace,
    diffOf,
  );

  return {
    branch: {
      base: base.name,
      files: read.flatMap((file) =>
        "error" in file
          ? []
          : [
              {
                path: file.path,
                hunks: file.read.hunks.map((hunk) => ({
                  ...hunk,
                  lines: hunk.lines.map((line) => ({ ...line, runs: [] })),
                })),
              },
            ],
      ),
    },
  };
}
