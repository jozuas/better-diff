import { numberedDiff, numberedDiffs } from "../client/numbered";
import type { Numbered } from "../client/numbered";
import { listCommittedFiles, readCommittedDiff, readCommittedDiffs } from "../server/committed";
import { readNumbering } from "../server/numbering";
import {
  committedDiffRpc,
  committedDiffsRpc,
  committedFilesRpc,
  committedNumberingRpc,
} from "../shared/comparison";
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

// Whether a committed diff is read with how the review numbers its lines, as a view reads it while
// its lines can be commented on.
interface Commentable {
  commentable?: boolean | undefined;
}

// How the review numbers the lines of the committed diffs of the files at the paths, as the RPC's
// schemas take and give it, where it's asked for.
export async function numberingOf({
  commentable,
  ...input
}: Parameters<typeof readNumbering>[0] & Commentable): Promise<Numbered> {
  if (commentable !== true) {
    return [];
  }

  const read = await readNumbering(committedNumberingRpc.input.parse(input));

  return committedNumberingRpc.output.parse(read).numbered;
}

// Reads a committed file's diff as the RPC's schemas take and give it, with how the review numbers
// its lines, where that's asked for, as a view has the two it reads.
export async function readFileDiff({
  commentable,
  ...input
}: Parameters<typeof readCommittedDiff>[0] & Commentable): ReturnType<typeof readCommittedDiff> {
  const { directory, to, file, hideWhitespace } = input;
  const diff = await readCommittedDiff(committedDiffRpc.input.parse(input));

  return numberedDiff(
    committedDiffRpc.output.parse(diff),
    file.path,
    await numberingOf({ directory, to, paths: [file.path], hideWhitespace, commentable }),
  );
}

export async function readFileDiffs({
  commentable,
  ...input
}: Parameters<typeof readCommittedDiffs>[0] & Commentable): ReturnType<typeof readCommittedDiffs> {
  const { directory, to, files, hideWhitespace } = input;
  const diffs = await readCommittedDiffs(committedDiffsRpc.input.parse(input));

  return numberedDiffs(
    committedDiffsRpc.output.parse(diffs),
    await numberingOf({
      directory,
      to,
      paths: files.map(({ path }) => path),
      hideWhitespace,
      commentable,
    }),
  );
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
