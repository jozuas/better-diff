import * as fc from "fast-check";

import { commentItem, messageItem, replyItem } from "../server/attempt-contents";
import type { Contents } from "../server/attempt-contents";
import type { ViewerReview } from "../server/github-reviews";
import { markerOf } from "../server/review-marker";
import type { PullPlace } from "../shared/posting";
import { commentOn } from "./posting";
import { replyOf } from "./replies";

export const attemptId = "1a";

const commit = "a".repeat(40);

type Said = ViewerReview["comments"][number];

// What GitHub has of a comment that starts a thread there, or replies to one.
function saidAt({ path, line, start }: PullPlace, body: string): Said {
  return { id: "PRRC_1", path, line, start: start?.line ?? null, body, replyTo: null };
}

export function saidTo(body: string): Said {
  return { ...saidAt({ path: "b.txt", side: "RIGHT", line: 9 }, body), replyTo: "PRRC_0" };
}

// A comment no attempt makes.
export const elsewhere = saidAt({ path: "c.txt", side: "RIGHT", line: 1 }, "Mine");

// An attempt to post comments, replies and a message, and what GitHub has of each of the first two once
// they're posted, in their order.
export interface Made {
  attempt: Contents & { message: NonNullable<Contents["message"]>; commit: string };
  threads: Said[];
  replies: Said[];
}

interface Placed {
  at: PullPlace;
  body: string;
}

function madeOf(placed: readonly Placed[], replied: readonly string[]): Made {
  return {
    attempt: {
      comments: placed.map(({ at, body }) => commentItem(commentOn({ body }), at)),
      replies: replied.map((body) => replyItem(replyOf({ body }))),
      message: messageItem("Hm ", "Hm"),
      commit,
    },
    threads: placed.map(({ at, body }) => saidAt(at, body)),
    replies: replied.map(saidTo),
  };
}

const line = fc.integer({ min: 1, max: 3 });

const text = fc.constantFrom("Why?", "Done.", "\u{1B}[1m\r\n");

const placed: fc.Arbitrary<Placed> = fc.record({
  at: fc.record(
    {
      path: fc.constantFrom("a.txt", "b.txt"),
      side: fc.constantFrom("LEFT" as const, "RIGHT" as const),
      line,
      start: fc.record({ line, side: fc.constant("RIGHT" as const) }),
    },
    { requiredKeys: ["path", "side", "line"] },
  ),
  body: text,
});

export const anyMade = fc
  .tuple(fc.array(placed, { maxLength: 3 }), fc.array(text, { maxLength: 3 }))
  .map((given) => madeOf(...given));

export function hasComments({ threads, replies }: Made): boolean {
  return threads.length + replies.length > 0;
}

// The pending review an attempt makes, with all it's to post, but for what's given.
export function reviewOf(
  { threads, replies }: Made,
  given: Partial<ViewerReview> = {},
): ViewerReview {
  return {
    id: "PRR_1",
    state: "PENDING",
    url: "https://github.com/octo/sample/pull/12#1",
    body: markerOf(attemptId),
    commit,
    comments: [...replies, ...threads],
    ...given,
  };
}

// A review of the viewer's, and what tells that it's the one the attempt made, if anything does: its
// mark, or where none has that, one of its threads.
interface Other {
  given: (made: Made) => Partial<ViewerReview>;
  has: (made: Made) => "mark" | "thread" | undefined;
}

function threadIn(threads: readonly Said[]): "thread" | undefined {
  return threads.length > 0 ? "thread" : undefined;
}

function nothing(): undefined {
  return undefined;
}

function submitted(given: Partial<ViewerReview> = {}): () => Partial<ViewerReview> {
  return () => ({ state: "COMMENTED", body: "Hm", ...given });
}

const others: readonly Other[] = [
  // With the mark, as it pends, and once it's posted with it.
  { given: () => ({}), has: () => "mark" },
  { given: () => ({ state: "COMMENTED" }), has: () => "mark" },
  // Posted, saying the same.
  { given: submitted(), has: ({ threads }) => threadIn(threads) },
  // The same, with a thread more, and with its first one alone.
  {
    given: (made) => submitted({ comments: [...reviewOf(made).comments, elsewhere] })(),
    has: ({ threads }) => threadIn(threads),
  },
  {
    given: ({ threads }) => submitted({ comments: threads.slice(0, 1) })(),
    has: ({ threads }) => threadIn(threads),
  },
  // The same, but not posted, or on another commit.
  { given: () => ({ body: "Hm" }), has: nothing },
  { given: submitted({ commit: "b".repeat(40) }), has: nothing },
  // Without what it was to say.
  { given: submitted({ comments: [] }), has: nothing },
  { given: submitted({ comments: [elsewhere] }), has: nothing },
];

const several = fc.array(fc.constantFrom(...others), { maxLength: 5 });

// An attempt, with the ID of the last of the viewer's reviews there was before it, all there are now,
// and the one of those since that it made, if that can be told.
export const madeAmong = fc.tuple(anyMade, several, several).map(([made, before, since]) => {
  const reviews = [...before, ...since].map(({ given }, at) =>
    reviewOf(made, { ...given(made), id: `PRR_${at}` }),
  );

  const tells = since.map(({ has }) => has(made));
  const at = tells.indexOf(tells.includes("mark") ? "mark" : "thread");

  return {
    reviews,
    attempt: { ...made.attempt, last: reviews[before.length - 1]?.id ?? null },
    its: at === -1 ? undefined : reviews[before.length + at],
  };
});

// An attempt whose comments all differ, and so do its replies, with its review once some of what that
// said may have been changed, and what's left of the attempt in it.
export const partlyPosted = fc
  .tuple(
    fc.uniqueArray(placed, {
      maxLength: 3,
      selector: ({ at, body }) => JSON.stringify(saidAt(at, body)),
    }),
    fc.uniqueArray(text, { maxLength: 3 }),
  )
  .map((given) => madeOf(...given))
  .chain((made) =>
    fc
      .record({
        threads: fc.subarray(made.threads),
        replies: fc.subarray(made.replies),
        hasMessage: fc.boolean(),
      })
      .map(({ threads, replies, hasMessage }) => {
        const { attempt } = made;

        return {
          attempt,
          review: reviewOf(made, {
            state: "COMMENTED",
            body: hasMessage ? "Hm" : "Mine",
            comments: [...threads, elsewhere, ...replies],
          }),
          posted: {
            comments: attempt.comments.filter((_, at) =>
              threads.includes(made.threads[at] ?? elsewhere),
            ),
            replies: attempt.replies.filter((_, at) =>
              replies.includes(made.replies[at] ?? elsewhere),
            ),
            message: hasMessage ? attempt.message : null,
          },
        };
      }),
  );
