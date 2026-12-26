import { expect, test } from "vitest";

import type { CommentPlace } from "../shared/posting";
import { commit } from "../test/commits";
import { commentPlaces } from "../test/pull-places";
import { lines, pulled } from "../test/pulled";
import { deleteFile, inRepository } from "../test/repository";

const path = "a.txt";
const ref = "refs/remotes/origin/main";

const inWorktree = { path, side: "new" } as const;
const inHead = { path, side: "old" } as const;

function on(side: "LEFT" | "RIGHT", line: number, at = path, isWhole = true): CommentPlace {
  return { kind: "postable", place: { path: at, side, line }, isWhole };
}

test("a comment on several lines goes on the last alone where GitHub has the first in another file, as where the branch moves one that the pull request copies", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(
      repository,
      { [path]: lines(20) },
      { [path]: lines(20, { 1: "one" }), "b.txt": lines(20) },
    );

    const reviewBase = { ref, commit: pull.base };

    deleteFile(repository, path);
    commit(repository, "Delete the file copied");

    await expect(
      commentPlaces(repository, { ...pull, reviewBase }, [
        {
          ...inWorktree,
          path: "b.txt",
          line: 9,
          start: { side: "old", line: 2, base: reviewBase },
        },
        { ...inHead, path: "b.txt", line: 2, base: reviewBase },
      ]),
    ).resolves.toStrictEqual([on("RIGHT", 9, "b.txt", false), on("LEFT", 2)]);
  });
});

test("a comment on the merge base goes at the path of its own file, of all the pull request changes, and nowhere where the merge base hasn't the file", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(
      repository,
      { [path]: lines(3), "b.txt": lines(3) },
      { [path]: lines(4), "b.txt": lines(4), "new.txt": lines(3) },
    );

    const reviewBase = { ref, commit: pull.base };
    const onBase = { ...inHead, line: 1, base: reviewBase };

    await expect(
      commentPlaces(repository, { ...pull, reviewBase }, [
        { ...onBase, path: "b.txt" },
        { ...onBase, path: "new.txt" },
      ]),
    ).resolves.toStrictEqual([on("LEFT", 1, "b.txt"), { kind: "not", why: "gone" }]);
  });
});

test("a comment on a line whose whitespace alone the pull request changes goes there, though the review hides such changes", async () => {
  await inRepository(async (repository) => {
    const changed = { [path]: lines(30, { 10: "  10", 30: "changed" }) };
    const pull = pulled(repository, { [path]: lines(30) }, changed);

    await expect(
      commentPlaces(repository, { ...pull, hideWhitespace: true }, [
        { ...inHead, line: 10 },
        { ...inHead, line: 3 },
      ]),
    ).resolves.toStrictEqual([on("RIGHT", 10), { kind: "not", why: "outside" }]);
  });
});
