import * as fc from "fast-check";
import { expect, test } from "vitest";

import { basesIn } from "../shared/kept-base";
import type { Bases } from "../shared/kept-base";
import { commit, remoteBranch } from "../test/commits";
import { inRepository, runGit } from "../test/repository";
import { reviewHost } from "../test/review-host";
import type { ReviewHost } from "../test/review-host";
import { basesKept } from "./bases";

const key = "better-diff.bases";

const branches = ["refs/heads/a", "refs/heads/fix/é", "refs/heads/c"];
const base = "refs/remotes/origin/main";

// A host with a workspace `w`, whose metadata keeps the bases, and what another plugin keeps.
function hostWith(bases: Bases = {}): ReviewHost {
  const host = reviewHost();

  host.add("w", { [key]: bases, other: { kept: true } });

  return host;
}

// What has the workspace `w` keep a base for a branch of the repository, as the plugin's server
// does.
function keeping(host: ReviewHost, directory: string, workspace = "w") {
  const { keep } = basesKept();

  return async (branch: string, kept: string | null) => {
    await keep({ workspace, directory, branch, base: kept }, { paseo: host.paseo });
  };
}

function withBranches(repository: string): void {
  commit(repository, "First");
  remoteBranch(repository, "origin/main");

  for (const branch of branches) {
    runGit(repository, ["update-ref", branch, "HEAD"]);
  }
}

const kept = fc.array(
  fc.tuple(fc.constantFrom(...branches), fc.constantFrom(null, base, ...branches)),
  { maxLength: 8 },
);

test("a workspace keeps the base last kept for each branch, but for those forgotten since, however soon one's kept after another, and what other plugins keep there", async () => {
  await inRepository(async (repository) => {
    withBranches(repository);

    await fc.assert(
      fc.asyncProperty(kept, async (asked) => {
        const host = hostWith();
        const keep = keeping(host, repository);
        const expected = new Map(asked);

        await Promise.all(
          asked.map(async ([branch, each]) => {
            await keep(branch, each);
          }),
        );

        const metadata = host.metadata("w");

        expect(new Map(Object.entries(basesIn(metadata)))).toStrictEqual(
          new Map([...expected].filter(([, each]) => each !== null)),
        );
        expect(metadata).toHaveProperty("other", { kept: true });
      }),
      { numRuns: 20 },
    );
  });
});

test("a base kept and then forgotten leaves the workspace's metadata as it was", async () => {
  await inRepository(async (repository) => {
    withBranches(repository);

    const host = reviewHost();
    const keep = keeping(host, repository);

    host.add("w", { other: { kept: true } });

    await keep("refs/heads/a", base);

    expect(host.metadata("w")).toStrictEqual({
      other: { kept: true },
      [key]: { "refs/heads/a": base },
    });

    await keep("refs/heads/a", null);

    expect(host.metadata("w")).toStrictEqual({ other: { kept: true } });
  });
});

test("keeping a base forgets those kept for branches the repository no longer has, as one renamed or deleted, and leaves git's config as it is", async () => {
  await inRepository(async (repository) => {
    withBranches(repository);

    const host = hostWith({
      "refs/heads/a": base,
      "refs/heads/fix/é": base,
      "refs/heads/gone": base,
    });

    runGit(repository, ["branch", "--move", "a", "renamed"]);

    const config = runGit(repository, ["config", "--list"]);

    await keeping(host, repository)("refs/heads/c", "refs/heads/renamed");

    expect(basesIn(host.metadata("w"))).toStrictEqual({
      "refs/heads/fix/é": base,
      "refs/heads/c": "refs/heads/renamed",
    });
    expect(runGit(repository, ["config", "--list"])).toBe(config);
  });
});

test("keeping a base fails where the host hasn't the workspace, or can't keep it, and the next one's kept all the same", async () => {
  await inRepository(async (repository) => {
    withBranches(repository);

    const host = hostWith();

    await expect(keeping(host, repository, "gone")("refs/heads/a", base)).rejects.toThrow(
      "Paseo has no workspace gone.",
    );

    const keep = keeping(host, repository);

    host.fail(true);

    const refused = keep("refs/heads/a", base);

    await expect(refused).rejects.toThrow("The host can't keep it.");
    host.fail(false);
    await keep("refs/heads/c", base);

    expect(basesIn(host.metadata("w"))).toStrictEqual({ "refs/heads/c": base });
  });
});
