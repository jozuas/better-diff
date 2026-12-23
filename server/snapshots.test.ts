import { mkdirSync, readFileSync, readdirSync, utimesSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

import { plainFile, readFileDiff } from "../test/committed";
import {
  commitAll,
  inDirectory,
  inRepository,
  makeUnreadable,
  runGit,
  writeFile,
} from "../test/repository";
import { changedSince, keep, treeNow } from "../test/snapshots";

test("reads the diff of an untracked file changed since, and changed again", async () => {
  await inRepository(async (repository) => {
    const directory = repository;

    writeFile(repository, "a", "a\n");
    commitAll(repository);
    writeFile(repository, "new", "one\ntwo\n");

    const kept = await keep(repository);

    writeFile(repository, "new", "one\nthree\n");
    await treeNow(repository, kept);
    writeFile(repository, "new", "one\nfour\n");

    const now = await treeNow(repository, kept);

    const diff = await readFileDiff({
      directory,
      from: kept,
      to: String(now),
      file: plainFile("new"),
    });

    expect(
      diff.hunks.flatMap(({ lines }) => lines.map(({ kind, text }) => [kind, text])),
    ).toStrictEqual([
      ["context", "one"],
      ["removed", "two"],
      ["added", "four"],
    ]);
  });
});

// Everything in the repository's git directory but what Better Diff keeps there, by path.
function gitDirectory(repository: string): Record<string, string> {
  const top = join(repository, ".git");

  return Object.fromEntries(
    readdirSync(top, { recursive: true, withFileTypes: true }).flatMap((entry) => {
      const path = join(entry.parentPath, entry.name);

      return entry.isFile() && !path.startsWith(join(top, "better-diff"))
        ? [[path, readFileSync(path).toString("latin1")]]
        : [];
    }),
  );
}

test("leaves the repository's index, objects and refs as they are", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    writeFile(repository, "b", "b\n");
    commitAll(repository);
    writeFile(repository, "a", "changed\n");
    runGit(repository, ["add", "a"]);
    writeFile(repository, "b", "changed too\n");
    writeFile(repository, "new", "new\n");

    const before = gitDirectory(repository);
    const kept = await keep(repository);

    await changedSince(repository, kept);

    expect(gitDirectory(repository)).toStrictEqual(before);
  });
});

test("still reads what changed once git has collected the repository's garbage", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);
    writeFile(repository, "a", "reviewed\n");

    const kept = await keep(repository);

    writeFile(repository, "a", "since\n");
    runGit(repository, ["gc", "--quiet", "--prune=now"]);

    await expect(changedSince(repository, kept)).resolves.toStrictEqual(["a"]);
  });
});

// git reads a file whose size and modification time are as the index has them only if the index was
// written no later than the second the file was modified in. This one is so near its end that its
// time rounds to the next.
test("keeps a file changed as the index was written, and as long as it was, as it is", async () => {
  await inRepository(async (repository) => {
    const written = 946_684_800.9997;

    runGit(repository, ["config", "core.trustctime", "false"]);
    writeFile(repository, "a", "a\n");
    utimesSync(join(repository, "a"), written, written);
    commitAll(repository);
    writeFile(repository, "a", "b\n");
    utimesSync(join(repository, "a"), written, written);
    utimesSync(join(repository, ".git", "index"), written, written);

    const kept = await keep(repository);

    writeFile(repository, "a", "a\n");

    await expect(changedSince(repository, kept)).resolves.toStrictEqual(["a"]);
  });
});

test("leaves out files git ignores, but for those it tracks", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "tracked.log", "one\n");
    commitAll(repository);
    writeFile(repository, ".gitignore", "*.log\n");
    writeFile(repository, "ignored.log", "one\n");

    const kept = await keep(repository);

    writeFile(repository, "tracked.log", "two\n");
    writeFile(repository, "ignored.log", "two\n");

    await expect(changedSince(repository, kept)).resolves.toStrictEqual(["tracked.log"]);
  });
});

test("keeps every file of the worktree, from a directory in it", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    writeFile(repository, "in/b", "b\n");
    commitAll(repository);

    const directory = join(repository, "in");
    const kept = await keep(directory);

    writeFile(repository, "a", "changed\n");
    writeFile(repository, "new", "new\n");

    await expect(changedSince(directory, kept)).resolves.toStrictEqual(["a", "new"]);
  });
});

