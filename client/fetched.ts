import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { Compared, fetchedRpc } from "../shared/comparison";
import { agoOf } from "./commit-lists";

// When a remote branch is last known to have been fetched, if it is, and when that was read, in
// milliseconds since 1970.
interface Fetched extends RpcOutput<typeof fetchedRpc> {
  readAt: number;
}

// Reads when a remote branch was last fetched, as the RPC does.
type ReadFetched = (input: RpcInput<typeof fetchedRpc>) => Promise<RpcOutput<typeof fetchedRpc>>;

// The query of when a remote branch was last fetched, as TanStack Query takes it.
interface FetchedQuery {
  queryKey: string[];
  queryFn: () => Promise<Fetched>;
  enabled: boolean;
  staleTime: number;
}

// The query of when the base was last fetched, which is read, and read again, each time the pointer
// comes to rest on its name: never of a base that isn't a remote branch, nor without one.
export function fetchedQuery(
  directory: string,
  base: Compared | null,
  resting: boolean,
  read: ReadFetched,
): FetchedQuery {
  const ref = base?.ref ?? "";

  return {
    queryKey: ["fetched", directory, ref],
    queryFn: async () => {
      const { fetched } = await read({ directory, ref });

      return { fetched, readAt: Date.now() };
    },
    enabled: resting && ref.startsWith("refs/remotes/"),
    staleTime: 0,
  };
}

// What the tip of the base's name says of when it was last fetched, if anything says it was: the
// last time that's known, as it can have been fetched since.
export function fetchedText({ fetched, readAt }: Fetched): string | undefined {
  return fetched === null
    ? undefined
    : `Last known fetch of ${fetched.remote}: ${agoOf(fetched.at, readAt).toLowerCase()}`;
}
