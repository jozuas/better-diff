import * as fc from "fast-check";

import { runGit } from "./repository";

// How many commits a history has.
const length = 5;

const commits = fc.integer({ min: 0, max: length - 1 });

// The first and the last of the commits that have a line, mostly all of them.
const lifetime = fc.oneof(
  { weight: 4, arbitrary: fc.constant([0, length - 1] as const) },
  { weight: 1, arbitrary: fc.tuple(commits, commits) },
);

// The lines each commit of a history has a file as, one after another, each with text no other has.
export const history: fc.Arbitrary<string[][]> = fc
  .array(lifetime, { minLength: 1, maxLength: 40, size: "max" })
  .map((lines) =>
    Array.from({ length }, (_, commit) =>
      lines.flatMap(([first, last], at) =>
        first <= commit && commit <= last ? [`line ${at}`] : [],
      ),
    ),
  );

const blamedLine = /^(?<last>[0-9a-f]{40}) (?<there>\d+) (?<here>\d+)/gmu;

// The numbers the file's lines have in the first commit, by those the later one, which comes after it,
// has the lines at, as git blame follows them from the one commit to the next.
export function blamed(
  repository: string,
  { from, to }: { from: string; to: string },
  path: string,
): Map<number, number> {
  const options = ["--reverse", "--porcelain", `${from}..${to}`];
  const printed = runGit(repository, ["blame", ...options, "--", path]);

  return new Map(
    [...printed.matchAll(blamedLine)].flatMap(({ groups }) =>
      groups?.["last"] === to ? [[Number(groups["there"]), Number(groups["here"])]] : [],
    ),
  );
}
