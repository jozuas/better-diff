import * as fc from "fast-check";
import { expect, test } from "vitest";

import { shownBy } from "../test/pull-places";
import { repeatedVersions, textOf } from "../test/pull-world";
import type { Versions } from "../test/pull-world";
import { lines, pulled } from "../test/pulled";
import { inRepository, runGit, timeout } from "../test/repository";
import { listPullFiles, readPullRows } from "./pull-diff";
import type { Row } from "./pull-diff";

// Config of the user's that has git show other lines of a diff than by its defaults.
const configs: fc.Arbitrary<Readonly<Record<string, string>>> = fc.record({
  "diff.algorithm": fc.constantFrom("myers", "minimal", "patience", "histogram"),
  "diff.indentHeuristic": fc.constantFrom("true", "false"),
  "diff.context": fc.constantFrom("0", "3", "9"),
  "diff.interHunkContext": fc.constantFrom("0", "9"),
});

// The lines the pull request's merge base and its commit have a file as.
const changed: fc.Arbitrary<Pick<Versions, "pullBase" | "pull">> = repeatedVersions();

// Lines that patience and histogram each have a diff show others of than git's default algorithm does.
const byAlgorithm = { pullBase: "ca}d{{c{cbcb".split(""), pull: "cac}{d{cbcb".split("") };

function configure(repository: string, config: Readonly<Record<string, string>>): void {
  for (const [key, value] of Object.entries(config)) {
    runGit(repository, ["config", key, value]);
  }
}

// The numbers of the lines the rows show on each side.
function shownIn(rows: readonly Row[] = []) {
  return {
    LEFT: new Set(rows.flatMap(({ LEFT }) => LEFT ?? [])),
    RIGHT: new Set(rows.flatMap(({ RIGHT }) => RIGHT ?? [])),
  };
}

test(
  "the lines GitHub is taken to show of a pull request's diff are those git shows by its defaults, whatever the user's config says",
  async () => {
    await fc.assert(
      fc.asyncProperty(changed, configs, async ({ pullBase, pull }, config) => {
        await inRepository(async (repository) => {
          const { base: from, head: to } = pulled(
            repository,
            { "a.txt": textOf(pullBase) },
            { "a.txt": textOf(pull) },
          );

          const shown = shownBy(repository, from, to);

          configure(repository, config);

          const files = await listPullFiles(repository, { from, to });
          const rows = await readPullRows(repository, { from, to }, files);

          expect(shownIn(rows.get("a.txt"))).toStrictEqual(shown);
        });
      }),
      {
        numRuns: 50,
        examples: [
          [byAlgorithm, { "diff.algorithm": "patience" }],
          [byAlgorithm, { "diff.algorithm": "histogram" }],
        ],
      },
    );
  },
  timeout,
);

test("a pull request's renamed files are paired however few the user's config says to compare", async () => {
  await inRepository(async (repository) => {
    const { base: from, head: to } = pulled(
      repository,
      { "a.txt": lines(20), "b.txt": lines(20, { 1: "b" }), "c.txt": lines(20, { 1: "c" }) },
      {
        "a.txt": undefined,
        "b.txt": undefined,
        "c.txt": undefined,
        "d.txt": lines(21),
        "e.txt": lines(21, { 1: "b" }),
        "f.txt": lines(21, { 1: "c" }),
      },
    );

    configure(repository, { "diff.renameLimit": "1", "diff.renames": "false" });

    const files = await listPullFiles(repository, { from, to });

    expect(files.map(({ path, renamedFrom }) => [renamedFrom, path])).toStrictEqual([
      ["a.txt", "d.txt"],
      ["b.txt", "e.txt"],
      ["c.txt", "f.txt"],
    ]);
  });
});
