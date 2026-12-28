import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullPage } from "../shared/pull-request";
import { pullRequest } from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import type { ReviewComment } from "./comments";
import type { Whose } from "./destinations";
import { askedOf } from "./review-prompt";

const comment: ReviewComment = { id: 1, path: "a.txt", side: "new", line: 1, body: "Why?" };
const one = [comment];
const both = [comment, { ...comment, id: 2 }];

const other: Whose = { kind: "other", pullRequest, read: threadsRead() };

const elsewhere: Whose[] = [
  { kind: "unknown" },
  { kind: "none" },
  { kind: "unread", pullRequest },
  { kind: "own", pullRequest, read: threadsRead({ isOwn: true }) },
];

const blank = fc.string({ unit: fc.constantFrom(" ", "\n", "\r", "\t"), maxLength: 3 });
const says = fc.constantFrom("Fix these.", "Fix these,\r\nthen test é.");

test("an agent's asked what's said with comments, without whitespace at either end, or what Paseo's own diff asks where nothing is, unless they're on someone else's pull request", () => {
  fc.assert(
    fc.property(fc.constantFrom(...elsewhere), blank, says, blank, (whose, before, said, after) => {
      expect(askedOf({ comments: both, asks: `${before}${said}${after}` }, whose)).toBe(said);
      expect(askedOf({ comments: one, asks: before }, whose)).toBe(
        "Please address this code review.",
      );
    }),
  );
});

test("on someone else's pull request, an agent's told what the comments are after what's said with them, and to change nothing unasked", () => {
  expect(askedOf({ comments: one, asks: " Is it so?\n" }, other)).toBe(
    "Is it so?\n\nThis is about my review comment below, on someone else's pull request, #12. Change files only if I've asked you to.",
  );
  expect(askedOf({ comments: both, asks: "Are they?" }, other)).toBe(
    "Are they?\n\nThis is about my review comments below, on someone else's pull request, #12. Change files only if I've asked you to.",
  );
});

test("on someone else's pull request, an agent's asked to look into comments that nothing's said with, rather than address them", () => {
  expect(askedOf({ comments: one, asks: "" }, other)).toBe(
    "Please look into my review comment below, on someone else's pull request, #12. Change files only if I've asked you to.",
  );
  expect(askedOf({ comments: both, asks: " \n" }, other)).toMatch(
    /^Please look into my review comments below, on/u,
  );
});

test("an agent's told that comments were written on another pull request than the branch has, whoever's either is, and to change nothing unasked", () => {
  const its = { ...comment, pullRequest: pullPage({ ...pullRequest, number: 7 }) };
  const own: Whose = { kind: "own", pullRequest, read: threadsRead({ isOwn: true }) };

  for (const whose of [own, other, { kind: "unread", pullRequest } as const]) {
    expect(askedOf({ comments: [its], asks: "" }, whose)).toBe(
      "Please look into my review comment below, written on another pull request than this branch has, #7. Change files only if I've asked you to.",
    );
    expect(askedOf({ comments: [comment, its], asks: "Are they?" }, whose)).toBe(
      "Are they?\n\nThis is about my review comments below, written on another pull request than this branch has, #7. Change files only if I've asked you to.",
    );
  }
});

test("a comment written on the branch's own pull request is one of its review, and one written on any is the branch's own where that has none", () => {
  const its = { ...comment, pullRequest: pullPage(pullRequest) };
  const asks = "Fix these.";
  const own: Whose = { kind: "own", pullRequest, read: threadsRead({ isOwn: true }) };

  for (const whose of [own, { kind: "none" }, { kind: "unknown" }] satisfies Whose[]) {
    expect(askedOf({ comments: [its], asks }, whose)).toBe(asks);
  }

  expect(askedOf({ comments: [its], asks }, other)).toBe(askedOf({ comments: one, asks }, other));
});
