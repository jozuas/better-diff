import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { QueryClient } from "@tanstack/react-query";

import type { Between, Committed } from "../client/committed-files";
import type { CommittedReads } from "../client/committed-queries";
import type {
  CommittedFile,
  committedCountsRpc,
  committedDiffRpc,
  committedDiffsRpc,
  committedNumberingRpc,
} from "../shared/comparison";

type Diff = RpcOutput<typeof committedDiffRpc>;

// A committed diff as read: of nothing, at the version.
export function diffAt(version: string): Diff {
  return { version, kind: "text", added: 0, removed: 0, hunks: [], contents: [], newLines: 0 };
}

// A client whose queries fail at once, as the app's do once its retries are spent.
export function queryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

// The committed files, whose diffs go between the two, if any, and can be commented on or not.
export function committedOver(
  between: Between | undefined,
  commentable: boolean,
  files: readonly CommittedFile[] = [],
): Committed {
  return {
    title: "COMMITTED FILES",
    empty: "",
    range: undefined,
    branch: undefined,
    between,
    view: "all",
    commentable,
    markedVersion: undefined,
    files,
    commit: undefined,
    commits: undefined,
    reviewed: undefined,
    selected: "commits",
  };
}

// What was asked of the plugin's server of what's committed, in turn.
interface Asked {
  diff: RpcInput<typeof committedDiffRpc>[];
  diffs: RpcInput<typeof committedDiffsRpc>[];
  counts: RpcInput<typeof committedCountsRpc>[];
  numbering: RpcInput<typeof committedNumberingRpc>[];
}

interface Reading {
  read: CommittedReads;
  asked: Asked;
}

// What reads what's committed, as a server that answers each read with how many of its kind it was
// asked for by then: a diff at "diff 1", and then at "diff 2", each of several diffs at "diffs 1",
// and how the review numbers each path's lines by the path "numbering 1", with what it was asked.
// The diffs of the paths that fail can't be read.
export function reading(fails: readonly string[] = []): Reading {
  const asked: Asked = { diff: [], diffs: [], counts: [], numbering: [] };

  return {
    asked,
    read: {
      diff: async (input) => {
        const count = asked.diff.push(input);

        await Promise.resolve();

        return diffAt(`diff ${count}`);
      },
      diffs: async (input) => {
        const count = asked.diffs.push(input);

        await Promise.resolve();

        return {
          files: input.files.map(({ path }) =>
            fails.includes(path)
              ? { path, error: "It can't be read." }
              : { ...diffAt(`diffs ${count}`), path },
          ),
        };
      },
      counts: async (input) => {
        const count = asked.counts.push(input);

        await Promise.resolve();

        return { files: count, added: 2, removed: 3 };
      },
      numbering: async (input) => {
        const count = asked.numbering.push(input);

        await Promise.resolve();

        return {
          numbered: input.paths.map((path) => [path, { path: `numbering ${count}`, unstaged: [] }]),
        };
      },
    },
  };
}
