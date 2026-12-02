import { expect, test } from "vitest";

import type { CommittedFile } from "../shared/comparison";
import { commit } from "../test/commits";
import { plainFile, readFileDiff, readFileDiffs } from "../test/committed";
import {
  commitAll,
  deleteFile,
  inRepository,
  makeExecutable,
  runGit,
  writeFile,
} from "../test/repository";
import type { Side } from "../test/staging";
import { readDiff } from "./diff";
import { readGroup } from "./groups";

// A diff whose changes show none of the file's lines, the side it's on, how its file came to it
// from a commit of `a.ts`, and the path it's at then.
interface Lineless {
  kind: "renamed" | "mode" | "whitespace";
  side: Side;
  change: (repository: string) => void;
  path: string;
}

// The lines `a.ts` is committed with, the second of which ends in two spaces.
const committed = "const a = 1;\nb  \n";

const cases: [string, Lineless, string[]][] = [
  [
    "a file renamed in the index on its own, the staged diff, has the index's lines, though the worktree changes it since",
    {
      kind: "renamed",
      side: "staged",
      change: (repository) => {
        runGit(repository, ["mv", "a.ts", "b.ts"]);
        writeFile(repository, "b.ts", `${committed}c\n`);
      },
      path: "b.ts",
    },
    ["const a = 1;", "b  "],
  ],
  [
    "a file moved without git, which git status pairs with the one it was, the unstaged diff, has the worktree's lines",
    {
      kind: "renamed",
      side: "unstaged",
      change: (repository) => {
        deleteFile(repository, "a.ts");
        writeFile(repository, "b.ts", committed);
      },
      path: "b.ts",
    },
    ["const a = 1;", "b  "],
  ],
  [
    "a file whose mode alone changes in the worktree, the unstaged diff, has the worktree's lines",
    {
      kind: "mode",
      side: "unstaged",
      change: (repository) => {
        makeExecutable(repository, "a.ts");
      },
      path: "a.ts",
    },
    ["const a = 1;", "b  "],
  ],
  [
    "a file whose mode alone changes in the index, the staged diff, has the index's lines, though the worktree changes it since",
    {
      kind: "mode",
      side: "staged",
      change: (repository) => {
        makeExecutable(repository, "a.ts");
        runGit(repository, ["add", "a.ts"]);
        writeFile(repository, "a.ts", `${committed}c\n`);
      },
      path: "a.ts",
    },
    ["const a = 1;", "b  "],
  ],
  [
    "a file whose whitespace alone changes in the worktree, with whitespace changes hidden, the unstaged diff, has the worktree's lines",
    {
      kind: "whitespace",
      side: "unstaged",
      change: (repository) => {
        writeFile(repository, "a.ts", "const a = 1;\nb\n");
      },
      path: "a.ts",
    },
    ["const a = 1;", "b"],
  ],
  [
    "a file whose whitespace alone changes in the index, with whitespace changes hidden, the staged diff, has the index's lines, though the worktree changes it since",
    {
      kind: "whitespace",
      side: "staged",
      change: (repository) => {
        writeFile(repository, "a.ts", "const a = 1;\nb\n");
        runGit(repository, ["add", "a.ts"]);
        writeFile(repository, "a.ts", "const a = 1;\nb\nc\n");
      },
      path: "a.ts",
    },
    ["const a = 1;", "b"],
  ],
];

test.each(cases)("%s, once they're asked for", async (_, { kind, side, change, path }, lines) => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.ts", committed);
    commitAll(repository);
    change(repository);

    const read = { directory: repository, path, side, hideWhitespace: true };
    const entire = await readDiff({ ...read, entire: true });

    expect(entire).toMatchObject({ kind, hunks: [], newLines: lines.length });
    expect(entire.contents.map(({ text }) => text)).toStrictEqual(lines);
    expect(entire.contents[0]?.runs).toContainEqual([5, "keyword"]);
    await expect(readDiff(read)).resolves.toMatchObject({ kind, contents: [], newLines: 0 });
  });
});

// The group that lists a file's changes on each side.
const groups = { unstaged: "modified", staged: "staged" } as const;

test.each(cases)(
  "%s, but not as a group's view reads it, which doesn't ask for them",
  async (_, { kind, side, change, path }) => {
    await inRepository(async (repository) => {
      writeFile(repository, "a.ts", committed);
      commitAll(repository);
      change(repository);

      const { files } = await readGroup({
        directory: repository,
        group: groups[side],
        hideWhitespace: true,
      });

      expect(files.find((file) => file.path === path)).toMatchObject({
        kind,
        hunks: [],
        contents: [],
        newLines: 0,
      });
    });
  },
);

const commitCases: [string, Lineless["kind"], (repository: string) => void, CommittedFile][] = [
  [
    "a commit that renames a file on its own",
    "renamed",
    (repository) => {
      runGit(repository, ["mv", "a.ts", "b.ts"]);
    },
    { path: "b.ts", renamedFrom: "a.ts", submodule: false },
  ],
  [
    "a commit that changes a file's mode on its own",
    "mode",
    (repository) => {
      makeExecutable(repository, "a.ts");
    },
    plainFile("a.ts"),
  ],
];

test.each(commitCases)(
  "the diff of %s has the commit's lines, though the index and the worktree change the file since, once they're asked for, which a view of several diffs doesn't do",
  async (_, kind, change, file) => {
    await inRepository(async (repository) => {
      writeFile(repository, "a.ts", committed);

      const from = commit(repository, "Start");

      change(repository);

      const to = commit(repository, "Change");

      writeFile(repository, file.path, "const changed = 1;\n");
      runGit(repository, ["add", file.path]);
      writeFile(repository, file.path, "const again = 1;\n");

      const between = { directory: repository, from, to };
      const own = await readFileDiff({ ...between, file, entire: true });

      expect(own).toMatchObject({ kind, hunks: [], newLines: 2 });
      expect(own.contents.map(({ text }) => text)).toStrictEqual(["const a = 1;", "b  "]);
      expect(own.contents[0]?.runs).toContainEqual([5, "keyword"]);
      await expect(readFileDiff({ ...between, file })).resolves.toMatchObject({
        kind,
        contents: [],
        newLines: 0,
      });
      await expect(readFileDiffs({ ...between, files: [file] })).resolves.toMatchObject({
        files: [{ kind, contents: [], newLines: 0 }],
      });
    });
  },
);

test("the diff of a commit that changes only a file's whitespace, with whitespace changes hidden, has the commit's lines, once they're asked for", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a.ts", committed);

    const from = commit(repository, "Start");

    writeFile(repository, "a.ts", "const a = 1;\nb\n");

    const to = commit(repository, "Change");

    writeFile(repository, "a.ts", "const a = 1;\nb \nc\n");

    const between = { directory: repository, from, to, hideWhitespace: true };
    const own = await readFileDiff({ ...between, file: plainFile("a.ts"), entire: true });

    expect(own).toMatchObject({ kind: "whitespace", hunks: [], newLines: 2 });
    expect(own.contents.map(({ text }) => text)).toStrictEqual(["const a = 1;", "b"]);
    await expect(readFileDiff({ ...between, file: plainFile("a.ts") })).resolves.toMatchObject({
      kind: "whitespace",
      contents: [],
      newLines: 0,
    });
    await expect(readFileDiffs({ ...between, files: [plainFile("a.ts")] })).resolves.toMatchObject({
      files: [{ kind: "whitespace", contents: [], newLines: 0 }],
    });
  });
});
