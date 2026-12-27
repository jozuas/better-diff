import { expect, test } from "vitest";

import { nothingWritten, writtenOf } from "./being-written";
import type { BeingWritten } from "./being-written";
import type { Editing } from "./comments";
import type { Replying } from "./replying";
import {
  agentNeedsSaid,
  needsSaid,
  unsavedComment,
  unsavedFirst,
  unsavedMark,
  unsavedNote,
  unsavedOf,
  unsavedReply,
} from "./unsaved";
import type { Unsaved } from "./unsaved";

const comment: Editing = {
  target: { path: "a.txt", side: "new", line: 3 },
  id: undefined,
  where: "line",
};

const edit: Editing = { ...comment, id: 1, said: "Why?" };
const reply: Replying = { thread: "t1", id: undefined, said: "", where: "line" };
const replyEdit: Replying = { ...reply, id: 2, said: "Done." };

function unsaved(writing: BeingWritten): Unsaved {
  return { writing, text: "Hm" };
}

const { unsaved: none } = { unsaved: undefined };

test("what's being written isn't saved where leaving it loses words, and says what's written now", () => {
  expect(unsavedOf(nothingWritten, "")).toBeUndefined();
  expect(unsavedOf(writtenOf(comment, ""), "")).toBeUndefined();
  expect(unsavedOf(writtenOf(edit, "Why?"), "Why?")).toBeUndefined();
  expect(unsavedOf(writtenOf(comment, "Half a"), "Half a thought")).toStrictEqual({
    writing: comment,
    text: "Half a thought",
  });
});

test("the review says of what's being written what it is, and that it isn't part of it", () => {
  const each = [comment, reply, edit, replyEdit].map(unsaved);

  expect(each.map(unsavedNote)).toStrictEqual([
    ["1 comment you're still writing isn't part of it"],
    ["1 reply you're still writing isn't part of it"],
    ["1 edit you're still writing isn't part of it"],
    ["1 edit you're still writing isn't part of it"],
  ]);
  expect(unsavedNote(none)).toStrictEqual([]);
  expect([none, ...each].map(unsavedMark)).toStrictEqual([
    "Not added yet",
    "Not added yet",
    "Not added yet",
    "Not saved yet",
    "Not saved yet",
  ]);
});

test("a review with nothing in it says what it needs, by what's being written that would be, once it's added", () => {
  const each = [none, ...[comment, reply, edit, replyEdit].map(unsaved)];

  expect(each.map(needsSaid)).toStrictEqual([
    "Needs a comment or a message",
    "Add the comment you're writing, or a message",
    "Add the reply you're writing, or a message",
    "Needs a comment or a message",
    "Needs a comment or a message",
  ]);
  expect(each.map(agentNeedsSaid)).toStrictEqual([
    "Comment on a line to send it to an agent",
    "Add the comment you're writing to send it to an agent",
    "Comment on a line to send it to an agent",
    "Comment on a line to send it to an agent",
    "Comment on a line to send it to an agent",
  ]);
});

test("the review lists what's being written elsewhere than in it, by what it says now", () => {
  expect(unsavedComment(unsaved(edit))).toStrictEqual([{ ...edit.target, id: 0, body: "Hm" }]);
  expect(unsavedReply(unsaved(replyEdit))).toStrictEqual([
    { id: 0, pullRequest: "", thread: "t1", body: "Hm" },
  ]);
  expect(
    [none, unsaved(reply), unsaved({ ...edit, where: "list" })].map(unsavedComment),
  ).toStrictEqual([[], [], []]);
  expect(
    [none, unsaved(comment), unsaved({ ...replyEdit, where: "review" })].map(unsavedReply),
  ).toStrictEqual([[], [], []]);
});

test("what's being written comes before what's pending, which stays in its order", () => {
  expect(unsavedFirst([3, 1, 0, 2], (id) => id)).toStrictEqual([0, 3, 1, 2]);
  expect(unsavedFirst([3, 1], (id) => id)).toStrictEqual([3, 1]);
});
