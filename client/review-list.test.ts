import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { diffRpc } from "../shared/diff";
import { groupName } from "../test/changes";
import { diffHunks, needsBranch, reviewComments } from "../test/comments";
import { readWith, unchanged } from "../test/review";
import type { CommentTarget, ReviewComment } from "./comments";
import type { NumberedLine } from "./lines";
import type { CommentedFile } from "./numbering";
import {
  lineLabel,
  lineNote,
  lineTag,
  linkLabel,
  openFileOf,
  pendingCounts,
  pendingLabel,
  pendingOn,
  reviewList,
} from "./review-list";
import type { ListedComment, ListedFile } from "./review-list";

type Diff = RpcOutput<typeof diffRpc>;

// Each file's diffs: on the side, the one generated, and on the other one that changes nothing, or
// neither, where they can't be read.
type Diffs = (path: string) => {
  side: CommentedFile["diff"];
  read: { diff: Diff; numbered: NumberedLine[][] } | undefined;
};

const fileDiffs = fc.func(
  fc.record({
    side: fc.constantFrom("unstaged", "staged"),
    read: fc.option(diffHunks, { nil: undefined }),
  }),
);

// The file's diff, as the generated diffs have it, if it can be read.
function diffIn(diffs: Diffs): (file: CommentedFile) => Pick<Diff, "hunks" | "kind"> | undefined {
  return ({ diff, path }) => {
    const { side, read } = diffs(path);

    return diff === side ? read?.diff : read && unchanged;
  };
}

// The lines of the hunks of the file's diff that changes it, if it can be read.
function numberedIn(diffs: Diffs, path: string): NumberedLine[][] | undefined {
  return diffs(path).read?.numbered;
}

// Where the comment's line is in the hunks, by the hunk's index and its own in it, if they have it.
function placeIn(
  numbered: readonly NumberedLine[][],
  comment: ReviewComment,
): [number, number] | undefined {
  for (const [hunk, lines] of numbered.entries()) {
    const at = lines.findIndex(
      (line) => (comment.side === "old" ? line.oldNumber : line.newNumber) === comment.line,
    );

    if (at !== -1) {
      return [hunk, at];
    }
  }

  return undefined;
}

// Where the comment's line is, as the diff of its file that changes it, if it can be read, has it:
// the line and the diff, or that it's gone, or unread, as one of a merge base is, since the branch
// isn't.
function expectedPlace(diffs: Diffs, comment: ReviewComment): ListedComment["placed"] {
  const numbered = needsBranch(comment) ? undefined : numberedIn(diffs, comment.path);
  const place = numbered === undefined ? undefined : placeIn(numbered, comment);
  const line = place === undefined ? undefined : numbered?.[place[0]]?.[place[1]];

  if (line === undefined) {
    return numbered === undefined ? "unread" : "gone";
  }

  return { line, diff: diffs(comment.path).side };
}

// Whether the file's comments are in the order of their lines in its diff, comments on one line in
// the order they were made, and those whose lines it hasn't after them, in the order they were made.
function inOrder(
  diffs: Diffs,
  comments: readonly ReviewComment[],
  { comments: listed }: ListedFile,
): boolean {
  const orders = listed.map(({ comment }) => {
    const numbered = needsBranch(comment) ? [] : (numberedIn(diffs, comment.path) ?? []);
    const place = placeIn(numbered, comment) ?? [Infinity, 0];

    return [...place, comments.indexOf(comment)];
  });

  return orders.every((order, at) => {
    const previous = orders[at - 1];

    return (
      previous === undefined ||
      (previous[0] ?? 0) < (order[0] ?? 0) ||
      (previous[0] === order[0] &&
        ((previous[1] ?? 0) < (order[1] ?? 0) ||
          (previous[1] === order[1] && (previous[2] ?? 0) < (order[2] ?? 0))))
    );
  });
}

// Whether the files are each by path, each once.
function filesInOrder(files: readonly ListedFile[]): boolean {
  return files.every(({ path }, at) => {
    const previous = files[at - 1]?.path;

    return previous === undefined || previous < path;
  });
}

