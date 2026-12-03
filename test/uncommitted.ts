import { forward } from "../shared/versions";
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

const newline = 0x0a;

// The bytes git's --ignore-all-space ignores, of those a generated line has.
const whitespace = new Set([0x20, 0x09, 0x0d]);

// The lines of a version of a file, as git splits them, each as its bytes in hex, without the
// whitespace a diff that hides whitespace changes ignores, where it does. None for a version
// without the file.
export function linesOf(version: Buffer | undefined, hideWhitespace: boolean): string[] {
  const text = (version ?? Buffer.alloc(0)).toString("latin1");
  const lines = text.split(String.fromCodePoint(newline));

  return (text.endsWith("\n") ? lines.slice(0, -1) : lines)
    .filter((_, at) => text !== "" || at > 0)
    .map((line) =>
      [...Buffer.from(line, "latin1")]
        .filter((byte) => !hideWhitespace || !whitespace.has(byte))
        .join(" "),
    );
}

// Each of HEAD's lines that the hunks of the file's staged diff, and then of its unstaged one,
// number in the worktree, with the worktree's line at that number.
export function keptLines(
  head: readonly string[],
  worktree: readonly string[],
  staged: Hunks,
  unstaged: Hunks,
): (string | undefined)[][] {
  return head.flatMap((line, at) => {
    const inIndex = forward(staged, at + 1);
    const now = inIndex === undefined ? undefined : forward(unstaged, inIndex);

    return now === undefined ? [] : [[line, worktree[now - 1]]];
  });
}
