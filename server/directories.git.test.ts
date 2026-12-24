import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, realpathSync, renameSync } from "node:fs";
import { join, sep } from "node:path";
import { setImmediate } from "node:timers/promises";

import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import {
  commitAll,
  inDirectory,
  inRepository,
  runGit,
  timeout,
  writeFile,
} from "../test/repository";
import { refusing, toldOf, watchers, watching } from "../test/watching";

test("tells of a change to the excludes, though their directory appeared once it watched, and watches a directory they no longer ignore", async () => {
  await inRepository(async (repository) => {
    await inDirectory(async (outside) => {
      writeFile(outside, "ignore", "ignored/\n");
      runGit(repository, ["config", "core.excludesFile", join(outside, "ignore")]);
      writeFile(repository, join("ignored", "a"), "a\n");

      const top = realpathSync(repository);
      const { paths, failed, stop } = await watching(repository, "linux");

      await toldOf(paths, repository, "ready");
      writeFile(outside, join("info", "exclude"), "!ignored/\n");
      renameSync(join(outside, "info"), join(repository, ".git", "info"));
      await vi.waitFor(() => {
        expect(paths).toContain(join(top, ".git", "info", "exclude"));
      });
      await toldOf(paths, repository, join("ignored", "a"));
      stop();

      expect(failed()).toBe(0);
    });
  });
});

test("keeps watching where HEAD names a commit, as once detached", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);
    runGit(repository, ["switch", "--quiet", "--detach"]);

    const { paths, failed, stop } = await watching(repository, "linux");

    await toldOf(paths, repository, "before");
    runGit(repository, ["commit", "--quiet", "--allow-empty", "--message", "Empty"]);
    await toldOf(paths, repository, "after");
    stop();

    expect(failed()).toBe(0);
    expect(paths).not.toContain(join(realpathSync(repository), ".git", "info", "exclude"));
  });
});

// macOS can leave a change untold as it starts or stops watching a directory, so each step waits
// until the watch tells of a file it writes.
test("watches each directory of branches, whichever HEAD names, anew where one went and came back", async () => {
  await inRepository(async (repository) => {
    runGit(repository, ["symbolic-ref", "HEAD", "refs/heads/main"]);
    writeFile(repository, "a", "a\n");
    commitAll(repository);
    runGit(repository, ["update-ref", "refs/remotes/origin/b/c", "HEAD"]);

    const refs = join(realpathSync(repository), ".git", "refs");
    const a = join(refs, "heads", "a");
    const started = watchers();
    const { paths, stop } = await watching(repository, "linux", started.watchPath);

    expect(started.openAt(join(refs, "remotes", "origin", "b"))).toHaveLength(1);

    await toldOf(paths, repository, "ready");
    runGit(repository, ["branch", "a/b"]);
    await vi.waitFor(() => {
      expect(started.openAt(a)).toHaveLength(1);
    });

    const [before] = started.openAt(a);

    // It deletes `refs/heads/a`, which holds no loose ref then.
    runGit(repository, ["pack-refs", "--all"]);
    await toldOf(paths, repository, "packed");
    await vi.waitFor(() => {
      expect(started.openAt(a)).toStrictEqual([]);
    });
    runGit(repository, ["branch", "a/c"]);
    await vi.waitFor(() => {
      expect(started.openAt(a)).toHaveLength(1);
    });

    expect(started.openAt(a)).not.toContain(before);

    stop();
    await setImmediate();

    expect(started.open()).toStrictEqual([]);
  });
});

// The first fetch makes every directory of the remote's branches, some before the watch of the one
// each is in has started.
test("tells of a branch a fetch brings, in directories that appeared as it did, and as the next one moves it", async () => {
  await inDirectory(async (directory) => {
    const remote = join(directory, "remote");
    const repository = join(directory, "repository");

    runGit(directory, ["init", "--quiet", "--initial-branch=main", remote]);
    runGit(remote, ["commit", "--quiet", "--allow-empty", "--message", "First"]);
    runGit(remote, ["branch", "a/b/c"]);
    runGit(directory, ["init", "--quiet", repository]);
    runGit(repository, ["remote", "add", "origin", remote]);

    const remotes = join(realpathSync(repository), ".git", "refs", "remotes");
    const { paths, failed, stop } = await watching(repository, "linux");

    await toldOf(paths, repository, "ready");
    runGit(repository, ["fetch", "--quiet"]);
    await toldOf(paths, repository, "fetched");

    expect(paths.some((path) => path.startsWith(remotes))).toBe(true);

    paths.splice(0);
    runGit(remote, ["switch", "--quiet", "a/b/c"]);
    runGit(remote, ["commit", "--quiet", "--allow-empty", "--message", "Second"]);
    runGit(repository, ["fetch", "--quiet"]);
    await vi.waitFor(() => {
      expect(paths).toContain(join(remotes, "origin", "a", "b", "c"));
    });
    stop();

    expect(failed()).toBe(0);
  });
});

