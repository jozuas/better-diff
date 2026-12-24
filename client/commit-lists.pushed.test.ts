import { expect, test } from "vitest";

import { commitOf, comparisonOf, originFixLogin } from "../test/compared";
import { commitSections, pageQueries } from "./commit-lists";
import type { Comparison } from "./comparison";

type Asked = Parameters<Parameters<typeof pageQueries>[4]>[0];

// The queries of the pages the comparison's groups of commits list them by, and what they've asked
// to list.
function queriesOf(comparison: Comparison) {
  const asked: Asked[] = [];

  async function list(input: Asked) {
    asked.push(input);
    await Promise.resolve();

    return { commits: [commitOf()], more: false };
  }

  return {
    asked,
    queries: commitSections(comparison).flatMap((section) =>
      pageQueries("/repository", section, undefined, [], list),
    ),
  };
}

test("the head's commits are listed with the commit at the remote branch it's pushed to, and the base's without it", async () => {
  const { asked, queries } = queriesOf(comparisonOf({ pushed: originFixLogin }));

  await Promise.all(
    queries.map(async ({ queryFn }) => {
      await queryFn();
    }),
  );

  expect(asked.map(({ to, pushed }) => [to, pushed])).toStrictEqual([
    ["aaaa1111", "eeee5555"],
    ["bbbb2222", null],
  ]);
});

test("the head's commits are listed again once it's pushed, and not the base's", () => {
  const [before, first, second] = [
    null,
    originFixLogin,
    { ...originFixLogin, commit: "aaaa1111" },
  ].map((pushed) =>
    queriesOf(comparisonOf({ pushed })).queries.map(({ queryKey }) => JSON.stringify(queryKey)),
  );

  expect(new Set([before?.[0], first?.[0], second?.[0]]).size).toBe(3);
  expect(new Set([before?.[1], first?.[1], second?.[1]]).size).toBe(1);
});
