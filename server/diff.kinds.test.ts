import { expect, test } from "vitest";

import { diffRpc } from "../shared/diff";
import {
  commitAll,
  deleteFile,
  inRepository,
  runGit,
  writeFile,
  writeSymlink,
} from "../test/repository";
import { setUp } from "../test/staging";
import type { Side } from "../test/staging";
import { readDiff } from "./diff";

function bytes(text: string | undefined): Buffer | undefined {
  return text === undefined ? undefined : Buffer.from(text);
}

test.each([
  ["unchanged", "a file that didn't change", "a\n", "a\n"],
  ["text", "a file whose lines changed", "a\n", "b\n"],
  ["text", "a new empty file", undefined, ""],
  ["binary", "a binary file", "a\0", "b\0"],
  [
    "text",
    "a file whose lines look like a symlink's",
    "a\n",
    "new file mode 120000\nindex 1..2 120000\n",
  ],
] as const)("reads as %s the diff of %s", async (kind, _, head, index) => {
  await inRepository(async (repository) => {
    setUp(
      repository,
      [{ path: "a", versions: { head: bytes(head), index: bytes(index), worktree: bytes(index) } }],
      "myers",
    );

    const diff = await readDiff({ directory: repository, path: "a", side: "staged" });

    expect(diff.kind).toBe(kind);
    expect(diffRpc.output.parse(diff)).toStrictEqual(diff);
  });
});

test.each([
  ["new", "a new file", undefined, "a\n"],
  ["new", "a new empty file", undefined, ""],
  ["new", "a new binary file", undefined, "a\0"],
  ["deleted", "a deleted file", "a\n", undefined],
  ["deleted", "a deleted empty file", "", undefined],
  ["deleted", "a deleted binary file", "a\0", undefined],
  [undefined, "a file whose lines changed", "a\n", "b\n"],
  [undefined, "a file left without lines", "a\n", ""],
  [undefined, "a changed binary file", "a\0", "b\0"],
  [
    undefined,
    "a file whose lines look like a new or a deleted one's",
    "deleted file mode 100644\n",
    "new file mode 100644\n",
  ],
] as const)("reads as %s, whole, the diff of %s", async (whole, _, head, index) => {
  await inRepository(async (repository) => {
    setUp(
      repository,
      [{ path: "a", versions: { head: bytes(head), index: bytes(index), worktree: bytes(index) } }],
      "myers",
    );

    const diff = await readDiff({ directory: repository, path: "a", side: "staged" });

    expect(diff.whole).toBe(whole);
    expect(diffRpc.output.parse(diff)).toStrictEqual(diff);
  });
});

test.each([
  ["mode", "on its own", "a\n"],
  ["text", "with changed lines", "b\n"],
])("reads as %s the diff of a mode change %s", async (kind, _, index) => {
  await inRepository(async (repository) => {
    setUp(
      repository,
      [
        {
          path: "a",
          versions: { head: bytes("a\n"), index: bytes(index), worktree: bytes(index) },
        },
      ],
      "myers",
    );
    runGit(repository, ["update-index", "--chmod=+x", "--", "a"]);

    const diff = await readDiff({ directory: repository, path: "a", side: "staged" });

    expect(diff.kind).toBe(kind);
    expect(diffRpc.output.parse(diff)).toStrictEqual(diff);
  });
});

function commit(repository: string, content: string): void {
  writeFile(repository, "a", content);
  commitAll(repository);
}

// git compares the unstaged side of a file with conflicts with each side of the merge, and only
// names the file on the staged side.
test.each<Side>(["unstaged", "staged"])(
  "reads as unmerged the %s diff of a file with merge conflicts",
  async (side) => {
    await inRepository(async (repository) => {
      commit(repository, "a\n");
      runGit(repository, ["checkout", "--quiet", "-b", "other"]);
      commit(repository, "b\n");
      runGit(repository, ["checkout", "--quiet", "-"]);
      commit(repository, "c\n");

      expect(() => runGit(repository, ["merge", "--quiet", "other"])).toThrow("Command failed");

      const diff = await readDiff({ directory: repository, path: "a", side });

      expect(diff.kind).toBe("unmerged");
      expect(diffRpc.output.parse(diff)).toStrictEqual(diff);
    });
  },
);

type Whole = Awaited<ReturnType<typeof readDiff>>["whole"];

// Each leaves a symlink in at least one of the versions the unstaged diff goes between, which adds it,
// deletes it, or does neither.
const symlinks: [string, Whole, (repository: string) => void][] = [
  [
    "an untracked one",
    "new",
    (repository) => {
      writeSymlink(repository, "a", "b");
    },
  ],
  [
    "an untracked one to a directory",
    "new",
    (repository) => {
      writeFile(repository, "b/x", "x\n");
      commitAll(repository);
      writeSymlink(repository, "a", "b");
    },
  ],
  [
    "one whose target changed",
    undefined,
    (repository) => {
      writeSymlink(repository, "a", "b");
      commitAll(repository);
      deleteFile(repository, "a");
      writeSymlink(repository, "a", "c");
    },
  ],
  [
    "a deleted one",
    "deleted",
    (repository) => {
      writeSymlink(repository, "a", "b");
      commitAll(repository);
      deleteFile(repository, "a");
    },
  ],
  [
    "a file that became one",
    undefined,
    (repository) => {
      commit(repository, "a\n");
      deleteFile(repository, "a");
      writeSymlink(repository, "a", "b");
    },
  ],
  [
    "one that became a file",
    undefined,
    (repository) => {
      writeSymlink(repository, "a", "b");
      commitAll(repository);
      deleteFile(repository, "a");
      writeFile(repository, "a", "a\n");
    },
  ],
];

test.each(symlinks)(
  "reads as a symlink's, without lines, the diff of %s, which makes it %s",
  async (_, whole, setUpFile) => {
    await inRepository(async (repository) => {
      setUpFile(repository);

      const diff = await readDiff({ directory: repository, path: "a", side: "unstaged" });

      expect(diff).toMatchObject({ kind: "symlink", whole, hunks: [] });
      expect(diffRpc.output.parse(diff)).toStrictEqual(diff);
    });
  },
);

test("reads an untracked file's unstaged diff as all of its lines added, beside another one", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\nb");
    writeFile(repository, "b", "c\n");

    const diff = await readDiff({ directory: repository, path: "a", side: "unstaged" });

    expect(diff).toMatchObject({
      kind: "text",
      hunks: [
        {
          oldStart: 0,
          newStart: 1,
          lines: [
            { kind: "added", text: "a", newline: true },
            { kind: "added", text: "b", newline: false },
          ],
        },
      ],
    });
  });
});

test("reads as unchanged an untracked file's staged diff", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");

    const diff = await readDiff({ directory: repository, path: "a", side: "staged" });

    expect(diff.kind).toBe("unchanged");
  });
});
