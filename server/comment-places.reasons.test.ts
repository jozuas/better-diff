import { expect, test } from "vitest";

import type { CommentPlace, Unpostable } from "../shared/posting";
import { commit, hashOf } from "../test/commits";
import { lineAt } from "../test/line-at";
import { commentPlaces } from "../test/pull-places";
import { lines, meanwhile, pulled, put } from "../test/pulled";
import { deleteFile, inRepository, makeUnreadable, runGit, writeFile } from "../test/repository";

const path = "a.txt";
const ref = "refs/remotes/origin/main";

const inWorktree = { path, side: "new" } as const;
const inHead = { path, side: "old" } as const;

// What git takes for a binary file.
const binary = Buffer.from("1\0\n");

function not(why: Unpostable): CommentPlace {
  return { kind: "not", why };
}

function right(line: number, at = path): CommentPlace {
  return { kind: "postable", place: { path: at, side: "RIGHT", line }, isWhole: true };
}

function left(line: number, at = path): CommentPlace {
  return { kind: "postable", place: { path: at, side: "LEFT", line }, isWhole: true };
}

test("where a comment goes isn't known while either of the pull request's commits isn't here, or the one they have in common, as in a shallow clone", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(repository, { [path]: "1\n" }, { [path]: "2\n" });
    const away = "1".repeat(40);
    const comment = { ...inHead, line: 1 };

    runGit(repository, ["checkout", "--quiet", "--orphan", "another"]);

    const alone = commit(repository, "Alone");

    runGit(repository, ["checkout", "--quiet", "--detach", head]);

    await expect(commentPlaces(repository, { base, head }, [comment])).resolves.toStrictEqual([
      right(1),
    ]);
    await expect(commentPlaces(repository, { base: away, head }, [comment])).resolves.toBeNull();
    await expect(commentPlaces(repository, { base, head: away }, [comment])).resolves.toBeNull();
    await expect(commentPlaces(repository, { base: alone, head }, [comment])).resolves.toBeNull();
  });
});

test("a comment whose line has changed goes on the line in its place, or on HEAD's, where only uncommitted changes change it", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(9) }, { [path]: lines(10, { 3: "now" }) });
    const [then, others] = [lineAt(["1", "2", "then", "4", "5"], 2), lineAt(["9", "10"], 1)];

    writeFile(repository, path, lines(10, { 3: "now", 10: "changed" }));

    await expect(
      commentPlaces(repository, pull, [
        { ...inWorktree, ...then },
        { ...inWorktree, ...others },
      ]),
    ).resolves.toStrictEqual([right(3), right(10)]);
  });
});

test("a comment goes nowhere where its file has no lines, as once it's binary, or has merge conflicts, or the merge base it's on isn't the review's", async () => {
  await inRepository(async (repository) => {
    const files = {
      "b.bin": lines(3),
      "staged.bin": lines(3),
      "conflicted.txt": lines(3),
    };

    const { base } = pulled(repository, files, { "conflicted.txt": lines(3, { 2: "theirs" }) });
    const theirs = hashOf(repository, "HEAD");

    runGit(repository, ["checkout", "--quiet", "--detach", base]);
    writeFile(repository, "conflicted.txt", lines(3, { 2: "ours" }));

    const head = commit(repository, "Ours");

    expect(() => runGit(repository, ["merge", "--quiet", theirs])).toThrow("merge");
    put(repository, { "staged.bin": binary });
    runGit(repository, ["add", "staged.bin"]);
    writeFile(repository, "b.bin", binary);

    const elsewhere = { ...inHead, line: 1, base: { ref: "refs/heads/next", commit: base } };

    const comments = [
      { ...inWorktree, line: 1, path: "b.bin" },
      { ...inHead, line: 1, path: "staged.bin" },
      { ...inWorktree, line: 1, path: "conflicted.txt" },
      { ...inHead, line: 1, path: "conflicted.txt" },
      elsewhere,
    ];

    const reviewBase = { ref, commit: theirs };

    await expect(
      commentPlaces(repository, { base, head, reviewBase }, comments),
    ).resolves.toStrictEqual(comments.map(() => not("gone")));

    await expect(commentPlaces(repository, { base, head }, [elsewhere])).resolves.toStrictEqual([
      not("gone"),
    ]);
  });
});

