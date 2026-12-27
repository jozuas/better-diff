import { expect, test } from "vitest";

import { place, unpostables } from "../test/posting";
import { placeNote } from "./place-said";

const { none } = { none: undefined };

test("beside a comment that can't be posted, the review says what to do about it, but of one whose line is gone, as it says so of that", () => {
  expect(unpostables.map((why) => placeNote({ kind: "not", why }, false))).toStrictEqual([
    undefined,
    "Can't be posted: its diffs couldn't be read. Put it in your message",
    "Commit and push its line to post it",
    "Push its line to post it",
    "Its line is no longer on GitHub",
    "Its line was changed on GitHub: pull to post it",
    "Can't be posted: the pull request was merged without its line. Put it in your message",
    "Can't be posted: the pull request's base doesn't have its line. Put it in your message, or on a line it has",
    "Can't be posted: GitHub takes comments only within three lines of a change. Put it in your message, or on a nearer line",
    "It's posted already",
  ]);
});

test("on the viewer's own pull request, it says first that it's sent to an agent, but of one that can't be, or that's posted", () => {
  expect(unpostables.map((why) => placeNote({ kind: "not", why }, true))).toStrictEqual([
    undefined,
    "Can't be posted: its diffs couldn't be read. Put it in your message",
    "Goes to an agent with your review. To post it, commit and push its line",
    "Goes to an agent with your review. To post it, push its line",
    "Goes to an agent with your review. It can't be posted: its line is no longer on GitHub",
    "Goes to an agent with your review. To post it, pull: its line was changed on GitHub",
    "Goes to an agent with your review. It can't be posted: the pull request was merged without its line",
    "Goes to an agent with your review. It can't be posted: the pull request's base doesn't have its line",
    "Goes to an agent with your review. It can't be posted: GitHub takes comments only within three lines of a change",
    "It's posted already",
  ]);
});

test("beside a comment that can be posted, the review says only that it goes on the last of its lines alone, where it does", () => {
  const places = new Map([[1, { kind: "postable", place, isWhole: true } as const]]);

  const onLast = { kind: "postable", place, isWhole: false } as const;

  expect(placeNote(onLast, false)).toBe("Goes on the last of its lines alone");
  expect(placeNote(onLast, true)).toBe(
    "Goes to an agent with your review. Posted, it goes on the last of its lines alone",
  );
  expect([1, 2].map((id) => placeNote(places.get(id), false))).toStrictEqual([none, none]);
  expect([1, 2].map((id) => placeNote(places.get(id), true))).toStrictEqual([none, none]);
});
