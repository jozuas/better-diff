import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import { resolveThreadRpc } from "../shared/pull-threads";
import { host, viewer, withGitHub } from "../test/github";
import { withPull } from "../test/github-asking";
import type { Opened } from "../test/github-asking";
import { timeout } from "../test/repository";
import { pullRequest, threadsRead } from "../test/threads-read";
import { resolveSeen, resolveThread } from "./resolve-thread";

type Resolved = RpcOutput<typeof resolveThreadRpc>;

// What's answered to a client that has the thread resolved, or not, as the RPC's schemas take and
// give it.
async function resolved(thread: string, isResolved: boolean): Promise<Resolved> {
  const answer = await resolveThread(
    resolveThreadRpc.input.parse({ pullRequest, thread, isResolved }),
  );

  return resolveThreadRpc.output.parse(answer);
}

const why = { path: "a.txt", line: 5, body: "Why?" };

// Has the pull request have a thread of Bob's, and nothing else, resolved by him or not.
function threadOn({ github, url }: Opened, isResolved: boolean): string {
  github.clear(url);

  const { threads } = github.review(url, {
    author: "bob",
    threads: [{ ...why, resolvedBy: isResolved ? "bob" : null }],
  });

  return String(threads[0]);
}

test.each([
  [false, true, viewer],
  [false, false, null],
  [true, true, "bob"],
  [true, false, null],
])("a thread is resolved, or not, as asked: from %s to %s, by %s", async (was, isResolved, by) => {
  await withPull(async (opened) => {
    await expect(resolved(threadOn(opened, was), isResolved)).resolves.toStrictEqual({
      kind: "done",
    });
    // GitHub isn't asked again how it is.
    expect(opened.github.asked()).toHaveLength(1);
    await expect(threadsRead()).resolves.toMatchObject({
      threads: [{ isResolved, resolvedBy: by }],
    });
  });
});

type Failing = Parameters<Opened["github"]["fail"]>[0]["answer"];

// An answer with neither what was asked for nor an error.
const empty: Failing = { body: '{"data":{}}' };

// The ways GitHub was seen to fail, or can, though it's done what it was asked.
const failings: Failing[] = [
  empty,
  "drop",
  "cut",
  { status: 502, headers: { "content-type": "text/html" }, body: "<html>" },
  { body: '{"errors":[{"message":"Something went wrong"}]}' },
  { body: '{"data":null,"errors":[{"type":"FORBIDDEN","message":"No"}]}' },
];

test(
  "a thread is said to be resolved, or unresolved, just where it is, though GitHub fails to say so",
  async () => {
    await withPull(async (opened) => {
      await fc.assert(
        fc.asyncProperty(
          fc.boolean(),
          fc.constantFrom<[string, boolean][]>(
            ["resolveReviewThread", true],
            ["unresolveReviewThread", false],
          ),
          fc.constantFrom(...failings),
          fc.boolean(),
          async (was, [of, isResolved], answer, isDone) => {
            const thread = threadOn(opened, was);

            opened.github.fail({ of, isDone, answer });

            const { kind } = await resolved(thread, isResolved);
            const { threads } = await threadsRead();

            expect(threads.map((now) => now.isResolved === isResolved)).toStrictEqual([
              kind === "done",
            ]);
          },
        ),
        {
          numRuns: 14,
          examples: [
            [false, ["resolveReviewThread", true], empty, false],
            [true, ["unresolveReviewThread", false], empty, false],
          ],
        },
      );
    });
  },
  timeout,
);

test("a thread the viewer may not resolve isn't, and says why, as GitHub does", async () => {
  await withPull(async (opened) => {
    const thread = threadOn(opened, false);

    opened.github.change(opened.url, { permission: "READ" });

    await expect(resolved(thread, true)).resolves.toStrictEqual({
      kind: "refused",
      reason: `${viewer} does not have the correct permissions to execute \`ResolveReviewThread\``,
    });
  });
});

test("a thread isn't said to be resolved where GitHub answers neither that it is nor how it is, but why it wasn't", async () => {
  await withPull(async (opened) => {
    const thread = threadOn(opened, false);

    opened.github.fail({
      of: "resolveReviewThread",
      isDone: true,
      answer: { status: 502, headers: {} },
    });
    opened.github.fail({ of: "node", answer: { status: 503, headers: {} } });

    await expect(resolved(thread, true)).resolves.toStrictEqual({
      kind: "unanswered",
      reason: "gh: HTTP 502",
    });
  });
});

test("nobody signed in resolves no thread", async () => {
  await withGitHub(async (github) => {
    await expect(resolved("PRRT_1", true)).resolves.toStrictEqual({ kind: "signedOut" });
    expect(github.asked()).toStrictEqual([]);
  }, {});
});

// The comments of the pull request's threads, by GitHub's IDs.
async function commentsSeen(): Promise<string[]> {
  const { threads } = await threadsRead();

  return threads.flatMap(({ comments }) => comments.map(({ id }) => id));
}

interface Since {
  // What's been written in the thread since, in order, and who by, and whether it's hidden.
  written: { author: string; hidden: string | null }[];
  isResolved?: boolean;
  // Whose account is gone.
  gone?: string[];
  came: Awaited<ReturnType<typeof resolveSeen>>;
}

const eve = { author: "eve", hidden: null };
const bob = { author: "bob", hidden: null };
const isDone = { kind: "resolved" } as const;
const mine = { author: viewer, hidden: null };

test.each<[string, Since]>([
  ["nobody has written in it", { written: [], came: isDone }],
  ["only the viewer has", { written: [mine], came: isDone }],
  ["all anyone else has is hidden", { written: [{ ...eve, hidden: "SPAM" }], came: isDone }],
  ["it's resolved already", { written: [eve], isResolved: true, came: { kind: "already" } }],
  ["another has", { written: [eve, mine], came: { kind: "written", by: "eve" } }],
  ["others have", { written: [eve, bob], came: { kind: "written", by: "bob" } }],
  ["one who's gone has", { written: [eve], gone: ["eve"], came: { kind: "written", by: null } }],
])(
  "a thread that's to be resolved as it was seen is, or isn't, and says who's written in it since, where %s",
  async (_, { written, isResolved = false, gone = [], came }) => {
    await withPull(async (opened) => {
      const { github, url } = opened;
      const thread = threadOn(opened, isResolved);
      const seen = await commentsSeen();

      for (const { author, hidden } of written) {
        github.review(url, { author, replies: [{ thread, body: "Hm", hidden }] });
      }

      github.change(url, { goneAccounts: gone });

      await expect(resolveSeen(host, thread, seen)).resolves.toStrictEqual(came);

      const { threads } = await threadsRead();

      expect(threads.map((now) => now.isResolved)).toStrictEqual([came.kind !== "written"]);
      expect(threads.map(({ resolvedBy }) => resolvedBy === "bob")).toStrictEqual([isResolved]);
    });
  },
);

test.each<[string, string, Awaited<ReturnType<typeof resolveSeen>>]>([
  ["how it is", "node", { kind: "unanswered", reason: "gh: HTTP 502" }],
  ["that it's resolved", "resolveReviewThread", { kind: "unanswered", reason: "gh: HTTP 502" }],
])(
  "a thread that's to be resolved as it was seen isn't, and says why, where GitHub doesn't say %s",
  async (_, of, expected) => {
    await withPull(async (opened) => {
      const thread = threadOn(opened, false);
      const seen = await commentsSeen();

      opened.github.fail({ of, answer: { status: 502, headers: {} } });

      await expect(resolveSeen(host, thread, seen)).resolves.toStrictEqual(expected);
    });
  },
);
