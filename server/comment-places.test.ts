import * as fc from "fast-check";
import { expect, test } from "vitest";

import { linesHere } from "../test/lines-here";
import { placedByText } from "../test/placed-by-text";
import { commentPlaces, shownBy } from "../test/pull-places";
import { diffBy, onePath, pullWorld, uniqueVersions } from "../test/pull-world";
import { inRepository, timeout } from "../test/repository";
import { diffAlgorithm } from "../test/staging";

test(
  "a comment goes on the line with its text wherever each version on the way there has it, and GitHub shows it, and else says which of them hasn't it",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        uniqueVersions(),
        onePath,
        diffAlgorithm,
        async (versions, paths, algorithm) => {
          await inRepository(async (repository) => {
            diffBy(repository, algorithm);

            const world = pullWorld(repository, versions, paths);
            const shown = shownBy(repository, world.base, world.head);
            const lines = linesHere(versions, paths, world.reviewBase);

            const places = await commentPlaces(
              repository,
              world,
              lines.map(({ target }) => target),
            );

            expect(places).toStrictEqual(lines.map((line) => placedByText(line, versions, shown)));
          });
        },
      ),
      { numRuns: 30 },
    );
  },
  timeout,
);
