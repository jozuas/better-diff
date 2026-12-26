import * as fc from "fast-check";
import { expect, test } from "vitest";

import { versionsOf } from "../client/anchors";
import { readDiff } from "../server/diff";
import { squeezed } from "./comments";
import { commit } from "./commits";
import { canCoexist, filePath } from "./file-names";
import { uniqueLines } from "./line-texts";
import { stagedThenMoved } from "./moved";
import { inRepository, timeout, writeFile } from "./repository";

// Lines with text no other has, without a newline, which would end one, or NUL, which has git take
// the file for a binary one, of no lines.
function plainLines(name: string, lengths: Parameters<typeof uniqueLines>[1]) {
  return uniqueLines(name, lengths).map((lines) =>
    lines.map((line) => line.replaceAll(/[\0\n]/gu, "")),
  );
}

// A file's lines in HEAD, those of them the index hasn't, and those the index and the worktree each
// add before them all. They keep most of HEAD's, so that git pairs the file moved with the one it's
// moved from.
const movedLines = fc.record({
  lines: plainLines("line", { minLength: 8, maxLength: 30 }),
  gone: fc.uniqueArray(fc.nat(7), { maxLength: 2 }),
  staged: plainLines("staged", { maxLength: 3 }),
  added: plainLines("added", { maxLength: 3 }),
});

function textOf(lines: readonly string[]): Buffer {
  return Buffer.from(lines.map((line) => `${line}\n`).join(""));
}

// The lines as a comment is placed among them, with none where they're gone, by their indexes.
function known(lines: readonly string[], gone: readonly number[]): (string | undefined)[] {
  return lines.map((line, at) => (gone.includes(at) ? undefined : squeezed(line)));
}

test(
  "a comment on a line of HEAD of a file moved without git once it's staged is placed among HEAD's lines by their numbers there, those the index keeps, whatever the index adds and removes before them",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(filePath, { minLength: 2, maxLength: 2 }).filter(canCoexist),
        movedLines,
        async (paths, { lines, gone, staged, added }) => {
          await inRepository(async (repository) => {
            const [path = ""] = paths;
            const kept = lines.filter((_, at) => !gone.includes(at));
            const index = [...staged, ...kept];

            writeFile(repository, path, textOf(lines));
            commit(repository);

            const moved = stagedThenMoved(repository, paths, {
              head: textOf(lines),
              index: textOf(index),
              worktree: textOf([...added, ...index]),
            });

            const asked = { directory: repository, path: moved.worktree, entire: true };

            const versions = versionsOf(
              await readDiff({ ...asked, side: "unstaged" }),
              await readDiff({ ...asked, side: "staged" }),
            );

            expect(lines.map((_, at) => versions.head?.[at])).toStrictEqual(known(lines, gone));
          });
        },
      ),
      { numRuns: 30 },
    );
  },
  timeout,
);
