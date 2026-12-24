import type { Branch } from "../client/branch-review";
import type { MergeBase } from "../client/comments";

// Where the branch left `origin/main`.
export const mergeBase: MergeBase = { ref: "refs/remotes/origin/main", commit: "aaaa1111" };

// A file as the branch changes it: the hunks of its diff, with every line of HEAD's version where
// they haven't them all.
type Changed = Pick<Branch["files"][number], "path" | "hunks"> & { head?: readonly string[] };

// The branch, as read against `origin/main`, of the files.
export function branchOf(...files: readonly Changed[]): Branch {
  return {
    base: "origin/main",
    mergeBase,
    files: files.map(({ path, hunks, head = [] }) => ({
      path,
      hunks,
      contents: head.map((text) => ({ text, runs: [] })),
    })),
  };
}