// How the user's config, or a file, would have `git add` refuse all of the worktree.
test.each<[string, (repository: string) => void]>([
  [
    "the user's config refuses line endings git would convert",
    (repository) => {
      runGit(repository, ["config", "core.autocrlf", "input"]);
      runGit(repository, ["config", "core.safecrlf", "true"]);
      writeFile(repository, "crlf", "one\r\n");
    },
  ],
  [
    "one of its files can't be read",
    (repository) => {
      writeFile(repository, "unreadable", "");
      makeUnreadable(repository, "unreadable");
    },
  ],
  [
    "a repository without commits is in it",
    (repository) => {
      mkdirSync(join(repository, "nested"));
      runGit(join(repository, "nested"), ["init", "--quiet"]);
    },
  ],
])("keeps the worktree though %s", async (_, refused) => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);
    refused(repository);

    const kept = await keep(repository);

    writeFile(repository, "a", "changed\n");
    writeFile(repository, "new", "new\n");

    await expect(changedSince(repository, kept)).resolves.toStrictEqual(["a", "new"]);
  });
});

test("keeps files outside a sparse checkout as the index has them, and those put there anyway", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "in/a", "a\n");
    writeFile(repository, "out/b", "b\n");
    commitAll(repository);
    runGit(repository, ["sparse-checkout", "set", "in"]);

    const kept = await keep(repository);

    writeFile(repository, "out/new", "new\n");

    await expect(changedSince(repository, kept)).resolves.toStrictEqual(["out/new"]);
  });
});

test("keeps the worktree in a partial clone, without the files left out of it", async () => {
  await inRepository(async (remote) => {
    writeFile(remote, "in/a", "a\n");
    writeFile(remote, "out/b", "b\n");
    commitAll(remote);
    runGit(remote, ["config", "uploadpack.allowFilter", "true"]);

    await inDirectory(async (directory) => {
      runGit(directory, [
        "clone",
        "--quiet",
        "--filter=blob:none",
        "--sparse",
        `file://${remote}`,
        "clone",
      ]);

      const clone = join(directory, "clone");

      writeFile(clone, "new", "one\n");

      const kept = await keep(clone);

      writeFile(clone, "new", "two\n");

      await expect(changedSince(clone, kept)).resolves.toStrictEqual(["new"]);
    });
  });
});

test("keeps files with merge conflicts as the worktree has them", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);
    runGit(repository, ["switch", "--quiet", "--create", "other"]);
    writeFile(repository, "a", "theirs\n");
    commitAll(repository);
    runGit(repository, ["switch", "--quiet", "-"]);
    writeFile(repository, "a", "ours\n");
    commitAll(repository);
    expect(() => runGit(repository, ["merge", "--quiet", "other"])).toThrow("merge");

    const kept = await keep(repository);

    await expect(changedSince(repository, kept)).resolves.toStrictEqual([]);

    writeFile(repository, "a", "resolved\n");

    await expect(changedSince(repository, kept)).resolves.toStrictEqual(["a"]);
  });
});

// The directories Better Diff keeps the worktree's trees in, under the git directory.
function stores(gitPath: string, kind: "reviewed" | "now"): string[] {
  return readdirSync(join(gitPath, "better-diff", kind));
}

test("keeps the trees of each worktree in its own git directory, which goes with it", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    await inDirectory(async (directory) => {
      const worktree = join(directory, "linked");

      runGit(repository, ["worktree", "add", "--quiet", worktree]);
      writeFile(worktree, "a", "reviewed\n");

      const kept = await keep(worktree);

      writeFile(worktree, "a", "since\n");

      await expect(changedSince(worktree, kept)).resolves.toStrictEqual(["a"]);
      await expect(changedSince(repository, kept)).resolves.toBeNull();

      const linked = join(repository, ".git", "worktrees", "linked");

      expect(stores(linked, "reviewed")).toHaveLength(1);

      runGit(repository, ["worktree", "remove", "--force", worktree]);

      expect(() => stores(linked, "reviewed")).toThrow("ENOENT");
    });
  });
});

test("reads the changes in a repository whose path has what separates object directories, and quotes", async () => {
  await inDirectory(async (directory) => {
    const repository = join(directory, 'a:b;c"d\\e');

    mkdirSync(repository);
    runGit(repository, ["init", "--quiet"]);
    writeFile(repository, "a", "a\n");
    commitAll(repository);
    writeFile(repository, "b", "b\n");
    runGit(repository, ["add", "b"]);

    const kept = await keep(repository);

    writeFile(repository, "a", "changed\n");

    // What the repository has already isn't written again.
    expect(
      readdirSync(join(repository, ".git", "better-diff"), {
        recursive: true,
        withFileTypes: true,
      }).filter((entry) => entry.isFile()),
    ).toHaveLength(1);
    await expect(changedSince(repository, kept)).resolves.toStrictEqual(["a"]);
  });
});

test("has no tree of the worktree now where the one given was never kept", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    await expect(treeNow(repository, "0123456789")).resolves.toBeNull();

    await keep(repository);

    await expect(treeNow(repository, "0123456789")).resolves.toBeNull();
  });
});
