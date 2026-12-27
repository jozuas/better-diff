import { expect, test } from "vitest";

import { noReview } from "../shared/review";
import type { Review } from "../shared/review";
import { added, typed } from "../test/answered-view";
import { lateNote, lateSaid } from "./late";

const since: Review = { ...noReview, message: "Three things." };
const late: Review = { ...since, late: [{ text: "Thanks." }] };

const said = [
  {
    said: "Your message is kept under the review's: another was written meanwhile.",
    options: { variant: "warning", durationMs: 4275 },
  },
];

test("a view told that the message typed there came late says that it's kept, and why", () => {
  const changes = [added, typed("Thanks.")];

  expect(
    lateSaid({ before: { ...noReview, message: "Thanks." }, now: late, changes }),
  ).toStrictEqual(said);
  expect(
    lateSaid({ before: { ...since, late: [{ text: "Hm" }] }, now: late, changes }),
  ).toStrictEqual(said);
});

test("a view says nothing of a message that came late from another client, one it knew of, or one that's the review's", () => {
  expect([
    lateSaid({ before: since, now: late, changes: [] }),
    lateSaid({ before: since, now: late, changes: [added, typed("Hm")] }),
    lateSaid({ before: late, now: late, changes: [typed("Thanks.")] }),
    lateSaid({ before: noReview, now: since, changes: [typed(since.message)] }),
  ]).toStrictEqual([[], [], [], []]);
});

test("a review goes without what came late, which is said where there's any", () => {
  expect(lateNote(true)).toStrictEqual(["What's also written in another window isn't part of it"]);
  expect(lateNote(false)).toStrictEqual([]);
});
