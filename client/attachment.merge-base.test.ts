import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import { committedEarlier } from "../test/comments";
import { hunkOf } from "../test/hunk-lines";
import { lineAt } from "../test/line-at";
import { branchOf, mergeBase } from "../test/merge-base";
import { placedByFile, reviewOf } from "./attachment";
import type { Unsent } from "./attachment";
import type { Branch } from "./branch-review";
import type { ReviewComment } from "./comments";
import type { CommentedFile } from "./numbering";

type Hunk = ReturnType<typeof hunkOf>;

type OnBranch = typeof committedEarlier extends fc.Arbitrary<infer Generated> ? Generated : never;

// The uncommitted diffs of `a.txt`, as the branch has it in HEAD, read with every line of the
// version each goes to.
function diffsOf({ since: { versions, diffs } }: OnBranch) {
  return ({ diff }: CommentedFile) => ({
    ...diffs[diff],
    contents: (diff === "staged" ? versions.index : versions.worktree).map((text) => ({
      text,
      runs: [],
    })),
  });
}

// The branch, which has changed `a.txt` from the lines it had at the merge base to those of HEAD.
function changing({ toHead, since }: OnBranch) {
  return branchOf({ path: "a.txt", hunks: toHead, head: since.versions.head });
}

const said = { path: "a.txt", id: 1, body: "Why?" };

// What the review sends of the comments, as the branch has `a.txt` in HEAD, and as it is since.
function sentOf(file: OnBranch, comments: readonly ReviewComment[]) {
  const { attachments, unsent } = reviewOf("/", comments, diffsOf(file), changing(file));

  return { attachments, sent: attachments.flatMap((each) => each.comments), unsent };
}

// The number of the line with the text in the version, or null where it has none.
function numberOf(lines: readonly string[], text: string): number | null {
  return lines.includes(text) ? lines.indexOf(text) + 1 : null;
}

// The number in HEAD of the line of the worktree with the text, or null where HEAD hasn't it, or the
// index hasn't, as the worktree's is then another line than HEAD's, though it says the same.
function numberInHead({ since: { versions } }: OnBranch, text: string): number | null {
  return versions.index.includes(text) ? numberOf(versions.head, text) : null;
}

test("a comment on a line of the merge base is sent on the older side of a review of the branch against its base, whatever's uncommitted, with the lines around it as the base and HEAD number them", () => {
  fc.assert(
    fc.property(committedEarlier, (file) => {
      const { commit: base, since } = file;
      const { head } = since.versions;

      for (const [index, text] of base.entries()) {
        const onBase = { ...said, side: "old", ...lineAt(base, index), base: mergeBase } as const;
        const { attachments, sent, unsent } = sentOf(file, [onBase]);
        const around = sent.flatMap(({ context }) => context.lines);

        expect(unsent).toStrictEqual([]);
        expect(attachments).toMatchObject([{ mode: "base", baseRef: "origin/main" }]);
        expect(sent).toMatchObject([
          {
            filePath: "a.txt",
            side: "old",
            lineNumber: index + 1,
            body: "Why?",
            context: { targetLine: { content: text, newLineNumber: numberOf(head, text) } },
          },
        ]);
        expect(around).toContainEqual(sent[0]?.context.targetLine);
        expect(
          around.map(({ oldLineNumber, newLineNumber }) => [oldLineNumber, newLineNumber]),
        ).toStrictEqual(
          around.map(({ content }) => [numberOf(base, content), numberOf(head, content)]),
        );
      }
    }),
  );
});

// What's sent of a comment to the line of the merge base at the number, from the line of the
// worktree, by its number in HEAD, and why it isn't where HEAD hasn't it.
function sentFrom(number: number | null, to: number) {
  const comment = {
    side: "old",
    lineNumber: to,
    body: `Lines +${number} to \u2212${to}: Why?`,
  };

  return number === null
    ? { attachments: [], sent: [], unsent: ["gone"] }
    : { attachments: [{ mode: "base" }], sent: [comment], unsent: [] };
}

