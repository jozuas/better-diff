import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { PullThread, ThreadComment } from "../shared/pull-threads";
import { pullReview, pullReviews } from "../test/pull-reviews";
import { pullThread, pullThreads, threadComment } from "../test/pull-threads";
import {
  isHidden,
  isNew,
  isUnanswered,
  isUnresolved,
  isWaiting,
  lastWordOf,
  newIn,
} from "./thread-turns";

// The viewer, who isn't the pull request's author unless said otherwise.
const viewer = "ada";
const reader = { viewer, isOwn: false };

// A thread with a comment of each, one after another, a second apart.
function threadBy(
  authors: readonly (string | null)[],
  given: Partial<PullThread> = {},
): PullThread {
  return pullThread({
    comments: authors.map((author, at) => threadComment({ author, written: at * 1000 })),
    ...given,
  });
}

// The thread with its comments from the one at the index on hidden on GitHub.
function hiding(thread: PullThread, from = 0): PullThread {
  return {
    ...thread,
    comments: thread.comments.map((comment, at) =>
      at < from ? comment : { ...comment, hidden: "spam" },
    ),
  };
}

// Whose turn it is in an unresolved thread, going through what's said in it, one comment after another:
// the viewer's once someone else has written, on their own pull request, or after them.
function turnIn(comments: readonly ThreadComment[], isOwn: boolean): boolean {
  let concerned = isOwn;
  let waits = false;

  for (const { author, hidden } of comments) {
    concerned ||= author === viewer;
    waits = hidden === null ? author !== viewer : waits;
  }

  return concerned && waits;
}

test("an unresolved thread waits for the viewer while someone else has the last word in it, where it's on their own pull request, or they've written in it", () => {
  fc.assert(
    fc.property(pullThreads, fc.boolean(), (threads, isOwn) => {
      for (const thread of threads) {
        expect(isWaiting({ ...thread, isResolved: false }, { viewer, isOwn })).toBe(
          turnIn(thread.comments, isOwn),
        );
      }
    }),
  );
});

test("an unresolved thread the viewer hasn't written in, on someone else's pull request, waits for them while its last comment that shows mentions them", () => {
  const asked = threadComment({ author: "grace", body: "@ada, is it?" });
  const said = threadComment({ author: "bob", body: "It is" });
  const threads = [[asked], [said, asked], [asked, said], [asked, { ...said, hidden: "spam" }]];

  expect(threads.map((comments) => isWaiting(pullThread({ comments }), reader))).toStrictEqual([
    true,
    true,
    false,
    true,
  ]);
  expect(
    isWaiting(pullThread({ comments: [asked], isResolved: true, resolvedBy: "bob" }), reader),
  ).toBe(false);
});

test("no thread waits for the viewer once they've had the last word in it, or resolved it", () => {
  const waited = pullThreads.map((threads) =>
    threads.map((thread) => ({
      answered: { ...thread, comments: [...thread.comments, threadComment()] },
      settled: { ...thread, isResolved: true, resolvedBy: viewer },
    })),
  );

  fc.assert(
    fc.property(waited, fc.boolean(), (threads, isOwn) => {
      for (const { answered, settled } of threads) {
        expect(isWaiting(answered, { viewer, isOwn })).toBe(false);
        expect(isWaiting(settled, { viewer, isOwn })).toBe(false);
      }
    }),
  );
});

test("a thread the viewer resolved waits for them once someone else has the last word in it, of what's been written since it was as the workspace keeps that they've seen it", () => {
  const written = fc.array(
    fc.record({
      author: fc.constantFrom("ada", "grace", "bob", null),
      hidden: fc.constantFrom(null, null, "spam"),
    }),
    { minLength: 1, maxLength: 6 },
  );

  fc.assert(
    fc.property(written, fc.nat({ max: 5 }), fc.boolean(), (said, at, isOwn) => {
      const comments = said.map(({ author, hidden }, index) =>
        threadComment({ id: `c${index}`, author, hidden }),
      );

      const last = at % comments.length;
      const thread = pullThread({ comments, isResolved: true, resolvedBy: viewer });

      const seen = [
        { thread: "t9", last: "c0" },
        { thread: thread.id, last: `c${last}` },
      ];

      expect(isWaiting(thread, { viewer, isOwn }, seen)).toBe(
        turnIn(comments.slice(last + 1), true),
      );
    }),
  );
});

test("a thread the viewer resolved waits for them where what was last in it then is gone, and someone else has the last word, but not by what the workspace keeps of another", () => {
  const thread = threadBy(["grace", "bob"], { isResolved: true, resolvedBy: viewer });

  expect(isWaiting(thread, reader, [{ thread: thread.id, last: "gone" }])).toBe(true);
  expect(isWaiting(thread, reader, [{ thread: "t9", last: "gone" }])).toBe(false);
});

test.each<[string, string[], string | null, boolean, boolean]>([
  [
    "someone wrote in after the viewer, once another resolved it",
    ["ada", "grace"],
    "bob",
    false,
    true,
  ],
  ["who resolved it wrote in last, as in resolving it", ["ada", "grace"], "grace", false, false],
  ["the viewer never wrote in", ["bob", "grace"], "octo", false, false],
  ["another wrote in after someone, on the viewer's own", ["bob", "grace"], "octo", true, true],
  ["one alone wrote in, on the viewer's own", ["bob", "bob"], "octo", true, false],
  ["nobody's known to have resolved", ["ada", "grace"], null, false, true],
])(
  "a resolved thread that %s, by %j, resolved by %s, on the viewer's own pull request: %s, waits for the viewer: %s",
  (_, authors, resolvedBy, isOwn, waits) => {
    expect(isWaiting(threadBy(authors, { isResolved: true, resolvedBy }), { viewer, isOwn })).toBe(
      waits,
    );
  },
);

