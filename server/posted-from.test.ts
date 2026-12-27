import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import * as fc from "fast-check";
import { expect, test } from "vitest";

import { branchAt, commit, hashOf } from "../test/commits";
import { viewer } from "../test/github";
import { withPending } from "../test/pending-review";
import { changedSince, reviewedAt } from "../test/posted-review";
import { inRepository, runGit, timeout, writeFile } from "../test/repository";
import { keepPostedFrom } from "./posted-from";

// Has the function be done with each, one after another.
async function inOrder<T>(
  [first, ...rest]: readonly T[],
  each: (one: T) => Promise<void>,
): Promise<void> {
  if (first !== undefined) {
    await each(first);
    await inOrder(rest, each);
  }
}

// How many commits the pull request has by the end, each of which adds a file of its own.
const count = 4;

const at = fc.integer({ min: 0, max: count - 1 });

// Reviews of a commit of the pull request, each posted from elsewhere, or while one of them was checked
// out here, and again while another was, or not, with the last there was to read as it was.
const review = fc.oneof(
  fc.record({ of: at }).map(({ of }) => ({ of, here: [], last: of })),
  fc
    .record({ of: at, before: fc.array(at, { maxLength: 1 }), last: at })
    .map(({ of, before, last }) => ({ of, here: [...before, last], last })),
);

const reviews = fc.array(review, { minLength: 1, maxLength: 3 });

function fileOf(index: number): string {
  return `${index}.txt`;
}

function idOf(index: number): string {
  return `PRR_${index}`;
}

test(
  "what's changed since a review posted from here is what those commits change that weren't here yet as it last was, whichever it's of, and since one posted elsewhere, those after the one it's of",
  async () => {
    await inRepository(async (repository) => {
      reviewedAt(repository, { a: "a\n" }, { [fileOf(0)]: "0\n" });

      const commits = [
        hashOf(repository, "HEAD"),
        ...Array.from({ length: count - 1 }, (_, index) => {
          writeFile(repository, fileOf(index + 1), `${index + 1}\n`);

          return commit(repository);
        }),
      ];

      function checkOut(index: number): void {
        branchAt(repository, "branch", commits[index]);
      }

      await fc.assert(
        fc.asyncProperty(reviews, at, async (all, now) => {
          rmSync(join(repository, ".git", "better-diff"), { recursive: true, force: true });
          await inOrder(
            all.flatMap(({ here }, index) => here.map((each) => ({ id: idOf(index), each }))),
            async ({ id, each }) => {
              checkOut(each);
              await keepPostedFrom(repository, id);
            },
          );
          checkOut(now);

          const changed = await Promise.all(
            all.map(async ({ of }, index) => {
              const since = await changedSince(
                repository,
                String(commits[of]),
                commits.at(-1),
                idOf(index),
              );

              return since;
            }),
          );

          expect(changed).toStrictEqual(
            all.map(({ last }) =>
              commits.map((_, index) => fileOf(index)).slice(last + 1, now + 1),
            ),
          );
        }),
        { numRuns: 30 },
      );
    });
  },
  timeout,
);

// Has a commit pushed to the pull request that isn't here.
function pushAnother(repository: string): string {
  writeFile(repository, "b.txt", "pushed\n");

  const pushed = commit(repository);

  runGit(repository, ["checkout", "--quiet", "--detach", "HEAD~1"]);

  return pushed;
}

test(
  "what's been pushed that wasn't here yet as a review was posted from here is new once it is, until it's approved again",
  async () => {
    await withPending(async ({ repository, postAll, posted }) => {
      const head = pushAnother(repository);

      async function changed(): Promise<string[] | null> {
        const since = await changedSince(repository, head, head, String(posted()[0]?.id));

        return since;
      }

      await expect(postAll({ head, verdict: "APPROVE" })).resolves.toMatchObject({
        kind: "posted",
      });
      await expect(changed()).resolves.toStrictEqual([]);

      runGit(repository, ["checkout", "--quiet", head]);

      await expect(changed()).resolves.toStrictEqual(["b.txt"]);

      await postAll({ head, verdict: "APPROVE" });

      expect(posted()).toMatchObject([{ author: viewer, commit: head }]);
      await expect(changed()).resolves.toStrictEqual([]);
    });
  },
  timeout,
);

test(
  "a review's posted though what was here can't be kept, as with no room left on the disk",
  async () => {
    await withPending(async ({ repository, postAll }) => {
      writeFileSync(join(repository, ".git", "better-diff"), "");

      await expect(postAll({ verdict: "APPROVE" })).resolves.toMatchObject({ kind: "posted" });
      await expect(postAll({ verdict: "APPROVE" })).resolves.toMatchObject({ kind: "posted" });
    });
  },
  timeout,
);
