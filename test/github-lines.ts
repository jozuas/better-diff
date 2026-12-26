import { runGit } from "./repository";

// The sides of a pull request's diff: the merge base's, and its last commit's.
export type Side = "LEFT" | "RIGHT";

// A line of a diff, as it's printed, with the numbers it has on the sides that have it.
interface Row extends Partial<Record<Side, number>> {
  text: string;
}

// A file of a pull request's diff, and the hunk that shows a line of it, as far as the line, where
// one does.
interface Shown extends Changed {
  hunk: string | undefined;
}

interface Hunk {
  header: string;
  rows: Row[];
}

// A file the commits have differently: the path it has on the left, or on the right where it's new
// there, and the other way about.
interface Changed {
  from: string;
  path: string;
}

export interface Place {
  path: string;
  // Undefined where the line isn't there.
  line: number | undefined;
}

const known = new Map<string, string>();

// What git prints of commits, which it's asked once, as commits never change.
export function ofCommits(directory: string, args: readonly string[]): string {
  const asked = JSON.stringify([directory, args]);
  const printed = known.get(asked) ?? runGit(directory, args);

  known.set(asked, printed);

  return printed;
}

const hunkHeader = /^@@ -(?<left>\d+)(?:,\d+)? \+(?<right>\d+)(?:,\d+)? @@/u;

function hunksIn(diff: string): Hunk[] {
  const hunks: Hunk[] = [];
  let left = 0;
  let right = 0;

  for (const line of diff.split("\n")) {
    const header = hunkHeader.exec(line)?.groups;
    const rows = hunks.at(-1)?.rows;

    if (header !== undefined) {
      left = Number(header["left"]);
      right = Number(header["right"]);
      hunks.push({ header: line, rows: [] });
    } else if (line.startsWith("-")) {
      rows?.push({ text: line, LEFT: left });
      left += 1;
    } else if (line.startsWith("+")) {
      rows?.push({ text: line, RIGHT: right });
      right += 1;
    } else if (line.startsWith(" ")) {
      rows?.push({ text: line, LEFT: left, RIGHT: right });
      left += 1;
      right += 1;
    }
  }

  return hunks;
}

function changedBetween(directory: string, commits: readonly [string, string]): Changed[] {
  const names = ofCommits(directory, [
    "diff-tree",
    "-r",
    "-z",
    "--find-renames",
    "--name-status",
    ...commits,
  ]);

  return Array.from(
    names.matchAll(/(?:R\d+\0(?<from>[^\0]+)|[A-Z])\0(?<path>[^\0]+)\0/gu),
    ({ groups }) => {
      const path = groups?.["path"] ?? "";

      return { from: groups?.["from"] ?? path, path };
    },
  );
}

// The file's diff, with as many lines around each change as given, whatever the repository's config
// says, as it isn't GitHub's.
function hunksOf(
  directory: string,
  commits: readonly [string, string],
  { from, path }: Changed,
  context: number,
): Hunk[] {
  const diff = ofCommits(directory, [
    "diff",
    "--find-renames",
    "--no-ext-diff",
    "--no-textconv",
    "--no-color",
    "--diff-algorithm=default",
    "--indent-heuristic",
    "--inter-hunk-context=0",
    `--unified=${context}`,
    ...commits,
    "--",
    ...new Set([from, path]),
  ]);

  return hunksIn(diff);
}

// What the pull request's diff shows of the line, in git's own hunks, with three lines around each
// change, from the merge base to the commit, or undefined where the diff hasn't the file, by its new
// path or its old one.
export function hunkTo(
  directory: string,
  commits: readonly [string, string],
  { path, side, line }: { path: string; side: Side; line: number },
): Shown | undefined {
  const files = changedBetween(directory, commits);
  const file = files.find((each) => each.path === path) ?? files.find(({ from }) => from === path);

  if (file === undefined) {
    return undefined;
  }

  for (const { header, rows } of hunksOf(directory, commits, file, 3)) {
    const index = rows.findIndex((row) => row[side] === line);

    if (index !== -1) {
      return {
        ...file,
        hunk: [header, ...rows.slice(0, index + 1).map(({ text }) => text)].join("\n"),
      };
    }
  }

  return { ...file, hunk: undefined };
}

// Where the first commit's line is in the second.
export function movedTo(
  directory: string,
  commits: readonly [string, string],
  { path, line }: { path: string; line: number },
): Place {
  const [from, to] = commits;

  const file =
    from === to ? undefined : changedBetween(directory, commits).find((each) => each.from === path);

  if (file === undefined) {
    return { path, line };
  }

  // The whole file, unless it was only renamed.
  const rows = hunksOf(directory, commits, file, 1_000_000_000).flatMap((hunk) => hunk.rows);

  return {
    path: file.path,
    line: rows.length === 0 ? line : rows.find(({ LEFT }) => LEFT === line)?.RIGHT,
  };
}
