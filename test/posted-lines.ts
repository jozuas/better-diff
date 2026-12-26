import type { PullSide } from "../shared/github";
import type { CommentPlace, PullPlace } from "../shared/posting";
import { squeezed } from "./comments";
import type { LineHere } from "./lines-here";
import type { Paths, PullWorld, Versions } from "./pull-world";
import { runGit } from "./repository";

// A line here that a comment on can be posted, and where that goes.
export interface PostedLine {
  line: LineHere;
  place: PullPlace;
}

// Those of the lines that a comment on can be posted, by where each goes.
export function postedOf(
  lines: readonly LineHere[],
  places: readonly (CommentPlace | undefined)[] | null,
): PostedLine[] {
  return lines.flatMap((line, at) => {
    const place = places?.[at];

    return place?.kind === "postable" ? [{ line, place: place.place }] : [];
  });
}

// The versions GitHub has the lines on each side in.
const onSide = { LEFT: "pullBase", RIGHT: "pull" } as const;

interface Texts {
  here: string[];
  there: string[];
}

// The texts of the lines here, and of those they go to, in one order, without whitespace where changes
// to it are hidden.
export function textsOf(
  posted: readonly PostedLine[],
  versions: Versions,
  hideWhitespace: boolean,
): Texts {
  const compared = hideWhitespace ? squeezed : String;

  return {
    here: posted.map(({ line }) => compared(line.text)),
    there: posted.map(({ place }) =>
      compared(versions[onSide[place.side]][place.line - 1] ?? "none"),
    ),
  };
}

// The path the pull request's diff has the file's lines on each side at: the one its commit has it at,
// or on the left, where the diff has the file deleted at the one its merge base has it at, that.
export function pullPathsOf(
  repository: string,
  { base, head }: PullWorld,
  paths: Paths,
): Record<PullSide, string> {
  const printed = runGit(repository, ["diff", "--name-only", "--find-renames", "-z", base, head]);

  return {
    LEFT: printed.split("\0").includes(paths.pullBase) ? paths.pullBase : paths.pull,
    RIGHT: paths.pull,
  };
}

// Whether lines of one version that come one after another go to lines that do too.
export function keepOrder(posted: readonly PostedLine[]): boolean {
  return posted.every(({ line, place }, at) => {
    const before = posted[at - 1];

    return before?.line.version !== line.version || before.place.line < place.line;
  });
}
