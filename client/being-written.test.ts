import * as fc from "fast-check";
import { expect, test } from "vitest";

import { beingWritten, editWritten, keptDraft, losingDraft, newWritten } from "../test/drafts";
import { onLines, pullThread } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import {
  commentIn,
  draftFile,
  isInItsBox,
  isStillRead,
  leftOrAsked,
  nothingWritten,
  replyIn,
  startedFrom,
  stillWritten,
  writtenOf,
} from "./being-written";
import type { BeingWritten } from "./being-written";
import type { CommentTarget, Editing, ReviewComment } from "./comments";
import type { OpenFile } from "./groups";
import type { Replying } from "./replying";

const target: CommentTarget = { path: "a.txt", side: "new", line: 3 };
const comment: Editing = { target, id: undefined, where: "line" };
const edit: Editing = { target, id: 1, said: "Why?", where: "line" };
const { pullRequest } = replyOf();
const reply: Replying = { pullRequest, thread: "t1", id: undefined, said: "", where: "line" };
const replyEdit: Replying = { ...reply, id: 1, said: "Done." };
const file: OpenFile = { group: "modified", path: "a.txt" };

// The file whose diff shows the lines, which the third line of each is among.
function fileOf({ path, line }: CommentTarget): OpenFile | undefined {
  return line === 3 ? { ...file, path } : undefined;
}

function commentKept(id: number): ReviewComment {
  return { ...target, id, body: "Why?" };
}

test("starting another keeps what's written of the one there is, where that would be lost, to be set aside, or it goes on in the same one", () => {
  fc.assert(
    fc.property(losingDraft(), beingWritten, (held, next) => {
      const { draft, aside } = startedFrom(held, next);

      expect([draft.text, aside?.text]).toContain(held.text);
      expect(draft.writing?.where).toBe(next.where);
    }),
  );
});

test("a comment goes on being for the pull request it was started for, wherever it's started again, and one that was for none is for the one that it's started again on", () => {
  const on13 = "https://github.com/octo/sample/pull/13";

  function again(writing: Editing): BeingWritten | undefined {
    const next = { ...comment, pullRequest: on13 };

    return startedFrom(writtenOf(writing, "Half a thought"), next).draft.writing;
  }

  expect(again({ ...comment, pullRequest })).toStrictEqual({ ...comment, pullRequest });
  expect(again(comment)).toStrictEqual({ ...comment, pullRequest: on13 });
});

test("starting another while leaving the one there is loses no words sets nothing aside", () => {
  fc.assert(
    fc.property(keptDraft, beingWritten, (held, next) => {
      const { draft, aside } = startedFrom(held, next);

      expect(aside).toBeUndefined();
      expect([draft.writing, draft.losing]).toStrictEqual([next, "same"]);
    }),
  );
  expect(
    [comment, reply, edit].map((next) => startedFrom(nothingWritten, next).draft.text),
  ).toStrictEqual(["", "", "Why?"]);
});

test.each<[string, BeingWritten, BeingWritten]>([
  ["a comment on another line", comment, { ...comment, target: { ...target, line: 4 } }],
  [
    "a comment on the line in another version",
    comment,
    { ...comment, target: { ...target, side: "old" } },
  ],
  [
    "a comment on the line of another file",
    comment,
    { ...comment, target: { ...target, path: "b.txt" } },
  ],
  ["an edit of a comment on the line", comment, edit],
  ["a comment on the line of an edit", edit, comment],
  ["an edit of another", edit, { ...edit, id: 2 }],
  ["a reply", comment, reply],
  ["a comment", reply, comment],
  ["a reply to another thread", reply, { ...reply, thread: "t2" }],
  ["an edit of a reply", reply, replyEdit],
  ["an edit of a comment with the reply's ID", replyEdit, edit],
  ["an edit of a reply with the comment's ID", edit, replyEdit],
])("starting %s starts that, and has what's written be set aside", (_name, writing, next) => {
  const held = writtenOf(writing, "Half a thought");

  for (const each of [held, leftOrAsked(held)]) {
    const { draft, aside } = startedFrom(each, next);

    expect(aside).toBe(each);
    expect([draft.writing, draft.losing]).toStrictEqual([next, "same"]);
  }
});

