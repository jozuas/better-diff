import * as fc from "fast-check";

import type { MergeBase } from "../shared/review";
import { commit } from "./commits";
import { canCoexist, filePath } from "./file-names";
import { deleteFile, runGit, writeFile } from "./repository";

// The versions of a file a pull request and a review of it have: the pull request's merge base, the
// last commit it has in common with HEAD, the one its threads were made on before its last push, and
// the one it's at, the review's own merge base, HEAD, the index and the worktree.
const trees = [
  "pullBase",
  "common",
  "made",
  "pull",
  "reviewBase",
  "head",
  "index",
  "worktree",
] as const;

export type Tree = (typeof trees)[number];

export type Versions = Record<Tree, readonly string[]>;

function eachTree<T>(of: (tree: Tree) => T): Record<Tree, T> {
  return {
    pullBase: of("pullBase"),
    common: of("common"),
    made: of("made"),
    pull: of("pull"),
    reviewBase: of("reviewBase"),
    head: of("head"),
    index: of("index"),
    worktree: of("worktree"),
  };
}

// Which of the versions have a line: mostly all of them, so that diffs between them have unchanged
// lines between their changes, more than show around those.
const presence = fc.oneof(
  { weight: 5, arbitrary: fc.constant(eachTree(() => true)) },
  { weight: 1, arbitrary: fc.record(eachTree(() => fc.boolean())) },
);

// The lines of each version, of the texts in one order, those the version has.
function versionsOf(text: fc.Arbitrary<(at: number) => string>, maxLength: number) {
  return fc
    .array(fc.record({ has: presence, text }), { minLength: 1, maxLength, size: "max" })
    .map((lines) =>
      eachTree((tree) => lines.flatMap(({ has, text: of }, at) => (has[tree] ? [of(at)] : []))),
    );
}

const ending = fc.constantFrom("", "\r", "\té", " x");

// Each line with text no other has, so that a version has one alignment with another.
export function uniqueVersions(maxLength = 40): fc.Arbitrary<Versions> {
  return versionsOf(
    ending.map((end) => (at) => `line ${at}${end}`),
    maxLength,
  );
}

// Few texts, so that most lines repeat.
export function repeatedVersions(maxLength = 40): fc.Arbitrary<Versions> {
  return versionsOf(
    fc.constantFrom("a", "b", "}", "", "  }", "\t}").map((text) => () => text),
    maxLength,
  );
}

export type Paths = Record<Tree, string>;

// One path every version has the file at.
export const onePath: fc.Arbitrary<Paths> = filePath.map((path) => eachTree(() => path));

// The path each version has the file at, mostly the same one.
export const movedPaths: fc.Arbitrary<Paths> = fc
  .uniqueArray(filePath, { minLength: 3, maxLength: 3 })
  .filter(canCoexist)
  .chain(([path = "", second = "", third = ""]) =>
    fc.record(
      eachTree(() =>
        fc.oneof(
          { weight: 4, arbitrary: fc.constant(path) },
          { weight: 1, arbitrary: fc.constantFrom(second, third) },
        ),
      ),
    ),
  );

// The same, but for the uncommitted changes, which leave the file where HEAD has it.
export const movedCommits: fc.Arbitrary<Paths> = movedPaths.map((paths) =>
  eachTree((tree) => paths[tree === "index" || tree === "worktree" ? "head" : tree]),
);

export function textOf(lines: readonly string[]): string {
  return lines.map((line) => `${line}\n`).join("");
}

// The pull request's commit and its base's, the one a thread was made on, and where the review has
// the branch leave its base.
export interface PullWorld {
  head: string;
  base: string;
  made: string;
  reviewBase: MergeBase;
}

// Has the repository have the versions of the file, each at its path: the pull request's commits one
// after another, and HEAD's after the last one they have in common.
export function pullWorld(repository: string, versions: Versions, paths: Paths): PullWorld {
  function put(tree: Tree): void {
    for (const path of Object.values(paths)) {
      deleteFile(repository, path);
    }

    writeFile(repository, paths[tree], textOf(versions[tree]));
  }

  function commitOf(tree: Tree): string {
    put(tree);

    return commit(repository, tree);
  }

  function checkOut(revision: string): void {
    runGit(repository, ["checkout", "--quiet", "--force", "--detach", revision]);
  }

  const base = commitOf("pullBase");
  const common = commitOf("common");
  const made = commitOf("made");
  const head = commitOf("pull");

  checkOut(base);

  const reviewBase = { ref: "refs/remotes/origin/main", commit: commitOf("reviewBase") };

  checkOut(common);
  commitOf("head");
  put("index");
  runGit(repository, ["add", "--all"]);
  put("worktree");

  return { head, base, made, reviewBase };
}

// Has git diff by the algorithm wherever the user's config says which.
export function diffBy(repository: string, algorithm: string): void {
  runGit(repository, ["config", "diff.algorithm", algorithm]);
}
