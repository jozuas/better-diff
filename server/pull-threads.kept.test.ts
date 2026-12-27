import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { lastReadRpc } from "../shared/pull-threads";
import { threadsRead } from "../test/pull-threads";
import { pullRequest } from "../test/threads-read";
import { readsKept } from "./pull-threads";

type Read = Parameters<typeof readsKept>[0];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: 1000 });
});

afterEach(() => {
  vi.useRealTimers();
});

const asked = { directory: "/repository", pullRequest };

test("each pull request is kept as a worktree's was last read, with when it was asked for, once it can't be read", async () => {
  const first = threadsRead({ title: "Fix it" });
  const second = threadsRead({ title: "Fix the login" });
  const signedOut = { kind: "signedOut" } as const;

  const read = vi
    .fn<Read>()
    .mockResolvedValueOnce(signedOut)
    .mockResolvedValueOnce(first)
    .mockImplementationOnce(async () => {
      vi.setSystemTime(9000);
      await Promise.resolve();

      return second;
    })
    .mockResolvedValueOnce(signedOut);

  const { readThreads, lastRead } = readsKept(read);

  await expect(readThreads(asked)).resolves.toBe(signedOut);
  expect(lastRead(asked)).toStrictEqual({ last: null });

  await expect(readThreads(asked)).resolves.toBe(first);
  vi.setSystemTime(2000);
  await expect(readThreads(asked)).resolves.toBe(second);
  await readThreads(asked);

  expect(lastReadRpc.output.parse(lastRead(asked))).toStrictEqual({
    last: { threads: second, asked: 2000 },
  });
});

test.each([
  ["worktree", { ...asked, directory: "/other" }],
  ["number", { ...asked, pullRequest: { ...pullRequest, number: 99 } }],
  ["repository", { ...asked, pullRequest: { ...pullRequest, repository: "octo/other" } }],
  ["host", { ...asked, pullRequest: { ...pullRequest, host: "github.example.com" } }],
])("a pull request read isn't kept as that of another %s", async (_, other) => {
  const { readThreads, lastRead } = readsKept(vi.fn<Read>().mockResolvedValue(threadsRead()));

  await readThreads(asked);

  expect(lastRead(other)).toStrictEqual({ last: null });
});

test("whose a pull request is is known once it's been read, in any worktree, as it last was, and not of another", async () => {
  const read = vi
    .fn<Read>()
    .mockResolvedValueOnce({ kind: "signedOut" })
    .mockResolvedValueOnce(threadsRead({ isOwn: true }))
    .mockResolvedValueOnce(threadsRead({ isOwn: false }));

  const { readThreads, isOwn } = readsKept(read);

  await readThreads(asked);

  expect(isOwn(pullRequest)).toBeUndefined();

  await readThreads(asked);

  expect(isOwn({ ...pullRequest, branch: "another-name", state: "merged" })).toBe(true);
  expect(isOwn({ ...pullRequest, number: 99 })).toBeUndefined();

  await readThreads({ ...asked, directory: "/other" });

  expect(isOwn(pullRequest)).toBe(false);
});
