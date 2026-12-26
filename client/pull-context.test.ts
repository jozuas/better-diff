import { expect, test, vi } from "vitest";

import { threadsRead } from "../test/pull-threads";
import { pullRead } from "./pull-context";

const pullRequest = {
  number: 12,
  branch: "work",
  base: "main",
  repository: "octo/sample",
  host: "github.com",
};

test("a pull request is known by what asking for it answered, and until it's answered, by itself alone", () => {
  const onRefresh = vi.fn<() => Promise<void>>();
  const { known } = { known: undefined };
  const read = threadsRead();
  const failure = { kind: "missing" } as const;

  expect(pullRead(pullRequest, known, onRefresh)).toStrictEqual({
    pullRequest,
    read: undefined,
    failure: undefined,
    onRefresh,
  });
  expect(pullRead(pullRequest, { read, failure }, onRefresh)).toStrictEqual({
    pullRequest,
    read,
    failure,
    onRefresh,
  });
});
