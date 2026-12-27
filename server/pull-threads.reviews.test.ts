import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commit, hashOf } from "../test/commits";
import { viewer } from "../test/github";
import { answered, withPull } from "../test/github-asking";
import { documents } from "../test/github-documents";
import { permissions } from "../test/github-state";
import { gitHubText } from "../test/github-text";
import { lines } from "../test/lines";
import { timeout, writeFile } from "../test/repository";
import { threadsRead } from "../test/threads-read";

// What becomes of a pull request, as GitHub has it, and as the client's told of it.
const states = [
  ["OPEN", "open"],
  ["MERGED", "merged"],
  ["CLOSED", "closed"],
] as const;

test(
  "a pull request is read with what it's called and says, whatever that is, and what's become of it",
  async () => {
    await withPull(async ({ github, url }) => {
      await fc.assert(
        fc.asyncProperty(
          gitHubText,
          fc.oneof(gitHubText, fc.constant("")),
          fc.constantFrom(...states),
          fc.boolean(),
          fc.boolean(),
          fc.constantFrom(...permissions.options),
          async (title, body, [state, told], isDraft, isLocked, permission) => {
            github.change(url, { title, body, state, isDraft, isLocked, permission });

            await expect(threadsRead()).resolves.toMatchObject({
              title,
              body,
              state: told,
              isDraft,
              isLocked,
              canWrite: !["READ", "TRIAGE"].includes(permission),
            });
          },
        ),
        {
          numRuns: 10,
          examples: [
            ["Fix", "", states[0], true, false, "READ"],
            ["Fix", "", states[1], true, false, "TRIAGE"],
            ["Fix", "", states[2], true, false, "WRITE"],
            ["Fix", "", states[0], false, true, "MAINTAIN"],
            ["Fix", "", states[0], false, true, "ADMIN"],
          ],
        },
      );
    });
  },
  timeout,
);

test("a pull request is still read once the account that opened it is gone", async () => {
  await withPull(async ({ github, url }) => {
    github.change(url, { goneAccounts: ["ada"] });

    await expect(threadsRead()).resolves.toMatchObject({ author: null, title: "Fix the login" });
  });
});

// What a review says of the pull request, as GitHub has it, and as the client's told of it: nothing of
// one that isn't submitted.
const verdicts = [
  ["COMMENTED", "commented"],
  ["APPROVED", "approved"],
  ["CHANGES_REQUESTED", "changesRequested"],
  ["DISMISSED", "dismissed"],
  ["PENDING", undefined],
] as const;

// Who a review's by, as GitHub knew them, and as the client's told of them: nobody once they're gone.
const authors = [
  ["ada", "ada"],
  [viewer, viewer],
  ["eve", null],
] as const;

test(
  "every review submitted is read whole, and in order, however many of them are read at once, though its account's gone, or its commit",
  async () => {
    await withPull(async ({ github, repository, url }) => {
      const gone = hashOf(repository, "HEAD");

      writeFile(repository, "b.txt", "changed\n");

      const kept = commit(repository);

      github.change(url, { goneAccounts: ["eve"], goneCommits: [gone] });

      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.record({
              author: fc.constantFrom(...authors),
              verdict: fc.constantFrom(...verdicts),
              body: fc.oneof(gitHubText, fc.constant("")),
              commit: fc.constantFrom([gone, null] as const, [kept, kept] as const),
            }),
            { maxLength: 5 },
          ),
          fc.integer({ min: 1, max: 3 }),
          async (all, page) => {
            github.clear(url);

            const made = all.map(
              ({ author: [by, author], verdict: [state, verdict], body, commit: [on, at] }) => ({
                id: github.review(url, { author: by, state, body, commit: on }).review,
                author,
                verdict,
                body,
                commit: at,
              }),
            );

            const { reviews } = await threadsRead(page);

            expect(
              reviews.map(({ id, author, verdict, body, commit: at }) => ({
                id,
                author,
                verdict,
                body,
                commit: at,
              })),
            ).toStrictEqual(made.filter(({ verdict }) => verdict !== undefined));
          },
        ),
        {
          numRuns: 10,
          examples: [
            [
              verdicts.map((verdict) => ({
                author: authors[0],
                verdict,
                body: "Fine",
                commit: [kept, kept] as const,
              })),
              1,
            ],
          ],
        },
      );
    });
  },
  timeout,
);

test("a review has its page, and when it was submitted, by which it comes after one submitted while it was being written", async () => {
  await withPull(async ({ github, repository, url, pend }) => {
    const first = pend([], "Mine");
    const { review: second } = github.review(url, { author: "bob", state: "APPROVED" });

    await answered(documents.submit, { input: { pullRequestReviewId: first, event: "COMMENT" } });

    const { reviews } = await threadsRead();
    const at = hashOf(repository, "HEAD");

    expect([first, second]).toStrictEqual(["PRR_2", "PRR_3"]);
    expect(reviews).toStrictEqual([
      {
        id: second,
        author: "bob",
        verdict: "approved",
        body: "",
        submitted: Date.parse("2026-01-01T00:00:03Z"),
        url: `${url}#pullrequestreview-3`,
        commit: at,
      },
      {
        id: first,
        author: viewer,
        verdict: "commented",
        body: "Mine",
        submitted: Date.parse("2026-01-01T00:00:04Z"),
        url: `${url}#pullrequestreview-2`,
        commit: at,
      },
    ]);
  });
});

test("a push while reviews are read has it all read again", async () => {
  await withPull(async ({ github, repository, url }) => {
    const ids = ["bob", "eve", "ada"].map((author) => github.review(url, { author }).review);

    github.before(2, () => {
      writeFile(repository, "a.txt", lines([20]));
      commit(repository);
    });

    const read = await threadsRead(1);

    expect(read.head).toBe(hashOf(repository, "HEAD"));
    expect(read.reviews.map(({ id }) => id)).toStrictEqual(ids);
    // Two of the first try, which stops there, and three of the second.
    expect(github.asked()).toHaveLength(5);
  });
});

test("threads and reviews that each fit on a page are read by asking once", async () => {
  await withPull(async ({ github, url }) => {
    const on = { path: "a.txt", line: 5, body: "Why?" };

    github.review(url, { author: "bob", threads: [on, on] });
    github.review(url, { author: "eve", body: "Fine" });

    await expect(threadsRead(2)).resolves.toMatchObject({
      threads: [{}, {}],
      reviews: [{ author: "bob" }, { author: "eve" }],
    });
    expect(github.asked()).toHaveLength(1);
  });
});
