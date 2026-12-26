import { writeFileSync } from "node:fs";
import { join } from "node:path";

import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { Verdict } from "../shared/posting";
import { hashOf } from "../test/commits";
import { host, viewer, withGitHub } from "../test/github";
import { withPull } from "../test/github-asking";
import type { Opened } from "../test/github-asking";
import type { PostedReview } from "../test/github-model";
import { inDirectory, timeout } from "../test/repository";
import { withVariable } from "../test/variables";
import { gitHubReviews, isTooFast } from "./github-reviews";
import type { DraftThread, NotDone } from "./github-reviews";

const pull = { host, repository: "ada/app", number: 1 };

const reviews = gitHubReviews(pull);

const why = { path: "a.txt", line: 5, body: "Why?" };

const onLine: DraftThread = { place: { path: "a.txt", side: "RIGHT", line: 5 }, body: "Why?" };

const outside: DraftThread = { place: { path: "a.txt", side: "RIGHT", line: 15 }, body: "Why?" };

type Came = Promise<{ kind: "done" } | NotDone>;

// Starts a review with the comments, on the pull request's last commit.
async function startWith({ repository }: Opened, ...threads: DraftThread[]): Came {
  const came = await reviews.create(hashOf(repository, "HEAD"), "", threads);

  return came;
}

async function submitted(id: string, verdict: Verdict = "COMMENT"): Came {
  const came = await reviews.submit(id, verdict, "");

  return came;
}

async function replyTo(thread: string, { pend }: Opened): Came {
  const came = await reviews.reply(pend([]), thread, "Because");

  return came;
}

async function removed(id: string): Came {
  const came = await reviews.remove(id);

  return came;
}

interface Change {
  // What GitHub's asked for.
  of: string;
  make: (opened: Opened) => Came;
  // Whether GitHub has made it, by the reviews it has then.
  isMade: (now: readonly PostedReview[]) => boolean;
}

const startOne: Change = {
  of: "addPullRequestReview",
  make: async (opened) => {
    const came = await startWith(opened, onLine);

    return came;
  },
  isMade: (now) => now.length === 1,
};

const changes: Change[] = [
  startOne,
  {
    of: "addPullRequestReviewThreadReply",
    make: async (opened) => {
      const { threads } = opened.github.review(opened.url, { author: "bob", threads: [why] });
      const came = await replyTo(String(threads[0]), opened);

      return came;
    },
    isMade: (now) => now.some(({ comments }) => comments.some(({ isReply }) => isReply)),
  },
  {
    of: "submitPullRequestReview",
    make: async ({ pend }) => {
      const came = await submitted(pend([why]));

      return came;
    },
    isMade: (now) => now.some(({ state }) => state === "COMMENTED"),
  },
  {
    of: "deletePullRequestReview",
    make: async ({ pend }) => {
      const came = await removed(pend([why]));

      return came;
    },
    isMade: (now) => now.length === 0,
  },
];

type Failing = Parameters<Opened["github"]["fail"]>[0]["answer"];

// An answer with neither what was asked for nor an error.
const empty: Failing = { body: '{"data":{}}' };

// The ways GitHub was seen to fail, or can, though it's done what it was asked.
const failings: Failing[] = [
  empty,
  "drop",
  "cut",
  { status: 502, headers: { "content-type": "text/html" }, body: "<html>" },
  { status: 403, body: '{"message":"You have exceeded a secondary rate limit."}' },
  { body: '{"errors":[{"message":"Something went wrong"}]}' },
  { body: '{"data":null,"errors":[{"type":"RESOURCE_LIMITS_EXCEEDED","message":"Too much"}]}' },
  { body: '{"errors":[{"type":"NOT_FOUND","message":"No"},{"message":"Something went wrong"}]}' },
  {
    body: '{"data":{"a":{"b":1}},"errors":[{"type":"FORBIDDEN","path":["a","c"],"message":"No"}]}',
  },
];

test(
  "whether a change was made that GitHub fails to say was isn't known, made or not",
  async () => {
    await withPull(async (opened) => {
      const { github, url } = opened;

      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...changes),
          fc.constantFrom(...failings),
          fc.boolean(),
          async ({ of, make, isMade }, answer, isDone) => {
            github.clear(url);
            github.fail({ of, isDone, answer });

            await expect(make(opened)).resolves.toMatchObject({ kind: "unsure" });
            expect(isMade(github.reviews(url))).toBe(isDone);
          },
        ),
        {
          numRuns: 20,
          examples: [
            ...failings.map((answer): [Change, Failing, boolean] => [startOne, answer, true]),
            ...changes.map((change): [Change, Failing, boolean] => [change, empty, true]),
          ],
        },
      );
    });
  },
  timeout,
);

