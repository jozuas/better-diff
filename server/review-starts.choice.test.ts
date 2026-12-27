import { expect, test } from "vitest";

import type { ReviewStart } from "../shared/snapshots";
import { hashOf, startOn } from "../test/commits";
import { fromReview, rebase, reviewedAt, reviewOf, sinceOf } from "../test/posted-review";
import { inDirectory, inRepository, makeExecutable, runGit, writeFile } from "../test/repository";
import { keep, markAs, reviewedDirectory } from "../test/snapshots";
import { withVariable } from "../test/variables";

const of = { review: "PRR_1" };

// Runs the action with a git that can't merge trees, as one before 2.43 can't as it's asked to.
async function withoutMerging(action: () => Promise<void>): Promise<void> {
  await inDirectory(async (directory) => {
    const path = String(process.env["PATH"]);

    writeFile(
      directory,
      "git",
      `#!/bin/sh\ncase " $* " in *" merge-tree "*) exit 129 ;; esac\nPATH='${path}' exec git "$@"\n`,
    );
    makeExecutable(directory, "git");

    await withVariable("PATH", `${directory}:${path}`, action);
  });
}

test("what's changed goes from the first of the reviews that it can be read from", async () => {
  await inRepository(async (repository) => {
    const reviewed = reviewedAt(repository, { a: "a\n" }, { a: "changed\n" });
    const base = hashOf(repository, "main");
    const gone = "1".repeat(40);
    const kept = await keep(repository);
    const tree = runGit(repository, ["rev-parse", "HEAD^{tree}"]).trim();
    const unrelated = runGit(repository, ["commit-tree", tree, "-m", "Unrelated"]).trim();

    const none: ReviewStart[] = [
      { tree: gone },
      { ...of, commit: gone, base, head: reviewed },
      { ...of, commit: reviewed, base: gone, head: reviewed },
      { ...of, commit: unrelated, base, head: reviewed },
    ];

    await expect(sinceOf(repository, none)).resolves.toBeNull();
    await expect(
      sinceOf(repository, [...none, reviewOf(repository, base), { tree: kept }]),
    ).resolves.toMatchObject({
      start: 4,
      kept: runGit(repository, ["rev-parse", "main^{tree}"]).trim(),
    });
    await expect(
      sinceOf(repository, [{ tree: kept }, reviewOf(repository, base)]),
    ).resolves.toMatchObject({ start: 0, kept });
  });
});

test("nothing's read since a review on GitHub while HEAD has no commit", async () => {
  await inRepository(async (repository) => {
    const reviewed = reviewedAt(repository, { a: "a\n" }, { a: "changed\n" });
    const start = reviewOf(repository, reviewed);

    startOn(repository, "empty");

    await expect(sinceOf(repository, [start])).resolves.toBeNull();
  });
});

test("what's changed since a review of a branch that shares no history with the base goes from it as it was", async () => {
  await inRepository(async (repository) => {
    const reviewed = reviewedAt(repository, { a: "a\n" }, { a: "changed\n" });
    const tree = runGit(repository, ["rev-parse", "HEAD^{tree}"]).trim();
    const base = runGit(repository, ["commit-tree", tree, "-m", "Unrelated"]).trim();

    await expect(
      sinceOf(repository, [{ ...of, commit: reviewed, base, head: reviewed }]),
    ).resolves.toMatchObject({ start: 0, kept: tree });
  });
});

test("where git can't have a review on the base as it's now, what's changed goes from the review before it once that has moved", async () => {
  await inRepository(async (repository) => {
    const reviewed = reviewedAt(repository, { a: "a\n", b: "b\n" }, { a: "changed\n" });
    const kept = await keep(repository);

    await withoutMerging(async () => {
      await expect(
        sinceOf(repository, [reviewOf(repository, reviewed), { tree: kept }]),
      ).resolves.toMatchObject({ start: 0 });
      rebase(repository, { b: "theirs\n" }, { a: "changed\n" });
      await expect(
        sinceOf(repository, [reviewOf(repository, reviewed), { tree: kept }]),
      ).resolves.toMatchObject({ start: 1, kept });
    });

    expect(Object.keys(reviewedDirectory(repository)).join("\n")).not.toContain(
      hashOf(repository, "main"),
    );
  });
});

test("what's changed since a review on GitHub goes from a file as it was marked since", async () => {
  await inRepository(async (repository) => {
    const reviewed = reviewedAt(repository, { a: "a\n", b: "b\n" }, { a: "reviewed\n" });

    rebase(repository, { b: "theirs\n" }, { a: "marked\n" });

    const start = reviewOf(repository, reviewed);
    const since = await sinceOf(repository, [start]);

    const { marks } = await markAs({
      directory: repository,
      kept: String(since?.kept),
      to: { side: "unstaged", hideWhitespace: false },
      files: [{ path: "a", version: null }],
    });

    writeFile(repository, "a", "since\n");

    await expect(fromReview(repository, reviewed, "a", marks)).resolves.toBe("marked\n");
  });
});
