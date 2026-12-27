import type { RpcOutput } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useCallback, useMemo, useState } from "react";

import { branchReviewRpc } from "../shared/branch-review";
import { diffRpc } from "../shared/diff";
import type { Versions } from "../shared/placing";
import { bothDiffs } from "./attachment";
import { commentIn } from "./being-written";
import type { BeingWritten } from "./being-written";
import { branchQuery } from "./branch-query";
import type { Editing, ReviewComment } from "./comments";
import type { GivenBases } from "./comparison";
import { fileKey } from "./numbering";
import type { CommentedFile } from "./numbering";
import { commentedPaths, keptPaths, versionsByPath } from "./placing";

type Diff = RpcOutput<typeof diffRpc>;

type DiffOf = (file: CommentedFile) => Diff | undefined;

// What reads the diffs of files, and whether any of them is still to be read for the first time.
interface DiffsRead {
  diffOf: DiffOf;
  isReading: boolean;
}

// Both diffs of each of the files at the paths, which comments are on, or being written on, with
// every line of the file, as the unchanged lines around the hunks can be commented on, and the
// comments are placed on the lines of the file's versions, once they're read. The same while what's
// read is.
function useCommentedDiffs(
  directory: string,
  hideWhitespace: boolean,
  paths: readonly string[],
): DiffsRead {
  const readDiff = useRpc(diffRpc);
  const files = useMemo(() => bothDiffs(paths), [paths]);

  const combine = useCallback(
    (results: UseQueryResult<Diff>[]) => ({
      diffs: results.map(({ data }) => data),
      isReading: results.some(({ isPending }) => isPending),
    }),
    [],
  );

  const { diffs, isReading } = useQueries({
    queries: files.map(({ diff, path }) => ({
      queryKey: [directory, "diff", diff, path, true, true, hideWhitespace],
      queryFn: async () => {
        const diffRead = await readDiff({
          directory,
          path,
          side: diff,
          expand: true,
          entire: true,
          hideWhitespace,
        });

        return diffRead;
      },
    })),
    combine,
  });

  const diffOf = useMemo(() => {
    const read = new Map(files.map((file, at) => [fileKey(file), diffs[at]]));

    return (file: CommentedFile) => read.get(fileKey(file));
  }, [files, diffs]);

  return { diffOf, isReading };
}

// The paths of the files the comments are on, and the one being written is, if any, the same while
// they're the same ones, as keptPaths has them.
function useCommentedPaths(
  comments: readonly ReviewComment[],
  editing: Editing | undefined,
): readonly string[] {
  const now = commentedPaths(comments, editing);
  const [paths, setPaths] = useState<readonly string[]>(now);
  const kept = keptPaths(paths, now);

  if (kept !== paths) {
    setPaths(kept);
  }

  return kept;
}

// What's read of the files the comments are on.
export interface CommentedRead {
  // Their paths, and of the file the one being written is on, if any.
  paths: readonly string[];
  diffOf: DiffOf;
  // Whether any of their diffs, or of the branch's, is still to be read, as until then it isn't known
  // which has the line of a comment that's just been started on another file.
  isReading: boolean;
  // The branch's own review, once it's read, and the versions of the files the comments are placed in.
  branch: RpcOutput<typeof branchReviewRpc>["branch"] | undefined;
  versions: ReadonlyMap<string, Versions>;
}

interface CommentedDiffsProps {
  // The worktree's.
  directory: string;
  // Whether diffs are read with whitespace changes hidden.
  hideWhitespace: boolean;
  // What the default base, which the branch is reviewed against, is worked out by.
  given: GivenBases;
  comments: readonly ReviewComment[];
  // What's being written, if anything.
  writing: BeingWritten | undefined;
  children: (read: CommentedRead) => ReactNode;
}

// The diffs of the files that comments are on, or being written on, and of the branch, as the review
// numbers their lines, for placing the comments on them.
export function CommentedDiffs({
  directory,
  hideWhitespace,
  given,
  comments,
  writing,
  children,
}: CommentedDiffsProps): ReactNode {
  const paths = useCommentedPaths(comments, commentIn(writing));
  const diffs = useCommentedDiffs(directory, hideWhitespace, paths);
  const { diffOf } = diffs;
  const readBranch = useRpc(branchReviewRpc);

  const {
    data: branch,
    isPending,
    isPlaceholderData,
  } = useQuery(branchQuery({ directory, hideWhitespace, ...given }, paths, readBranch));

  const isReading = [diffs.isReading, isPending, isPlaceholderData].includes(true);

  const versions = useMemo(() => versionsByPath(paths, diffOf, branch), [paths, diffOf, branch]);

  return <>{children({ paths, diffOf, isReading, branch, versions })}</>;
}