// What's sent of a comment from the line of the merge base at the number to the line of the worktree
// with the text, by its number in HEAD, and why it isn't where HEAD hasn't it.
function sentUpTo(from: number, text: string, number: number | null) {
  const comment = {
    side: "new",
    lineNumber: number,
    body: `Lines \u2212${from} to +${number}: Why?`,
    context: { targetLine: { content: text } },
  };

  return number === null
    ? { attachments: [], sent: [], unsent: ["gone"] }
    : { attachments: [{ mode: "base" }], sent: [comment], unsent: [] };
}

test("a comment from a line of the merge base to one of the worktree, or the other way, is sent from the one to the other, as HEAD has it, where it does, and else isn't", () => {
  fc.assert(
    fc.property(committedEarlier, fc.nat(), (file, picked) => {
      const { commit: base, since } = file;
      const { worktree } = since.versions;

      fc.pre(base.length > 0);

      const onBase = {
        side: "old",
        ...lineAt(base, picked % base.length),
        base: mergeBase,
      } as const;

      for (const [index, text] of worktree.entries()) {
        const inWorktree = { side: "new", ...lineAt(worktree, index) } as const;
        const number = numberInHead(file, text);

        expect(sentOf(file, [{ ...said, ...inWorktree, start: onBase }])).toMatchObject(
          sentUpTo(onBase.line, text, number),
        );
        expect(sentOf(file, [{ ...said, ...onBase, start: inWorktree }])).toMatchObject(
          sentFrom(number, onBase.line),
        );
      }
    }),
  );
});

test("a comment between a line of the merge base and one of HEAD's, either first, is sent on HEAD's side for its line there", () => {
  fc.assert(
    fc.property(committedEarlier, fc.nat(), fc.nat(), (file, one, other) => {
      const { commit: base, since } = file;
      const { head } = since.versions;

      fc.pre(Math.min(base.length, head.length) > 0);

      const inBase = { side: "old", ...lineAt(base, one % base.length), base: mergeBase } as const;
      const inHead = { side: "old", ...lineAt(head, other % head.length) } as const;

      const comments: ReviewComment[] = [
        { ...said, ...inBase, start: inHead },
        { ...said, id: 2, ...inHead, start: inBase },
      ];

      const lines = sentOf(file, comments).sent.map(({ side, lineNumber, body }) => [
        side,
        lineNumber,
        body,
      ]);

      expect(lines).toHaveLength(2);
      expect(lines).toContainEqual([
        "old",
        inBase.line,
        `Lines +${inHead.line} to \u2212${inBase.line}: Why?`,
      ]);
      expect(lines).toContainEqual([
        "new",
        inHead.line,
        `Lines \u2212${inBase.line} to +${inHead.line}: Why?`,
      ]);
    }),
  );
});

// A file the branch has changed, without uncommitted changes, and with every line of HEAD's version
// in the diff of the branch.
const base = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const head = ["one", "TWO", "three", "four", "five", "six", "seven", "eight", "nine"];

const hunk = hunkOf(1, 1, [" one", "-two", "+TWO", " three", " four", " five"]);
const branch = branchOf({ path: "a.txt", hunks: [hunk], head });

// The uncommitted diffs of the file, whose lines are those, the staged one adding a line before
// them where the index has it.
function uncommitted(lines: readonly string[], staged: Hunk[] = []) {
  return ({ diff, path }: CommentedFile) => ({
    kind: diff === "staged" && staged.length > 0 ? ("text" as const) : ("unchanged" as const),
    hunks: diff === "staged" ? staged : [],
    contents: lines.map((text) => ({ text, runs: [] })),
    review: { path, staged, unstaged: [] },
  });
}

// A comment on the line of the merge base.
function onLine(number: number, id = 1): ReviewComment {
  return { ...said, id, side: "old", ...lineAt(base, number - 1), base: mergeBase };
}