test("tells of the branches once the directory they're in is replaced", async () => {
  await inRepository(async (repository) => {
    await inDirectory(async (outside) => {
      writeFile(repository, "a", "a\n");
      commitAll(repository);
      runGit(repository, ["update-ref", "refs/remotes/origin/a", "HEAD"]);

      const refs = join(realpathSync(repository), ".git", "refs");
      const { paths, failed, stop } = await watching(repository, "linux");

      await toldOf(paths, repository, "ready");

      expect(paths).not.toContain(join(refs, "heads"));

      renameSync(refs, join(outside, "refs"));
      renameSync(join(outside, "refs"), refs);
      await toldOf(paths, repository, "replaced");
      stop();

      expect(paths).toContain(join(refs, "heads"));
      expect(paths).toContain(join(refs, "remotes"));
      expect(failed()).toBe(0);
    });
  });
});

test("tells of the base Paseo keeps, though its directory appeared once it watched, and of no file elsewhere", async () => {
  await inRepository(async (repository) => {
    const git = join(realpathSync(repository), ".git");
    const kept = join(git, "paseo", "worktree.json");
    const { paths, stop } = await watching(repository, "linux");

    await toldOf(paths, repository, "ready");
    writeFile(repository, join(".git", "paseo", "worktree.json"), "{}");
    await vi.waitFor(() => {
      expect(paths).toContain(kept);
    });
    stop();

    expect(paths).not.toContain(join(git, "info", "exclude"));
  });
});

const branch = fc
  .tuple(
    fc.constantFrom("heads", "remotes/origin"),
    fc.array(fc.constantFrom("a", "b"), { minLength: 1, maxLength: 3 }),
  )
  .map(([kind, names]) => `refs/${kind}/${names.join("/")}`);

// A branch made or moved, one deleted, or all packed, which deletes their files and the directories
// that held them.
const branchChange = fc.oneof(
  { weight: 4, arbitrary: fc.record({ moves: branch }) },
  { weight: 2, arbitrary: fc.record({ deletes: branch }) },
  { weight: 1, arbitrary: fc.constant("pack" as const) },
);

type BranchChange = typeof branchChange extends fc.Arbitrary<infer Change> ? Change : never;

function branchesOf(repository: string): string {
  return runGit(repository, ["for-each-ref", "refs/heads", "refs/remotes"]);
}

function argumentsOf(repository: string, change: BranchChange): string[] {
  if (change === "pack") {
    return ["pack-refs", "--all"];
  }

  if ("deletes" in change) {
    return ["update-ref", "-d", change.deletes];
  }

  // A commit no branch had.
  const made = runGit(repository, ["commit-tree", "HEAD^{tree}", "-m", randomUUID()]);

  return ["update-ref", change.moves, made.trim()];
}

// Has git change the branches so where it can: a branch can't be where a directory of others is.
function changeBranches(repository: string, change: BranchChange): void {
  const args = argumentsOf(repository, change);

  try {
    runGit(repository, args);
  } catch {
    // The branches are as they were.
  }
}

// Makes the changes, one after another, and says which of those that changed the branches the watch
// told nothing of. The system tells of changes in the order they were made, so it has told of each
// once it tells of a file written after.
async function untoldOf(
  paths: string[],
  repository: string,
  [change, ...later]: readonly BranchChange[],
): Promise<BranchChange[]> {
  if (change === undefined) {
    return [];
  }

  const before = branchesOf(repository);

  paths.splice(0);
  changeBranches(repository, change);

  const changed = branchesOf(repository) !== before;

  await toldOf(paths, repository, `then-${later.length}`);

  const told = paths.some((path) => path.includes(`${sep}.git${sep}`));

  return [...(changed && !told ? [change] : []), ...(await untoldOf(paths, repository, later))];
}

