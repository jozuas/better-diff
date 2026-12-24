import * as fc from "fast-check";
import { expect, test } from "vitest";

import { reviewOf, reviewedDiffs } from "../client/attachment";
import type { Reviewed } from "../client/attachment";
import type { ReviewComment } from "../client/comments";
import type { ReviewAttachment, SentComment } from "../client/located";
import { fileKey } from "../client/numbering";
import type { Side } from "../client/side-by-side";
import { readDiff } from "../server/diff";
import { branchFiles, commitOnBranch, readBranchOf } from "./branch";
import { inRepository, runGit, timeout } from "./repository";
import { diffAlgorithm } from "./staging";
import type { File } from "./staging";

const range = "origin/main...HEAD";

// The lines of the version of a file, without their newlines.
function linesOf(version: Buffer | undefined): string[] {
  const text = version?.toString() ?? "";

  return (text.endsWith("\n") || text === "" ? text.slice(0, -1) : text)
    .split("\n")
    .filter(() => text !== "");
}

// What git diff prints with the arguments, a line each.
function diffLines(repository: string, args: readonly string[]): string[] {
  return runGit(repository, ["diff", "--find-renames", ...args]).split("\n");
}

const counted = /^@@ -(?<old>\d+)(?:,(?<removed>\d+))? \+(?<new>\d+)(?:,(?<added>\d+))? @@/u;

// The numbers of the lines git says are removed from the old version, and added in the new one, as
// a diff without lines around its changes has them.
function changedBy(printed: readonly string[]): Record<Side, Set<number>> {
  const changed = { old: new Set<number>(), new: new Set<number>() };

  function change(side: Side, from: string | undefined, count = "1"): void {
    for (let at = 0; at < Number(count); at += 1) {
      changed[side].add(Number(from) + at);
    }
  }

  for (const line of printed) {
    const groups = counted.exec(line)?.groups;

    if (groups !== undefined) {
      change("old", groups["old"], groups["removed"]);
      change("new", groups["new"], groups["added"]);
    }
  }

  return changed;
}

// The path the branch renames the file at the path from, if it does, as git pairs them, and then the
// path.
function pathsOnBranch(repository: string, path: string): string[] {
  const fields = runGit(repository, ["diff", "--find-renames", "--name-status", "-z", range]);
  const renamed = /R\d+\0(?<from>[^\0]+)\0(?<to>[^\0]+)\0/gu;
  const pair = [...fields.matchAll(renamed)].find(({ groups }) => groups?.["to"] === path);

  return [...(pair === undefined ? [] : [pair.groups?.["from"] ?? ""]), path];
}

// The lines numbered from one up to the count that the diff doesn't change.
function unchangedOf(count: number, changed: ReadonlySet<number>): number[] {
  return Array.from({ length: count }, (_, at) => at + 1).filter((number) => !changed.has(number));
}

// A file as git has it on the branch: which of the lines HEAD has the branch added, the numbers in
// HEAD and in the worktree of each line both have, by its number on either side, and the header of
// each hunk of the branch's diff.
interface OnBranch {
  added: ReadonlySet<number>;
  kept: Record<Side, ReadonlyMap<number, readonly [head: number, worktree: number]>>;
  headers: string[];
}

function onBranch(repository: string, { path, versions }: File, hideWhitespace: boolean): OnBranch {
  const options = hideWhitespace ? ["--ignore-all-space"] : [];
  const committed = [range, "--", ...pathsOnBranch(repository, path)];

  const uncommitted = changedBy(diffLines(repository, [...options, "-U0", "HEAD", "--", path]));

  const worktree = unchangedOf(linesOf(versions.worktree).length, uncommitted.new);

  const kept = unchangedOf(linesOf(versions.index).length, uncommitted.old).map(
    (number, at) => [number, worktree[at] ?? 0] as const,
  );

  return {
    added: changedBy(diffLines(repository, [...options, "-U0", ...committed])).new,
    kept: {
      old: new Map(kept.map((numbers) => [numbers[0], numbers])),
      new: new Map(kept.map((numbers) => [numbers[1], numbers])),
    },
    headers: diffLines(repository, [...options, "-U3", ...committed]).flatMap(
      (line) => /^@@ .*? @@/u.exec(line) ?? [],
    ),
  };
}

// A comment on each line of the versions the files have in HEAD and in the worktree, on its own, and
// from the line before it, and from the one three before it, where there is one.
function commentsOn(files: readonly File[]): ReviewComment[] {
  const comments: ReviewComment[] = [];

  for (const { path, versions } of files) {
    for (const [side, version] of [
      ["old", versions.index],
      ["new", versions.worktree],
    ] as const) {
      for (const at of linesOf(version).keys()) {
        const line = at + 1;
        const alone = { path, side, line, body: "Why?" };

        for (const before of [0, 1, 3].filter((each) => each <= at)) {
          const start = { side, line: line - before };
          const id = comments.length + 1;

          comments.push(before === 0 ? { ...alone, id } : { ...alone, id, start });
        }
      }
    }
  }

  return comments;
}