test("the review lists each file commented on once, each by path, with the comments on it", () => {
  fc.assert(
    fc.property(reviewComments, fileDiffs, (comments, diffs) => {
      const files = reviewList(comments, diffIn(diffs));

      expect(filesInOrder(files)).toBe(true);
      expect(
        files
          .flatMap(({ comments: listed }) => listed.map(({ comment }) => comment.id))
          .toSorted((a, b) => a - b),
      ).toStrictEqual(comments.map(({ id }) => id).toSorted((a, b) => a - b));
      expect(
        files.every(({ path, comments: listed }) =>
          listed.every(({ comment }) => comment.path === path),
        ),
      ).toBe(true);
    }),
  );
});

test("each comment's listed with its line as the diff that has it has it, or as gone from its diffs, or as unread, in the order of the lines", () => {
  fc.assert(
    fc.property(reviewComments, fileDiffs, (comments, diffs) => {
      const files = reviewList(comments, diffIn(diffs));

      expect(files.flatMap((file) => file.comments.map(({ placed }) => placed))).toStrictEqual(
        files.flatMap((file) => file.comments.map(({ comment }) => expectedPlace(diffs, comment))),
      );
      expect(files.every((file) => inOrder(diffs, comments, file))).toBe(true);
    }),
  );
});

// A hunk of the lines, each added, or unchanged where it starts with a space.
function hunkOf(oldStart: number, newStart: number, written: readonly string[]) {
  return {
    oldStart,
    newStart,
    lines: written.map((text) => ({
      kind: text.startsWith(" ") ? ("context" as const) : ("added" as const),
      text: text.trim(),
      newline: true,
      runs: [],
    })),
  };
}

test("a file's comments in one of its diffs are listed in the order of its hunks, and of their lines in each", () => {
  // HEAD has four lines, and the worktree x and y before them, and z after them.
  const diffs: Record<CommentedFile["diff"], Pick<Diff, "hunks">> = {
    staged: { hunks: [] },
    unstaged: { hunks: [hunkOf(0, 1, ["x", "y"]), hunkOf(4, 7, ["z"])] },
  };

  const onZ = {
    path: "a.txt",
    side: "new",
    line: 7,
    id: 1,
    body: "",
  } as const;

  const onY = { ...onZ, line: 2, id: 2 };
  const onX = { ...onZ, line: 1, id: 3 };

  expect(
    reviewList(
      [onZ, onY, onX],
      readWith(({ diff }) => diffs[diff]),
    ),
  ).toMatchObject([{ comments: [{ comment: onX }, { comment: onY }, { comment: onZ }] }]);
});

test("a file's comments are listed in the order of their lines in its unstaged diff and then its staged one", () => {
  // HEAD hasn't the file, the index has s, and the worktree s and then u.
  const diffs: Record<CommentedFile["diff"], Pick<Diff, "hunks">> = {
    staged: { hunks: [hunkOf(0, 1, ["s"])] },
    unstaged: { hunks: [hunkOf(1, 1, [" s", "u"])] },
  };

  const onS = {
    path: "a.txt",
    side: "new",
    line: 1,
    id: 1,
    body: "",
  } as const;

  const onU = { ...onS, line: 2, id: 2 };

  const files = reviewList(
    [onS, onU],
    readWith(({ diff }) => diffs[diff]),
  );

  expect(files).toMatchObject([
    {
      path: "a.txt",
      comments: [
        { comment: onU, placed: { diff: "unstaged", line: { text: "u" } } },
        { comment: onS, placed: { diff: "staged", line: { text: "s" } } },
      ],
    },
  ]);
  expect(files.flatMap(({ comments }) => comments.map(lineLabel))).toStrictEqual(["+2", "+1"]);
});

