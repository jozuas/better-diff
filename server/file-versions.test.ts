import { existsSync } from "node:fs";
import { join } from "node:path";

import * as fc from "fast-check";
import { expect, test } from "vitest";

import { threadPlacesRpc } from "../shared/pull-threads";
import type { FileChanged, ThreadPosition } from "../shared/pull-threads";
import { fileVersionsRpc } from "../shared/snapshots";
import { commit } from "../test/commits";
import { filePath } from "../test/file-names";
import { lines, pulled, put } from "../test/pulled";
import { inRepository, runGit, timeout, writeFile } from "../test/repository";
import { onRight, path } from "../test/thread-examples";
import { readVersions } from "./file-versions";
import { placeThreads } from "./thread-places";

// The version of the file as it is, as the RPC's schemas take and give it.
async function versionOf(directory: string, file: string): Promise<string> {
  const { versions } = fileVersionsRpc.output.parse(
    await readVersions(fileVersionsRpc.input.parse({ directory, paths: [file] })),
  );

  return String(versions[0]);
}

interface Pull {
  base: string;
  head: string;
}

// How the file of a thread at each of the positions has changed here since it was the version, if it
// was one.
async function filesOf(
  directory: string,
  pull: Pull,
  positions: readonly ThreadPosition[],
  version?: string,
): Promise<(FileChanged | undefined)[]> {
  const { places } = threadPlacesRpc.output.parse(
    await placeThreads(
      threadPlacesRpc.input.parse({
        directory,
        ...pull,
        reviewBase: null,
        hideWhitespace: false,
        threads: positions.map((position, at) => ({
          id: `T${at}`,
          position,
          ...(version !== undefined && { version }),
        })),
      }),
    ),
  );

  return places.map(([, place]) => place.file);
}

// What a file has after the line its thread is on, as it was sent, in the pull request's commit, in one
// of HEAD's since, and in the worktree: often the same.
const rest = fc.constantFrom("", "two", "two", "two\r\n", "é\t\n");

const times = fc.record({ sent: rest, pull: rest, head: rest, now: rest });

type Times = typeof times extends fc.Arbitrary<infer Each> ? Each : never;

// How that's changed, by what's in it at each time.
function expected({ sent, pull, head, now }: Times): FileChanged | undefined {
  if (now === sent) {
    return undefined;
  }

  const committed = now === pull ? undefined : "unpushed";

  return now === head ? committed : "uncommitted";
}

test(
  "a thread's file has changed since it was sent where what's in it is something else, and says whether that's committed, or pushed, until it's both",
  async () => {
    await fc.assert(
      fc.asyncProperty(filePath, times, async (file, given) => {
        await inRepository(async (repository) => {
          writeFile(repository, file, `one\n${given.sent}`);

          const version = await versionOf(repository, file);
          const base = commit(repository, "Base");

          writeFile(repository, file, `one\n${given.pull}`);

          const head = commit(repository, "Pull request");

          writeFile(repository, file, `one\n${given.head}`);
          commit(repository, "More");
          writeFile(repository, file, `one\n${given.now}`);

          await expect(
            filesOf(repository, { base, head }, [onRight(1, file)], version),
          ).resolves.toStrictEqual([expected(given)]);
        });
      }),
      { numRuns: 30 },
    );
  },
  timeout,
);

test("only a thread whose lines are as they were, or that's on none, says that its file has changed, and only since it was a version", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(9) }, { [path]: lines(9, { 5: "five" }) });
    const whole = { ...onRight(1), isFile: true };
    const threads = [onRight(1), onRight(5), whole, onRight(1, "b.txt")];
    const version = await versionOf(repository, path);

    await expect(filesOf(repository, pull, threads, version)).resolves.toStrictEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);

    writeFile(repository, path, lines(9, { 5: "FIVE" }));

    await expect(filesOf(repository, pull, threads, version)).resolves.toStrictEqual([
      "uncommitted",
      undefined,
      "uncommitted",
      undefined,
    ]);
    await expect(filesOf(repository, pull, threads)).resolves.toStrictEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

test("a file that's changed in commits the pull request has too isn't said to have, nor in ones it's behind, nor while its commit isn't here to tell", async () => {
  await inRepository(async (repository) => {
    const { base, head } = pulled(repository, { [path]: lines(9) }, { [path]: lines(8) });

    runGit(repository, ["checkout", "--quiet", "--detach", base]);

    await expect(
      filesOf(repository, { base, head }, [onRight(1)], "100644 aaaa"),
    ).resolves.toStrictEqual([undefined]);

    put(repository, { "b.txt": "" });
    commit(repository, "Another");

    await expect(
      filesOf(repository, { base, head }, [onRight(1)], "100644 aaaa"),
    ).resolves.toStrictEqual(["unpushed"]);
    await expect(
      filesOf(
        repository,
        { base, head: "1".repeat(40) },
        [{ ...onRight(1), now: null, made: { commit: base, line: 1, start: null } }],
        "100644 aaaa",
      ),
    ).resolves.toStrictEqual([undefined]);
  });
});

test("the worktree is kept as it is now, to tell whether a thread's file has changed, only where one was a version", async () => {
  await inRepository(async (repository) => {
    const pull = pulled(repository, { [path]: lines(9) }, { [path]: lines(8) });
    const threads = [onRight(1), onRight(12)];
    const kept = join(repository, ".git/better-diff");

    await filesOf(repository, pull, threads);

    expect(existsSync(kept)).toBe(false);

    await filesOf(repository, pull, threads, "100644 aaaa");

    expect(existsSync(kept)).toBe(true);
  });
});

test("the versions of files are given in the order they're asked for, the same while what's in them is, and the same for all that aren't there", async () => {
  await inRepository(async (repository) => {
    put(repository, { "a.txt": "a", "b.txt": "b", "c.txt": "a" });

    const paths = ["b.txt", "a.txt", "gone.txt", "c.txt", "none.txt"];
    const { versions } = await readVersions({ directory: repository, paths });
    const [b, a, gone, c, none] = versions;

    expect(versions).toHaveLength(5);
    expect([a, gone]).toStrictEqual([c, none]);
    expect(new Set([a, b, gone]).size).toBe(3);
  });
});
