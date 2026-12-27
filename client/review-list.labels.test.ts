import { expect, test } from "vitest";

import type { CommentTarget } from "./comments";
import type { NumberedLine } from "./lines";
import { isOnRemoved, lineLabel, lineNote, lineTag, linkLabel, notesOn } from "./review-list";
import type { ListedComment } from "./review-list";
import { goneFor } from "./review-text";

const line: NumberedLine = {
  kind: "context",
  text: "\tkept é",
  newline: true,
  runs: [],
  oldNumber: 2,
  newNumber: 3,
};

const comment = { path: "a.txt", side: "old", line: 7, id: 1, body: "" } as const;

// The comment as made, on line 1 of the worktree, before its line moved to the target's lines.
const made = { path: "a.txt", side: "new", line: 1, id: 1, body: "" } as const;

// A comment listed on the target's lines, as its file's diffs place it, where its line is.
function listedOn(target: CommentTarget, placed: ListedComment["placed"]): ListedComment {
  return {
    comment: made,
    target,
    placed,
    text: "\tkept é",
    order: 1,
    base: null,
    change: undefined,
  };
}

// The comment is on line 7 of HEAD, and the line is numbered 2 in the old version of the diff that
// has it, as a partly staged file's unstaged diff numbers HEAD's lines as the index does.
const placings: [ListedComment["placed"], string, string | undefined, string, boolean][] = [
  [{ line, diff: "unstaged" }, "2", undefined, "\tkept é", true],
  [
    { line: { ...line, kind: "removed" }, diff: "unstaged" },
    "\u22122",
    "uncommitted",
    "\tkept é",
    true,
  ],
  [{ line: { ...line, kind: "added" }, diff: "staged" }, "+2", "uncommitted", "\tkept é", true],
  ["gone", "7", undefined, goneFor, false],
  ["unread", "7", undefined, "\tkept é", true],
];

test.each(placings)(
  "a comment's line in the review is labelled with its number where it's shown, marked as removed, added or neither, or else the review's, and shown, or as gone, and one that's changed is uncommitted: %o",
  (placed, label, tag, note, isText) => {
    expect(lineLabel(listedOn(comment, placed))).toBe(label);
    expect(lineTag(listedOn(comment, placed))).toBe(tag);
    expect(linkLabel(listedOn(comment, placed))).toBe(
      `Show line ${label.replaceAll(/\D+/gu, "")} of a.txt`,
    );
    expect(lineNote(listedOn(comment, placed))).toStrictEqual({ note, isText });
  },
);

test.each(["", " \t"])(
  "a comment's line with no text in it, %j, is said to be blank, once it's read",
  (text) => {
    const blank = { ...listedOn(comment, { line, diff: "unstaged" }), text };

    expect(lineNote(blank)).toStrictEqual({ note: "Blank line", isText: false });
    expect(lineNote({ ...blank, placed: "unread" })).toStrictEqual({ note: text, isText: true });
  },
);

// A comment on lines 4 to 7 of HEAD.
const onSeveral = { ...comment, start: { side: "old", line: 4 } } as const;

const rangePlacings: [ListedComment["placed"], string][] = [
  [{ line, diff: "unstaged" }, "4\u20137"],
  [{ line: { ...line, kind: "removed" }, diff: "staged" }, "4\u20137"],
  ["gone", "4\u20137"],
];

test.each(rangePlacings)(
  "a comment on several lines is labelled in the review with their numbers as the review has them: %o",
  (placed, label) => {
    expect(lineLabel(listedOn(onSeveral, placed))).toBe(label);
  },
);

test("a comment is on a removed line where its diff has that removed, or where none has it, but it was made on one", () => {
  const onNew = { ...comment, side: "new" } as const;

  const [context, removed, added] = (["context", "removed", "added"] as const).map((kind) =>
    isOnRemoved(listedOn(comment, { line: { ...line, kind }, diff: "unstaged" })),
  );

  expect([context, removed, added]).toStrictEqual([false, true, false]);

  expect(
    (["gone", "unread"] as const).map((placed) =>
      [comment, onNew].map((target) => isOnRemoved(listedOn(target, placed))),
    ),
  ).toStrictEqual([
    [true, false],
    [true, false],
  ]);
});

test("what shows a comment in its diff is named by its line, or its lines", () => {
  const placed: ListedComment["placed"] = { line, diff: "unstaged" };

  expect(linkLabel(listedOn(comment, placed))).toBe("Show line 2 of a.txt");
  expect(linkLabel(listedOn(comment, "gone"))).toBe("Show line 7 of a.txt");
  expect(linkLabel(listedOn(onSeveral, placed))).toBe("Show lines 4\u20137 of a.txt");
  expect(linkLabel(listedOn({ ...onSeveral, start: { side: "new", line: 5 } }, placed))).toBe(
    "Show lines +5 to \u22127 of a.txt",
  );
});

test("a comment says under what it says that its lines have changed since, and where it goes where that's to be said", () => {
  const change: ListedComment["change"] = { how: "changed", isSeveral: false, was: [] };
  const unpushed = { kind: "not", why: "unpushed" } as const;
  const { nowhere } = { nowhere: undefined };
  const said = "Its line's changed since";

  expect(notesOn({ change }, nowhere, false)?.said).toBe(said);
  expect(notesOn({ change }, unpushed, false)?.said).toBe(
    `${said} \u00B7 Push its line to post it`,
  );
  expect(notesOn({ change: nowhere }, unpushed, false)?.said).toBe("Push its line to post it");
  expect(notesOn({ change: nowhere }, unpushed, true)?.said).toBe(
    "Goes to an agent with your review. To post it, push its line",
  );
  expect(notesOn({ change: nowhere }, nowhere, false)).toBeUndefined();
});

test("what's said of a comment's line stands out where it's for the viewer to do something, as on another's pull request", () => {
  const change: ListedComment["change"] = { how: "changed", isSeveral: false, was: [] };
  const unpushed = { kind: "not", why: "unpushed" } as const;
  const { nowhere } = { nowhere: undefined };

  expect(notesOn({ change }, nowhere, false)?.isQuiet).toBe(true);
  expect(notesOn({ change }, unpushed, false)?.isQuiet).toBe(false);
  expect(notesOn({ change }, unpushed, true)?.isQuiet).toBe(true);
});
