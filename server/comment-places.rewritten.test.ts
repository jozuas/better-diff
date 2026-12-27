import { expect, test } from "vitest";

import type { CommentPlace, Unpostable } from "../shared/posting";
import type { CommentTarget } from "../shared/review";
import { branchAt, commit, hashOf, startOn } from "../test/commits";
import { addOrigin, pushedByAnother } from "../test/origin";
import { commentPlaces, threadPlaces } from "../test/pull-places";
import { lines } from "../test/pulled";
import { inRepository, runGit, writeFile } from "../test/repository";
import { onRight, path } from "../test/thread-examples";

// Comments on the lines of HEAD's.
function onHead(...at: readonly number[]): CommentTarget[] {
  return at.map((line) => ({ path, side: "old", line }));
}

// What changed the line of a thread on the fifth of the pull request's, where that's known.
async function changedBy(repository: string, base: string, head: string) {
  const [place] = await threadPlaces(repository, { base, head }, [onRight(5)]);

  return place?.kind === "lines" ? place.change?.by : place;
}

function not(why: Unpostable): CommentPlace {
  return { kind: "not", why };
}

function right(line: number): CommentPlace {
  return { kind: "postable", place: { path, side: "RIGHT", line }, isWhole: true };
}

// Commits the file as its lines' numbers, with some of them changed.
function change(repository: string, changed: Parameters<typeof lines>[1]): string {
  writeFile(repository, path, lines(9, changed));

  return commit(repository);
}

// Has `work`, off `main`, be pushed with some of the file's lines changed, and gives what it's compared by.
function pushChanged(repository: string, changed: Parameters<typeof lines>[1]) {
  startOn(repository, "main");

  const base = change(repository, {});

  addOrigin(repository);
  branchAt(repository, "work");

  const head = change(repository, changed);

  runGit(repository, ["push", "--quiet", "--set-upstream", "origin", "work"]);

  return { base, head };
}

test("a comment on a line GitHub had until the branch was rewritten there says so, whichever commit changed it, and one on a line only here that it isn't pushed", async () => {
  await inRepository(async (repository) => {
    const { base } = pushChanged(repository, { 5: "before" });

    branchAt(repository, "theirs", "main");

    const head = change(repository, { 3: "after" });

    pushedByAnother(repository, "work", head);
    runGit(repository, ["checkout", "--quiet", "work"]);
    change(repository, { 5: "before", 7: "own" });

    await expect(
      commentPlaces(repository, { base, head }, onHead(1, 3, 5, 7)),
    ).resolves.toStrictEqual([right(1), not("rewritten"), not("rewritten"), not("unpushed")]);
  });
});

test("a comment on a line the pull request doesn't have since it was rewritten here is on one that isn't pushed, though its base has it", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pushChanged(repository, { 3: "before" });

    runGit(repository, ["reset", "--quiet", "--hard", "main"]);

    const after = change(repository, { 5: "after" });
    const comments = onHead(1, 3, 5);

    await expect(commentPlaces(repository, { base, head }, comments)).resolves.toStrictEqual([
      right(1),
      not("unpushed"),
      not("unpushed"),
    ]);

    runGit(repository, ["push", "--quiet", "--force-with-lease"]);

    await expect(commentPlaces(repository, { base, head: after }, comments)).resolves.toStrictEqual(
      [not("outside"), right(3), right(5)],
    );
  });
});

test("a comment on a line the pull request had until someone else pushed another change of it is on one changed on GitHub, whether or not that's fetched", async () => {
  await inRepository(async (repository) => {
    const { base } = pushChanged(repository, { 5: "before" });

    branchAt(repository, "theirs");

    const head = change(repository, { 5: "after" });

    pushedByAnother(repository, "work", head);
    runGit(repository, ["checkout", "--quiet", "work"]);
    await expect(commentPlaces(repository, { base, head }, onHead(5))).resolves.toStrictEqual([
      not("changed"),
    ]);

    runGit(repository, ["fetch", "--quiet"]);
    await expect(commentPlaces(repository, { base, head }, onHead(5))).resolves.toStrictEqual([
      not("changed"),
    ]);
  });
});

test("a thread's line that commits taken off the branch change, there or here, isn't said to be changed by some that aren't pushed or pulled", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pushChanged(repository, { 3: "kept" });
    const last = change(repository, { 3: "kept", 5: "taken off" });

    await expect(changedBy(repository, base, head)).resolves.toBe("unpushed");

    runGit(repository, ["push", "--quiet"]);
    pushedByAnother(repository, "work", head);
    runGit(repository, ["fetch", "--quiet"]);
    await expect(changedBy(repository, base, head)).resolves.toBeNull();

    pushedByAnother(repository, "work", last);
    runGit(repository, ["fetch", "--quiet"]);
    runGit(repository, ["reset", "--quiet", "--hard", head]);
    await expect(changedBy(repository, base, last)).resolves.toBeNull();

    branchAt(repository, "another", hashOf(repository, "HEAD"));
    await expect(changedBy(repository, base, last)).resolves.toBe("unpulled");
  });
});
