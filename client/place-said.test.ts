import { expect, test } from "vitest";

import { place, unpostables } from "../test/posting";
import { placeNote } from "./place-said";

const { none } = { none: undefined };

test("beside a comment that can't be posted, the review says what to do about it, or why, but of one whose line is gone, as it says so of that", () => {
  expect(unpostables.map((why) => placeNote({ kind: "not", why }, false))).toStrictEqual([
    undefined,
    "Its diffs couldn't be read, so it can't be posted",
    "Commit and push its line to post it",
    "Push its line to post it",
    "Its line was changed on GitHub: pull to post it",
    "The pull request's base doesn't have its line",
    "GitHub takes comments only within three lines of a change",
    "It's posted already",
  ]);
});

test("on the viewer's own pull request, it says first that it's sent to an agent, but of one that can't be, or that's posted", () => {
  expect(unpostables.map((why) => placeNote({ kind: "not", why }, true))).toStrictEqual([
    undefined,
    "Its diffs couldn't be read, so it can't be posted",
    "Sent to an agent with your review. To post it, commit and push its line",
    "Sent to an agent with your review. To post it, push its line",
    "Sent to an agent with your review. To post it, pull: its line was changed on GitHub",
    "Sent to an agent with your review. It can't be posted: the pull request's base doesn't have its line",
    "Sent to an agent with your review. It can't be posted: GitHub takes comments only within three lines of a change",
    "It's posted already",
  ]);
});

test("beside a comment that can be posted, the review says only that it goes on the last of its lines alone, where it does", () => {
  const places = new Map([[1, { kind: "postable", place, isWhole: true } as const]]);

  const onLast = { kind: "postable", place, isWhole: false } as const;

  expect(placeNote(onLast, false)).toBe("Goes on the last of its lines alone");
  expect(placeNote(onLast, true)).toBe(
    "Sent to an agent with your review. Posted, it goes on the last of its lines alone",
  );
  expect([1, 2].map((id) => placeNote(places.get(id), false))).toStrictEqual([none, none]);
  expect([1, 2].map((id) => placeNote(places.get(id), true))).toStrictEqual([none, none]);
});
