import { expect, test } from "vitest";

import type { Posting } from "../shared/posting";
import { reviewHost } from "../test/review-host";
import { inTurn } from "../test/review-writes";
import {
  isSettled,
  keptOn,
  nothing,
  nothingPosted,
  settled,
  startedAt,
  tell,
} from "../test/settling-attempts";
import type { Settled } from "../test/settling-attempts";
import { postingOn } from "./attempts";
import { endedOf } from "./attempts-told";
import { inTurns } from "./workspace-metadata";

test("what came of each attempt left is said until it's told, the first first, and what came of one asked about all the same", async () => {
  const host = reviewHost();
  const on = postingOn(host.paseo, "w", inTurns());

  host.add("w");
  await on.keep("two", startedAt(1));
  await on.keep("one", startedAt(0));

  const two = isSettled({ kind: "nothing" }, "two");

  await expect(settled(host, 86_400_001, null)).resolves.toStrictEqual(nothingPosted);
  await expect(settled(host, 86_400_001, null)).resolves.toStrictEqual(nothingPosted);

  await tell(host, "one");

  await expect(settled(host, 86_400_001, null)).resolves.toStrictEqual(two);

  await tell(host, "two");

  await expect(settled(host, 86_400_001, null)).resolves.toStrictEqual(isSettled(null));
  await expect(settled(host, 86_400_001, "two")).resolves.toStrictEqual(two);
});

test("one that's told isn't said again once it's kept as over", async () => {
  const host = reviewHost();

  host.add("w");
  await postingOn(host.paseo, "w", inTurns()).keep("one", startedAt(0));

  await expect(settled(host, 120_000, null)).resolves.toStrictEqual(nothingPosted);

  await tell(host, "one");

  await expect(settled(host, 86_400_001, null)).resolves.toStrictEqual(isSettled(null));
});

test("that what came of an attempt is told is kept of what's kept alone", async () => {
  const host = reviewHost();

  host.add("w");
  await tell(host, "gone");

  expect(keptOn(host)).toStrictEqual([]);
});

const failed = { kind: "refused", reason: "Not now" } as const;

const approved: Posting = {
  kind: "posted",
  url: "https://github.com/ada/app/pull/1#1",
  comments: 0,
  replies: 0,
  left: [],
  resolved: 0,
  unresolved: [],
};

test.each<[string, Posting | undefined, Settled]>([
  ["and why, where that's known", failed, isSettled({ kind: "nothing", why: failed })],
  ["and no more where it isn't", undefined, nothingPosted],
  ["but where it's another's to say, nothing", approved, isSettled(null)],
  [
    "nor where another's still posting it",
    { kind: "stopped", why: "elsewhere", url: null },
    isSettled(null),
  ],
  [
    "nor where another isn't settled",
    { kind: "stopped", why: "unsettled", url: null },
    isSettled(null),
  ],
])(
  "of an attempt that's over with nothing posted, whoever settles it next is told that, once, %s",
  async (_, stop, answer) => {
    const host = reviewHost();

    host.add("w");
    await postingOn(host.paseo, "w", inTurns()).keep("one", endedOf(startedAt(0), stop));

    await expect(settled(host, 1, null)).resolves.toStrictEqual(answer);

    await tell(host, "one");

    await expect(settled(host, 1, null)).resolves.toStrictEqual(isSettled(null));
  },
);

test("what's another attempt's to say is said to be of one that's asked about", async () => {
  const host = reviewHost();

  host.add("w");
  await postingOn(host.paseo, "w", inTurns()).keep("one", endedOf(startedAt(0), approved));

  await expect(settled(host, 1, "one")).resolves.toStrictEqual(isSettled({ kind: "another" }));
});

test("a workspace keeps the latest four attempts that posted nothing, once one's told, beside those that did", async () => {
  const host = reviewHost();
  const on = postingOn(host.paseo, "w", inTurns());
  const names = "abcdef".split("");

  host.add("w");
  await on.clear("posted", startedAt(0), nothing);
  await inTurn(names, async (name) => {
    await on.keep(name, endedOf(startedAt(names.indexOf(name)), failed));
  });

  expect(keptOn(host)).toHaveLength(7);

  await tell(host, "f");

  expect(keptOn(host)).toStrictEqual([...names.slice(-4), "posted"]);
});
