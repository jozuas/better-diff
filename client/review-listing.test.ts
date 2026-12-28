import { expect, test } from "vitest";

import { commentOn } from "../test/posting";
import { pullThread } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { lateItem } from "../test/review-parts";
import type { CommentTarget, ReviewComment } from "./comments";
import { nothingLeft } from "./left-behind";
import type { LeftBehind, LeftComment, LeftGroup, LeftItem } from "./left-behind";
import type { ListedThread } from "./pull-threads";
import type { ListedFile } from "./review-list";
import { reviewListing } from "./review-listing";
import { unsavedId } from "./unsaved";

function threadAt(id: string, target: CommentTarget | undefined): ListedThread {
  return {
    thread: pullThread({ id }),
    path: "a.txt",
    place: undefined,
    inCommits: undefined,
    target,
    file: undefined,
  };
}

function leftGroup(
  number: string,
  places: Exclude<LeftItem, LeftComment>["place"][],
  comments: number[] = [],
): LeftGroup {
  const { onDelete, ...left } = { body: "", onDelete: () => {} };

  return {
    number,
    heading: `For #${number}`,
    page: undefined,
    items: [
      ...comments.map((id): LeftItem => ({
        ...left,
        kind: "comment",
        place: id,
        comment: commentOn({ id }),
        to: 13,
        onDelete,
        onMove: onDelete,
      })),
      ...places.map((place): LeftItem => ({ ...left, kind: "reply", place, onDelete })),
    ],
  };
}

const { nowhere } = { nowhere: undefined };

const threads = [
  threadAt("t1", { path: "a.txt", side: "new", line: 41 }),
  threadAt("t2", { path: "a.txt", side: "new", line: 7 }),
  threadAt("t3", nowhere),
];

const comment = commentOn({ id: 5, line: 3 });

function listed(each: ReviewComment): ListedFile["comments"][number] {
  const { change } = { change: undefined };

  return { comment: each, target: each, placed: "gone", text: "", order: 3, base: null, change };
}

const files: ListedFile[] = [{ path: "a.txt", comments: [listed(comment)] }];

const pending = [
  replyOf({ id: 1, thread: "t2" }),
  replyOf({ id: 2, thread: "t1" }),
  replyOf({ id: 3, thread: "t3" }),
  replyOf({ id: 4, thread: "gone" }),
];

test("the review lists the comments pending, and then the replies, in the order of the threads they're to, and last those whose thread is gone", () => {
  const { places, replies } = reviewListing(files, pending, threads, nothingLeft);

  expect(places).toStrictEqual([5, "reply:2", "reply:1", "reply:3", "reply:4"]);
  expect(replies.files.map(({ path }) => path)).toStrictEqual(["a.txt"]);
  expect(replies.strays.map(({ id }) => id)).toStrictEqual([4]);
});

test("the numbers of its lines are those its comments and replies show, where they're on any", () => {
  expect(reviewListing(files, pending, threads, nothingLeft).numbers).toStrictEqual([
    "3",
    "41",
    "7",
  ]);
});

test("what's being written comes first in its file, by the place of its box", () => {
  const written = [listed(comment), listed({ ...comment, id: unsavedId })];

  const { files: its, places } = reviewListing(
    [{ path: "a.txt", comments: written }],
    [],
    [],
    nothingLeft,
  );

  expect(places).toStrictEqual(["draft", 5]);
  expect(its[0]?.comments.map(({ comment: { id } }) => id)).toStrictEqual([unsavedId, 5]);
  expect(
    reviewListing(
      files,
      [...pending, replyOf({ id: unsavedId, thread: "t3" })],
      threads,
      nothingLeft,
    ).places,
  ).toStrictEqual([5, "draft", "reply:2", "reply:1", "reply:3", "reply:4"]);
});

test("the messages that came late come first, and what was written for another pull request last, each in the order it's listed in", () => {
  const all: LeftBehind = {
    ...nothingLeft,
    groups: [leftGroup("12", ["reply:3", "message:12:Hm"], [9]), leftGroup("7", ["reply:2"])],
    pending: 3,
    late: [lateItem("Fix."), lateItem("Hm")],
  };

  const { left, places } = reviewListing(files, [replyOf({ id: 1, thread: "gone" })], threads, all);

  expect(left).toBe(all);
  expect(places).toStrictEqual([
    "late:Fix.",
    "late:Hm",
    5,
    "reply:1",
    9,
    "reply:3",
    "message:12:Hm",
    "reply:2",
  ]);
});