test("a comment on a line of the merge base the branch leaves is sent with the lines around it as both have them, under a hunk of those", () => {
  expect(reviewOf("/", [onLine(8)], uncommitted(head), branch).attachments).toMatchObject([
    {
      comments: [
        {
          side: "old",
          lineNumber: 8,
          context: {
            hunkHeader: "@@ -6,4 +6,4 @@",
            targetLine: { oldLineNumber: 8, newLineNumber: 8, type: "context", content: "eight" },
          },
        },
      ],
    },
  ]);
});

test("comments on lines of the merge base are listed among those on lines the branch added, by where the branch's diff has them, though the staged diff has the others", () => {
  const added = { ...said, id: 2, side: "new", ...lineAt(["zero", ...head], 2) } as const;
  const onZero = { ...said, id: 4, side: "new", line: 1 } as const;
  const diffs = uncommitted(["zero", ...head], [hunkOf(0, 1, ["+zero"])]);
  const files = placedByFile([onLine(8), added, onLine(2, 3), onZero], diffs, branch);

  expect(
    files.map(({ base: of, comments: placed }) => [of, placed.map(({ comment }) => comment.id)]),
  ).toStrictEqual([
    [null, [4]],
    ["origin/main", [3, 2, 1]],
  ]);
});

test("a comment on a line of the merge base is shown in a committed diff that goes from there", () => {
  const [file] = placedByFile([onLine(2)], uncommitted(head), branch);

  expect(file?.comments).toMatchObject([
    { placement: { shownIn: { diff: "committed", from: mergeBase.commit }, base: "origin/main" } },
  ]);
});

// Why a comment on the second line of the merge base isn't sent, by the diffs and the branch.
function unsentWith(diffs: Parameters<typeof reviewOf>[2], read?: Branch | null): Unsent[] {
  return reviewOf("/", [onLine(2)], diffs, read).unsent;
}

test("a comment on a line of the merge base isn't sent while the branch isn't read of its file, nor once the branch has no base, or its diff goes to another HEAD than the uncommitted changes are of", () => {
  expect(unsentWith(uncommitted(head))).toStrictEqual(["unread"]);
  expect(unsentWith(uncommitted(head), branchOf())).toStrictEqual(["unread"]);
  expect(unsentWith(uncommitted(head), null)).toStrictEqual(["gone"]);
  expect(unsentWith(uncommitted(["ONE", "TWO"]), branch)).toStrictEqual(["gone"]);
});

test("a comment on a line of the merge base is sent on what's in its place once the merge base hasn't it", () => {
  const moved = branchOf({ path: "a.txt", hunks: [hunkOf(1, 1, [" one", " TWO"])], head });
  const { attachments, unsent } = reviewOf("/", [onLine(2)], uncommitted(head), moved);

  expect(unsent).toStrictEqual([]);
  expect(attachments).toMatchObject([
    { comments: [{ side: "old", lineNumber: 2, context: { targetLine: { content: "TWO" } } }] },
  ]);
});

test("a comment on a line of the merge base of a file the branch deletes is sent, though its uncommitted diffs can't be read", () => {
  const deleted = branchOf({ path: "a.txt", hunks: [hunkOf(1, 0, ["-one", "-two"])] });
  const { attachments } = reviewOf("/", [onLine(2)], vi.fn<() => undefined>(), deleted);

  expect(attachments).toMatchObject([
    { mode: "base", comments: [{ lineNumber: 2, context: { targetLine: { type: "remove" } } }] },
  ]);
});

test("a comment on a line of where the branch left another base is listed after those on its file that the uncommitted changes have, though it was made first, and isn't sent", () => {
  const gone = { ...onLine(2), base: { ref: "refs/heads/next", commit: "bbbb2222" } };
  const onZero = { ...said, id: 2, side: "new", line: 1 } as const;
  const diffs = uncommitted(["zero", ...head], [hunkOf(0, 1, ["+zero"])]);
  const [file, ...others] = placedByFile([gone, onZero], diffs, branch);

  expect(others).toStrictEqual([]);
  expect(file?.comments).toMatchObject([
    { comment: { id: 2 }, placement: { shownIn: { diff: "staged" } } },
    { comment: { id: 1 }, placement: { unsent: "gone" } },
  ]);
});
