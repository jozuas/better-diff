import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullPage } from "../shared/pull-request";
import { reviewComments } from "../test/comments";
import { commentOn, pullRequest } from "../test/posting";
import { commentPull } from "../test/review-parts";
import {
  commentsHere,
  forAnother,
  numberOf,
  pageHere,
  unclaimed,
  writtenFor,
} from "./comment-pulls";
import type { Editing } from "./comments";

const { none } = { none: undefined };

const page = pullPage(pullRequest);
const other = pullPage({ ...pullRequest, number: 22 });

test("the comments in the review are all but those for another pull request than the branch has, and with none there, all", () => {
  fc.assert(
    fc.property(reviewComments, (comments) => {
      expect(commentsHere(comments, { pullRequest })).toStrictEqual(
        comments.filter((comment) => [none, page].includes(comment.pullRequest)),
      );
      expect(commentsHere(comments, { pullRequest: none })).toBe(comments);
    }),
  );
});

test("the comments in the review are the very ones pending while none's for another pull request", () => {
  const comments = [commentOn({ id: 1 }), commentOn({ id: 2, pullRequest: page })];

  expect(commentsHere(comments, { pullRequest })).toBe(comments);
});

test("a comment for another pull request says which by its number", () => {
  fc.assert(
    fc.property(fc.nat(), (number) => {
      expect(numberOf(pullPage({ ...pullRequest, number }))).toBe(String(number));
    }),
  );
  expect([
    forAnother({ pullRequest: other }, page),
    forAnother({ pullRequest: page }, page),
    forAnother({ pullRequest: other }, pageHere({ pullRequest: none })),
    forAnother({}, page),
    forAnother(none, page),
  ]).toStrictEqual(["For #22", none, none, none, none]);
});

test("what's written is for the pull request the branch has, unless it was started for another, or the branch has none", () => {
  const editing: Editing = { target: commentOn(), id: none, where: "line" };
  const forOther = { ...editing, pullRequest: other };

  expect(writtenFor(editing, page)).toStrictEqual({ ...editing, pullRequest: page });
  expect(writtenFor(forOther, page)).toStrictEqual(forOther);
  expect(writtenFor(editing, none)).toStrictEqual(editing);
});

test("the comments made in a view before it's known which pull request the branch has are for that one, once, and no other's are", () => {
  fc.assert(
    fc.property(reviewComments, fc.func(fc.boolean()), commentPull, (comments, isMade, its) => {
      const { made, claims } = unclaimed();

      const own = comments.filter(({ id }) => isMade(id));

      made(own.map((comment) => ({ kind: "add", comment })));
      made(comments.map(({ id }) => ({ kind: "delete", id })));

      expect(claims(comments, its)).toStrictEqual(
        own
          .filter((comment) => comment.pullRequest === undefined)
          .map(({ id }) => ({ kind: "move", id, pullRequest: its })),
      );
      expect(claims(comments, its)).toStrictEqual([]);
    }),
  );
});

test("the comments made in a view before it's known that the branch has no pull request stay for none", () => {
  const comment = commentOn();
  const { made, claims } = unclaimed();

  made([{ kind: "add", comment }]);

  expect(claims([comment], none)).toStrictEqual([]);
  expect(claims([comment], page)).toStrictEqual([]);
});
