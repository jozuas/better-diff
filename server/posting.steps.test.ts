import { expect, test } from "vitest";

import type { Posting } from "../shared/posting";
import { pendingWorld, posts, settles } from "../test/posting-cases";
import type { Came, Item } from "../test/posting-cases";
import { pendingIn } from "../test/posting-checks";
import { doing, goThrough, reviewsIn } from "../test/posting-steps";
import { pullCommit, theirs } from "../test/posting-world";
import type { World } from "../test/posting-world";
import type { Started } from "./attempts";
import { markerOf } from "./review-marker";

const review = "review 1";
const url = "https://github.com/ada/app/pull/1#1";

const lost = { kind: "unanswered", reason: "No answer" } as const;
const refused = { kind: "refused", reason: "Refused" } as const;
const isRefused = { kind: "notDone", failure: refused } as const;
const isUnsure = { kind: "unsure", failure: lost } as const;

function stopped(
  why: Extract<Posting, { kind: "stopped" }>["why"],
  where: string | null = null,
): Posting {
  return { kind: "stopped", why, url: where };
}

// An attempt of another copy of the plugin's, which began as the checker's time did.
const another: Started = {
  state: "started",
  at: 0,
  pullRequest: { host: "github.com", repository: "ada/app", number: 1 },
  commit: pullCommit,
  last: null,
  review: null,
  comments: [],
  replies: [],
  message: { kept: "", sent: "" },
};

function withAnother(world: World): World {
  const kept = { "better-diff.posting.0": structuredClone(another) };

  return { ...world, metadata: { ...world.metadata, ...kept } };
}

// The first review there is, without its first comment, as its author can delete one on GitHub's page.
function withoutFirst(world: World): World {
  const [first, ...rest] = world.reviews;

  return first === undefined
    ? world
    : { ...world, reviews: [{ ...first, comments: first.comments.slice(1) }, ...rest] };
}

const theirReview = doing({ to: "create", commit: pullCommit, body: "", threads: [] });

// The other copy's, made and submitted long after it was asked for.
const lateReview = doing(
  { to: "create", commit: pullCommit, body: markerOf("0"), threads: [] },
  { to: "submit", id: "review 2", verdict: "COMMENT", body: markerOf("0") },
);

// Has the workspace keep these pending, as another copy of the plugin can.
function keepingAll(items: readonly Item[]): (world: World) => World {
  return (world) => ({
    ...world,
    metadata: { ...world.metadata, ...pendingWorld(items).metadata },
  });
}

type Meanwhile = Parameters<typeof goThrough>[2][];

interface Case {
  // What pends as it's posted, and the world it's in.
  items?: readonly Item[];
  world?: World;
  meanwhile: Meanwhile;
  answer: Came;
  // The reviews on GitHub then.
  left: string[][];
}

const one = ["PENDING", "one"];

