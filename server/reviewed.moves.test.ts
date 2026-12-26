import type { RpcOutput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { diffRpc } from "../shared/diff";
import { backward, forward } from "../shared/versions";
import { commit } from "../test/commits";
import { canCoexist, filePath } from "../test/file-names";
import { everyVersion, renamedThenMoved, stagedThenMoved } from "../test/moved";
import {
  commitAll,
  deleteFile,
  inRepository,
  runGit,
  timeout,
  writeFile,
} from "../test/repository";
import { diffAlgorithm } from "../test/staging";
import type { Side } from "../test/staging";
import { linesOf } from "../test/uncommitted";
import { readDiff } from "./diff";
import { readGroup } from "./groups";

type Read = Pick<RpcOutput<typeof diffRpc>, "renamedFrom" | "review">;

// The file's diff on the side, and as each group that lists the file has it.
async function diffsOf(
  directory: string,
  path: string,
  side: Side,
  hideWhitespace: boolean,
): Promise<Read[]> {
  const own = await readDiff({ directory, path, side, hideWhitespace });

  const groups = await Promise.all(
    (side === "staged" ? (["staged"] as const) : (["modified", "untracked"] as const)).map(
      async (group) => {
        const { files } = await readGroup({ directory, group, hideWhitespace });

        return files.flatMap((file) => (file.path === path && !("error" in file) ? [file] : []));
      },
    ),
  );

  return [own, ...groups.flat()];
}

// The numbers the index's line at the number has in HEAD, by the staged diff, and in the worktree, by
// the unstaged one, as the review has them.
function numberInHead(review: Read["review"], number: number): number | undefined {
  return backward(review?.staged ?? [], number);
}

function numberInWorktree(review: Read["review"], number: number): number | undefined {
  return forward(review?.unstaged ?? [], number);
}

// Each of the index's lines that an unstaged diff which moves the file numbers in HEAD, by the
// staged one, with HEAD's line at the number. One that adds it as a new file shows none of them.
function inHead(
  { renamedFrom, review }: Read,
  index: readonly string[],
  head: readonly string[],
): (string | undefined)[][] {
  return (renamedFrom === undefined ? [] : index).flatMap((line, at) => {
    const number = numberInHead(review, at + 1);

    return number === undefined ? [] : [[line, head[number - 1]]];
  });
}

test(
  "a file moved without git once it's staged, or once the index renames it, has its unstaged diff's lines numbered in HEAD as the same lines there, and its staged diff's none in the worktree, which hasn't the file at that path, in its own diff and in its group's",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(filePath, { minLength: 3, maxLength: 3 }).filter(canCoexist),
        everyVersion,
        fc.constantFrom(stagedThenMoved, renamedThenMoved),
        diffAlgorithm,
        fc.boolean(),
        async (paths, versions, move, algorithm, hideWhitespace) => {
          await inRepository(async (repository) => {
            const [path = ""] = paths;

            runGit(repository, ["config", "diff.algorithm", algorithm]);
            writeFile(repository, path, versions.head);
            commit(repository);

            const moved = move(repository, paths, versions);
            const index = linesOf(versions.index, hideWhitespace);
            const head = linesOf(versions.head, hideWhitespace);
            const unstaged = await diffsOf(repository, moved.worktree, "unstaged", hideWhitespace);
            const staged = await diffsOf(repository, moved.index, "staged", hideWhitespace);
            const kept = unstaged.flatMap((diff) => inHead(diff, index, head));

            const inWorktree = staged.flatMap(({ review }) =>
              index.map((_, at) => numberInWorktree(review, at + 1)),
            );

            expect([...unstaged, ...staged].map(({ review }) => review)).not.toContain(undefined);
            expect(kept.map(([line]) => line)).toStrictEqual(kept.map(([, there]) => there));
            expect(inWorktree.filter((number) => number !== undefined)).toStrictEqual([]);
          });
        },
      ),
      { numRuns: 40 },
    );
  },
  timeout,
);

const ten = "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n";

test("a line removed from a file moved without git once it's staged is numbered in HEAD by its staged changes, in its own diff and in its group's", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", ten);
    commitAll(repository);
    writeFile(repository, "a.txt", `new\nnew\n${ten}`);
    runGit(repository, ["add", "a.txt"]);
    deleteFile(repository, "a.txt");
    writeFile(repository, "b.txt", "new\nnew\n1\n2\n3\n4\n5\n6\n7\n8\n9\n");

    const diffs = await diffsOf(repository, "b.txt", "unstaged", false);

    // The index has it as its twelfth line, and HEAD as its tenth.
    expect(diffs.map(({ review }) => numberInHead(review, 12))).toStrictEqual([10, 10]);
  });
});

test("a file with another the index copies from it, which stays where it is, has its staged diff's lines numbered in the worktree", async () => {
  await inRepository(async (repository) => {
    runGit(repository, ["config", "status.renames", "copies"]);
    writeFile(repository, "a.txt", ten);
    commitAll(repository);
    writeFile(repository, "a.txt", `new\n${ten}`);
    writeFile(repository, "b.txt", ten);
    runGit(repository, ["add", "--all"]);
    writeFile(repository, "a.txt", `newer\nnew\n${ten}`);

    const diffs = await diffsOf(repository, "a.txt", "staged", false);

    expect(diffs.map(({ review }) => numberInWorktree(review, 2))).toStrictEqual([3, 3]);
  });
});
