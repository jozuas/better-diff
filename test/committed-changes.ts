import * as fc from "fast-check";

import type { CommitGroup, GroupName, Hidden, Open, SectionName } from "../client/groups";
import { moreCommits } from "../client/sidebar-stops";
import type { ListedCommits } from "../client/sidebar-stops";
import type { Selected } from "../client/tab-state";
import { hidden } from "./changes";
import { filePath } from "./file-names";

// The paths each group lists of a comparison with committed files: the worktree's groups', and
// those its commits change.
export const comparedChanges = fc.record({
  modified: fc.uniqueArray(filePath),
  untracked: fc.uniqueArray(filePath),
  staged: fc.uniqueArray(filePath),
  committed: fc.uniqueArray(filePath),
});

// Any group of files: one of the worktree's, or the committed ones.
export const fileGroup = fc.constantFrom<GroupName>("modified", "untracked", "staged", "committed");

// A group of commits.
export const commitGroup = fc.constantFrom<CommitGroup>("commits", "newOnBase");

// Anything the sidebar has a heading for.
export const sectionNames: readonly SectionName[] = [
  "modified",
  "untracked",
  "staged",
  "committed",
  "commits",
  "newOnBase",
  "reviews",
  "waiting",
  "withAgents",
  "unresolved",
  "resolved",
  "hidden",
];

// The sections collapsed, of all those the sidebar has a heading for.
export const collapsedSections = fc.subarray([...sectionNames]);

// What a sidebar hides, of one that lists committed files and commits too.
export const hiddenSections: fc.Arbitrary<Hidden> = fc
  .tuple(hidden, collapsedSections)
  .map(([{ filter }, collapsed]) => ({ filter, collapsed }));

// A commit's hash, as git abbreviates one or writes it whole.
export const commitHash = fc.stringMatching(/^[0-9a-f]{7,40}$/u);

// Anything that can be selected in Commits: the uncommitted changes, the changes since the
// last review, all the head's commits, all that's new on the base, or a commit or a range of them
// selected in a group of commits.
export const selectable: fc.Arbitrary<Selected> = fc.oneof(
  fc.constantFrom<Selected>("uncommitted", "sinceReview", "commits", "newOnBase"),
  fc.record({ group: commitGroup, hash: commitHash }, { noNullPrototype: true }),
  fc.record(
    { group: commitGroup, anchor: commitHash, reached: commitHash },
    { noNullPrototype: true },
  ),
);

// Anything that can be open: a group of files, a file of one, or two or more files selected in
// one.
export const opened: fc.Arbitrary<Open> = fc.oneof(
  fc.record({ group: fileGroup }, { noNullPrototype: true }),
  fc.record({ group: fileGroup, path: filePath }, { noNullPrototype: true }),
  fc.record(
    { group: fileGroup, paths: fc.uniqueArray(filePath, { minLength: 2 }) },
    { noNullPrototype: true },
  ),
);

// A group of commits' rows, by their commits' hashes, and last the row that lists more, if it has
// it.
function rowsOf(hashes: readonly string[], more: boolean): string[] {
  return more ? [...hashes, moreCommits] : [...hashes];
}

// The groups of commits as the sidebar lists them: each with a few commits' rows, and at times the
// row that lists more.
export const listedCommitGroups: fc.Arbitrary<ListedCommits[]> = fc
  .tuple(
    fc.uniqueArray(commitHash, { maxLength: 6 }),
    fc.nat(3),
    fc.boolean(),
    fc.boolean(),
    fc.subarray<CommitGroup>(["commits", "newOnBase"]),
  )
  .map(([hashes, split, more, moreOnBase, names]) =>
    names.map((group) =>
      group === "commits"
        ? { group, rows: rowsOf(hashes.slice(0, split), more) }
        : { group, rows: rowsOf(hashes.slice(split), moreOnBase) },
    ),
  );
