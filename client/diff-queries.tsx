import type { RpcOutput } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { UseQueryOptions } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useMemo } from "react";

import { committedCountsRpc, committedDiffRpc, committedDiffsRpc } from "../shared/comparison";
import type { CommittedFile } from "../shared/comparison";
import { diffRpc, groupRpc } from "../shared/diff";
import type { Where } from "./apply";
import { betweenKey, committedInput } from "./committed-files";
import type { Committed } from "./committed-files";
import type { SelectedCommit } from "./comparison";
import { uncommittedSide } from "./groups";
import type { OpenFile, WorktreeGroup } from "./groups";

type Diff = RpcOutput<typeof diffRpc>;

type GroupRead = RpcOutput<typeof groupRpc>;

type Counts = RpcOutput<typeof committedCountsRpc>;

type DiffQuery = UseQueryOptions<Diff, Error, Diff, (string | boolean)[]>;

type GroupQuery = UseQueryOptions<GroupRead, Error, GroupRead, (string | boolean)[]>;

type CountsQuery = UseQueryOptions<Counts, Error, Counts, (string | null)[]>;

// The queries of the diffs a view shows.
export interface DiffQueriesOf {
  // The query of a file's diff, as opened from its group, collapsed or not, and with every line of
  // the file or not.
  fileQuery: (file: OpenFile, expand: boolean, entire?: boolean) => DiffQuery;
  // The query of the diffs of all of one of the worktree's groups' files, or of those of them at
  // the paths.
  groupQuery: (group: WorktreeGroup, paths?: readonly string[]) => GroupQuery;
  // The query of the diffs of the committed files given.
  committedGroupQuery: (files: readonly CommittedFile[]) => GroupQuery;
  // The query of a file's diff with its lines, though it would be collapsed, and with every line of
  // the file where `entire` says.
  expandedQuery: (file: OpenFile, entire?: boolean) => DiffQuery;
  // The query of how many files the commit changes, from its first parent, and lines it adds and
  // removes.
  countsQuery: (commit: SelectedCommit) => CountsQuery;
}

// The queries of a committed file's diff, and of the diffs of several, between the commits the
// committed files' diffs go between.
function useCommittedQueries({ directory, hideWhitespace }: Where, committed?: Committed) {
  const readCommitted = useRpc(committedDiffRpc);
  const readCommittedFiles = useRpc(committedDiffsRpc);
  const readCounts = useRpc(committedCountsRpc);

  return useMemo(
    () => ({
      countsQuery: ({ parent, hash }: SelectedCommit) =>
        queryOptions({
          queryKey: [directory, "committed counts", parent, hash],
          queryFn: async () => {
            const read = await readCounts({ directory, from: parent, to: hash });

            return read;
          },
        }),
      committedQuery: (path: string, expand: boolean, entire: boolean) =>
        queryOptions({
          queryKey: [
            directory,
            "committed diff",
            betweenKey(committed),
            path,
            expand,
            entire,
            hideWhitespace,
          ],
          queryFn: async () => {
            const input = committedInput(committed, path);

            if (input === undefined) {
              throw new Error("There are no commits to read the file's diff between.");
            }

            const read = await readCommitted({
              directory,
              ...input,
              expand,
              entire,
              hideWhitespace,
            });

            return read;
          },
          placeholderData: (previous: Diff | undefined) => (entire ? undefined : previous),
        }),
      committedGroupQuery: (files: readonly CommittedFile[]) =>
        queryOptions({
          queryKey: [
            directory,
            "committed diffs",
            betweenKey(committed),
            hideWhitespace,
            ...files.map(({ path }) => path),
          ],
          queryFn: async () => {
            const [first] = files;
            const input = first === undefined ? undefined : committedInput(committed, first.path);

            if (input === undefined) {
              return { files: [] };
            }

            const read = await readCommittedFiles({
              directory,
              from: input.from,
              to: input.to,
              files,
              hideWhitespace,
              commentable: input.commentable,
            });

            return read;
          },
          placeholderData: keepPreviousData,
        }),
    }),
    [directory, hideWhitespace, readCommitted, readCommittedFiles, readCounts, committed],
  );
}

// The queries of a file's diff, as opened from its group, collapsed or not, with every line of the
// file or only what its hunks take, and of the diffs of all of a group's files or of those of them
// at the paths, with whitespace changes hidden or not. What one read last stays shown while it
// reads another, as once whitespace changes are hidden or shown, but for every line of the file,
// which shows the hunks of the diff it was read with: only the hunks show until it's read.
function useDiffQueries(where: Where, committed?: Committed): DiffQueriesOf {
  const { directory, hideWhitespace } = where;
  const readDiff = useRpc(diffRpc);
  const readGroup = useRpc(groupRpc);

  const { committedQuery, committedGroupQuery, countsQuery } = useCommittedQueries(
    where,
    committed,
  );

  const queries = useMemo(
    () => ({
      committedGroupQuery,
      countsQuery,
      groupQuery: (group: WorktreeGroup, paths?: readonly string[]) =>
        queryOptions({
          queryKey: [directory, "group", group, hideWhitespace, ...(paths ?? [])],
          queryFn: async () => {
            const read = await readGroup({ directory, group, paths, hideWhitespace });

            return read;
          },
          placeholderData: keepPreviousData,
        }),
      fileQuery: (file: OpenFile, expand: boolean, entire = false) => {
        const side = uncommittedSide(file.group);

        if (side === undefined) {
          return committedQuery(file.path, expand, entire);
        }

        return queryOptions({
          queryKey: [directory, "diff", side, file.path, expand, entire, hideWhitespace],
          queryFn: async () => {
            const read = await readDiff({
              directory,
              path: file.path,
              side,
              expand,
              entire,
              hideWhitespace,
            });

            return read;
          },
          placeholderData: (previous: Diff | undefined) => (entire ? undefined : previous),
        });
      },
    }),
    [
      directory,
      hideWhitespace,
      readDiff,
      readGroup,
      committedQuery,
      committedGroupQuery,
      countsQuery,
    ],
  );

  return useMemo(
    () => ({
      ...queries,
      expandedQuery: (file: OpenFile, entire?: boolean) => queries.fileQuery(file, true, entire),
    }),
    [queries],
  );
}

interface DiffQueriesProps extends Where {
  // The committed files, as the comparison has them, if it has any.
  committed: Committed | undefined;
  children: (queries: DiffQueriesOf) => ReactElement;
}

// The queries of the diffs a view shows, of the worktree's uncommitted changes and of the committed
// files, for what's rendered with them.
export function DiffQueries({ committed, children, ...where }: DiffQueriesProps): ReactElement {
  return <>{children(useDiffQueries(where, committed))}</>;
}
