import { expect, test } from "vitest";

import { agentNow } from "../test/handed";
import { agentsNowQueries } from "./agents-now";

const now = agentNow();

const toRead = [
  { agent: "a1", sent: 5 },
  { agent: "a2", sent: 7 },
];

const server = {
  readAgent: async (agent: string) => {
    const read = await Promise.resolve(agent === "a1" ? now : null);

    return read;
  },
};

test("each agent's read by itself, apart from what else is read of it, and again once it's sent something else, but only while they're to be read", async () => {
  const { queries } = agentsNowQueries(server, toRead, true);
  const [sentAgain] = agentsNowQueries(server, [{ agent: "a1", sent: 6 }], false).queries;
  const keys = [...queries, sentAgain].map((query) => JSON.stringify(query?.queryKey));

  await expect(queries[0]?.queryFn()).resolves.toStrictEqual({ now });
  await expect(queries[1]?.queryFn()).resolves.toStrictEqual({ now: null });
  expect(new Set(keys).size).toBe(3);
  expect(queries[0]?.queryKey).toContain("better-diff agent sent threads");
  expect([...queries, sentAgain].map((query) => query?.enabled)).toStrictEqual([true, true, false]);
});

test("an agent's read every ten seconds, until the host no longer has it", () => {
  const [query] = agentsNowQueries(server, toRead, true).queries;

  const every = [undefined, { now }, { now: null }].map((data) =>
    query?.refetchInterval({ state: { data } }),
  );

  expect(every).toStrictEqual([10_000, 10_000, false]);
});

test("the agents are as they were read, by their IDs, but for those that haven't been", () => {
  const { combine } = agentsNowQueries(server, toRead, true);

  expect([...combine([{ data: undefined }, { data: { now: null } }])]).toStrictEqual([
    ["a2", null],
  ]);
  expect([...combine([{ data: { now } }, { data: undefined }])]).toStrictEqual([["a1", now]]);
});
