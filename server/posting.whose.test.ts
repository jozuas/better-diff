import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullPage } from "../shared/pull-request";
import { isForAnother, saidOf } from "../shared/review";
import { finishedOf } from "../shared/unfinished";
import { host } from "../test/github";
import { commentOn, withPending } from "../test/pending-review";
import { postingElsewhere, pulls } from "../test/posting-elsewhere";
import type { Step, Write } from "../test/posting-elsewhere";
import type { Came } from "../test/pulls-on-github";
import { timeout } from "../test/repository";
import { inTurn } from "../test/review-writes";

const line = { side: "new", line: 5 } as const;

// Two of this version of the plugin, and an earlier one's.
const views = [false, false, true];

const view = fc.nat(views.length - 1);

const write: fc.Arbitrary<Write> = fc.record({
  view,
  does: fc.constantFrom(
    "adds",
    "adds",
    "edits",
    "setsAside",
    "deletes",
    "moves",
    "sendsAndRestores",
  ),
  at: fc.nat(),
});

const came: fc.Arbitrary<Came> = fc.oneof(
  { weight: 9, arbitrary: fc.constant("done" as const) },
  { weight: 1, arbitrary: fc.constantFrom("refused", "lost", "never") },
);

const pull = fc.constantFrom(...pulls);

const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 4, arbitrary: write.map((each) => ({ ...each, by: "user" as const })) },
  { weight: 4, arbitrary: view.map((each) => ({ by: "host" as const, view: each })) },
  {
    weight: 2,
    arbitrary: fc.option(pull, { freq: 6 }).map((each) => ({ by: "git" as const, pull: each })),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      by: fc.constant("posting" as const),
      view,
      asks: fc.constantFrom("shown", "all"),
      meanwhile: fc.array(fc.record({ write: fc.option(write, { freq: 1 }), came }), {
        maxLength: 8,
      }),
    }),
  },
  { weight: 1, arbitrary: came.map((each) => ({ by: "settling" as const, came: each })) },
);

const steps = fc.array(step, { maxLength: 30, size: "max" });

test("no comment is ever on a pull request it wasn't written on, or moved to, or posted twice, whatever's written, checked out and posted, by whichever views, in whatever order, and all that's finished and isn't for another is posted once it can be", async () => {
  await fc.assert(
    fc.asyncProperty(steps, pull, async (all, last) => {
      const { take, strays, pending } = postingElsewhere(views);

      await inTurn(
        [
          ...all,
          { by: "git", pull: last },
          { by: "settling", came: "done" },
          { by: "host", view: 0 },
          { by: "posting", view: 0, asks: "shown", meanwhile: [] },
        ],
        take,
      );

      expect(strays()).toStrictEqual([]);
      expect(
        finishedOf(pending()).filter((comment) => !isForAnother(comment, pullPage(last))),
      ).toStrictEqual([]);
    }),
    { numRuns: 500 },
  );
});

const [its, another] = [1, 12].map((number) => pullPage({ host, repository: "ada/app", number }));

const onThis = { ...commentOn(line, "And this?"), pullRequest: String(its) };

test.each([
  String(another),
  pullPage({ host, repository: "ada/fork", number: 1 }),
  pullPage({ host: "github.example.com", repository: "ada/app", number: 1 }),
])(
  "a comment written on %s isn't posted to pull request 1 of ada/app, whatever a view says it's for, nor what it's asked with, and stays as it is",
  async (pullRequest) => {
    await withPending(async ({ keep, input, postAll, posted, pending }) => {
      const comment = { ...commentOn(line), pullRequest };

      keep({ comments: [onThis, comment] });

      const { comments } = await input();

      await inTurn(
        [comment, saidOf(comment), { ...comment, pullRequest: onThis.pullRequest }],
        async (said) => {
          const asked = comments.slice(1).map(({ place }) => ({ comment: said, place }));

          await expect(
            postAll({ comments: [...comments.slice(0, 1), ...asked] }),
          ).resolves.toMatchObject({
            kind: "stopped",
            why: "edited",
          });
        },
      );

      expect(posted()).toStrictEqual([]);
      expect(pending().comments).toStrictEqual([onThis, comment]);
      await expect(postAll({ comments: comments.slice(0, 1) })).resolves.toMatchObject({
        kind: "posted",
        comments: 1,
      });
      expect(posted()).toMatchObject([{ comments: [{ body: "And this?" }] }]);
      expect(pending().comments).toStrictEqual([comment]);
    });
  },
  timeout,
);

test(
  "a review isn't posted where a comment in it has been moved to another pull request since GitHub started it, and pends there",
  async () => {
    await withPending(async ({ github, keep, postAll, posted, pending }) => {
      const moved = { ...onThis, pullRequest: String(another) };

      keep({ comments: [onThis] });
      github.before(2, () => {
        keep({ comments: [moved] });
      });

      await expect(postAll()).resolves.toMatchObject({ kind: "stopped", why: "edited" });
      expect(posted()).toStrictEqual([]);
      expect(pending().comments).toStrictEqual([moved]);
    });
  },
  timeout,
);

test(
  "comments for this pull request, and for none, are posted to it, though the view doesn't say which any is for, as an earlier version doesn't, and pend no longer",
  async () => {
    await withPending(async ({ keep, input, postAll, posted, pending }) => {
      keep({ comments: [onThis, commentOn(line)] });

      const { comments } = await input();
      const asked = comments.map(({ comment, place }) => ({ comment: saidOf(comment), place }));

      await expect(postAll({ comments: asked })).resolves.toMatchObject({
        kind: "posted",
        comments: 2,
      });
      expect(posted()).toMatchObject([{ comments: [{ body: "And this?" }, { body: "Why?" }] }]);
      expect(pending().comments).toStrictEqual([]);
    });
  },
  timeout,
);
