import { QueryClient, QueryObserver } from "@tanstack/react-query";
import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { threadsRead } from "../test/pull-threads";
import { readLost } from "./lost-reads";
import { threadsQuery } from "./pull-queries";

interface Ended {
  // Whether each of its reads fails, before those after them, none of which does.
  fails: boolean[];
  shows: boolean;
}

const queries: fc.Arbitrary<Ended[]> = fc.array(
  fc.record({
    fails: fc.array(fc.boolean(), { minLength: 1, maxLength: 3 }),
    shows: fc.boolean(),
  }),
  { maxLength: 5 },
);

type Read = () => Promise<string>;

function reading(fails: readonly boolean[]) {
  const read = vi.fn<Read>().mockResolvedValue("read");

  for (const each of fails) {
    if (each) {
      read.mockRejectedValueOnce(new Error("Transport not connected"));
    } else {
      read.mockResolvedValueOnce("read");
    }
  }

  return read;
}

// Reads the query as many times, one after another.
async function readTimes(
  client: QueryClient,
  key: number,
  read: Read,
  times: number,
): Promise<void> {
  if (times > 0) {
    await client.prefetchQuery({ queryKey: [key], queryFn: read, retry: false, staleTime: 0 });
    await readTimes(client, key, read, times - 1);
  }
}

// Shows the query, which isn't read again for that alone, unless it's to be.
function show(client: QueryClient, key: number, read: Read, again: boolean): void {
  new QueryObserver(client, {
    queryKey: [key],
    queryFn: read,
    staleTime: Infinity,
    refetchOnMount: again,
    retryOnMount: again,
  }).subscribe(() => {});
}

// Reads the query, by its key, as many times as that's said of, and then shows it, if it shows. Gives its
// reads.
async function readAndShown(client: QueryClient, { fails, shows }: Ended, key: number) {
  const read = reading(fails);

  await readTimes(client, key, read, fails.length);

  if (shows) {
    show(client, key, read, false);
  }

  return read;
}

// How many times it's read, with once more where the last failed, and that's read again.
function timesOf({ fails }: Ended, again: boolean): number {
  return again && fails.at(-1) === true ? fails.length + 1 : fails.length;
}

test("what couldn't be read the last time is read again at once where it shows, and once it does where it doesn't, and nothing else is", async () => {
  await fc.assert(
    fc.asyncProperty(queries, async (given) => {
      const client = new QueryClient();

      const reads = await Promise.all(
        given.map(async (query, key) => {
          const read = await readAndShown(client, query, key);

          return read;
        }),
      );

      await readLost(client);

      expect(reads.map(({ mock }) => mock.calls.length)).toStrictEqual(
        given.map((query) => timesOf(query, query.shows)),
      );

      for (const [key, read] of reads.entries()) {
        show(client, key, read, true);
      }

      expect(reads.map(({ mock }) => mock.calls.length)).toStrictEqual(
        given.map((query) => timesOf(query, true)),
      );
    }),
  );
});

test("what's to be tried again only after a while is read again at once, without an error, for whoever waits for it too", async () => {
  const client = new QueryClient();
  const query = { queryKey: [0], queryFn: reading([true]), retry: 1, retryDelay: 60_000 };
  const errors = new Set<Error | null>();
  const waiting = client.fetchQuery(query);

  new QueryObserver(client, query).subscribe(({ error }) => {
    errors.add(error);
  });
  await vi.waitFor(() => {
    expect(client.getQueryState([0])?.fetchFailureCount).toBe(1);
  });

  await readLost(client);

  await expect(waiting).resolves.toBe("read");
  expect(client.getQueryData([0])).toBe("read");
  expect([...errors]).toStrictEqual([null]);
});

const pullRequest = {
  number: 12,
  branch: "work",
  base: "main",
  repository: "octo/sample",
  host: "github.com",
  isGitHub: true,
};

test("a pull request that couldn't be read is read again, once, and nothing else is", async () => {
  const client = new QueryClient();

  const ask = vi
    .fn<Parameters<typeof threadsQuery>[3]>()
    .mockRejectedValueOnce(new Error("Transport not connected"))
    .mockResolvedValue(threadsRead());

  const query = threadsQuery("/repository", pullRequest, true, ask, async () => {
    await Promise.resolve();

    return { last: null };
  });

  const other = await readAndShown(client, { fails: [false], shows: true }, 0);
  const stop = new QueryObserver(client, query).subscribe(() => {});

  await vi.waitFor(() => {
    expect(client.getQueryData(query.queryKey)).toMatchObject({ failure: { kind: "unanswered" } });
  });

  await Promise.all([readLost(client), readLost(client)]);

  expect(client.getQueryData(query.queryKey)).toMatchObject({ failure: undefined });
  expect(ask).toHaveBeenCalledTimes(2);
  expect(other).toHaveBeenCalledTimes(1);

  stop();
});
