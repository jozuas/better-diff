import type { Query, QueryClient } from "@tanstack/react-query";

import { threadsKey } from "./pull-queries";

// Reads again at once what's shown whose last read failed, as each does without a connection to the host,
// though it's to be tried again only after a while. What isn't shown is read again once it is. So is what's
// shown of pull requests, whose reads don't fail where they can't be asked for, unless it's being read.
export async function readLost(client: QueryClient): Promise<void> {
  const failed = new Set(
    client.getQueryCache().findAll({
      predicate: ({ state: { fetchFailureReason } }) => fetchFailureReason !== null,
    }),
  );

  const lost = { predicate: (query: Query) => failed.has(query) };

  void client.cancelQueries(lost, { silent: true });
  await Promise.all([
    client.invalidateQueries(lost),
    client.invalidateQueries({ queryKey: [threadsKey] }, { cancelRefetch: false }),
  ]);
}
