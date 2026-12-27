import { expect, test } from "vitest";

import { nothingWritten, writtenOf } from "./being-written";
import type { BeingWritten } from "./being-written";
import type { Editing } from "./comments";
import type { Replying } from "./replying";
import { unsavedComment, unsavedFirst, unsavedOf, unsavedReply } from "./unsaved";
import type { Unsaved } from "./unsaved";

const comment: Editing = {
  target: { path: "a.txt", side: "new", line: 3 },
  id: undefined,
  where: "line",
};

const edit: Editing = { ...comment, id: 1, said: "Why?" };
const pullRequest = "https://github.com/octo/sample/pull/12";
const reply: Replying = { pullRequest, thread: "t1", id: undefined, said: "", where: "line" };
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

test("the review lists what's being written elsewhere than in it, by what it says now", () => {
  expect(unsavedComment(unsaved(edit))).toStrictEqual([{ ...edit.target, id: 0, body: "Hm" }]);
  expect(unsavedReply(unsaved(replyEdit))).toStrictEqual([
    { id: 0, pullRequest, thread: "t1", body: "Hm" },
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
