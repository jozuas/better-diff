import { expect, test } from "vitest";

import { pullRequest } from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import { destinationsOf, destinationsTo, leavesSaid, startsTo, whoseOf } from "./destinations";
import type { Whose } from "./destinations";

const { read: unknown } = { read: undefined };
const { said: none } = { said: undefined };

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

const each: Whose[] = [
  { kind: "unknown" },
  { kind: "none" },
  { kind: "own", pullRequest, read: threadsRead({ isOwn: true }) },
  { kind: "unread", pullRequest },
  { kind: "other", pullRequest, read: threadsRead() },
];

test("a message started is for whom the review goes to first then, once that's known", () => {
  expect(
    [true, false].map((hasComments) =>
      each.map((whose) => startsTo(whose, destinationsOf(whose.kind, hasComments))),
    ),
  ).toStrictEqual([
    [undefined, "agent", "agent", 12, 12],
    [undefined, "agent", 12, 12, 12],
  ]);
  expect(startsTo({ kind: "none" }, { primary: "post", secondary: undefined })).toBeUndefined();
});

test("a message for an agent keeps the review an agent's first, whosever pull request the branch has", () => {
  const alone = { primary: "agent", secondary: undefined };
  const orPost = { primary: "agent", secondary: "post" };

  expect(
    [true, false].map((hasComments) =>
      each.map((whose) => destinationsTo("agent", whose, hasComments)),
    ),
  ).toStrictEqual([
    [alone, alone, orPost, orPost, orPost],
    [alone, alone, orPost, orPost, orPost],
  ]);
});

test("a message for a pull request never has the review go to an agent first, though the branch has none now", () => {
  const nowhere = { primary: undefined, secondary: "agent" };
  const alone = { primary: "post", secondary: undefined };

  expect(each.map((whose) => destinationsTo(12, whose, true))).toStrictEqual([
    nowhere,
    nowhere,
    toPull,
    toPull,
    toPull,
  ]);
  expect(each.map((whose) => destinationsTo(12, whose, false))).toStrictEqual([
    { primary: undefined, secondary: undefined },
    { primary: undefined, secondary: undefined },
    alone,
    alone,
    alone,
  ]);
});

test("comments sent to an agent are said to leave the review of someone else's pull request alone, by whether they're several", () => {
  const other: Whose = { kind: "other", pullRequest, read: threadsRead() };

  expect([1, 2].map((comments) => leavesSaid(comments, other))).toStrictEqual([
    "It leaves your review of #12",
    "They leave your review of #12",
  ]);

  const whoseElse: Whose[] = [
    { kind: "unknown" },
    { kind: "none" },
    { kind: "unread", pullRequest },
    { kind: "own", pullRequest, read: threadsRead({ isOwn: true }) },
  ];

  expect(whoseElse.map((whose) => leavesSaid(2, whose))).toStrictEqual(whoseElse.map(() => none));
});
