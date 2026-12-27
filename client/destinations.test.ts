import { expect, test } from "vitest";

import { pullRequest } from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import { destinationsOf, whoseOf } from "./destinations";
import type { Whose } from "./destinations";

const { read: unknown } = { read: undefined };

test("whose pull request the branch has is unknown until it's asked for, and then read from GitHub", () => {
  const own = threadsRead({ isOwn: true });
  const other = threadsRead({ isOwn: false });

  expect(whoseOf({ isKnown: false, pullRequest: unknown, read: unknown })).toStrictEqual({
    kind: "unknown",
  });
  expect(whoseOf({ isKnown: true, pullRequest: unknown, read: unknown })).toStrictEqual({
    kind: "none",
  });
  expect(whoseOf({ isKnown: true, pullRequest, read: unknown })).toStrictEqual({
    kind: "unread",
    pullRequest,
  });
  expect(whoseOf({ isKnown: true, pullRequest, read: own })).toStrictEqual({
    kind: "own",
    pullRequest,
    read: own,
  });
  expect(whoseOf({ isKnown: true, pullRequest, read: other })).toStrictEqual({
    kind: "other",
    pullRequest,
    read: other,
  });
});

const toPull = { primary: "post", secondary: "agent" };

test("a review with comments goes first to an agent only where the pull request is the viewer's own, or there's none", () => {
  const kinds: Whose["kind"][] = ["unknown", "none", "own", "unread", "other"];

  expect(kinds.map((kind) => destinationsOf(kind, true))).toStrictEqual([
    { primary: undefined, secondary: "agent" },
    { primary: "agent", secondary: undefined },
    { primary: "agent", secondary: "post" },
    toPull,
    toPull,
  ]);
});

test("a review without comments goes to the pull request alone, where there's one", () => {
  const kinds: Whose["kind"][] = ["unknown", "none", "own", "unread", "other"];
  const alone = { primary: "post", secondary: undefined };

  expect(kinds.map((kind) => destinationsOf(kind, false))).toStrictEqual([
    { primary: undefined, secondary: undefined },
    { primary: "agent", secondary: undefined },
    alone,
    alone,
    alone,
  ]);
});
