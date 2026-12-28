import { expect, test } from "vitest";

import type { PullReview } from "../shared/pull-threads";
import { pullReview } from "../test/pull-reviews";
import { threadsRead } from "../test/pull-threads";
import {
  commitsSaid,
  alsoOpenSaid,
  comparedSaid,
  lineSaid,
  messageLabel,
  messagesOf,
  openedSaid,
  othersSaid,
  overviewDescribed,
  overviewLabel,
  reviewsSaid,
  stateSaid,
} from "./overview-said";

const hour = 60 * 60 * 1000;
const now = 10 * hour;

function reviewsOf(given: readonly Partial<PullReview>[]): Parameters<typeof reviewsSaid>[0] {
  return threadsRead({
    viewer: "ada",
    author: "octo",
    reviews: given.map((review) => pullReview(review)),
  });
}

function said(...given: Partial<PullReview>[]): string {
  return reviewsSaid(reviewsOf(given), now);
}

// Of reviews by each that give the same verdict, a millisecond apart.
function allGave(verdict: PullReview["verdict"], ...authors: string[]): string {
  return said(...authors.map((author, submitted) => ({ author, verdict, submitted })));
}

test("a pull request's overview is called by its number", () => {
  expect(overviewLabel({ number: 12 })).toBe("Overview of pull request #12");
});

test("a pull request's overview is described by its title, and where it stands", () => {
  const read = threadsRead({ title: "Limit requests per client", isDraft: true });

  expect(overviewDescribed({ number: 12, base: "main" }, read)).toBe(
    "Limit requests per client. Draft into main",
  );
});

test.each<[PullReview["verdict"], string]>([
  ["approved", "Review by grace, approved"],
  ["changesRequested", "Review by grace, requested changes"],
  ["commented", "Review by grace, commented"],
  ["dismissed", "Review by grace, dismissed"],
])("a review's message in the overview whose verdict is %s is called %j", (verdict, label) => {
  expect(messageLabel({ author: "grace", verdict })).toBe(label);
});

test("a pull request says who opened it and when, the viewer as you, and an account that's gone as ghost", () => {
  expect(
    [
      { author: "octo", isOwn: false, opened: now - 3 * hour },
      { author: "ada", isOwn: true, opened: now },
      { author: null, isOwn: false, opened: now - 48 * hour },
    ].map((read) => openedSaid(read, now)),
  ).toStrictEqual([
    "octo \u00B7 opened 3h ago",
    "You \u00B7 opened just now",
    "ghost \u00B7 opened 2d ago",
  ]);
});

test("a pull request says what it's to do to its base, or has done, and that one that's closed is, draft or not", () => {
  const states = [false, true].flatMap((isDraft) =>
    (["open", "merged", "closed"] as const).map((state) =>
      stateSaid({ state, isDraft, isLocked: false }, { base: "main" }),
    ),
  );

  expect(states).toStrictEqual([
    "Open into main",
    "Merged into main",
    "Closed",
    "Draft into main",
    "Merged into main",
    "Closed",
  ]);
});

test("another pull request open from the branch is said to be, with what it's into", () => {
  expect(alsoOpenSaid({ number: 42, base: "next" })).toBe(
    "#42, into next, is open from this branch too",
  );
});

test("a pull request whose conversation is locked says so after its state", () => {
  expect(stateSaid({ state: "open", isDraft: false, isLocked: true }, { base: "main" })).toBe(
    "Open into main · conversation locked",
  );
});

test("the changes say what they're compared with only where that isn't the pull request's base, here or on a remote", () => {
  expect(
    ["main", "origin/main", "fork/main", "next", "origin/domain", undefined].map((compared) =>
      comparedSaid({ base: "main" }, compared),
    ),
  ).toStrictEqual([
    undefined,
    undefined,
    undefined,
    "With next, not main",
    "With origin/domain, not main",
    undefined,
  ]);
});

test("the commits are said with which of the pull request's aren't here, as something wrong, and which here aren't there", () => {
  const commits = { said: "4 commits", isWarning: false };

  expect(
    [undefined, { behind: 0, ahead: 0 }, { behind: 2, ahead: 0 }, { behind: 1, ahead: 1 }].map(
      (apart) => commitsSaid("4 commits", apart),
    ),
  ).toStrictEqual([
    [commits],
    [commits],
    [commits, { said: "2 commits on GitHub aren't here yet", isWarning: true }],
    [
      commits,
      { said: "1 commit on GitHub isn't here yet", isWarning: true },
      { said: "1 commit isn't pushed yet", isWarning: false },
    ],
  ]);
});

