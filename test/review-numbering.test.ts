import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import { numberLines, unchangedLines } from "../client/lines";
import type { NumberedLine } from "../client/lines";
import { numberIn, numbered, reviewedFile } from "../client/numbering";
import type { CommentableDiff, Version } from "../client/numbering";
import { readDiff } from "../server/diff";
import type { diffRpc } from "../shared/diff";
import { hashOf } from "./commits";
import { plainFile, readFileDiff } from "./committed";
import { filePath } from "./file-names";
import { allText, formedVersions, setUpForms, textLines, writeTree } from "./forms";
import type { FormedVersions } from "./forms";
import { inRepository, timeout } from "./repository";
import { keep, treeNow } from "./snapshots";
import { diffAlgorithm } from "./staging";

type Diff = RpcOutput<typeof diffRpc>;

// Each line the diff shows, read with every line of its version: its hunks' and the unchanged ones
// around them.
function shownLines(diff: Pick<Diff, "hunks" | "contents">): NumberedLine[] {
  const { before, after } = unchangedLines(diff);

  return [before, ...after, ...diff.hunks.map(numberLines)].flat();
}

// The file's diff since a review sent of the worktree while it had the file as the index has it.
async function diffSinceReview(
  repository: string,
  path: string,
  formed: FormedVersions,
  hideWhitespace: boolean,
): Promise<[CommentableDiff, Diff]> {
  writeTree(repository, path, formed, "index");

  const kept = await keep(repository);

  writeTree(repository, path, formed, "worktree");

  const diff = await readFileDiff({
    directory: repository,
    from: kept,
    to: (await treeNow(repository, kept)) ?? "",
    file: plainFile(path),
    expand: true,
    entire: true,
    hideWhitespace,
  });

  return [{ diff: "sinceReview", path }, diff];
}

// The diffs of the file whose lines can be commented on, as the review reads them: its staged and
// unstaged ones, that since a review, and where HEAD has the file, its committed one, from no commit
// to HEAD.
async function commentedDiffs(
  repository: string,
  path: string,
  formed: FormedVersions,
  hideWhitespace: boolean,
): Promise<[CommentableDiff, Diff][]> {
  const asked = { directory: repository, path, expand: true, entire: true, hideWhitespace };

  const uncommitted = await Promise.all(
    (["staged", "unstaged"] as const).map(async (side): Promise<[CommentableDiff, Diff]> => {
      const diff = await readDiff({ ...asked, side });

      return [{ diff: side, path }, diff];
    }),
  );

  const toWorktree = [
    ...uncommitted,
    await diffSinceReview(repository, path, formed, hideWhitespace),
  ];

  if (formed.versions.head === undefined) {
    return toWorktree;
  }

  const committed = await readFileDiff({
    directory: repository,
    from: null,
    to: hashOf(repository, "HEAD"),
    file: plainFile(path),
    expand: true,
    entire: true,
    hideWhitespace,
    commentable: true,
  });

  return [...toWorktree, [{ diff: "committed", path }, committed]];
}

// The text without the whitespace git's --ignore-all-space ignores, of what a generated line has,
// where whitespace changes are hidden.
function comparedText(text: string, hideWhitespace: boolean): string {
  return hideWhitespace ? text.replaceAll(/[\t\r ]/gu, "") : text;
}

// What a line the diff shows is numbered as in one of the review's versions, where that version
// hasn't the line, with the text: none of a binary file's or a symlink's, which have no lines.
interface Wrong {
  diff: CommentableDiff["diff"];
  version: Version;
  number: number;
  text: string;
  there: string | undefined;
}

function wrongIn(
  [file, diff]: [CommentableDiff, Diff],
  formed: FormedVersions,
  hideWhitespace: boolean,
): Wrong[] {
  const numbering = reviewedFile(file, diff)?.numbering;

  return shownLines(diff).flatMap(({ text, ...line }) =>
    (["head", "worktree"] as const).flatMap((version) => {
      const number =
        numbering === undefined ? undefined : numbered({ text, ...line }, version, numbering);

      const there = textLines(formed, version)?.[(number ?? 0) - 1];

      return number === undefined ||
        (there !== undefined &&
          comparedText(there, hideWhitespace) === comparedText(text, hideWhitespace))
        ? []
        : [{ diff: file.diff, version, number, text, there }];
    }),
  );
}

test(
  "a line a file's staged, unstaged or committed diff, or the one since a review, numbers in HEAD or the worktree is that version's line at that number, and none is numbered in a version without lines, as a binary file or a symlink",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        filePath,
        formedVersions,
        diffAlgorithm,
        fc.boolean(),
        async (path, formed, algorithm, hideWhitespace) => {
          await inRepository(async (repository) => {
            setUpForms(repository, path, formed, algorithm);

            const diffs = await commentedDiffs(repository, path, formed, hideWhitespace);

            expect(diffs.flatMap((read) => wrongIn(read, formed, hideWhitespace))).toStrictEqual(
              [],
            );
          });
        },
      ),
      { numRuns: 60 },
    );
  },
  timeout,
);

// The version of the review's that each kind of diff shows in a column, as HEAD's lines show in a
// staged diff's old one and a committed diff's new one, and the worktree's in the new one of an
// unstaged diff and of one since a review, with the column.
const ownVersions = {
  staged: { version: "head", column: "old" },
  unstaged: { version: "worktree", column: "new" },
  committed: { version: "head", column: "new" },
  sinceReview: { version: "worktree", column: "new" },
} as const;

// The numbers of the lines the diff shows of the version of the review's that it shows in a column,
// as the diff numbers them, and as the review numbers them there.
interface OwnNumbers {
  shown: (number | undefined)[];
  reviewed: (number | undefined)[];
}

function ownNumbers([file, diff]: [CommentableDiff, Diff]): OwnNumbers {
  const { version, column } = ownVersions[file.diff];
  const numbering = reviewedFile(file, diff)?.numbering;
  const lines = shownLines(diff).filter((line) => numberIn(line, column) !== undefined);

  return {
    shown: lines.map((line) => numberIn(line, column)),
    reviewed: lines.map((line) =>
      numbering === undefined ? undefined : numbered(line, version, numbering),
    ),
  };
}

test(
  "where every version of a file is text, each line a diff shows of HEAD or the worktree, as a committed diff shows HEAD's, is numbered there as the diff numbers it",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        filePath,
        formedVersions.filter(allText),
        diffAlgorithm,
        fc.boolean(),
        async (path, formed, algorithm, hideWhitespace) => {
          await inRepository(async (repository) => {
            setUpForms(repository, path, formed, algorithm);

            const diffs = await commentedDiffs(repository, path, formed, hideWhitespace);
            const numbers = diffs.map(ownNumbers);

            expect(numbers.map(({ reviewed }) => reviewed)).toStrictEqual(
              numbers.map(({ shown }) => shown),
            );
          });
        },
      ),
      { numRuns: 30 },
    );
  },
  timeout,
);
