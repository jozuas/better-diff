import * as fc from "fast-check";
import { expect, test } from "vitest";
import { z } from "zod";

import type { PullSide } from "../shared/github";
import type { Verdict } from "../shared/posting";
import { hashOf } from "../test/commits";
import { host, viewer } from "../test/github";
import { withPull } from "../test/github-asking";
import { gitHubText } from "../test/github-text";
import { timeout } from "../test/repository";
import { gitHubReviews } from "./github-reviews";

const pull = { host, repository: "ada/app", number: 1 };

const reviews = gitHubReviews(pull);

const onLine = { path: "a.txt", side: "RIGHT", line: 5 } as const;

const commented = z.object({
  comments: z.array(z.object({ id: z.string(), replyTo: z.string().nullable() })),
});

const side = fc.constantFrom<PullSide[]>("LEFT", "RIGHT");

// The lines the pull request's diff shows, as it changes the fifth and the thirtieth.
const shown = [2, 3, 4, 5, 6, 7, 8, 27, 28, 29, 30, 31, 32, 33];

// Where a comment goes, on one line or from one to another, with the lines it's on, as GitHub gives
// them, and the sides.
const places = fc.oneof(
  fc.record({ line: fc.constantFrom(...shown), last: side }).map(({ line, last }) => ({
    place: { path: "a.txt", side: last, line },
    lines: { line, start: null },
    sides: { side: last, startSide: null },
  })),
  fc
    .record({
      ends: fc.subarray(shown, { minLength: 2, maxLength: 2 }),
      first: side,
      last: side,
    })
    .map(({ ends: [start = 0, line = 0], first, last }) => ({
      place: { path: "a.txt", side: last, line, start: { line: start, side: first } },
      lines: { line, start },
      sides: { side: last, startSide: first },
    })),
);

test(
  "a review comes to GitHub as it's given, and back whole, as it's started, and by its ID, whatever it says, and however many of its comments are read at once",
  async () => {
    await withPull(async ({ github, repository, url }) => {
      const commit = hashOf(repository, "HEAD");

      await fc.assert(
        fc.asyncProperty(
          gitHubText,
          fc.array(fc.record({ on: places, body: gitHubText }), { maxLength: 4 }),
          fc.integer({ min: 1, max: 3 }),
          async (body, given, page) => {
            github.clear(url);

            const paged = gitHubReviews(pull, page);

            const created = await paged.create(
              commit,
              body,
              given.map(({ on, body: said }) => ({ place: on.place, body: said })),
            );

            const [kept] = github.reviews(url);

            expect(kept).toMatchObject({
              author: viewer,
              state: "PENDING",
              body,
              commit,
              comments: given.map(({ on, body: said }) => ({ ...on.sides, body: said })),
            });
            expect(created).toMatchObject({
              kind: "done",
              review: {
                id: kept?.id,
                state: "PENDING",
                body,
                commit,
                comments: given.map(({ on, body: said }) => ({
                  path: "a.txt",
                  ...on.lines,
                  body: said,
                  replyTo: null,
                })),
              },
            });
            await expect(paged.read(String(kept?.id))).resolves.toStrictEqual({
              ...created,
              kind: "read",
            });
          },
        ),
        { numRuns: 10 },
      );
    });
  },
  timeout,
);

test("a comment's control characters come to GitHub as they are, but back as gh gives them", async () => {
  await withPull(async ({ github, repository, url }) => {
    const body = "esc \u{1B}[1m, next line \u{85}";

    await expect(
      reviews.create(hashOf(repository, "HEAD"), "", [{ place: onLine, body }]),
    ).resolves.toMatchObject({ review: { comments: [{ body: "esc ^[[1m, next line ^E" }] } });
    expect(github.reviews(url)).toMatchObject([{ comments: [{ body }] }]);
  });
});

test("a reply joins the review it's added to, which tells it from a comment that starts a thread", async () => {
  await withPull(async ({ github, url, pend }) => {
    const { threads } = github.review(url, {
      author: "bob",
      threads: [{ path: "a.txt", line: 5, body: "Why?" }],
    });

    const id = pend([{ path: "a.txt", line: 30, body: "And this?" }]);
    const replied = await reviews.reply(id, String(threads[0]), "Because");
    const read = await reviews.read(id);
    const [, reply] = z.object({ review: commented }).parse(read).review.comments;

    expect(read).toMatchObject({
      review: {
        state: "PENDING",
        url: `${url}#pullrequestreview-${id.replace("PRR_", "")}`,
        comments: [
          { body: "And this?", line: 30, replyTo: null },
          { body: "Because", line: 5 },
        ],
      },
    });
    expect(replied).toStrictEqual({ kind: "done", comment: reply?.id });
    expect(reply?.replyTo).toMatch(/^PRRC_/u);
  });
});

