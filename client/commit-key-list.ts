import type { KeyLine } from "./key-list";

// What keys do in a row of Commits.
export const commitKeyLines: readonly KeyLine[] = [
  {
    place: "commit",
    commands: ["down", "up"],
    does: "Move to the next row or heading, or the one before, selecting the uncommitted changes, the changes since the last review, or the commit of a row",
  },
  {
    place: "commit",
    commands: ["groupDown", "groupUp"],
    does: "Move to the next group's heading, or the one before",
  },
  {
    place: "commit",
    commands: ["selectDown", "selectUp"],
    does: "Select one more commit, or one fewer",
  },
  {
    place: "commit",
    commands: ["into"],
    does: "Move into the diffs of the uncommitted changes, of the changes since the last review, or of the files of the commit, or of those selected",
  },
  {
    place: "commit",
    commands: ["none"],
    does: "Select COMMITS's heading, and show all the branch's commits, or with several commits selected, select just this one",
  },
];
