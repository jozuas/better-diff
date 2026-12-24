import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import { keepPreviousData } from "@tanstack/react-query";

import type { branchReviewRpc } from "../shared/branch-review";
import type { Branch } from "./branch-review";
import { commitsOf } from "./refresh";

type ReadBranch = (
  input: RpcInput<typeof branchReviewRpc>,
) => Promise<RpcOutput<typeof branchReviewRpc>>;

interface BranchQuery {
  queryKey: (string | boolean)[];
  queryFn: () => Promise<Branch | null>;
  enabled: boolean;
  staleTime: number;
  placeholderData: typeof keepPreviousData;
}

// The query of how the branch checked out in the directory changes the files at the paths, which
// comments are on, if any are, read again once its commits or its base may have changed. While it's
// read of other paths, as once a file's first comment is made, it's as last read.
export function branchQuery(
  directory: string,
  paths: readonly string[],
  hideWhitespace: boolean,
  readBranch: ReadBranch,
): BranchQuery {
  return {
    queryKey: [...commitsOf(directory), "branch review", hideWhitespace, ...paths],
    queryFn: async () => {
      const { branch } = await readBranch({ directory, paths: [...paths], hideWhitespace });

      return branch;
    },
    enabled: paths.length > 0,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  };
}
