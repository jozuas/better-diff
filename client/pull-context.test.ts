import { expect, test } from "vitest";

import { pullThread, threadsRead } from "../test/pull-threads";
import { pullRead } from "./pull-context";

const pullRequest = {
  number: 12,
  branch: "work",
  base: "main",
  repository: "octo/sample",
  host: "github.com",
  isGitHub: true,
};

const changes = {
  isKnown: true,
  before: [],
  onRefresh: async () => {},
  onOpened: async () => {
    const { failure } = await Promise.resolve({ failure: undefined });

    return failure;
  },
  onResolve: async () => {
    const none = await Promise.resolve(null);

    return none;
  },
};

test("a pull request is known by what asking for it answered, as of when it was asked for, and until it's answered, by itself alone", () => {
  const { known } = { known: undefined };
  const threads = threadsRead();
  const failure = { kind: "missing" } as const;

  expect(pullRead(pullRequest, known, new Map(), changes)).toStrictEqual({
    pullRequest,
    read: undefined,
    asOf: undefined,
    failure: undefined,
    ...changes,
  });
  expect(pullRead(pullRequest, { read: undefined, failure }, new Map(), changes)).toStrictEqual({
    pullRequest,
    read: undefined,
    asOf: undefined,
    failure,
    ...changes,
  });
  expect(
    pullRead(pullRequest, { read: { threads, asked: 7 }, failure }, new Map(), changes),
  ).toStrictEqual({ pullRequest, read: threads, asOf: 7, failure, ...changes });
});

test("a thread resolved since it was read is resolved in what's known", () => {
  const threads = threadsRead({ viewer: "grace" });
  const resolved = new Map([["t1", { isResolved: true, said: 5 }]]);

  function known(asked: number) {
    return pullRead(
      pullRequest,
      { read: { threads, asked }, failure: undefined },
      resolved,
      changes,
    ).read?.threads;
  }

  expect(known(4)).toStrictEqual([pullThread({ isResolved: true, resolvedBy: "grace" })]);
  expect(known(6)).toStrictEqual([pullThread()]);
});
