import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullSide } from "../shared/github";
import type { ThreadComment } from "../shared/pull-threads";
import { commit, hashOf } from "../test/commits";
import { viewer } from "../test/github";
import { withPull } from "../test/github-asking";
import { lines } from "../test/lines";
import { runGit, timeout, writeFile } from "../test/repository";
import { threadsRead } from "../test/threads-read";

const people = fc.constantFrom("ada", "bob", viewer);

// What gh gives as GitHub does, which control characters aren't.
const text = fc.string({
  unit: fc.oneof(
    fc.constantFrom("\r", "\n", "\t", " ", "<", '"', "\\", "\u{2028}"),
    fc.string({ unit: "grapheme", minLength: 1, maxLength: 1 }),
  ),
  minLength: 1,
});

// A line of a file, without a newline, or what has git take the file as binary.
const lineText = fc.string({
  unit: fc.oneof(
    fc.constantFrom("\r", "\t", " ", "+", "-", "\\", "@"),
    fc.string({ unit: "grapheme", minLength: 1, maxLength: 1 }),
  ),
});

// Why each comment's hidden, as GitHub has it, and as the client's told of it.
const hidings = [
  [null, null],
  ["SPAM", "spam"],
  ["OFF_TOPIC", "off-topic"],
  ["", "minimized"],
] as const;

interface Made {
  author: string;
  body: string;
  hiding: (typeof hidings)[number];
  // By the viewer, who hasn't submitted it.
  isPending: boolean;
}

const comment: fc.Arbitrary<Made> = fc.record({
  author: people,
  body: text,
  hiding: fc.constantFrom(...hidings),
  isPending: fc.boolean(),
});

const thread = fc.record({
  side: fc.constantFrom<PullSide[]>("LEFT", "RIGHT"),
  line: fc.integer({ min: 1, max: 40 }),
  resolvedBy: fc.option(people),
  first: comment,
  replies: fc.array(comment, { maxLength: 3 }),
});

// Only the viewer replies to what the viewer hasn't submitted, and that isn't either.
function commentsOf({ first, replies }: { first: Made; replies: readonly Made[] }): Made[] {
  return [
    first,
    ...replies.map(({ author, body, hiding, isPending }) => ({
      author,
      body,
      hiding,
      isPending: first.isPending || isPending,
    })),
  ];
}

// Who a review with the comment is by, and whether it's submitted.
function byline({ author, isPending }: Made): { author: string; state: "PENDING" | "COMMENTED" } {
  return isPending ? { author: viewer, state: "PENDING" } : { author, state: "COMMENTED" };
}

type Shown = Pick<ThreadComment, "author" | "body" | "hidden">;

// What everyone sees of the comments.
function shown(comments: readonly Made[]): Shown[] {
  return comments.flatMap(({ author, body, hiding, isPending }) =>
    isPending ? [] : [{ author, body, hidden: hiding[1] }],
  );
}

test(
  "every thread of a pull request is read whole, and in order, however many of them are read at once, but for what the viewer has pending",
  async () => {
    await withPull(async ({ github, url }) => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(thread, { maxLength: 4 }),
          fc.integer({ min: 1, max: 3 }),
          async (all, page) => {
            github.clear(url);

            for (const { side, line, resolvedBy, first, replies } of all) {
              const { body, hiding } = first;

              const { threads } = github.review(url, {
                ...byline(first),
                threads: [{ path: "a.txt", side, line, resolvedBy, body, hidden: hiding[0] }],
              });

              for (const reply of commentsOf({ first, replies }).slice(1)) {
                github.review(url, {
                  ...byline(reply),
                  replies: [
                    { thread: String(threads[0]), body: reply.body, hidden: reply.hiding[0] },
                  ],
                });
              }
            }

            const read = await threadsRead(page);

            expect(
              read.threads.map(({ resolvedBy, comments }) => ({
                resolvedBy,
                comments: comments.map(({ author, body, hidden }) => ({ author, body, hidden })),
              })),
            ).toStrictEqual(
              all
                .map(({ resolvedBy, ...comments }) => ({
                  resolvedBy,
                  comments: shown(commentsOf(comments)),
                }))
                .filter(({ comments }) => comments.length > 0),
            );
          },
        ),
        { numRuns: 10 },
      );
    });
  },
  timeout,
);

test(
  "a thread's text is its line's, whatever that says",
  async () => {
    await withPull(async ({ github, repository, url }) => {
      await fc.assert(
        fc.asyncProperty(fc.array(lineText, { minLength: 1, maxLength: 5 }), async (written) => {
          github.clear(url);
          writeFile(repository, "new.txt", `${written.join("\n")}\n`);
          commit(repository);
          github.review(url, {
            author: "bob",
            threads: written.map((_, index) => ({
              path: "new.txt",
              line: index + 1,
              body: "Why?",
            })),
          });

          const read = await threadsRead();

          expect(read.threads.map(({ position }) => position.text)).toStrictEqual(written);
        }),
        { numRuns: 8 },
      );
    });
  },
  timeout,
);

