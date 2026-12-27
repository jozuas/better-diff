import { expect, test, vi } from "vitest";

import { resolvedRpc } from "../shared/pull-threads";
import { withPull } from "../test/github-asking";
import type { Opened } from "../test/github-asking";
import { pullRequest } from "../test/threads-read";
import { threadsResolved } from "./threads-resolved";

type Subscriber = Parameters<ReturnType<typeof threadsResolved>["watch"]>[1];

// Has the pull request have a thread of Bob's, and gives its ID.
function asked({ github, url }: Opened): string {
  const { threads } = github.review(url, {
    author: "bob",
    threads: [{ path: "a.txt", line: 5, body: "Why?" }],
  });

  return String(threads[0]);
}

// A subscriber, and what tells it, which takes only what the subscription's events are.
function subscriber(leaving = new AbortController()) {
  const push = vi.fn<Subscriber["push"]>(async (event) => {
    resolvedRpc.event.parse(event);
    await Promise.resolve();
  });

  return { push, signal: leaving.signal };
}

test("each thread resolved, or unresolved, is told to all who subscribe, but where GitHub refuses, and to none who has left", async () => {
  await withPull(async (opened) => {
    const thread = asked(opened);
    const leaving = new AbortController();
    const [stays, too, leaves] = [subscriber(), subscriber(), subscriber(leaving)];
    const { resolve, watch } = threadsResolved();

    for (const each of [stays, too, leaves]) {
      watch(resolvedRpc.input.parse({}), each);
    }

    await expect(resolve({ pullRequest, thread, isResolved: true })).resolves.toStrictEqual({
      kind: "done",
    });

    leaving.abort();
    await resolve({ pullRequest, thread, isResolved: false });
    opened.github.change(opened.url, { permission: "READ" });

    await expect(resolve({ pullRequest, thread, isResolved: true })).resolves.toMatchObject({
      kind: "refused",
    });

    const told = [
      { thread, isResolved: true },
      { thread, isResolved: false },
    ];

    expect([stays, too, leaves].map(({ push }) => push.mock.calls.flat())).toStrictEqual([
      told,
      told,
      told.slice(0, 1),
    ]);
  });
});
