import * as fc from "fast-check";
import { expect, test } from "vitest";

import { beingWritten, editWritten, keptDraft, losingDraft, newWritten } from "../test/drafts";
import { onLines, pullThread } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import {
  commentIn,
  draftFile,
  draftList,
  isInItsBox,
  isStillRead,
  leftOrAsked,
  nothingWritten,
  replyIn,
  shownNowhere,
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
const reply: Replying = { thread: "t1", id: undefined, said: "", where: "line" };
const replyEdit: Replying = { thread: "t1", id: 1, said: "Done.", where: "line" };
const file: OpenFile = { group: "modified", path: "a.txt" };

// The file whose diff shows the lines, which the third line of each is among.
function fileOf({ path, line }: CommentTarget): OpenFile | undefined {
  return line === 3 ? { ...file, path } : undefined;
}

function noFile(): undefined {}

function isFirst(thread: string): boolean {
  return thread === "t1";
}

function commentKept(id: number): ReviewComment {
  return { ...target, id, body: "" };
}

test("starting another never loses what's written of the draft, though that shows nowhere: it goes on, as the draft asks, or in what's started", () => {
  fc.assert(
    fc.property(losingDraft(), beingWritten, fc.boolean(), (draft, next, nowhere) => {
      const { text } = startedFrom(draft, next, nowhere);

      expect(text).toBe(draft.text);
    }),
  );
});

test("starting another while leaving the draft loses no words leaves it", () => {
  fc.assert(
    fc.property(keptDraft, beingWritten, fc.boolean(), (draft, next, nowhere) => {
      const { writing, losing } = startedFrom(draft, next, nowhere);

      expect(writing).toBe(next);
      expect(losing).toBe("same");
    }),
  );

  expect(
    [comment, reply, edit].map((next) => startedFrom(nothingWritten, next, false).text),
  ).toStrictEqual(["", "", "Why?"]);
});

test.each<[string, BeingWritten, BeingWritten, boolean]>([
  ["a comment on another line", comment, { ...comment, target: { ...target, line: 4 } }, false],
  [
    "a comment on the line in another version",
    comment,
    { ...comment, target: { ...target, side: "old" } },
    false,
  ],
  [
    "a comment on the line of another file",
    comment,
    { ...comment, target: { ...target, path: "b.txt" } },
    false,
  ],
  ["an edit of a comment on the line", comment, edit, false],
  ["a comment on the line of an edit", edit, comment, false],
  ["an edit of another", edit, { ...edit, id: 2 }, true],
  ["a reply", comment, reply, false],
  ["a comment", reply, comment, false],
  ["a reply to another thread", reply, { ...reply, thread: "t2" }, false],
  ["an edit of a reply", reply, replyEdit, true],
  ["an edit of a comment with the reply's ID", replyEdit, edit, true],
  ["an edit of a reply with the comment's ID", edit, replyEdit, true],
])(
  "starting %s goes to the draft, which asks whether to discard it",
  (_name, writing, next, nowhere) => {
    const draft = writtenOf(writing, "Half a thought");

    expect(startedFrom(draft, next, nowhere)).toStrictEqual({ ...draft, losing: "asked" });
  },
);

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
  const draft = leftOrAsked(writtenOf(writing, "Half a thought"));

  expect(startedFrom(draft, next, false)).toStrictEqual({
    writing: now,
    text: "Half a thought",
    losing: "changed",
  });
});

