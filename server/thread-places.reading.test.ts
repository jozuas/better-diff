import * as fc from "fast-check";
import { expect, test } from "vitest";

import { commit } from "../test/commits";
import { withPull } from "../test/github-asking";
import { numbered, targetIn, threadPlaces } from "../test/pull-places";
import { timeout, writeFile } from "../test/repository";
import { threadsRead } from "../test/threads-read";

// The control characters, but for those that end a line, or have git take the file as binary.
const control = fc
  .oneof(fc.integer({ min: 0x01, max: 0x1f }), fc.integer({ min: 0x7f, max: 0x9f }))
  .map((code) => String.fromCodePoint(code))
  .filter((character) => character !== "\n");

const lineText = fc.string({ unit: fc.oneof(control, fc.constantFrom("a", "^", "[", " ")) });

test(
  "a thread is found on its line though gh gives the control characters in its text as others",
  async () => {
    await withPull(async ({ github, repository, url }) => {
      await fc.assert(
        fc.asyncProperty(fc.array(lineText, { minLength: 1, maxLength: 5 }), async (written) => {
          github.clear(url);
          writeFile(repository, "new.txt", `${written.join("\n")}\n`);
          commit(repository);
          github.review(url, {
            author: "bob",
            threads: numbered(written).map((line) => ({ path: "new.txt", line, body: "Why?" })),
          });

          const { threads, ...compared } = await threadsRead();

          const places = await threadPlaces(
            repository,
            compared,
            threads.map(({ position }) => position),
          );

          expect(places.map((place) => targetIn(place, "head")?.line)).toStrictEqual(
            numbered(written),
          );
        }),
        { numRuns: 10 },
      );
    });
  },
  timeout,
);