test.each<[string, string, Change["make"]]>([
  [
    "one with a comment on a line the diff doesn't show",
    "Line could not be resolved",
    async (opened) => {
      const came = await startWith(opened, onLine, outside);

      return came;
    },
  ],
  [
    "one on a commit that isn't the pull request's",
    "The commitOID is not part of the pull request",
    async ({ repository }) => {
      const came = await reviews.create(hashOf(repository, "main"), "", [onLine]);

      return came;
    },
  ],
  [
    "a second one",
    "User can only have one pending review per pull request",
    async (opened) => {
      opened.pend([why]);

      const came = await startWith(opened, onLine);

      return came;
    },
  ],
  [
    "one of a locked pull request",
    "Issue is locked",
    async (opened) => {
      opened.github.change(opened.url, { isLocked: true });

      const came = await startWith(opened, onLine);

      return came;
    },
  ],
  [
    "one too soon after many comments",
    "was submitted too quickly, was submitted too quickly",
    async (opened) => {
      opened.github.change(opened.url, { isTooSoon: true });

      const came = await startWith(opened, onLine, onLine);

      return came;
    },
  ],
  [
    "an approval of one's own",
    "Could not approve for pull request review. Can not approve your own pull request",
    async ({ pend }) => {
      const came = await submitted(pend([why]), "APPROVE");

      return came;
    },
  ],
  [
    "one submitted already",
    "Could not comment pull request review.",
    async ({ pend }) => {
      const id = pend([why]);

      await submitted(id);

      const came = await submitted(id);

      return came;
    },
  ],
  [
    "a reply to a thread that's gone",
    "Could not resolve to a node with the global id of 'PRRT_0'",
    async (opened) => {
      const came = await replyTo("PRRT_0", opened);

      return came;
    },
  ],
  [
    "one that's gone",
    "Could not resolve to a node with the global id of 'PRR_0'",
    async () => {
      const came = await removed("PRR_0");

      return came;
    },
  ],
])("what GitHub refuses certainly isn't done, as with %s", async (_, reason, make) => {
  await withPull(async (opened) => {
    await expect(make(opened)).resolves.toStrictEqual({
      kind: "notDone",
      failure: { kind: "refused", reason },
    });
  }, viewer);
});

test("a review that's submitted but left pending isn't posted", async () => {
  await withPull(async ({ github, pend }) => {
    const id = pend([]);
    const answer = { submitPullRequestReview: { pullRequestReview: { state: "PENDING" } } };

    github.fail({
      of: "submitPullRequestReview",
      answer: { body: JSON.stringify({ data: answer }) },
    });

    await expect(reviews.submit(id, "COMMENT", "")).resolves.toStrictEqual({
      kind: "notDone",
      failure: { kind: "refused", reason: "GitHub left it pending." },
    });
  });
});

test("a review isn't started where its pull request can't be read", async () => {
  await withPull(async (opened) => {
    opened.github.fail({ of: "viewer", answer: { status: 502, headers: {} } });

    await expect(startWith(opened, onLine)).resolves.toStrictEqual({
      kind: "notDone",
      failure: { kind: "unanswered", reason: "gh: HTTP 502" },
    });
    expect(opened.github.reviews(opened.url)).toStrictEqual([]);
  });
});

test("whether a review is started as it's given isn't known where the rest of its comments can't be read", async () => {
  await withPull(async ({ github, repository, url }) => {
    github.fail({ of: "node", answer: { status: 502, headers: {} } });

    await expect(
      gitHubReviews(pull, 1).create(hashOf(repository, "HEAD"), "", [onLine, onLine]),
    ).resolves.toStrictEqual({
      kind: "unsure",
      failure: { kind: "unanswered", reason: "gh: HTTP 502" },
    });
    expect(github.reviews(url)).toHaveLength(1);
  });
});

test("where the viewer's reviews can't be read says why, and not that there are none", async () => {
  await withPull(async ({ github, pend }) => {
    const failure = { kind: "refused", reason: "Not with this token\nNor this" };
    const [first, second] = failure.reason.split("\n").map((message) => ({ message }));

    const answer = {
      body: JSON.stringify({ errors: [first, { ...second, type: "NOT_FOUND" }, first] }),
    };

    const id = pend([why, why]);

    github.fail({ of: "node", answer });
    await expect(reviews.read(id)).resolves.toStrictEqual(failure);
    github.fail({ of: "viewer", answer });
    await expect(reviews.mine()).resolves.toStrictEqual(failure);
    github.fail({ of: "node", answer });
    await expect(reviews.mine()).resolves.toStrictEqual(failure);
  });
});

test.each([
  ["nobody's signed in", "signedOut", String(process.env["PATH"])],
  ["there's no gh", "missing", "/nowhere"],
])("nothing's read or done where %s", async (_, kind, path) => {
  await withGitHub(async (github) => {
    await withVariable("PATH", path, async () => {
      await expect(Promise.all([reviews.mine(), reviews.read("PRR_1")])).resolves.toStrictEqual([
        { kind },
        { kind },
      ]);
      await expect(
        Promise.all([
          reviews.create("1a", "", []),
          reviews.reply("PRR_1", "PRRT_1", ""),
          submitted("PRR_1"),
          removed("PRR_1"),
        ]),
      ).resolves.toStrictEqual(
        Array.from({ length: 4 }, () => ({ kind: "notDone", failure: { kind } })),
      );
    });

    expect(github.asked()).toStrictEqual([]);
  }, {});
});

test("fails where there's a gh that can't be run", async () => {
  await inDirectory(async (directory) => {
    writeFileSync(join(directory, "gh"), "#!/bin/sh\n");

    await withVariable("PATH", directory, async () => {
      await expect(reviews.mine()).rejects.toThrow("EACCES");
    });
  });
});

test.each([
  ["was submitted too quickly, was submitted too quickly", true],
  ["You have exceeded a secondary rate limit. Please wait a few minutes", true],
  ["Line could not be resolved", false],
])("%j says GitHub's posted to too fast: %s", (reason, isIt) => {
  expect(isTooFast({ kind: "refused", reason })).toBe(isIt);
  expect(isTooFast({ kind: "unanswered", reason })).toBe(false);
});