test("a thread is on the lines its first comment is on, as they were as it was made, and as they are now, by the path its file has now", async () => {
  await withPull(async ({ github, repository, url }) => {
    const made = hashOf(repository, "HEAD");
    const body = "Why?";

    github.review(url, {
      author: "bob",
      threads: [
        { path: "a.txt", line: 30, body },
        { path: "a.txt", startLine: 28, line: 30, body },
        { path: "a.txt", startLine: 5, startSide: "LEFT", line: 30, body },
        { path: "a.txt", line: 7, side: "LEFT", body },
        { path: "a.txt", line: 5, body },
        { path: "a.txt", line: 15, body },
        { path: "a.txt", subjectType: "FILE", body },
      ],
    });

    writeFile(repository, "a.txt", `first\n${lines([30])}`);
    runGit(repository, ["add", "--all"]);
    runGit(repository, ["mv", "a.txt", "moved.txt"]);
    commit(repository);

    const read = await threadsRead();
    const right = { path: "moved.txt", isFile: false, side: "RIGHT" };

    expect(
      read.threads.map(({ position, isOutdated }) => ({ ...position, isOutdated })),
    ).toStrictEqual([
      {
        ...right,
        now: { line: 31, start: null },
        made: { commit: made, line: 30, start: null },
        text: "changed 30",
        isOutdated: false,
      },
      {
        ...right,
        now: { line: 31, start: { line: 29, side: "RIGHT" } },
        made: { commit: made, line: 30, start: { line: 28, side: "RIGHT" } },
        text: "changed 30",
        isOutdated: false,
      },
      {
        ...right,
        now: { line: 31, start: { line: 5, side: "LEFT" } },
        made: { commit: made, line: 30, start: { line: 5, side: "LEFT" } },
        text: "changed 30",
        isOutdated: false,
      },
      {
        ...right,
        side: "LEFT",
        now: { line: 7, start: null },
        made: { commit: made, line: 7, start: null },
        text: "line 7",
        isOutdated: false,
      },
      {
        ...right,
        now: null,
        made: { commit: made, line: 5, start: null },
        text: "changed 5",
        isOutdated: true,
      },
      {
        ...right,
        now: { line: 16, start: null },
        made: { commit: made, line: 15, start: null },
        text: null,
        isOutdated: true,
      },
      { ...right, isFile: true, now: null, made: null, text: null, isOutdated: false },
    ]);
    expect(read.threads.map(({ hunk }) => hunk.split("\n").at(-1))).toStrictEqual([
      "+changed 30",
      "+changed 30",
      "+changed 30",
      " line 7",
      "+changed 5",
      "",
      "",
    ]);
  });
});

test("a thread says who can do what with it, and who's resolved it", async () => {
  await withPull(async ({ github, url }) => {
    const on = { path: "a.txt", line: 5, body: "Why?" };

    github.review(url, { author: "bob", threads: [on, { ...on, resolvedBy: "ada" }] });

    const open = { isResolved: false, resolvedBy: null, canReply: true, canResolve: true };
    const resolved = { ...open, isResolved: true, resolvedBy: "ada" };

    await expect(threadsRead()).resolves.toMatchObject({ threads: [open, resolved] });

    github.change(url, { isLocked: true, permission: "READ" });

    const neither = { canReply: false, canResolve: false };

    await expect(threadsRead()).resolves.toMatchObject({
      threads: [
        { ...open, ...neither },
        { ...resolved, ...neither },
      ],
    });
  });
});

test("a thread is still read once the accounts of those in it are gone, and the commit it was made on", async () => {
  await withPull(async ({ github, repository, url }) => {
    github.review(url, {
      author: "bob",
      threads: [{ path: "a.txt", line: 5, body: "Why?", resolvedBy: "bob" }],
    });
    github.change(url, { goneAccounts: ["bob"], goneCommits: [hashOf(repository, "HEAD")] });

    await expect(threadsRead()).resolves.toMatchObject({
      threads: [
        {
          position: { now: { line: 5 }, made: null },
          isResolved: true,
          resolvedBy: null,
          comments: [{ author: null, body: "Why?" }],
        },
      ],
    });
  });
});

test("a comment has its page, and when it was written", async () => {
  await withPull(async ({ github, url }) => {
    github.review(url, {
      author: "bob",
      threads: [{ path: "a.txt", line: 5, body: "Why?" }],
    });

    const { threads } = await threadsRead();

    expect(threads.map(({ comments }) => comments)).toStrictEqual([
      [
        {
          id: "PRRC_4",
          author: "bob",
          body: "Why?",
          written: Date.parse("2026-01-01T00:00:04Z"),
          url: `${url}#discussion_r4`,
          hidden: null,
        },
      ],
    ]);
  });
});
