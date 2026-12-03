import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { QueryClient, UseQueryOptions } from "@tanstack/react-query";

import type {
  CommittedFile,
  committedCountsRpc,
  committedDiffRpc,
  committedDiffsRpc,
  committedNumberingRpc,
} from "../shared/comparison";
import type { Where } from "./apply";
import { betweenKey, committedInput } from "./committed-files";
import type { Committed } from "./committed-files";
import type { SelectedCommit } from "./comparison";
import { numberedDiff, numberedDiffs } from "./numbered";
import type { Numbered } from "./numbered";
import { commitsOf, numberedOf } from "./refresh";

type Diff = RpcOutput<typeof committedDiffRpc>;

type Diffs = RpcOutput<typeof committedDiffsRpc>;

type Counts = RpcOutput<typeof committedCountsRpc>;

// The query of a file's diff, of the diffs of several files, and of a commit's counts.
type DiffQuery = UseQueryOptions<Diff, Error, Diff, (string | boolean)[]>;

type GroupQuery = UseQueryOptions<Diffs, Error, Diffs, (string | boolean)[]>;

type CountsQuery = UseQueryOptions<Counts, Error, Counts, (string | null)[]>;

// What reads what's committed from the plugin's server.
export interface CommittedReads {
  diff: (input: RpcInput<typeof committedDiffRpc>) => Promise<Diff>;
  diffs: (input: RpcInput<typeof committedDiffsRpc>) => Promise<Diffs>;
  counts: (input: RpcInput<typeof committedCountsRpc>) => Promise<Counts>;
  numbering: (
    input: RpcInput<typeof committedNumberingRpc>,
  ) => Promise<RpcOutput<typeof committedNumberingRpc>>;
}

// The queries of what's committed.
interface CommittedQueries {
  // The query of how many files the commit changes, from its first parent, and lines it adds and
  // removes.
  countsQuery: (commit: SelectedCommit) => CountsQuery;
  // The query of the diff of the committed file at the path, collapsed or not, and with every line
  // of the file or not.
  committedQuery: (path: string, expand: boolean, entire: boolean) => DiffQuery;
  // The query of the diffs of the committed files given.
  committedGroupQuery: (files: readonly CommittedFile[]) => GroupQuery;
}

// The queries of a commit's counts, of a committed file's diff, and of the diffs of several, between
// the commits the committed files' diffs go between. Each is of the directory's commits, read again
// only once those may have changed, and never for having been read long ago, as a diff between two
// commits stays the same while they do. While the diffs can be commented on, each is read with how
// the review numbers its lines, which changes with the worktree's changes: read again with those,
// and with the commits, it reads the numbering again, and the diff only once the commits may have
// changed, so that what an agent saves doesn't have what's committed read again.
export function committedQueries(
  { directory, hideWhitespace }: Where,
  committed: Committed | undefined,
  client: QueryClient,
  read: CommittedReads,
): CommittedQueries {
  const between = betweenKey(committed);
  // The commit the diffs go to, while their lines can be commented on, if they go between any.
  const numberedTo = committed?.commentable === true ? committed.between?.to : undefined;

  // How the review numbers the lines of the commit that the diffs of the files at the paths go to.
  async function numberingOf(to: string, paths: readonly string[]): Promise<Numbered> {
    const { numbered } = await read.numbering({ directory, to, paths, hideWhitespace });

    return numbered;
  }

  function asCommitted(path: string, expand: boolean, entire: boolean) {
    return queryOptions({
      queryKey: [
        ...commitsOf(directory),
        "committed diff",
        between,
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

        const diff = await read.diff({ directory, ...input, expand, entire, hideWhitespace });

        return diff;
      },
      staleTime: Infinity,
    });
  }

  function allAsCommitted(files: readonly CommittedFile[]) {
    return queryOptions({
      queryKey: [
        ...commitsOf(directory),
        "committed diffs",
        between,
        hideWhitespace,
        ...files.map(({ path }) => path),
      ],
      queryFn: async (): Promise<Diffs> => {
        if (committed?.between === undefined || files.length === 0) {
          return { files: [] };
        }

        const diffs = await read.diffs({
          directory,
          ...committed.between,
          files,
          hideWhitespace,
        });

        return diffs;
      },
      staleTime: Infinity,
    });
  }

  return {
    countsQuery: ({ parent, hash }) =>
      queryOptions({
        queryKey: [...commitsOf(directory), "committed counts", parent, hash],
        queryFn: async () => {
          const counts = await read.counts({ directory, from: parent, to: hash });

          return counts;
        },
        staleTime: Infinity,
      }),
    committedQuery: (path, expand, entire) => {
      const diff = asCommitted(path, expand, entire);

      // What one read last stays shown while it reads another, but for every line of the file.
      function placeholderData(previous: Diff | undefined): Diff | undefined {
        return entire ? undefined : previous;
      }

      if (numberedTo === undefined) {
        return queryOptions({ ...diff, placeholderData });
      }

      return queryOptions({
        queryKey: [
          ...numberedOf(directory),
          "committed diff",
          between,
          path,
          expand,
          entire,
          hideWhitespace,
        ],
        queryFn: async () => {
          const [unnumbered, numbered] = await Promise.all([
            client.fetchQuery(diff),
            numberingOf(numberedTo, [path]),
          ]);

          return numberedDiff(unnumbered, path, numbered);
        },
        placeholderData,
      });
    },
    committedGroupQuery: (files) => {
      const diffs = allAsCommitted(files);

      if (numberedTo === undefined) {
        return queryOptions({ ...diffs, placeholderData: keepPreviousData });
      }

      return queryOptions({
        queryKey: [
          ...numberedOf(directory),
          "committed diffs",
          between,
          hideWhitespace,
          ...files.map(({ path }) => path),
        ],
        queryFn: async () => {
          const [unnumbered, numbered] = await Promise.all([
            client.fetchQuery(diffs),
            numberingOf(
              numberedTo,
              files.map(({ path }) => path),
            ),
          ]);

          return numberedDiffs(unnumbered, numbered);
        },
        placeholderData: keepPreviousData,
      });
    },
  };
}
