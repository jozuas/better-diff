import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commit, startOn } from "../test/commits";
import { compare } from "../test/comparison";
import { inRepository, runGit, timeout } from "../test/repository";
import { listBranches } from "./comparison";

// Branches, local and remote, some of which nameOf would name alike.
const someBranches = fc.uniqueArray(
  fc.constantFrom(
    "refs/heads/a",
    "refs/heads/origin/a",
    "refs/remotes/origin/a",
    "refs/heads/origin/b",
    "refs/remotes/origin/b",
    "refs/remotes/upstream/a",
  ),
  { maxLength: 6 },
);

test(
  "names each branch as git itself does: by its name, a remote one's with its remote, and those that would share one with what tells them apart",
  async () => {
    await fc.assert(
      fc.asyncProperty(someBranches, async (refs) => {
        await inRepository(async (repository) => {
          startOn(repository, "main");

          const first = commit(repository, "First");

          for (const ref of refs) {
            runGit(repository, ["update-ref", ref, first]);
          }

          const { branches } = await listBranches({ directory: repository });

          const named = runGit(repository, [
            "for-each-ref",
            "--format=%(refname) %(refname:short)",
            "refs/heads",
            "refs/remotes",
          ]);

          expect(branches.map(({ ref, name }) => `${ref} ${name}\n`).toSorted()).toStrictEqual(
            named.split(/(?<=\n)/u).toSorted(),
          );
        });
      }),
      {
        numRuns: 20,
        examples: [[["refs/heads/origin/a", "refs/remotes/origin/a", "refs/heads/a"]]],
      },
    );
  },
  timeout,
);

test("names a local branch and a remote one that would share a name with what tells them apart, as the two compared too", async () => {
  await inRepository(async (repository) => {
    startOn(repository, "work");

    const first = commit(repository, "First");

    runGit(repository, ["update-ref", "refs/heads/origin/main", first]);
    runGit(repository, ["update-ref", "refs/remotes/origin/main", first]);

    await expect(
      compare(repository, { base: "refs/heads/origin/main", head: "refs/remotes/origin/main" }),
    ).resolves.toMatchObject({
      base: { name: "heads/origin/main", ref: "refs/heads/origin/main" },
      head: { name: "remotes/origin/main", ref: "refs/remotes/origin/main" },
      defaultBase: { name: "remotes/origin/main" },
    });
  });
});
