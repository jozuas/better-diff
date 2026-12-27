import * as fc from "fast-check";
import { expect, test } from "vitest";

import { versionOf } from "../shared/placing";
import { blamed, history } from "../test/blamed";
import { commit, hashOf } from "../test/commits";
import { linesHere } from "../test/lines-here";
import { postedOf } from "../test/posted-lines";
import { commentPlaces, numbered, targetIn, threadAt, threadPlaces } from "../test/pull-places";
import {
  diffBy,
  movedCommits,
  onePath,
  pullWorld,
  repeatedVersions,
  textOf,
  uniqueVersions,
} from "../test/pull-world";
import { inRepository, runGit, timeout, writeFile } from "../test/repository";
import { rewrittenMoves } from "../test/rewritten-moves";
import { diffAlgorithm } from "../test/staging";
import { foundByText, threadsOn } from "../test/threads-by-text";

test(
  "a thread shows on the line with its last line's text in each version here that has it, and each version on the way there, and in the worktree and HEAD where they don't, on the last of the lines between the nearest ones either side of it that they still have, whether GitHub has the line in the pull request now or only in the commit the thread was made on",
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
            const threads = threadsOn(versions, paths.pull, world);

            const places = await threadPlaces(
              repository,
              world,
              threads.map(({ position }) => position),
            );

            expect(places).toStrictEqual(
              threads.map((thread) => foundByText(thread, versions, paths.pull, world.reviewBase)),
            );
          });
        },
      ),
      { numRuns: 30 },
    );
  },
  timeout,
);

test(
  "a comment posted comes back as a thread on the line it was made on, however often that's repeated, and wherever the file's moved",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(repeatedVersions(), uniqueVersions()),
        movedCommits,
        diffAlgorithm,
        fc.boolean(),
        async (versions, paths, algorithm, hideWhitespace) => {
          await inRepository(async (repository) => {
            diffBy(repository, algorithm);

            const world = { ...pullWorld(repository, versions, paths), hideWhitespace };
            const lines = linesHere(versions, paths, world.reviewBase);

            const places = await commentPlaces(
              repository,
              world,
              lines.map(({ target }) => target),
            );

            const posted = postedOf(lines, places);

            const threads = await threadPlaces(
              repository,
              world,
              posted.map(({ place }) => threadAt(place)),
            );

            expect(
              posted.map(({ line: { target } }, at) => targetIn(threads[at], versionOf(target))),
            ).toStrictEqual(posted.map(({ line: { target } }) => target));
          });
        },
      ),
      {
        numRuns: 40,
        examples: rewrittenMoves.map(([versions, paths]) => [versions, paths, "myers", false]),
      },
    );
  },
  timeout,
);

test(
  "a thread on a pull request that's several commits ahead shows on the line of HEAD that git blame has followed to the thread's, and is gone where it's followed none there",
  async () => {
    await fc.assert(
      fc.asyncProperty(
        history,
        onePath,
        diffAlgorithm,
        async (versions, { pull: path }, algorithm) => {
          await inRepository(async (repository) => {
            diffBy(repository, algorithm);

            for (const lines of versions) {
              writeFile(repository, path, textOf(lines));
              commit(repository);
            }

            const head = hashOf(repository, "HEAD");
            const from = hashOf(repository, "HEAD~4");
            const inHead = blamed(repository, { from, to: head }, path);
            const lines = numbered(versions.at(-1));

            runGit(repository, ["checkout", "--quiet", "--detach", from]);

            const places = await threadPlaces(
              repository,
              { head, base: from },
              lines.map((line) => threadAt({ path, side: "RIGHT", line })),
            );

            expect(places.map((place) => targetIn(place, "head")?.line)).toStrictEqual(
              lines.map((line) => inHead.get(line)),
            );
          });
        },
      ),
      { numRuns: 30 },
    );
  },
  timeout,
);
