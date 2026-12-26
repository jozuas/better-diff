import { fileVersions } from "./file-contents";
import type { FileVersions } from "./file-contents";
import { deleteFile, runGit, writeFile } from "./repository";

// A file's versions in HEAD, in the index and in the worktree, each of which has the file.
export type EveryVersion = { [Tree in keyof FileVersions]: Buffer };

export const everyVersion = fileVersions.filter(
  (versions): versions is EveryVersion =>
    versions.head !== undefined && versions.index !== undefined && versions.worktree !== undefined,
);

// The path the index has a file at, and the one the worktree has it at, moved there without git.
export interface Moved {
  index: string;
  worktree: string;
}

// Has the file HEAD has at the first of the paths staged as the index's version, and then moved
// without git to the second, as the worktree's version.
export function stagedThenMoved(
  repository: string,
  paths: readonly string[],
  versions: EveryVersion,
): Moved {
  const [index = "", worktree = ""] = paths;

  writeFile(repository, index, versions.index);
  runGit(repository, ["add", "--", index]);
  deleteFile(repository, index);
  writeFile(repository, worktree, versions.worktree);

  return { index, worktree };
}

// Has the file HEAD has at the first of the paths renamed in the index to the second, as the index's
// version, and then moved again without git to the third, as the worktree's version.
export function renamedThenMoved(
  repository: string,
  paths: readonly string[],
  versions: EveryVersion,
): Moved {
  const [head = "", index = "", worktree = ""] = paths;

  deleteFile(repository, head);
  writeFile(repository, index, versions.index);
  runGit(repository, ["add", "--all", "--", head, index]);
  deleteFile(repository, index);
  writeFile(repository, worktree, versions.worktree);

  return { index, worktree };
}