// The directories in the repository's git directory that hold what git status or a comparison reads,
// each once, as they are now.
function readFrom(repository: string): string[] {
  const git = join(realpathSync(repository), ".git");
  const branches = [join(git, "refs", "heads"), join(git, "refs", "remotes")];

  const deeper = branches.flatMap((directory) =>
    existsSync(directory)
      ? readdirSync(directory, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map(({ parentPath, name }) => join(parentPath, name))
      : [],
  );

  return [git, join(git, "info"), join(git, "refs"), ...branches, ...deeper]
    .filter((directory) => existsSync(directory))
    .toSorted();
}

test(
  "tells of something whenever a branch changes, wherever its file is then, and watches the directories that hold the branches then, each once, and no file",
  async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(branchChange, { minLength: 1, maxLength: 8 }), async (changes) => {
        await inRepository(async (repository) => {
          runGit(repository, ["symbolic-ref", "HEAD", "refs/heads/main"]);
          runGit(repository, ["commit", "--quiet", "--allow-empty", "--message", "Empty"]);

          const started = watchers();
          const { paths, failed, stop } = await watching(repository, "linux", started.watchPath);
          const git = join(realpathSync(repository), ".git");

          await toldOf(paths, repository, "ready");

          await expect(untoldOf(paths, repository, changes)).resolves.toStrictEqual([]);

          expect(
            started
              .open()
              .filter((path) => path.startsWith(git))
              .toSorted(),
          ).toStrictEqual(readFrom(repository));

          stop();

          expect(failed()).toBe(0);
        });
      }),
      { numRuns: 15 },
    );
  },
  timeout,
);

test("watches the git directories without what's in them, and each once", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const branches = join(realpathSync(repository), ".git", "refs", "heads");
    const started = watchers();
    const { paths, stop } = await watching(repository, "linux", started.watchPath);

    await toldOf(paths, repository, "ready");
    runGit(repository, ["commit", "--quiet", "--allow-empty", "--message", "Empty"]);
    await toldOf(paths, repository, "after");

    expect(started.openAt(branches)).toHaveLength(1);

    stop();

    expect(started.recursive()).not.toContain(true);
  });
});

// What the system tells of goes unheard, so that all it tells of is what starting to watch has it
// tell of: macOS, which stands in for Linux here, can tell of a change made just before a directory
// was watched, as the commit's to the index.
test("tells of nothing as it starts to watch, as of the index, the configs or the branch HEAD names, which nothing changed since", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const started = watchers();

    const { paths, failed, stop } = await watching(repository, "linux", (path, recursive) =>
      started.watchPath(path, recursive, () => {}),
    );

    stop();

    expect(paths).toStrictEqual([]);
    expect(failed()).toBe(0);
  });
});

test("says it fails where it can't watch a directory it comes to watch in the git directories", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    commitAll(repository);

    const a = join(realpathSync(repository), ".git", "refs", "heads", "a");
    const refused = refusing(watchers().watchPath, a, "ENOSPC");
    const { paths, failed, stop } = await watching(repository, "linux", refused.watchPath);

    await toldOf(paths, repository, "ready");
    runGit(repository, ["switch", "--quiet", "--create", "a/b"]);
    await vi.waitFor(() => {
      expect(failed()).toBeGreaterThan(0);
    });
    stop();
  });
});

// A worktree's own reftable holds its HEAD.
test.each<[string, string[], string[]]>([
  ["a branch made, in the reftable the worktrees share", ["branch", "other"], ["reftable"]],
  [
    "HEAD detached, in the worktree's own reftable",
    ["switch", "--quiet", "--detach"],
    ["worktrees", "linked", "reftable"],
  ],
])("tells of %s", async (_, args, reftable) => {
  await inDirectory(async (repository) => {
    runGit(repository, ["init", "--quiet", "--ref-format=reftable"]);
    runGit(repository, ["commit", "--quiet", "--allow-empty", "--message", "Empty"]);
    runGit(repository, ["worktree", "add", "--quiet", "linked"]);

    const linked = join(repository, "linked");
    const tables = join(realpathSync(repository), ".git", ...reftable);
    const { paths, stop } = await watching(linked, "linux");

    await toldOf(paths, linked, "ready");
    runGit(linked, args);
    await vi.waitFor(() => {
      expect(paths.some((path) => path.startsWith(`${tables}${sep}`))).toBe(true);
    });
    stop();
  });
});
