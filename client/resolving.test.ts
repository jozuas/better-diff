import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { pullThread, threadsRead } from "../test/pull-threads";
import { asAsked, resolving } from "./resolving";
import type { AskedOf, Resolving } from "./resolving";

const pullRequest = {
  number: 12,
  branch: "work",
  base: "main",
  repository: "octo/sample",
  host: "github.com",
  isGitHub: true,
};

type Request = Parameters<Resolving["resolve"]>[0];

type Asking = Parameters<typeof resolving>[0];

const ids = ["t1", "t2"] as const;

// What's asked, of two threads, so that one's often asked for again before it's answered, and
// whether GitHub refuses it.
const requests = fc.array(
  fc.record({ thread: fc.constantFrom(...ids), isResolved: fc.boolean(), refused: fc.boolean() }),
  { maxLength: 8 },
);

// The threads read before any was asked for, some resolved.
const resolvedBefore = fc.record({ t1: fc.boolean(), t2: fc.boolean() });

type Before = typeof resolvedBefore extends fc.Arbitrary<infer Each> ? Each : never;

// Whether each of the threads read before shows as resolved, once they've been asked to be.
function shownOf(before: Before, asked: AskedOf): Before {
  const { threads } = asAsked(
    threadsRead({ threads: ids.map((id) => pullThread({ id, isResolved: before[id] })) }),
    0,
    asked,
  );

  const [t1 = false, t2 = false] = threads.map(({ isResolved }) => isResolved);

  return { t1, t2 };
}

// GitHub, which has each thread as it was, and answers when the scheduler has it, refusing some.
function gitHub(scheduler: fc.Scheduler, before: Before, refusals: readonly boolean[]) {
  const has = { ...before };
  const left = [...refusals];

  return {
    has,
    ask: async ({ thread, isResolved }: Request) => {
      const refused = left.shift() ?? false;

      await scheduler.schedule(Promise.resolve(), "answered");

      if (refused) {
        return { kind: "refused", reason: "Locked" } as const;
      }

      if (thread === "t1" || thread === "t2") {
        has[thread] = isResolved;
      }

      return { kind: "done" } as const;
    },
  };
}

const quiet = {
  onAnswered: vi.fn<Asking["onAnswered"]>(),
  onRefused: vi.fn<Asking["onRefused"]>(),
};

test("a thread shows as it was last asked to be at once, and once all that's asked is answered, as GitHub has it, whatever it refuses, and in whatever order it answers for each thread", async () => {
  await fc.assert(
    fc.asyncProperty(fc.scheduler(), resolvedBefore, requests, async (scheduler, before, asked) => {
      const { has, ask } = gitHub(
        scheduler,
        before,
        asked.map(({ refused }) => refused),
      );

      const { resolve, state } = resolving({ ask, ...quiet });
      const shown: Partial<Before>[] = [];

      const done = asked.map(async ({ thread, isResolved }) => {
        const answered = resolve({ pullRequest, thread, isResolved });

        shown.push({ [thread]: shownOf(before, state())[thread] });
        await answered;
      });

      await scheduler.waitFor(Promise.all(done));

      expect(shown).toStrictEqual(
        asked.map(({ thread, isResolved }) => ({ [thread]: isResolved })),
      );
      expect(shownOf(before, state())).toStrictEqual(has);
    }),
  );
});

test("a thread asked for again shows as it was asked to last while GitHub answers what it was asked first", async () => {
  const ask = vi
    .fn<Asking["ask"]>()
    .mockResolvedValueOnce({ kind: "done" })
    .mockReturnValueOnce(new Promise(() => {}));

  const { resolve, state } = resolving({ ask, ...quiet });
  const first = resolve({ pullRequest, thread: "t1", isResolved: true });

  void resolve({ pullRequest, thread: "t1", isResolved: false });
  await first;

  expect(state().get("t1")?.isResolved).toBe(false);
});

test("each request is answered, after which the threads are read again, and says why where it's refused, or can't be asked", async () => {
  const onAnswered = vi.fn<Asking["onAnswered"]>();
  const onRefused = vi.fn<Asking["onRefused"]>();
  const listener = vi.fn<() => void>();

  const ask = vi
    .fn<Asking["ask"]>()
    .mockResolvedValueOnce({ kind: "missing" })
    .mockRejectedValueOnce(new Error("Disconnected"))
    .mockResolvedValueOnce({ kind: "done" });

  const { resolve, state, subscribe } = resolving({ ask, onAnswered, onRefused });
  const unsubscribe = subscribe(listener);
  const request = { pullRequest, thread: "t1", isResolved: true };

  const came = [await resolve(request), await resolve(request)];

  expect(onRefused.mock.calls).toStrictEqual(came.map((failure) => [request, failure]));
  expect([state().size, listener.mock.calls.length]).toStrictEqual([0, 4]);

  unsubscribe();
  came.push(await resolve(request));

  expect(came).toStrictEqual([
    { kind: "missing" },
    { kind: "unanswered", reason: "Disconnected" },
    null,
  ]);
  expect([onAnswered, onRefused, listener].map(({ mock }) => mock.calls.length)).toStrictEqual([
    3, 2, 4,
  ]);
  expect(ask).toHaveBeenLastCalledWith(request);
});

test("a thread shows as it's asked to be until it's read from GitHub as it was after that was done, and who resolved it", () => {
  const read = threadsRead({
    viewer: "grace",
    threads: [
      pullThread(),
      pullThread({ id: "t2", isResolved: true, resolvedBy: "ada" }),
      pullThread({ id: "t3", isResolved: true, resolvedBy: "ada" }),
    ],
  });

  const asked = new Map([
    ["t1", { isResolved: true, said: 5 }],
    ["t2", { isResolved: false, said: undefined }],
    ["t3", { isResolved: true, said: 5 }],
  ]);

  const unresolved = { isResolved: false, resolvedBy: null };

  expect(asAsked(read, 5, asked)).toStrictEqual({
    ...read,
    threads: [
      { ...read.threads[0], isResolved: true, resolvedBy: "grace" },
      { ...read.threads[1], ...unresolved },
      read.threads[2],
    ],
  });
  expect(asAsked(read, 6, asked).threads).toStrictEqual([
    read.threads[0],
    { ...read.threads[1], ...unresolved },
    read.threads[2],
  ]);
});
