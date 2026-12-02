import { hashOf } from "./commits";
import { plainFile, readFileDiff } from "./committed";
import { commitAll, writeFile } from "./repository";
import type { Diff } from "./staging";

type Hunks = NonNullable<NonNullable<Diff["review"]>["staged"]>;

// The diff's hunks, by the kind of each line.
export function kindsOf(hunks: Diff["hunks"]): Hunks {
  return hunks.map(({ oldStart, newStart, lines }) => ({
    oldStart,
    newStart,
    lines: lines.map(({ kind }) => ({ kind })),
  }));
}

// Reads the committed diff of `a.txt` to HEAD, from no commit, with how the review numbers it.
export async function readA(repository: string): ReturnType<typeof readFileDiff> {
  const read = await readFileDiff({
    directory: repository,
    from: null,
    to: hashOf(repository, "HEAD"),
    file: plainFile("a.txt"),
    commentable: true,
  });

  return read;
}

// A repository with `0.txt` and `a.txt` committed, `a.txt` as ten lines, and `0.txt` changed since,
// which git status lists before any other file.
export function commitTen(repository: string): void {
  writeFile(repository, "0.txt", "0\n");
  writeFile(repository, "a.txt", "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n");
  commitAll(repository);
  writeFile(repository, "0.txt", "zero\n");
}