test.each<[string, BeingWritten, BeingWritten, BeingWritten]>([
  [
    "a comment on its line, with the lines before it",
    comment,
    { ...comment, keyed: true, target: { ...target, start: { side: "new", line: 1 } } },
    { ...comment, keyed: true, target: { ...target, start: { side: "new", line: 1 } } },
  ],
  [
    "an edit in the review's list, though it says something else by now",
    edit,
    { ...edit, said: "Why not?", where: "list" },
    { ...edit, where: "list" },
  ],
  ["a reply in its thread's row", reply, { ...reply, where: "list" }, { ...reply, where: "list" }],
  ["an edit of a reply under its line", { ...replyEdit, where: "list" }, replyEdit, replyEdit],
])("starting %s again has the draft go on there, no longer asking", (_name, writing, next, now) => {
  const held = leftOrAsked(writtenOf(writing, "Half a thought"));

  expect(startedFrom(held, next)).toStrictEqual({
    draft: { writing: now, text: "Half a thought", losing: "changed" },
    aside: undefined,
  });
});

test("a draft is left once it's asked whether to discard what's written, where that loses words", () => {
  const draft = writtenOf(comment, "Half a thought");
  const asked = leftOrAsked(draft);

  expect(asked).toStrictEqual({ ...draft, losing: "asked" });
  expect(leftOrAsked(asked)).toBe(nothingWritten);
  expect(leftOrAsked(writtenOf(edit, " Why?\n"))).toBe(nothingWritten);
});

test("two are written in the same box where they're of the same comment or reply, in the same place", () => {
  expect(isInItsBox(comment, { ...comment, keyed: true })).toBe(true);
  expect(isInItsBox(edit, { ...edit, target: { ...target, line: 9 } })).toBe(true);
  expect(isInItsBox(edit, { ...edit, where: "list" })).toBe(false);
  expect(isInItsBox(comment, reply)).toBe(false);
  expect(isInItsBox(undefined, comment)).toBe(false);
});

test("a draft goes on as it is while it's new, whatever's pending", () => {
  fc.assert(
    fc.property(losingDraft(newWritten), (draft) => {
      expect(stillWritten(draft, { comments: [], replies: [] })).toBe(draft);
    }),
  );
  expect(stillWritten(nothingWritten, { comments: [], replies: [] })).toBe(nothingWritten);
});

test("an edit of what another client has edited since goes on as a new one, so that neither takes the other's place", () => {
  const since = {
    comments: [{ ...commentKept(1), body: "How?" }],
    replies: [replyOf({ id: 1, body: "Not yet." })],
  };

  expect(stillWritten(writtenOf(edit, "Half a thought"), since)).toStrictEqual(
    writtenOf(comment, "Half a thought"),
  );
  expect(stillWritten(writtenOf(replyEdit, "Half a thought"), since)).toStrictEqual(
    writtenOf(reply, "Half a thought"),
  );
  expect(
    stillWritten(writtenOf({ ...edit, pullRequest }, "Half a thought"), since).writing,
  ).toStrictEqual({ ...comment, pullRequest });
});

test("an edit of a comment goes on while that's pending, whatever replies are, and one of a reply while that is", () => {
  const ofComment = writtenOf(edit, "Half a thought");
  const ofReply = writtenOf(replyEdit, "Half a thought");
  const comments = { comments: [commentKept(1)], replies: [] };
  const replies = { comments: [], replies: [replyOf({ id: 1 })] };

  expect(stillWritten(ofComment, comments)).toBe(ofComment);
  expect(stillWritten(ofReply, replies)).toBe(ofReply);
  expect(stillWritten(ofComment, replies).writing).toStrictEqual(comment);
  expect(stillWritten(ofReply, comments).writing).toStrictEqual(reply);
});