// What a comment on the lines from the first to the last is sent saying.
function said(first: number, last: number): string {
  return first === last ? "Why?" : `Lines ${String(first)}–${String(last)}: Why?`;
}

// What git says the review sends of the comment: on the line of HEAD that its line is, of the branch,
// where the branch added it, and HEAD and the worktree both have every line the comment's on, one
// after another, and else on its own line, of the uncommitted changes.
function expectedOf(
  { path, side, line, start = { side, line } }: ReviewComment,
  file: OnBranch | undefined,
): unknown[] {
  const before = line - start.line;
  const lines = Array.from({ length: before + 1 }, (_, at) => file?.kept[side].get(line - at));
  const [last, inWorktree] = lines[0] ?? [0, 0];

  const kept = lines.every(
    (numbers, at) => numbers?.[0] === last - at && numbers[1] === inWorktree - at,
  );

  return kept && file?.added.has(last) === true
    ? ["base", "origin/main", path, "new", last, said(last - before, last)]
    : ["uncommitted", null, path, side, line, said(start.line, line)];
}

function sentOn({ mode, baseRef, comments }: ReviewAttachment): unknown[][] {
  return comments.map(({ filePath, side, lineNumber, body }) => [
    mode,
    baseRef,
    filePath,
    side,
    lineNumber,
    body,
  ]);
}

// The reviews sent of the comments, by the uncommitted diffs of their files, as they're read now, with
// the branch, as it's read now, and without it.
async function reviewed(
  directory: string,
  comments: readonly ReviewComment[],
  hideWhitespace: boolean,
): Promise<{ review: Reviewed; without: Reviewed }> {
  const paths = comments.map(({ path }) => path);
  const branch = await readBranchOf(directory, paths, hideWhitespace);

  const read = await Promise.all(
    reviewedDiffs(comments).map(async (file) => {
      const { path, diff: side } = file;
      const whole = { directory, path, side, expand: true, entire: true };
      const diff = await readDiff({ ...whole, hideWhitespace });

      return [fileKey(file), diff] as const;
    }),
  );

  const diffs = new Map(read);

  function reviewWith(against: typeof branch): Reviewed {
    return reviewOf(directory, comments, (file) => diffs.get(fileKey(file)), against);
  }

  return { review: reviewWith(branch), without: reviewWith(null) };
}

// Those of the lines the comments are sent with, of the branch, that aren't HEAD's as they're
// numbered there.
function misnumbered(sent: readonly SentComment[], files: readonly File[]): unknown[] {
  const heads = new Map(files.map(({ path, versions }) => [path, linesOf(versions.index)]));

  return sent.flatMap(({ filePath, context }) =>
    context.lines.filter(
      ({ newLineNumber, content }) =>
        newLineNumber !== null && heads.get(filePath)?.[newLineNumber - 1] !== content,
    ),
  );
}

function idsOf({ sent }: Reviewed): number[] {
  return sent.map(({ id }) => id).toSorted((id, other) => id - other);
}

test(
  "a comment is sent as of the branch against its base, on its lines in HEAD, where the branch added its line, and the uncommitted changes leave all of its lines, and else as of the uncommitted changes, by what git diff says of each line",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        branchFiles,
        diffAlgorithm,
        fc.constantFrom(["add", "--all"], ["status"]),
        fc.boolean(),
        async (files, algorithm, stage, hideWhitespace) => {
          await inRepository(async (repository) => {
            commitOnBranch(repository, files, algorithm);
            runGit(repository, stage);

            const { review, without } = await reviewed(
              repository,
              commentsOn(files),
              hideWhitespace,
            );

            const inGit = new Map(
              files.map((file) => [file.path, onBranch(repository, file, hideWhitespace)]),
            );

            const ofBranch = review.attachments.filter(({ mode }) => mode === "base");
            const sentOfBranch = ofBranch.flatMap((attachment) => attachment.comments);

            expect(review.attachments.flatMap(sentOn)).toStrictEqual(
              review.sent.map((comment) => expectedOf(comment, inGit.get(comment.path))),
            );
            expect(misnumbered(sentOfBranch, files)).toStrictEqual([]);
            expect(
              sentOfBranch.filter(
                ({ filePath, context }) =>
                  inGit.get(filePath)?.headers.includes(context.hunkHeader) !== true,
              ),
            ).toStrictEqual([]);
            expect(idsOf(review)).toStrictEqual(idsOf(without));
            expect(review.unsent).toStrictEqual(without.unsent);
          });
        },
      ),
      { numRuns: 40 },
    );
  },
  timeout,
);
