import * as fc from "fast-check";
import { expect, test } from "vitest";

import { changedRpc, commitsRpc } from "../shared/comparison";
import { branchAt, commit, hashOf } from "../test/commits";
import { listFiles } from "../test/committed";
import { canCoexist, filePath } from "../test/file-names";
import {
  deleteFile,
  inRepository,
  runGit,
  timeout,
  worktreeFile,
  writeFile,
} from "../test/repository";
import { countChanged, listCommits } from "./commits";

async function changed(input: Parameters<typeof countChanged>[0]): ReturnType<typeof countChanged> {
  const counted = await countChanged(changedRpc.input.parse(input));

  return changedRpc.output.parse(counted);
}

async function list(
  input: Omit<Parameters<typeof listCommits>[0], "pushed">,
): ReturnType<typeof listCommits> {
  const listed = await listCommits(commitsRpc.input.parse({ ...input, pushed: null }));

  return commitsRpc.output.parse(listed);
}

// The commit's first parent, or none for a commit without one.
function firstParentOf(repository: string, hash: string): string | null {
  const [, parent] = runGit(repository, ["rev-list", "--parents", "--max-count=1", hash])
    .trim()
    .split(" ");

  return parent ?? null;
}

// How many files each of the commits changes, by its hash, as Files lists them once it's selected,
// from its first parent, but for those that change none.
async function listedChanges(
  repository: string,
  hashes: readonly string[],
): Promise<{ hash: string; files: number }[]> {
  const counted = await Promise.all(
    hashes.map(async (hash) => {
      const files = await listFiles(repository, firstParentOf(repository, hash), hash);

      return { hash, files: files.length };
    }),
  );

  return counted.filter(({ files }) => files > 0);
}

// A file's content, with what diffs break on.
const text = fc.string({
  unit: fc.constantFrom("a", "B", "\n", "\r", "\t", "é", "😀"),
  maxLength: 8,
});

// What a commit does to the files, each named by where it is among the history's paths: writes
// one, deletes one, or moves one to another's path, as git finds a rename.
const step = fc.oneof(
  fc.record({ kind: fc.constant("write"), file: fc.nat(), content: text }),
  fc.record({ kind: fc.constant("delete"), file: fc.nat() }),
  fc.record({ kind: fc.constant("move"), file: fc.nat(), to: fc.nat() }),
);

type Step = typeof step extends fc.Arbitrary<infer Stepped> ? Stepped : never;

// Paths that can all be files at once, and the commits made of them, each by its steps: one
// without any changes nothing.
const history = fc.record({
  paths: fc.uniqueArray(filePath, { minLength: 1, maxLength: 4 }).filter(canCoexist),
  commits: fc.array(fc.array(step, { maxLength: 3 }), { minLength: 1, maxLength: 4 }),
});

function take(repository: string, paths: readonly string[], taken: Step): void {
  const path = paths[taken.file % paths.length] ?? "";

  if (taken.kind === "write") {
    writeFile(repository, path, taken.content);
  } else if (taken.kind === "delete") {
    deleteFile(repository, path);
  } else {
    const to = paths[taken.to % paths.length] ?? "";
    const content = worktreeFile(repository, path);

    if (content !== undefined && to !== path) {
      deleteFile(repository, path);
      writeFile(repository, to, content);
    }
  }
}

// The commit whose own the range leaves out, by where it is among the commits, if one's given.
function leftOutOf(hashes: readonly string[], index: number | undefined): string | null {
  return index === undefined ? null : (hashes[index % hashes.length] ?? null);
}

test(
  "counts the files each commit of a page changes, by its hash, as Files lists them once it's selected, and leaves out those that change none",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        history,
        fc.option(fc.nat(), { nil: undefined }),
        fc.nat({ max: 4 }),
        fc.integer({ min: 1, max: 5 }),
        async ({ paths, commits }, leftOut, skip, limit) => {
          await inRepository(async (repository) => {
            const hashes = commits.map((steps) => {
              for (const taken of steps) {
                take(repository, paths, taken);
              }

              return commit(repository);
            });

            const to = hashOf(repository, "HEAD");
            const not = leftOutOf(hashes, leftOut);
            const page = { directory: repository, to, not, skip, limit };
            const listed = await list(page);

            await expect(changed(page)).resolves.toStrictEqual({
              changed: await listedChanges(
                repository,
                listed.commits.map(({ hash }) => hash),
              ),
            });
          });
        },
      ),
      {
        numRuns: 30,
        // A file renamed ahead of another changed with it, after one whose path starts as git's
        // line of a file's status does.
        examples: [
          [
            {
              paths: ["a", "b", ":c", "d"],
              commits: [
                [
                  { kind: "write", file: 0, content: "a\na\na\n" },
                  { kind: "write", file: 2, content: "c" },
                  { kind: "write", file: 3, content: "d" },
                ],
                [
                  { kind: "move", file: 0, to: 1 },
                  { kind: "write", file: 2, content: "C" },
                  { kind: "write", file: 3, content: "D" },
                ],
              ],
            },
            undefined,
            0,
            5,
          ],
        ],
      },
    );
  },
  timeout,
);

test("counts a merge commit's files from its first parent, a commit without a parent's as all new, and a renamed file once", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", "a\na\na\na\n");
    writeFile(repository, "b.txt", "b\n");
    writeFile(repository, "c.txt", "c\n");

    const root = commit(repository, "Start");

    branchAt(repository, "side");
    writeFile(repository, "side.txt", "side\n");
    writeFile(repository, "other.txt", "other\n");

    const side = commit(repository, "Add two files on the side");

    runGit(repository, ["checkout", "--quiet", "-"]);
    deleteFile(repository, "a.txt");
    writeFile(repository, "renamed.txt", "a\na\na\na\n");

    const renamed = commit(repository, "Rename a file");

    runGit(repository, ["merge", "--quiet", "--no-ff", "--message", "Merge", "side"]);

    const merge = hashOf(repository, "HEAD");

    await expect(
      changed({ directory: repository, to: merge, not: null, limit: 10 }),
    ).resolves.toStrictEqual({
      changed: [
        { hash: merge, files: 2 },
        { hash: renamed, files: 1 },
        { hash: side, files: 2 },
        { hash: root, files: 3 },
      ],
    });
    expect(runGit(repository, ["diff", "--name-status", "--find-renames", root, renamed])).toBe(
      "R100\ta.txt\trenamed.txt\n",
    );
  });
});

test("leaves out a commit that changes nothing, as a page with no commits has none", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.txt", "a\n");

    const first = commit(repository, "Start");
    const empty = commit(repository, "Change nothing");

    await expect(
      changed({ directory: repository, to: empty, not: null, limit: 10 }),
    ).resolves.toStrictEqual({ changed: [{ hash: first, files: 1 }] });
    await expect(
      changed({ directory: repository, to: empty, not: first, limit: 10 }),
    ).resolves.toStrictEqual({ changed: [] });
    await expect(
      changed({ directory: repository, to: empty, not: null, skip: 2, limit: 10 }),
    ).resolves.toStrictEqual({ changed: [] });
  });
});
