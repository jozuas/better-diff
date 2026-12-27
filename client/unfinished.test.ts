import { expect, test } from "vitest";

import { replyOf } from "../test/replies";
import { noneUnfinished } from "../test/review-parts";
import type { BeingWritten } from "./being-written";
import type { Editing } from "./comments";
import type { Replying } from "./replying";
import {
  agentNeedsSaid,
  needsSaid,
  pendingMark,
  unfinishedCount,
  unfinishedNote,
  unfinishedOf,
} from "./unfinished";
import type { Unfinished } from "./unfinished";

const target = { path: "a.txt", side: "new", line: 3 } as const;
const comment: Editing = { target, id: undefined, where: "line" };
const { pullRequest } = replyOf();
const reply: Replying = { pullRequest, thread: "t1", id: undefined, said: "", where: "line" };

const pending = {
  comments: [{ id: 1 }, { id: 2, unfinished: true as const }, { id: 5, unfinished: true as const }],
  replies: [replyOf({ id: 1, unfinished: true }), replyOf({ id: 2 })],
};

const { unsaved: nothing } = { unsaved: undefined };

function withWritten(writing: BeingWritten): Unfinished {
  return unfinishedOf(pending, { writing, text: "Hm" });
}

test("what a review goes without is what's marked unfinished, and what's being written, but for an edit of one of those", () => {
  const kept = { comments: 2, replies: 1, edits: 0 };

  expect(unfinishedOf({ comments: [{ id: 1 }], replies: [] }, nothing)).toStrictEqual(
    noneUnfinished,
  );
  expect(unfinishedOf(pending, nothing)).toStrictEqual(kept);
  expect([comment, reply].map(withWritten)).toStrictEqual([
    { ...kept, comments: 3 },
    { ...kept, replies: 2 },
  ]);
  expect(
    [
      { ...comment, id: 1 },
      { ...comment, id: 2 },
      { ...reply, id: 1 },
      { ...reply, id: 2 },
    ].map(withWritten),
  ).toStrictEqual([{ ...kept, edits: 1 }, kept, kept, { ...kept, edits: 1 }]);
  expect(unfinishedCount({ comments: 2, replies: 1, edits: 1 })).toBe(4);
});

test("the review says how many of each it goes without", () => {
  const each = [
    noneUnfinished,
    { ...noneUnfinished, comments: 1 },
    { ...noneUnfinished, replies: 2 },
    { ...noneUnfinished, edits: 1 },
    { comments: 2, replies: 1, edits: 1 },
  ];

  expect(each.map(unfinishedNote)).toStrictEqual([
    [],
    ["1 comment you haven't finished isn't part of it"],
    ["2 replies you haven't finished aren't part of it"],
    ["1 edit you haven't finished isn't part of it"],
    ["2 comments, 1 reply and 1 edit you haven't finished aren't part of it"],
  ]);
});

test("a review with nothing in it says what it needs, by what finishing what isn't finished gives it", () => {
  const each = [
    noneUnfinished,
    { ...noneUnfinished, edits: 1 },
    { ...noneUnfinished, comments: 1, replies: 2 },
    { ...noneUnfinished, comments: 2 },
    { ...noneUnfinished, replies: 1 },
    { ...noneUnfinished, replies: 2 },
  ];

  expect(each.map(needsSaid)).toStrictEqual([
    "Needs a comment or a message",
    "Needs a comment or a message",
    "Finish your comment, or add a message",
    "Finish your comments, or add a message",
    "Finish your reply, or add a message",
    "Finish your replies, or add a message",
  ]);
  expect(each.map(agentNeedsSaid)).toStrictEqual([
    "Comment on a line to send it to an agent",
    "Comment on a line to send it to an agent",
    "Finish your comment to send it to an agent",
    "Finish your comments to send them to an agent",
    "Comment on a line to send it to an agent",
    "Comment on a line to send it to an agent",
  ]);
});

test("a comment or a reply that isn't finished is marked so where the others are marked as pending", () => {
  expect([replyOf(), replyOf({ unfinished: true })].map(pendingMark)).toStrictEqual([
    "Pending",
    "Unfinished",
  ]);
});
