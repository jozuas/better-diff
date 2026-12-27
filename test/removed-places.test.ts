import * as fc from "fast-check";
import { expect, test } from "vitest";

import { placeOfLine } from "../client/file-place";
import { numberLines } from "../client/lines";
import { reviewedFile } from "../client/numbering";
import { readDiff } from "../server/diff";
import { commit, hashOf } from "./commits";
import { threadAt, threadPlaces } from "./pull-places";
import { textOf } from "./pull-world";
import { inRepository, runGit, timeout, writeFile } from "./repository";
import { diffAlgorithm } from "./staging";
import type { Diff, Side } from "./staging";

const path = "a.txt";

// Which of HEAD and the worktree have each of a file's lines, mostly both or HEAD alone, so that runs of
// lines are removed.
const presence = fc.array(fc.constantFrom("both", "both", "head", "head", "worktree"), {
  minLength: 1,
  maxLength: 30,
});

function linesIn(which: readonly string[], version: "head" | "worktree"): string {
  return textOf(
    which.flatMap((one, at) => (one === "both" || one === version ? [`line ${at}`] : [])),
  );
}

// Has the file's changes be on the side.
const changes: Record<Side, (repository: string) => void> = {
  staged: (repository) => {
    runGit(repository, ["add", path]);
  },
  unstaged: () => {},
};

// The numbers in HEAD of the lines the uncommitted diff removes, each with where focus on it there is.
function focusedOn(diff: Diff, side: Side): (readonly [number, number])[] {
  const file = reviewedFile({ diff: side, path }, diff);

  return diff.hunks
    .map(numberLines)
    .flatMap((lines) =>
      lines.flatMap(({ kind, oldNumber = 0 }, at) =>
        kind === "removed" ? [[oldNumber, placeOfLine(lines, at, file)] as const] : [],
      ),
    );
}

test(
  "a thread on a line that an uncommitted diff removes comes where focus on that line in the diff is, however many are removed around it",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        presence,
        fc.constantFrom<Side>("staged", "unstaged"),
        diffAlgorithm,
        async (which, side, algorithm) => {
          await inRepository(async (repository) => {
            runGit(repository, ["config", "diff.algorithm", algorithm]);
            writeFile(repository, path, linesIn(which, "head"));
            commit(repository);
            writeFile(repository, path, linesIn(which, "worktree"));

            changes[side](repository);

            const head = hashOf(repository, "HEAD");
            const focused = focusedOn(await readDiff({ directory: repository, path, side }), side);

            const threads = await threadPlaces(
              repository,
              { head, base: head },
              focused.map(([line]) => threadAt({ path, side: "RIGHT", line })),
            );

            expect(threads).toMatchObject(focused.map(([, order]) => ({ order })));
          });
        },
      ),
      { numRuns: 40, examples: [[["head", "head", "head"], "unstaged", "myers"]] },
    );
  },
  timeout,
);
