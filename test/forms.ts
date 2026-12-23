import { appendFileSync } from "node:fs";
import { join } from "node:path";

import * as fc from "fast-check";

import { fileVersions, versionLines } from "./file-contents";
import type { FileVersions } from "./file-contents";
import { deleteFile, makeExecutable, runGit, writeFile, writeSymlink } from "./repository";

const trees = ["head", "index", "worktree"] as const;

type Tree = (typeof trees)[number];

// What a version of a file is: text, a binary file, or a symlink.
type Form = "text" | "binary" | "symlink";

// A file's content in HEAD, in the index and in the worktree, as fileVersions has it, and what each
// of those versions is: as text, as a binary file, of the text with a NUL after it, or as a symlink
// to one of two targets, and whether it's executable.
export interface FormedVersions {
  versions: FileVersions;
  forms: Record<Tree, Form>;
  targets: Record<Tree, string>;
  executable: Record<Tree, boolean>;
}

function eachTree<T>(arbitrary: fc.Arbitrary<T>): fc.Arbitrary<Record<Tree, T>> {
  return fc.record({ head: arbitrary, index: arbitrary, worktree: arbitrary });
}

// Mostly text, so that a diff between two text versions often has a binary file or a symlink next
// to it.
const form = fc.oneof(
  { weight: 4, arbitrary: fc.constant<Form>("text") },
  { weight: 1, arbitrary: fc.constant<Form>("binary") },
  { weight: 1, arbitrary: fc.constant<Form>("symlink") },
);

export const formedVersions: fc.Arbitrary<FormedVersions> = fc.record({
  versions: fileVersions,
  forms: eachTree(form),
  targets: eachTree(fc.constantFrom("a", "b")),
  executable: eachTree(fc.boolean()),
});

const nul = Buffer.from([0]);

// Writes the tree's version of the file, or deletes it for a version without it.
export function writeTree(
  repository: string,
  path: string,
  formed: FormedVersions,
  tree: Tree,
): void {
  const text = formed.versions[tree];

  // A file written over a symlink would be written to where it points.
  deleteFile(repository, path);

  if (text === undefined) {
    return;
  }

  if (formed.forms[tree] === "symlink") {
    writeSymlink(repository, path, formed.targets[tree]);

    return;
  }

  writeFile(repository, path, formed.forms[tree] === "binary" ? Buffer.concat([text, nul]) : text);
  makeExecutable(repository, path, formed.executable[tree]);
}

// Commits the file's HEAD version, stages its index version and leaves its worktree version, with
// git diffing by the algorithm.
export function setUpForms(
  repository: string,
  path: string,
  formed: FormedVersions,
  algorithm: string,
): void {
  // As `git config diff.algorithm` would, in a fraction of the time.
  appendFileSync(join(repository, ".git", "config"), `[diff]\n\talgorithm = ${algorithm}\n`);
  writeTree(repository, path, formed, "head");
  runGit(repository, ["add", "--all"]);
  runGit(repository, ["commit", "--quiet", "--allow-empty", "--message", "Commit"]);
  writeTree(repository, path, formed, "index");
  runGit(repository, ["add", "--all"]);
  writeTree(repository, path, formed, "worktree");
}

// The lines of the tree's version as text, as a diff's text has them, or undefined for a version
// without lines: a binary file, a symlink, or none at all.
export function textLines(formed: FormedVersions, tree: Tree): string[] | undefined {
  const text = formed.versions[tree];

  return text === undefined || formed.forms[tree] !== "text" ? undefined : versionLines(text);
}

// Whether every version of the file is text, or there's none.
export function allText(formed: FormedVersions): boolean {
  return trees.every(
    (tree) => formed.forms[tree] === "text" || formed.versions[tree] === undefined,
  );
}
