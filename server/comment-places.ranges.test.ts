import * as fc from "fast-check";
import { expect, test } from "vitest";

import { linesHere, rangesOf } from "../test/lines-here";
import { rangeByText } from "../test/placed-by-text";
import { commentPlaces, printedDiff, shownBy } from "../test/pull-places";
import { onePath, pullWorld, uniqueVersions } from "../test/pull-world";
import { inRepository, timeout } from "../test/repository";

test(
  "a comment on several lines goes on all of them where GitHub shows the first before the last, on the last alone where it doesn't, and else nowhere, for why the last can't be posted, or the first",
  async () => {
    await fc.assert(
      fc.asyncProperty(uniqueVersions(14), onePath, async (versions, paths) => {
        await inRepository(async (repository) => {
          const world = pullWorld(repository, versions, paths);

          const diff = {
            shown: shownBy(repository, world.base, world.head),
            printed: printedDiff(repository, world.base, world.head).split("\n"),
          };

          const ranges = rangesOf(linesHere(versions, paths, world.reviewBase));

          const places = await commentPlaces(
            repository,
            world,
            ranges.map(({ target }) => target),
          );

          expect(places).toStrictEqual(
            ranges.map(({ first, last }) => rangeByText(first, last, versions, diff)),
          );
        });
      }),
      { numRuns: 30 },
    );
  },
  timeout,
);