test.each<[string, Case]>([
  [
    "GitHub doesn't say which reviews there are, to find an earlier try's",
    {
      world: withAnother(pendingWorld(["one"])),
      meanwhile: [{ to: "mine", answer: { to: "mine", came: lost } }],
      answer: stopped("unsettled"),
      left: [],
    },
  ],
  [
    "GitHub doesn't say whether it's made the review, nor which there are",
    {
      meanwhile: [
        { to: "create", answer: { to: "create", came: isUnsure } },
        { to: "mine", nth: 2, answer: { to: "mine", came: lost } },
      ],
      answer: stopped("unsettled"),
      left: [],
    },
  ],
  [
    "another copy of the plugin starts to post it as the review's made",
    {
      meanwhile: [{ to: "keeps", nth: 3, happens: withAnother }],
      answer: stopped("elsewhere"),
      left: [],
    },
  ],
  [
    "it's changed as the review's made",
    {
      meanwhile: [{ to: "keeps", nth: 3, happens: keepingAll(["other"]) }],
      answer: stopped("changed"),
      left: [],
    },
  ],
  [
    "GitHub doesn't say which reviews there are once it's made",
    {
      meanwhile: [{ to: "mine", nth: 2, answer: { to: "mine", came: lost } }],
      answer: lost,
      left: [],
    },
  ],
  [
    "another review's started on GitHub as it's made",
    {
      meanwhile: [{ to: "mine", nth: 2, happens: theirReview }],
      answer: stopped("elsewhere"),
      left: [["PENDING"]],
    },
  ],
  [
    "an earlier try's review is posted after all as it's made",
    {
      world: withAnother(pendingWorld(["one"])),
      meanwhile: [{ to: "mine", nth: 3, happens: lateReview }],
      answer: stopped("unsettled"),
      left: [["COMMENTED"]],
    },
  ],
  [
    "the review's deleted on GitHub",
    {
      meanwhile: [{ to: "mine", nth: 2, happens: doing({ to: "remove", id: review }) }],
      answer: stopped("changed"),
      left: [],
    },
  ],
  [
    "a comment of the review's is deleted on GitHub",
    {
      items: ["one", "other"],
      meanwhile: [{ to: "mine", nth: 2, happens: withoutFirst }],
      answer: stopped("changed"),
      left: [],
    },
  ],
  [
    "a comment's added to the review on GitHub",
    {
      meanwhile: [{ to: "mine", nth: 2, happens: doing({ to: "addThere" }) }],
      answer: stopped("pending", url),
      left: [[...one, theirs]],
    },
  ],
  [
    "GitHub refuses to submit the review, and to delete it",
    {
      meanwhile: [
        { to: "submit", answer: { to: "submit", came: isRefused } },
        { to: "remove", answer: { to: "remove", came: isRefused } },
      ],
      answer: stopped("unsettled"),
      left: [one],
    },
  ],
  [
    "GitHub refuses to submit the review, and doesn't say what's become of it",
    {
      meanwhile: [
        { to: "submit", answer: { to: "submit", came: isRefused } },
        { to: "read", answer: { to: "read", came: lost } },
      ],
      answer: stopped("unsettled"),
      left: [one],
    },
  ],
])(
  "nothing's posted, and why is said, with nothing left on GitHub that could be known to be its own, where %s",
  async (_, { items = ["one"], world = pendingWorld(items), meanwhile, answer, left }) => {
    // Long after another copy's try.
    const { came, world: after } = await goThrough(posts("a", items, 1), world, ...meanwhile);

    expect(came).toStrictEqual(answer);
    expect(reviewsIn(after)).toStrictEqual(left);
  },
);

test("an earlier try isn't settled where GitHub doesn't say which reviews there are", async () => {
  const { came } = await goThrough(settles("a", 1), withAnother(pendingWorld(["one"])), {
    to: "mine",
    answer: { to: "mine", came: lost },
  });

  expect(came).toStrictEqual({ isSettled: false });
});

test.each<Item>(["one", "reply"])(
  "a posted %s that pends again no longer does once that's settled",
  async (item) => {
    const posted = await goThrough(posts("a", [item]), pendingWorld([item]));
    const again = keepingAll([item])(posted.world);
    const { came, world } = await goThrough(settles("b", 1), again);

    expect(pendingIn(again)).toStrictEqual([item, ""]);
    expect(came).toStrictEqual({ isSettled: true });
    expect(pendingIn(world)).toStrictEqual([""]);
  },
);

test("a review that says what others before it did isn't taken for one of those where it wasn't made", async () => {
  const place = { path: "a.txt", side: "RIGHT", line: 1 } as const;
  const says = { commit: pullCommit, body: "", threads: [{ place, body: "one" }] };

  const before = ["review 1", "review 2", "review 3"].flatMap((id) => [
    { to: "create", ...says } as const,
    { to: "submit", id, verdict: "COMMENT", body: "" } as const,
  ]);

  const tried = await goThrough(posts("a", ["one"]), doing(...before)(pendingWorld(["one"])), {
    to: "create",
    answer: { to: "create", came: isUnsure },
  });

  const settled = await goThrough(settles("b", 1), tried.world);

  expect(settled.came).toStrictEqual({ isSettled: true });
  expect(pendingIn(settled.world)).toStrictEqual(["one", ""]);

  const { came } = await goThrough(posts("c", ["one"], 1), settled.world);

  expect(came).toMatchObject({ kind: "posted", comments: 1 });
});

// As GitHub limits how much it's asked.
test("no more is asked than it takes to post a review, or to take it back", async () => {
  const items: Item[] = ["one", "reply"];
  const making = ["keeps", "keeps", "mine", "keep", "create", "keep", "reply", "keeps", "mine"];
  const runner = posts("a", items);
  const done = await goThrough(runner, pendingWorld(items));

  const undone = await goThrough(runner, pendingWorld(items), {
    to: "submit",
    answer: { to: "submit", came: isRefused },
  });

  expect(done.asked).toStrictEqual([...making, "submit", "keeps", "keep"]);
  expect(undone.asked).toStrictEqual([...making, "submit", "read", "remove", "keep"]);
});
