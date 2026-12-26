import * as fc from "fast-check";
import { expect, test } from "vitest";

import { linesHere } from "../test/lines-here";
import { keepOrder, postedOf, pullPathsOf, textsOf } from "../test/posted-lines";
import { commentPlaces, shownBy } from "../test/pull-places";
import {
  diffBy,
  movedPaths,
  pullWorld,
  repeatedVersions,
  uniqueVersions,
} from "../test/pull-world";
import { inRepository, timeout } from "../test/repository";
import { diffAlgorithm } from "../test/staging";

test(
  "a comment goes on a line with its line's text, in the order of the lines here, at the path the pull request has the file at, on a line GitHub shows",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(repeatedVersions(), uniqueVersions()),
        movedPaths,
        diffAlgorithm,
        fc.boolean(),
        async (versions, paths, algorithm, hideWhitespace) => {
          await inRepository(async (repository) => {
            diffBy(repository, algorithm);

            const world = pullWorld(repository, versions, paths);
            const shown = shownBy(repository, world.base, world.head);
            const lines = linesHere(versions, paths, world.reviewBase);

            const places = await commentPlaces(
              repository,
              { ...world, hideWhitespace },
              lines.map(({ target }) => target),
            );

            const posted = postedOf(lines, places);
            const pathOn = pullPathsOf(repository, world, paths);
            const { here, there } = textsOf(posted, versions, hideWhitespace);

            expect(there).toStrictEqual(here);
            expect(posted.map(({ place }) => place.path)).toStrictEqual(
              posted.map(({ place }) => pathOn[place.side]),
            );
            expect(posted.every(({ place }) => shown[place.side].has(place.line))).toBe(true);
            expect(keepOrder(posted)).toBe(true);
          });
        },
      ),
      { numRuns: 40 },
    );
  },
  timeout,
);