test.each<[Verdict, string, string]>([
  ["COMMENT", "COMMENTED", ""],
  ["APPROVE", "APPROVED", ""],
  ["REQUEST_CHANGES", "CHANGES_REQUESTED", "Not yet"],
])(
  "a review submitted to %s is %s, with its text in place of the mark, though it's %j",
  async (verdict, state, body) => {
    await withPull(async ({ github, url, pend }) => {
      const id = pend([{ path: "a.txt", line: 5, body: "Why?" }], "the mark");

      await expect(reviews.submit(id, verdict, body)).resolves.toStrictEqual({
        kind: "done",
        state,
      });
      expect(github.reviews(url)).toMatchObject([{ state, body }]);
    });
  },
);

test("a review deleted is gone, and none by its ID", async () => {
  await withPull(async ({ github, url, pend }) => {
    const id = pend([{ path: "a.txt", line: 5, body: "Why?" }]);

    await expect(reviews.remove(id)).resolves.toStrictEqual({ kind: "done" });
    await expect(reviews.read(id)).resolves.toStrictEqual({ kind: "read", review: null });
    await expect(reviews.mine()).resolves.toStrictEqual({ kind: "read", reviews: [] });
    expect(github.reviews(url)).toStrictEqual([]);
  });
});

test("the viewer's reviews are all those they've submitted, and then every one that's pending, though two are, each whole, and none of anyone else's", async () => {
  await withPull(async ({ github, url, pend }) => {
    const on = { path: "a.txt", line: 5 };

    const pending = pend([
      { ...on, body: "first" },
      { ...on, body: "second" },
    ]);

    github.review(url, { author: viewer, body: "dismissed", state: "DISMISSED" });
    github.review(url, { author: viewer, body: "mine", state: "APPROVED" });
    github.review(url, { author: "bob", body: "theirs" });

    const other = pend([]);

    github.review(url, { author: viewer, body: "mine too" });

    await expect(gitHubReviews(pull, 1).mine()).resolves.toMatchObject({
      kind: "read",
      reviews: [
        { body: "dismissed", state: "DISMISSED" },
        { body: "mine", state: "APPROVED" },
        { body: "mine too", state: "COMMENTED" },
        { id: pending, state: "PENDING", comments: [{ body: "first" }, { body: "second" }] },
        { id: other, state: "PENDING" },
      ],
    });
  });
});

test("a review on a commit GitHub no longer has is on none", async () => {
  await withPull(async ({ github, repository, url }) => {
    github.review(url, { author: viewer });
    github.change(url, { goneCommits: [hashOf(repository, "HEAD")] });

    await expect(reviews.mine()).resolves.toMatchObject({ reviews: [{ commit: null }] });
  });
});

test("where the viewer's reviews can't be read says why, and not that there are none", async () => {
  await withPull(async ({ github, pend }) => {
    const failure = { kind: "refused", reason: "Not with this token\nNor this" };
    const [first, second] = failure.reason.split("\n").map((message) => ({ message }));

    const answer = {
      body: JSON.stringify({ errors: [first, { ...second, type: "NOT_FOUND" }, first] }),
    };

    const id = pend([]);

    github.fail({ of: "node", answer });
    await expect(reviews.read(id)).resolves.toStrictEqual(failure);
    github.fail({ of: "viewer", answer });
    await expect(reviews.mine()).resolves.toStrictEqual(failure);
    github.fail({ of: "node", answer });
    await expect(reviews.mine()).resolves.toStrictEqual(failure);
  });
});

test("what an organization's single sign-on refuses certainly isn't done", async () => {
  await withPull(async ({ github, pend }) => {
    const id = pend([]);
    const url = "https://github.com/orgs/acme/sso";

    github.fail({
      of: "submitPullRequestReview",
      answer: {
        headers: { "content-type": "application/json", "x-github-sso": `required; url=${url}` },
        body: '{"errors":[{"type":"FORBIDDEN","message":"Protected"}]}',
      },
    });

    await expect(reviews.submit(id, "COMMENT", "")).resolves.toStrictEqual({
      kind: "notDone",
      failure: { kind: "unauthorized", url },
    });
  });
});
