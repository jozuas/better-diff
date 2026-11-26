import { listCommittedFiles, readCommittedDiff, readCommittedDiffs } from "../server/committed";
import { committedDiffRpc, committedDiffsRpc, committedFilesRpc } from "../shared/comparison";
import type { CommittedFile } from "../shared/comparison";

// Lists the files between the two as the RPC's schemas take and give them.
export async function listFiles(
  directory: string,
  from: string | null,
  to: string,
): Promise<CommittedFile[]> {
  const listed = await listCommittedFiles(committedFilesRpc.input.parse({ directory, from, to }));

  return committedFilesRpc.output.parse(listed).files;
}

// A file that's neither renamed nor a submodule, as the files between two commits list it.
export function plainFile(path: string): CommittedFile {
  return { path, renamedFrom: null, submodule: false };
}

// Reads a committed file's diff as the RPC's schemas take and give it.
export async function readFileDiff(
  input: Parameters<typeof readCommittedDiff>[0],
): ReturnType<typeof readCommittedDiff> {
  const diff = await readCommittedDiff(committedDiffRpc.input.parse(input));

  return committedDiffRpc.output.parse(diff);
}

export async function readFileDiffs(
  input: Parameters<typeof readCommittedDiffs>[0],
): ReturnType<typeof readCommittedDiffs> {
  const diffs = await readCommittedDiffs(committedDiffsRpc.input.parse(input));

  return committedDiffsRpc.output.parse(diffs);
}

// Each path the files listed have in either of the two commits: a renamed file's two.
export function bothPaths(files: readonly CommittedFile[]): string[] {
  return files.flatMap(({ path, renamedFrom }) =>
    renamedFrom === null ? [path] : [renamedFrom, path],
  );
}

// The file at the path as the files listed have it, or as one that's neither renamed nor a
// submodule, where they haven't it.
export function fileAt(files: readonly CommittedFile[], path: string): CommittedFile {
  return files.find((file) => file.path === path) ?? plainFile(path);
}
