import { expect, test } from "vitest";

import type { Posting } from "../shared/posting";
import { changesTo, pendingWorld, posts, settles, there } from "../test/posting-cases";
import type { Came, Item } from "../test/posting-cases";
import { pendingIn } from "../test/posting-checks";
import { goThrough, reviewsIn } from "../test/posting-steps";
import { allHappened, pullCommit, theirs } from "../test/posting-world";
import type { Happening, Operation, World } from "../test/posting-world";
import type { Started } from "./attempts";
import { markerOf } from "./review-marker";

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
  verdict: "COMMENT",
  last: null,
  review: null,
  comments: [],
  replies: [],
  message: { kept: "", sent: "" },
};

const keepsAnother: Happening = {
  to: "keep",
  patch: { "better-diff.posting.0": structuredClone(another) },
};

// Another one of its, which posted something long before.
const keepsPosted: Happening = {
  to: "keep",
  patch: { "better-diff.posting.1": { state: "posted", at: 0, items: [], message: null } },
};

// The same one as keepsAnother, once it's over, and has posted nothing.
const keepsOver: Happening = {
  to: "keep",
  patch: {
    "better-diff.posting.0": {
      state: "ended",
      at: 0,
      pullRequest: another.pullRequest,
      came: { kind: "nothing" },
    },
  },
};

// A review of the user's own, started on GitHub's page at the same moment.
const theirReview: Operation[] = [{ to: "create", commit: pullCommit, body: "", threads: [] }];

// The other copy's, made and submitted long after it was asked for.
const lateReview: Operation[] = [
  { to: "create", commit: pullCommit, body: markerOf("0"), threads: [] },
  { to: "submit", id: "review 2", verdict: "COMMENT", body: markerOf("0") },
];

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
      world: allHappened(pendingWorld(["one"]), [keepsAnother]),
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
      meanwhile: [{ to: "keeps", nth: 3, happens: [keepsAnother] }],
      answer: stopped("elsewhere"),
      left: [],
    },
  ],
  [
    "another copy starts to post it as it's made, and one posted something before",
    {
      world: allHappened(pendingWorld(["one"]), [keepsPosted]),
      meanwhile: [{ to: "keeps", nth: 3, happens: [keepsAnother] }],
      answer: stopped("elsewhere"),
      left: [],
    },
  ],
  [
    "it's changed as the review's made",
    {
      meanwhile: [{ to: "keeps", nth: 3, happens: [changesTo(["other"])] }],
      answer: stopped("edited"),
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
      world: allHappened(pendingWorld(["one"]), [keepsAnother]),
      meanwhile: [{ to: "mine", nth: 3, happens: lateReview }],
      answer: stopped("unsettled"),
      left: [["COMMENTED"]],
    },
  ],
  [
    "the review's deleted on GitHub",
    {
      meanwhile: [{ to: "mine", nth: 2, happens: [there("discards")] }],
      answer: stopped("changed"),
      left: [],
    },
  ],
  [
    "a comment of the review's is deleted on GitHub",
    {
      items: ["one", "other"],
      meanwhile: [{ to: "mine", nth: 2, happens: [there("takesOut")] }],
      answer: stopped("changed"),
      left: [],
    },
  ],
  [
    "a comment's added to the review on GitHub",
    {
      meanwhile: [{ to: "mine", nth: 2, happens: [there("adds")] }],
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

test("a review is posted though another copy of the plugin starts to post it as it's made, where that's over by then, and posted nothing", async () => {
  const { came, world } = await goThrough(posts("a", ["one"], 1), pendingWorld(["one"]), {
    to: "keeps",
    nth: 3,
    happens: [keepsOver],
  });

  expect(came).toMatchObject({ kind: "posted", comments: 1 });
  expect(reviewsIn(world)).toStrictEqual([["COMMENTED", "one"]]);
});

test("an earlier try isn't settled where GitHub doesn't say which reviews there are, and why it doesn't is said", async () => {
  const { came } = await goThrough(
    settles("a", 1),
    allHappened(pendingWorld(["one"]), [keepsAnother]),
    {
      to: "mine",
      answer: { to: "mine", came: lost },
    },
  );

  expect(came).toStrictEqual({ isSettled: false, attempt: "0", why: lost });
});

test("a try whose review is still to be taken back isn't settled where GitHub doesn't say what's become of that, and why it doesn't is said, but not where it only won't delete it", async () => {
  const items: Item[] = ["one"];
  const wontDelete = { to: "remove", answer: { to: "remove", came: isRefused } } as const;

  const { world } = await goThrough(
    posts("a", items),
    pendingWorld(items),
    { to: "submit", answer: { to: "submit", came: isRefused } },
    wontDelete,
  );

  const unread = await goThrough(settles("b", 1), world, {
    to: "read",
    answer: { to: "read", came: lost },
  });

  const undeleted = await goThrough(settles("b", 1), world, wontDelete);

  expect(unread.came).toMatchObject({ isSettled: false, why: lost });
  expect(undeleted.came).toMatchObject({ isSettled: false });
  expect(undeleted.came).not.toHaveProperty("why");
});

test("nothing's submitted that was on GitHub just before, and what was posted there is all that no longer pends", async () => {
  const items: Item[] = ["one", "other", "message"];

  const { came, world, asked } = await goThrough(posts("a", items), pendingWorld(items), {
    to: "mine",
    nth: 2,
    happens: [there("takesOut"), there("submits")],
  });

  expect(came).toStrictEqual({
    kind: "posted",
    url,
    comments: 1,
    replies: 0,
    left: [],
    resolved: 0,
    unresolved: [],
  });
  expect(asked).not.toContain("submit");
  expect(reviewsIn(world)).toStrictEqual([["COMMENTED", "other"]]);
  expect(pendingIn(world)).toStrictEqual(["one", "message"]);
});

// As GitHub limits how much it's asked.
test("no more is asked than it takes to post a review, or to take it back", async () => {
  const items: Item[] = ["one", "resolving"];
  const making = ["keeps", "keeps", "mine", "keep", "create", "keep", "reply", "keeps", "mine"];
  const runner = posts("a", items);
  const done = await goThrough(runner, pendingWorld(items));

  const undone = await goThrough(runner, pendingWorld(items), {
    to: "submit",
    answer: { to: "submit", came: isRefused },
  });

  expect(done.asked).toStrictEqual([...making, "submit", "keeps", "keep", "resolve", "keep"]);
  expect(undone.asked).toStrictEqual([...making, "submit", "read", "remove", "keep"]);
});
