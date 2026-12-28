import { acting, along, elsewhere, keyed, marking, reviewing } from "./key-hints";
import type { Acted, Hint, MarkKeys } from "./key-hints";
import { chordText } from "./keymap";
import type { Way } from "./ways";

// Which ways keys move focus on from a row or a heading of the sidebar's lists, to another, and to another
// heading.
export interface RowWays {
  moves: readonly Way[];
  groups: readonly Way[];
}

// The keys that work with focus in each place in the lists of files and of commits, and in the filter, as
// `hintsIn` has those of the others.
export const sidebarHintsIn = {
  // A file's row, with its actions, where its group lists others to select with it or not.
  row: (
    { part, others, moves, groups, ...file }: { part: Acted; others: boolean } & MarkKeys & RowWays,
    mac: boolean,
  ): Hint[] => [
    ...acting("row", "part", part, mac),
    ...marking("row", file, mac),
    ...along("row", ["down", "up"], moves, "Move", mac),
    ...keyed("row", ["into"], "Diff", mac),
    ...reviewing(mac),
    ...(others ? keyed("row", ["selectDown", "selectUp"], "Select", mac) : []),
    ...along("row", ["groupDown", "groupUp"], groups, "Group", mac),
    ...elsewhere(mac),
  ],
  // A group's heading, with its actions, while it has any.
  heading: (
    { file, expanded, moves, groups }: { file: Acted | undefined; expanded: boolean } & RowWays,
    mac: boolean,
  ): Hint[] => [
    { keys: chordText({ key: "Enter" }, mac), does: "Open" },
    ...acting("heading", "file", file, mac),
    ...(expanded
      ? [
          ...keyed("heading", ["collapse"], "Collapse", mac),
          ...keyed("heading", ["expand"], "Diff", mac),
        ]
      : keyed("heading", ["expand"], "Expand", mac)),
    ...along("heading", ["down", "up"], moves, "Move", mac),
    ...reviewing(mac),
    ...along("heading", ["groupDown", "groupUp"], groups, "Group", mac),
    ...elsewhere(mac),
  ],
  // A commit's row, which a range of commits selected has or not, where its group lists others to select
  // with it or not.
  commit: (
    { ranged, others, moves, groups }: { ranged: boolean; others: boolean } & RowWays,
    mac: boolean,
  ): Hint[] => [
    ...along("commit", ["down", "up"], moves, "Move", mac),
    ...keyed("commit", ["into"], "Diff", mac),
    ...(others ? keyed("commit", ["selectDown", "selectUp"], "Select", mac) : []),
    ...keyed("commit", ["none"], ranged ? "One commit" : "All commits", mac),
    ...reviewing(mac),
    ...along("commit", ["groupDown", "groupUp"], groups, "Group", mac),
    ...elsewhere(mac),
  ],
  // The row of the uncommitted changes, at the top of Commits.
  uncommitted: ({ moves, groups }: RowWays, mac: boolean): Hint[] => [
    ...along("commit", ["down", "up"], moves, "Move", mac),
    ...keyed("commit", ["into"], "Diff", mac),
    ...reviewing(mac),
    ...along("commit", ["groupDown", "groupUp"], groups, "Group", mac),
    ...elsewhere(mac),
  ],
  // The row that lists more of a group's commits.
  moreCommits: ({ moves, groups }: RowWays, mac: boolean): Hint[] => [
    { keys: chordText({ key: "Enter" }, mac), does: "Show more" },
    ...along("commit", ["down", "up"], moves, "Move", mac),
    ...reviewing(mac),
    ...along("commit", ["groupDown", "groupUp"], groups, "Group", mac),
    ...elsewhere(mac),
  ],
  // The filter, empty or not, whose list has a first file to move to or not.
  filterInput: ({ empty, first }: { empty: boolean; first: boolean }, mac: boolean): Hint[] => [
    ...(first ? keyed("filter", ["first"], "First file", mac) : []),
    ...keyed("filter", ["clear"], empty ? "File list" : "Clear", mac),
    ...keyed("panel", ["find"], "Find", mac),
  ],
};
