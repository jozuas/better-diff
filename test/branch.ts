import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";

import { readBranch } from "../server/branch-review";
import { branchReviewRpc } from "../shared/branch-review";
import { branchAt, startOn } from "./commits";
import { canCoexist } from "./file-names";
import { runGit } from "./repository";
import { file, setUp } from "./staging";
import type { File } from "./staging";

type Branch = NonNullable<RpcOutput<typeof branchReviewRpc>["branch"]>;

// Reads how the branch checked out changes the files at the paths since it left the default base, as
// the bases and the pull request given have it be, as the RPC's schemas take and give it.
export async function readBranchOf(
  directory: string,
  paths: readonly string[],
  hideWhitespace = false,
  given: Partial<
    Pick<RpcInput<typeof branchReviewRpc>, "bases" | "pullRequest" | "pullCommits">
  > = {},
): Promise<Branch | null> {
  const none = { bases: {}, pullRequest: null, pullCommits: null };
  const input = { directory, paths, hideWhitespace, ...none, ...given };
  const read = await readBranch(branchReviewRpc.input.parse(input));

  return branchReviewRpc.output.parse(read).branch;
}

// Files as a branch changes them: each one's `head` version is the one the branch left its base with,
// its `index` version the one the branch has committed, and its `worktree` version the one it has
// since.
export const branchFiles: fc.Arbitrary<File[]> = fc
  .uniqueArray(file, { minLength: 1, maxLength: 4, selector: ({ path }) => path })
  .filter((files) => canCoexist(files.map(({ path }) => path)));

// Commits the files as the branch left `origin/main` with them, and then on the branch, as it has
// changed them, and leaves them uncommitted as they are since. The base has moved on since then, to
// the files as the branch has them, so that only a diff from where the branch left it shows what the
// branch changed.
export function commitOnBranch(
  repository: string,
  files: readonly File[],
  algorithm: string,
): void {
  startOn(repository, "main");
  setUp(repository, files, algorithm);
  branchAt(repository, "work");
  runGit(repository, ["commit", "--quiet", "--allow-empty", "--message", "Work"]);

  const moved = ["commit-tree", "HEAD^{tree}", "-p", "main", "-m", "The same"];

  runGit(repository, ["update-ref", "refs/remotes/origin/main", runGit(repository, moved).trim()]);
}