test("where a comment goes can't be read where its file was binary until it was staged, so that no diff has its lines", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: binary }, { "b.txt": lines(4) });
    const comments = [{ ...inWorktree, line: 1 }];

    writeFile(repository, path, lines(5));
    runGit(repository, ["add", path]);

    await expect(commentPlaces(repository, pull, comments)).resolves.toStrictEqual([not("unread")]);

    writeFile(repository, path, lines(6));

    await expect(commentPlaces(repository, pull, comments)).resolves.toStrictEqual([
      not("uncommitted"),
    ]);
  });
});

test("where a comment goes can't be read while HEAD has no commit, or its file's changes can't be read", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(3) }, { [path]: lines(4) });

    const comments = [
      { ...inWorktree, line: 1 },
      { ...inHead, line: 1 },
    ];

    writeFile(repository, path, lines(5));
    makeUnreadable(repository, path);

    await expect(commentPlaces(repository, pull, comments)).resolves.toStrictEqual([
      not("unread"),
      not("unread"),
    ]);

    deleteFile(repository, path);
    runGit(repository, ["checkout", "--quiet", "--orphan", "another"]);

    await expect(commentPlaces(repository, pull, comments)).resolves.toStrictEqual([
      not("unread"),
      not("unread"),
    ]);
  });
});

test("where a comment goes can't be read where the pull request has its file as a binary one, on either side", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: binary }, { [path]: Buffer.from("2\0\n") });
    const reviewBase = { ref, commit: "" };

    writeFile(repository, path, lines(3));
    reviewBase.commit = commit(repository, "Review base");
    writeFile(repository, path, lines(4));
    commit(repository, "Head");

    await expect(
      commentPlaces(repository, { ...pull, reviewBase }, [
        { ...inWorktree, line: 1 },
        { ...inHead, line: 1 },
        { ...inHead, line: 1, base: reviewBase },
      ]),
    ).resolves.toStrictEqual([not("unread"), not("unread"), not("unread")]);
  });
});

test("a comment on a file the pull request doesn't change, or GitHub shows no lines of, as one that was binary, is outside what it shows", async () => {
  await inRepository(async (repository) => {
    const files = { [path]: lines(3), "b.bin": binary, "c.txt": lines(3) };
    const pull = pulled(repository, files, { "b.bin": lines(3), "c.txt": lines(4) });
    const reviewBase = { ref, commit: pull.base };

    await expect(
      commentPlaces(repository, { ...pull, reviewBase }, [
        { ...inWorktree, line: 1 },
        { ...inHead, line: 1, base: reviewBase },
        { ...inWorktree, line: 1, path: "b.bin" },
        { ...inWorktree, line: 1, path: "c.txt" },
      ]),
    ).resolves.toStrictEqual([not("outside"), not("outside"), not("outside"), right(1, "c.txt")]);
  });
});

test("a comment on a line of a file that isn't committed, new or not, goes nowhere for that, and on one of HEAD's of a file since deleted, or moved, still goes there", async () => {
  await inRepository(async (repository) => {
    const files = { [path]: lines(9), "deleted.txt": lines(9), "moved.txt": lines(30) };

    const pull = pulled(repository, files, {
      [path]: lines(10),
      "deleted.txt": lines(10),
      "moved.txt": lines(31),
    });

    put(repository, {
      [path]: lines(10, { 1: "0\n1", 10: "changed" }),
      "deleted.txt": undefined,
      "moved.txt": undefined,
      "to.txt": lines(31, { 1: "0\n1" }),
      "staged.txt": "1\n",
    });
    runGit(repository, ["add", path, "staged.txt"]);
    writeFile(repository, "untracked.txt", "1\n");

    await expect(
      commentPlaces(repository, pull, [
        { ...inWorktree, line: 1 },
        { ...inWorktree, line: 10 },
        { ...inWorktree, line: 11 },
        { ...inHead, line: 10 },
        { ...inWorktree, line: 1, path: "untracked.txt" },
        { ...inWorktree, line: 1, path: "staged.txt" },
        { ...inHead, line: 9, path: "deleted.txt" },
        { ...inWorktree, line: 31, path: "to.txt" },
        { ...inHead, line: 30, path: "to.txt" },
      ]),
    ).resolves.toStrictEqual([
      not("uncommitted"),
      right(9),
      not("uncommitted"),
      right(10),
      not("uncommitted"),
      not("uncommitted"),
      right(9, "deleted.txt"),
      right(30, "moved.txt"),
      right(30, "moved.txt"),
    ]);
  });
});

