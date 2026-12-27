import * as fc from "fast-check";
import { expect, test } from "vitest";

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