test("what's written of a draft that shows nowhere goes on in a new comment or reply, but in no edit", () => {
  const draft = writtenOf({ ...edit, target: { ...target, line: 9 } }, "Half a thought");

  for (const next of [comment, reply]) {
    expect(startedFrom(draft, next, true)).toStrictEqual({ ...draft, writing: next });
  }

  expect(startedFrom(draft, { ...edit, id: 2 }, true)).toStrictEqual({ ...draft, losing: "asked" });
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

test("a draft goes on as it is while it's new, or what it's an edit of is pending", () => {
  const comments = [1, 2, 3].map(commentKept);
  const replies = [1, 2, 3].map((id) => replyOf({ id }));

  fc.assert(
    fc.property(fc.oneof(losingDraft(), keptDraft), losingDraft(newWritten), (draft, started) => {
      expect(stillWritten(draft, { comments, replies })).toBe(draft);
      expect(stillWritten(started, { comments: [], replies: [] })).toBe(started);
    }),
  );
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

test("the review lists an edit of a comment, and the pull request's tab a reply to a thread it has, but neither lists a new comment", () => {
  expect(
    [comment, edit, { ...edit, where: "list" } as const, reply, replyEdit].map((writing) =>
      draftList(writing, isFirst),
    ),
  ).toStrictEqual([undefined, "review", "review", "pull", "pull"]);
  expect(draftList({ ...reply, thread: "t2" }, isFirst)).toBeUndefined();
});

test("a draft under a line shows nowhere while its line or its thread doesn't, or while no file listed shows it, where it has words to lose", () => {
  const shown = {
    isShown: false,
    isListed: true,
    commentsIn: () => ({ editing: comment }),
    onLines: [onLines(pullThread(), target)],
    isInTab: () => true,
    isReading: () => false,
    fileOf: () => file,
  };

  const gone = { ...shown, commentsIn: () => ({ editing: undefined }), onLines: [] };
  const unlisted = { ...shown, fileOf: noFile };
  const drafts = [comment, edit, reply, replyEdit].map((writing) => writtenOf(writing, "Half"));

  const kinds = ["comment", "edit", "reply", "replyEdit"];
  const none = [undefined, undefined, undefined, undefined];

  expect(drafts.map((draft) => shownNowhere(draft, gone))).toStrictEqual(kinds);
  expect(drafts.map((draft) => shownNowhere(draft, unlisted))).toStrictEqual(kinds);
  expect(drafts.map((draft) => shownNowhere(leftOrAsked(draft), unlisted))).toStrictEqual(kinds);
  expect(drafts.map((draft) => shownNowhere(leftOrAsked(draft), shown))).toStrictEqual(none);
});

test("a draft that asks right after it's started isn't said to show nowhere while the diffs that show it are still being read", () => {
  const reading = {
    isShown: false,
    isListed: true,
    commentsIn: () => ({ editing: comment }),
    onLines: [onLines(pullThread(), target)],
    isInTab: () => true,
    isReading: () => true,
    fileOf: noFile,
  };

  for (const writing of [comment, edit, reply, replyEdit]) {
    expect(shownNowhere(leftOrAsked(writtenOf(writing, "Half")), reading)).toBeUndefined();
  }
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

test("a reply shows nowhere only once the pull request's threads are read", () => {
  const read = {
    isShown: false,
    isListed: true,
    commentsIn: () => ({ editing: undefined }),
    onLines: [],
    isInTab: () => false,
    isReading: () => false,
    fileOf: noFile,
  };

  const drafts = [reply, { ...replyEdit, where: "list" } as const, comment].map((writing) =>
    writtenOf(writing, "Half"),
  );

  expect(drafts.map((draft) => shownNowhere(draft, read))).toStrictEqual([
    "reply",
    "replyEdit",
    "comment",
  ]);
  expect(
    drafts.map((draft) => shownNowhere(draft, { ...read, isReading: () => true })),
  ).toStrictEqual([undefined, undefined, "comment"]);
});

test("while nothing's being written, neither a comment nor a reply is, and nothing shows nowhere", () => {
  const gone = {
    isShown: false,
    isListed: true,
    commentsIn: () => ({ editing: undefined }),
    onLines: [],
    isInTab: () => false,
    isReading: (writing: BeingWritten) => isStillRead(writing, allRead),
    fileOf: noFile,
  };

  expect(shownNowhere(nothingWritten, gone)).toBeUndefined();
  expect([undefined, reply].map(commentIn)).toStrictEqual([undefined, undefined]);
  expect([undefined, comment].map(replyIn)).toStrictEqual([undefined, undefined]);
  expect([commentIn(edit), replyIn(replyEdit)]).toStrictEqual([edit, replyEdit]);
});