test("an edit of what's no longer pending goes on as a new one, with what's written of it", () => {
  fc.assert(
    fc.property(losingDraft(editWritten), (draft) => {
      const { writing, text } = stillWritten(draft, { comments: [], replies: [] });

      expect(writing?.id).toBeUndefined();
      expect(text).toBe(draft.text);
    }),
  );
});

test("an edit of what's no longer pending goes on under its line, or in its thread, where it was, but for one in the review, which lists no new one", () => {
  const none = { comments: [commentKept(2)], replies: [replyOf({ id: 2 })] };
  const asked = leftOrAsked(writtenOf({ ...edit, where: "list" }, "Half a thought"));
  const inList = { ...replyEdit, where: "list" } as const;

  expect(stillWritten(asked, none)).toStrictEqual({ ...asked, writing: comment });
  expect(stillWritten(writtenOf(inList, "Half a thought"), none).writing).toStrictEqual({
    ...reply,
    where: "list",
  });
  expect(
    stillWritten(writtenOf({ ...replyEdit, where: "review" }, "Half a thought"), none).writing,
  ).toStrictEqual(reply);
  expect(stillWritten(writtenOf(edit, "Why?"), none)).toBe(nothingWritten);
});

test("the file a draft shows in is its thread's, or the one that shows its lines", () => {
  const threads = [
    { thread: pullThread({ id: "t2" }), file: { ...file, path: "b.txt" } },
    { thread: pullThread(), file },
  ];

  expect(draftFile(reply, threads, fileOf)).toStrictEqual(file);
  expect(draftFile({ ...reply, thread: "t3" }, threads, fileOf)).toBeUndefined();
  expect(draftFile(edit, [], fileOf)).toStrictEqual(file);
  expect(draftFile({ ...edit, target: { ...target, line: 4 } }, threads, fileOf)).toBeUndefined();
});

const threadPlaced = onLines(pullThread(), target);
const threadUnplaced = { thread: pullThread(), place: undefined };

const allRead = {
  threads: [threadPlaced],
  isReadingThreads: false,
  isReadingDiffs: false,
  listed: { isReading: false },
};

// Whether it's still being read which diff shows each of what can be written.
function stillRead(given: Parameters<typeof isStillRead>[1]): boolean[] {
  return [comment, edit, reply, replyEdit].map((writing) => isStillRead(writing, given));
}

test("which diff shows a comment is known once its file's diffs are read, and a reply once its thread is, and where that is here, and either once a group's files are listed", () => {
  const none = { ...allRead, threads: [] };
  const known = [allRead, none, { ...none, listed: undefined }];
  const ofComments = [true, true, false, false];
  const ofReplies = [false, false, true, true];

  expect(known.flatMap(stillRead)).not.toContain(true);
  expect(stillRead({ ...allRead, isReadingDiffs: true })).toStrictEqual(ofComments);
  expect(stillRead({ ...none, isReadingThreads: true })).toStrictEqual(ofReplies);
  expect(stillRead({ ...allRead, threads: [threadUnplaced] })).toStrictEqual(ofReplies);
  expect(stillRead({ ...allRead, listed: { isReading: true } })).not.toContain(false);
});

test("a reply isn't still being read for where another thread is", () => {
  expect(isStillRead({ ...reply, thread: "t2" }, { ...allRead, threads: [threadUnplaced] })).toBe(
    false,
  );
});

test("while nothing's being written, neither a comment nor a reply is", () => {
  expect([undefined, reply].map(commentIn)).toStrictEqual([undefined, undefined]);
  expect([undefined, comment].map(replyIn)).toStrictEqual([undefined, undefined]);
  expect([commentIn(edit), replyIn(replyEdit)]).toStrictEqual([edit, replyEdit]);
});