test("a comment on several lines is shown by the first of them, and one whose line is gone by none", () => {
  const diffs: Record<CommentedFile["diff"], Pick<Diff, "hunks">> = {
    staged: { hunks: [] },
    unstaged: { hunks: [hunkOf(0, 1, ["x", "y", "z"])] },
  };

  const onLine = { path: "a.txt", side: "new", line: 3, id: 1, body: "" } as const;

  const [file] = reviewList(
    [
      { ...onLine, start: { side: "new", line: 2 } },
      { ...onLine, id: 2 },
      { ...onLine, line: 9, id: 3 },
    ],
    readWith(({ diff }) => diffs[diff]),
  );

  expect(file?.comments.map(({ comment: { id }, text }) => [id, text])).toStrictEqual([
    [1, "y"],
    [2, "z"],
    [3, ""],
  ]);
});

test("a comment's file opens from the group that lists it: a staged one's from STAGED, an unstaged one's from MODIFIED or else UNTRACKED", () => {
  const listed = {
    modified: ["m.txt"],
    untracked: ["u.txt"],
    staged: ["m.txt", "s.txt"],
    committed: [],
  };

  expect(openFileOf({ diff: "staged", path: "m.txt" }, listed)).toStrictEqual({
    group: "staged",
    path: "m.txt",
  });
  expect(openFileOf({ diff: "unstaged", path: "m.txt" }, listed)).toStrictEqual({
    group: "modified",
    path: "m.txt",
  });
  expect(openFileOf({ diff: "unstaged", path: "u.txt" }, listed)).toStrictEqual({
    group: "untracked",
    path: "u.txt",
  });
  expect(openFileOf({ diff: "staged", path: "u.txt" }, listed)).toBeUndefined();
  expect(openFileOf({ diff: "unstaged", path: "s.txt" }, listed)).toBeUndefined();
});

test("a file's row counts the comments pending on the file, whichever of its diffs has their lines", () => {
  fc.assert(
    fc.property(
      reviewComments,
      groupName,
      fc.constantFrom("a.txt", "b.txt"),
      (comments, group, path) => {
        expect(pendingOn(pendingCounts(comments), { group, path })).toBe(
          comments.filter((comment) => comment.path === path).length,
        );
      },
    ),
  );
});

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
  return { comment: made, target, placed, text: "\tkept é", order: 1, base: null };
}

// The comment is on line 7 of HEAD, and the line is numbered 2 in the old version of the diff that
// has it, as a partly staged file's unstaged diff numbers HEAD's lines as the index does.
const placings: [ListedComment["placed"], string, string | undefined, string][] = [
  [{ line, diff: "unstaged" }, "2", undefined, "\tkept é"],
  [{ line: { ...line, kind: "removed" }, diff: "unstaged" }, "\u22122", "uncommitted", "\tkept é"],
  [{ line: { ...line, kind: "added" }, diff: "staged" }, "+2", "uncommitted", "\tkept é"],
  ["gone", "7", undefined, "No longer in its diffs"],
  ["unread", "7", undefined, "\tkept é"],
];

test.each(placings)(
  "a comment's line in the review is labelled with its number where it's shown, marked as removed, added or neither, or else the review's, and shown, or as gone, and one that's changed is uncommitted: %o",
  (placed, label, tag, note) => {
    expect(lineLabel(listedOn(comment, placed))).toBe(label);
    expect(lineTag(listedOn(comment, placed))).toBe(tag);
    expect(linkLabel(listedOn(comment, placed))).toBe(
      `Show line ${label.replaceAll(/\D+/gu, "")} of a.txt`,
    );
    expect(lineNote(listedOn(comment, placed))).toBe(note);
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

test("what shows a comment in its diff is named by its line, or its lines", () => {
  const placed: ListedComment["placed"] = { line, diff: "unstaged" };

  expect(linkLabel(listedOn(comment, placed))).toBe("Show line 2 of a.txt");
  expect(linkLabel(listedOn(comment, "gone"))).toBe("Show line 7 of a.txt");
  expect(linkLabel(listedOn(onSeveral, placed))).toBe("Show lines 4\u20137 of a.txt");
  expect(linkLabel(listedOn({ ...onSeveral, start: { side: "new", line: 5 } }, placed))).toBe(
    "Show lines +5 to \u22127 of a.txt",
  );
});

test("a file's row says how many comments are pending on it", () => {
  expect(pendingLabel(1)).toBe("1 pending comment");
  expect(pendingLabel(2)).toBe("2 pending comments");
});