test("a thread GitHub hides all of is neither unresolved nor waiting for anyone, and one it hides some of is as the rest of it is", () => {
  const thread = threadBy(["ada", "grace"]);

  expect([thread, hiding(thread, 1), hiding(thread)].map(isHidden)).toStrictEqual([
    false,
    false,
    true,
  ]);
  expect([thread, hiding(thread, 1), hiding(thread)].map(isUnresolved)).toStrictEqual([
    true,
    true,
    false,
  ]);
  expect(isUnresolved(threadBy(["ada"], { isResolved: true }))).toBe(false);
  expect(
    [thread, hiding(thread, 1), hiding(thread)].map((each) => isWaiting(each, reader)),
  ).toStrictEqual([true, false, false]);
});

test("the viewer's last word on the pull request is their latest review or comment, if they've written any", () => {
  fc.assert(
    fc.property(pullThreads, pullReviews, (threads, reviews) => {
      const written = threads
        .flatMap(({ comments }) => comments)
        .filter(({ author }) => author === viewer)
        .map((comment) => comment.written);

      const submitted = reviews
        .filter(({ author }) => author === viewer)
        .map((review) => review.submitted);

      const words = [...written, ...submitted].toSorted((one, other) => one - other);

      expect(lastWordOf({ viewer, threads, reviews })).toBe(words.at(-1));
    }),
  );
});

test("a review of the viewer's is their last word as much as a comment is, and nobody else's is", () => {
  const threads = [threadBy(["ada", "grace"])];
  const theirs = pullReview({ submitted: 9000 });

  expect(lastWordOf({ viewer, threads, reviews: [theirs] })).toBe(0);
  expect(lastWordOf({ viewer, threads, reviews: [{ ...theirs, author: viewer }] })).toBe(9000);
});

test("a thread's new once someone else has written in it since the viewer's last word anywhere on the pull request, if they've had one", () => {
  const thread = threadBy(["grace", "bob"]);

  expect([999, 1000].map((lastWord) => isNew(thread, viewer, lastWord))).toStrictEqual([
    true,
    false,
  ]);
  expect(isNew(thread, viewer)).toBe(false);
  expect(isNew(threadBy(["ada", "ada"]), viewer, 0)).toBe(false);
  expect(isNew(hiding(thread), viewer, 0)).toBe(false);
});

test("the new ones in a thread are those someone else has written since the viewer's last word, but for those GitHub hides", () => {
  const thread = threadBy(["grace", "bob", "ada", "bob", "grace"]);
  const { comments } = hiding(thread, 3);

  expect(newIn({ ...thread, comments }, viewer, -1)).toStrictEqual(comments.slice(0, 2));
  expect(newIn(thread, viewer, thread.comments[3]?.written)).toStrictEqual(
    thread.comments.slice(4),
  );
});

test("in a thread the viewer resolved, all that someone else has written after its first comment is new, since the viewer's last word if they've had one, and in one someone else did, as in any other", () => {
  const thread = threadBy(["grace", "bob", "ada", "grace"], {
    isResolved: true,
    resolvedBy: "ada",
  });

  const [first, second, , last] = thread.comments;

  expect(
    [undefined, -1, 1000, 3000].map((lastWord) => newIn(thread, viewer, lastWord)),
  ).toStrictEqual([[second, last], [second, last], [last], []]);
  expect(newIn({ ...thread, resolvedBy: "bob" }, viewer, -1)).toStrictEqual([first, second, last]);
  expect(newIn({ ...thread, resolvedBy: "bob" }, viewer)).toStrictEqual([]);
  expect(newIn({ ...thread, isResolved: false }, viewer)).toStrictEqual([]);
  expect(newIn(threadBy(["grace"], { isResolved: true, resolvedBy: "ada" }), viewer)).toStrictEqual(
    [],
  );
});

test.each<[string[], Partial<PullThread>, boolean]>([
  [["ada"], { resolvedBy: "grace" }, true],
  [["ada", "grace", "ada"], { resolvedBy: "grace" }, true],
  [["ada", "grace", "ada"], { resolvedBy: "bob" }, true],
  [["ada", "grace"], { resolvedBy: "grace" }, false],
  [["grace", "ada"], { resolvedBy: "grace" }, false],
  [["ada"], { resolvedBy: "ada" }, false],
  [["ada"], { resolvedBy: null }, false],
  [["ada"], { resolvedBy: "grace", isResolved: false }, false],
  [[], { resolvedBy: "grace" }, false],
])(
  "a thread %j wrote in, one after another, that's as %j, was resolved without a word after ada's, who started it: %s",
  (authors, given, unanswered) => {
    expect(isUnanswered(threadBy(authors, { isResolved: true, ...given }), viewer)).toBe(
      unanswered,
    );
  },
);

test("a word GitHub hides answers nobody", () => {
  const thread = threadBy(["ada", "grace"], { isResolved: true, resolvedBy: "grace" });

  expect(isUnanswered(hiding(thread, 1), viewer)).toBe(true);
});