test("a comment on a file staged and then moved without git goes on the line HEAD has it at, though its staged changes move it", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(9) }, { [path]: lines(10) });

    writeFile(repository, path, `0\n${lines(10)}`);
    runGit(repository, ["add", path]);
    put(repository, { [path]: undefined, "b.txt": `0\n${lines(10, { 1: "changed" })}` });

    await expect(
      commentPlaces(repository, pull, [
        { ...inWorktree, line: 11, path: "b.txt" },
        { ...inHead, line: 10, path: "b.txt" },
        { ...inWorktree, line: 2, path: "b.txt" },
      ]),
    ).resolves.toStrictEqual([right(10), right(10), not("uncommitted")]);
  });
});

test("a comment on a file the pull request renames, since the review's commits or in them, goes at the path GitHub has the file at, on either side", async () => {
  await inRepository(async (repository) => {
    put(repository, { [path]: lines(20) });

    const base = commit(repository, "Base");

    put(repository, { [path]: undefined, "b.txt": lines(20, { 2: "two" }) });

    const local = commit(repository, "Rename");

    put(repository, { "b.txt": undefined, "c.txt": lines(20, { 1: "one", 2: "two" }) });

    const head = commit(repository, "Rename again");
    const reviewBase = { ref, commit: base };

    runGit(repository, ["checkout", "--quiet", "--detach", local]);

    await expect(
      commentPlaces(repository, { base, head, reviewBase }, [
        { ...inWorktree, line: 1, path: "b.txt" },
        { ...inWorktree, line: 3, path: "b.txt" },
        { ...inHead, line: 1, path: "b.txt", base: reviewBase },
      ]),
    ).resolves.toStrictEqual([not("changed"), right(3, "c.txt"), left(1, "c.txt")]);
  });
});

test("a comment goes nowhere as not pushed where HEAD has nothing in common with the pull request, unless that has its line", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(3) }, { [path]: lines(4) });

    runGit(repository, ["checkout", "--quiet", "--orphan", "another"]);
    writeFile(repository, path, `${lines(4)}mine\n`);
    commit(repository, "Alone");

    await expect(
      commentPlaces(repository, pull, [
        { ...inHead, line: 4 },
        { ...inHead, line: 5 },
      ]),
    ).resolves.toStrictEqual([right(4), not("unpushed")]);
  });
});

// A repository whose HEAD, the pull request's commit, has a line more before the others in a commit
// after it, which the worktree has too, with one more after them.
function withLater(repository: string) {
  const pull = pulled(repository, { [path]: lines(9) }, { [path]: lines(10) });

  writeFile(repository, path, `0\n${lines(10)}`);

  const later = commit(repository, "Later");

  runGit(repository, ["checkout", "--quiet", "--detach", pull.head]);
  writeFile(repository, path, `0\n${lines(10)}changed\n`);

  return { pull, later };
}

test("where comments go is read again where HEAD moves as they're read", async () => {
  await inRepository(async (repository) => {
    const { pull, later } = withLater(repository);

    meanwhile(repository, "diff", `git update-ref HEAD ${later}`);

    await expect(
      commentPlaces(repository, pull, [
        { ...inHead, line: 11 },
        { ...inWorktree, line: 11 },
      ]),
    ).resolves.toStrictEqual([right(10), right(10)]);
    expect(hashOf(repository, "HEAD")).toBe(later);
  });
});

test("where comments go is read again where the index changes as they're read", async () => {
  await inRepository(async (repository) => {
    const { pull, later } = withLater(repository);
    const staged = runGit(repository, ["rev-parse", `${later}:${path}`]).trim();

    meanwhile(repository, "status", `git update-index --cacheinfo 100644,${staged},${path}`);

    await expect(
      commentPlaces(repository, pull, [
        { ...inHead, line: 10 },
        { ...inWorktree, line: 11 },
      ]),
    ).resolves.toStrictEqual([right(10), right(10)]);
    expect(runGit(repository, ["rev-parse", `:${path}`]).trim()).toBe(staged);
  });
});

test("where comments go can't be read while HEAD goes on moving", async () => {
  await inRepository(async (repository) => {
    const { pull } = withLater(repository);
    const next = 'git update-ref HEAD "$(git commit-tree -p HEAD -m Next HEAD^{tree})"';

    meanwhile(repository, "diff", next, "always");

    await expect(commentPlaces(repository, pull, [{ ...inHead, line: 10 }])).resolves.toStrictEqual(
      [not("unread")],
    );
    expect(hashOf(repository, "HEAD")).not.toBe(pull.head);
  });
});