test("who reviewed is said by what they did, those who request changes first, and when, of one alone", () => {
  expect(
    said(
      { author: "bob", verdict: "approved", submitted: now - 3 * hour },
      { author: "grace", verdict: "changesRequested", submitted: now - 2 * hour },
      { author: null, verdict: "commented", submitted: now },
      { author: "dan", verdict: "dismissed", submitted: now - hour },
    ),
  ).toBe(
    "grace requested changes 2h ago \u00B7 bob approved 3h ago \u00B7 ghost commented just now \u00B7 dan's review was dismissed",
  );
  expect(said()).toBe("None yet");
});

test("reviewers who did the same are named together, the viewer first, as You, and then the latest, at most three", () => {
  expect([
    allGave("approved", "ada"),
    allGave("approved", "bob", "grace"),
    allGave("approved", "bob", "ada", "grace"),
    allGave("approved", "bob", "ada", "grace", "dan"),
    allGave("approved", "ada", ...Array.from({ length: 19 }, (_, at) => `reviewer-${at}`)),
  ]).toStrictEqual([
    "You approved 10h ago",
    "grace and bob approved",
    "You, grace and bob approved",
    "You, dan and 2 more approved",
    "You, reviewer-18 and 18 more approved",
  ]);
});

test("the author's own comments aren't reviews of the pull request", () => {
  expect(said({ author: "octo", verdict: "commented" })).toBe("None yet");
});

test("reviews that were dismissed are said to be, whosever they are, but not when", () => {
  expect([
    allGave("dismissed", "ada"),
    allGave("dismissed", "grace"),
    allGave("dismissed", "ada", "grace", "bob"),
  ]).toStrictEqual([
    "Your review was dismissed",
    "grace's review was dismissed",
    "Reviews by you, bob and grace were dismissed",
  ]);
});

test("over a file of its own, a pull request says where it stands: what's become of it, or else what its reviews say, or that it's a draft", () => {
  const changes = pullReview({ author: "grace", verdict: "changesRequested" });
  const approval = pullReview({ author: "bob", verdict: "approved", submitted: 1 });

  const lines = [
    { reviews: [approval, changes], isDraft: true },
    { reviews: [approval] },
    { reviews: [], isDraft: true },
    { reviews: [] },
    { reviews: [changes], state: "merged" as const },
    { reviews: [approval], state: "closed" as const },
    { author: "ada", isOwn: true, reviews: [] },
  ].map((given) => {
    const each = lineSaid({ number: 12 }, threadsRead({ author: null, ...given }));

    expect(each.label).toBe(`Show overview of ${each.name}${each.rest}`);

    return `${each.name}|${each.rest}`;
  });

  expect(lines).toStrictEqual([
    "#12 Fix the login| \u00B7 ghost \u00B7 Changes requested",
    "#12 Fix the login| \u00B7 ghost \u00B7 Approved",
    "#12 Fix the login| \u00B7 ghost \u00B7 Draft",
    "#12 Fix the login| \u00B7 ghost",
    "#12 Fix the login| \u00B7 ghost \u00B7 Merged",
    "#12 Fix the login| \u00B7 ghost \u00B7 Closed",
    "#12 Fix the login| \u00B7 you",
  ]);
});

test("the messages that show say something, and aren't from before their reviewer's last verdict, those that request changes first, and then the latest", () => {
  const comment = { verdict: "commented" as const };

  const messages = messagesOf([
    pullReview({ id: "old", author: "grace", verdict: "changesRequested", body: "No" }),
    pullReview({ id: "new", author: "grace", verdict: "approved", body: "Yes", submitted: 2 }),
    pullReview({ id: "blank", author: "bob", verdict: "approved", body: " \r\n", submitted: 3 }),
    pullReview({ id: "why", author: "bob", ...comment, body: "Why?", submitted: 1 }),
    pullReview({ id: "after", author: "bob", ...comment, body: "Ah", submitted: 4 }),
    pullReview({ id: "one", author: "dan", ...comment, body: "One", submitted: 5 }),
    pullReview({ id: "two", author: "dan", ...comment, body: "Two", submitted: 6 }),
    pullReview({ id: "wait", author: "octo", verdict: "changesRequested", body: "Wait" }),
  ]);

  expect(messages.map(({ id }) => id)).toStrictEqual(["wait", "two", "one", "after", "new"]);
});

test("what shows the other reviews' messages says how many they are, where there are any", () => {
  expect([0, 1, 2, 17].map((others) => othersSaid(others))).toStrictEqual([
    undefined,
    "Show 1 more review",
    "Show 2 more reviews",
    "Show 17 more reviews",
  ]);
});
