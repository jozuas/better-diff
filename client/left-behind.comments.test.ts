import { expect, test, vi } from "vitest";

import type { AsideMessage } from "../shared/aside";
import { pullPage } from "../shared/pull-request";
import { commentOn, pullRequest } from "../test/posting";
import { replyOf } from "../test/replies";
import { commentsHere } from "./comment-pulls";
import type { ReviewComment } from "./comments";
import { leftBehind, leftPlaces, nothingLeft } from "./left-behind";
import type { LeftBehind, LeftComment, LeftItem } from "./left-behind";
import type { ReviewState } from "./workspace-review";

type Pull = Parameters<typeof leftBehind>[2];

const seven = { ...pullRequest, number: 7 };
const none: Pull = { isKnown: true, pullRequest: undefined, read: undefined, before: [] };
const unknown: Pull = { ...none, isKnown: false };
const twelve: Pull = { ...none, pullRequest };

const thirteen: Pull = {
  ...none,
  pullRequest: { ...pullRequest, number: 13 },
  before: [{ ...seven, state: "merged" }],
};

const [onTwelve, onSeven, onNone] = [
  commentOn({ id: 1, body: "Why?", pullRequest: pullPage(pullRequest) }),
  commentOn({ id: 2, body: "How?", pullRequest: pullPage(seven) }),
  commentOn({ id: 3, body: "So?" }),
];

const all = [onTwelve, onSeven, onNone];

interface Written {
  pending: readonly ReviewComment[];
  aside?: readonly AsideMessage[];
  onChange?: ReviewState["onChange"];
}

function leftOf(
  { pending, aside = [], onChange = () => {} }: Written,
  pull: Pull,
  replies = [replyOf()],
): LeftBehind {
  const comments = commentsHere(pending, pull);

  return leftBehind(
    { replies, onChange: () => {} },
    { comments, pending, message: "", aside, late: [], onChange },
    pull,
  );
}

function headings({ groups }: LeftBehind): [string, string[]][] {
  return groups.map(({ heading, items }) => [heading, items.map(({ body }) => body)]);
}

function isComment(item: LeftItem): item is LeftComment {
  return item.kind === "comment";
}

test("comments written on another pull request than the branch has are listed with what else is written for that one, under which it is, with its page", () => {
  const left = leftOf({ pending: all, aside: [{ to: 12, text: "Hm" }] }, thirteen);

  expect(headings(left)).toStrictEqual([
    ["For #12, which this branch doesn't have now", ["Why?", "Done.", "Hm"]],
    ["For #7, which is merged", ["How?"]],
  ]);
  expect(left.groups.map(({ page }) => page)).toStrictEqual([
    pullPage(pullRequest),
    pullPage(seven),
  ]);
  expect(headings(leftOf({ pending: all }, twelve, []))).toStrictEqual([
    ["For #7, which this branch doesn't have now", ["How?"]],
  ]);
});

test("on a branch without a pull request, or while that isn't known, no comment is listed apart, as all are in the review", () => {
  expect(leftOf({ pending: all }, none, [])).toStrictEqual(nothingLeft);
  expect(leftOf({ pending: all }, unknown, [])).toStrictEqual(nothingLeft);
});

test("a comment on another pull request is moved to the branch's own, or deletes itself, alone", () => {
  const onChange = vi.fn<ReviewState["onChange"]>();
  const { groups } = leftOf({ pending: all, onChange }, thirteen);
  const items = groups.flatMap((group) => group.items).filter(isComment);

  expect(items).toMatchObject([
    { place: 1, comment: onTwelve, to: 13 },
    { place: 2, comment: onSeven, to: 13 },
  ]);

  items[1]?.onMove();
  items[0]?.onDelete();

  expect(onChange.mock.calls).toStrictEqual([
    [{ kind: "move", id: 2, pullRequest: "https://github.com/octo/sample/pull/13" }],
    [{ kind: "delete", id: 1, said: "Why?" }],
  ]);
});

test("the comments for another pull request are counted with the replies, and have their places before them", () => {
  const left = leftOf({ pending: [onTwelve, onNone] }, thirteen, [
    replyOf({ id: 4 }),
    replyOf({ id: 9 }),
  ]);

  expect(left.pending).toBe(3);
  expect(leftPlaces(left.groups.map(({ items }) => items))).toStrictEqual([
    1,
    "reply:4",
    "reply:9",
  ]);
});
