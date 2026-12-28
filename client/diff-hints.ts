import { acting, along, elsewhere, keyed, listOf, marking, reviewing } from "./key-hints";
import type { Acted, BarKeys, Hint, MarkKeys } from "./key-hints";
import type { Side } from "./side-by-side";
import type { SidebarTab } from "./tab-state";
import type { Way } from "./ways";

// Which ways keys move focus on, to a bar, or in lines selected, to a line, and to a file's bar.
interface Moves {
  moves: readonly Way[];
  files: readonly Way[];
}

// What a file's bar's keys act on: its actions, once its diff is read, and what E does there, if anything.
interface FileBarKeys extends BarKeys, MarkKeys, Moves {
  part: Acted | undefined;
  more: string | undefined;
}

// What a hunk's or a mode change's bar's keys act on: its actions, or its selected lines', and its
// file's.
interface PartKeys extends BarKeys, MarkKeys, Moves {
  part: Acted;
  file: Acted | undefined;
}

// What more a hunk's keys do: whether E shows or hides unchanged lines above it, and whether the file
// has any, which ⇧E does.
interface HunkKeys extends PartKeys {
  more: boolean;
  moreFile: boolean;
}

// The same with focus in its bar, and whether it's taller than the view, which keys then scroll to read on.
interface HunkBarKeys extends HunkKeys {
  isTall: boolean;
}

// What a hunk's selected lines' keys act on: whether a comment can be on any of them, whether there are
// others in the hunk to select with them, and the other side, side by side, where it has any.
export interface LineKeys {
  commentable: boolean;
  widens: boolean;
  crosses: Side | undefined;
}

// The keys that cross to the other side, where that has lines, and that go back to the hunk, as the one
// that would cross from the new side does from the old.
function sideways(crosses: Side | undefined, mac: boolean): Hint[] {
  if (crosses === "new") {
    return [
      ...keyed("lines", ["right"], "Side", mac),
      ...keyed("lines", ["left", "leave"], "Hunk", mac),
    ];
  }

  return [
    ...(crosses === undefined ? [] : keyed("lines", ["left"], "Side", mac)),
    ...keyed("lines", ["leave"], "Hunk", mac),
  ];
}

// The keys that move focus from a bar out of its file, and then those that work anywhere.
function outOf(list: SidebarTab | undefined, mac: boolean): Hint[] {
  return [...keyed("bar", ["out"], listOf(list), mac), ...elsewhere(mac)];
}

// The keys that show the unchanged lines around a hunk, or hide them, with focus in the hunk's bar, or
// in its lines.
function unchangedKeys(
  place: "bar" | "lines",
  { more, moreFile }: Pick<HunkKeys, "more" | "moreFile">,
  mac: boolean,
): Hint[] {
  return [
    ...(more ? keyed(place, ["more"], "Lines above", mac) : []),
    ...(moreFile ? keyed(place, ["moreFile"], "Entire file", mac) : []),
  ];
}

// The keys that work with focus in each place in a diff, as `hintsIn` has those of the others: those that
// run its actions, and move focus through it, then those a review goes on by, and then those that act on
// all of its file, with File after their name, and that show more of it.
export const diffHintsIn = {
  fileBar: ({ part, more, list, moves, files, ...file }: FileBarKeys, mac: boolean): Hint[] => [
    ...acting("bar", "part", part, mac),
    ...marking("bar", file, mac),
    ...(more === undefined ? [] : keyed("bar", ["more"], more, mac)),
    ...along("bar", ["down", "up"], moves, "Move", mac),
    ...reviewing(mac),
    ...along("bar", ["fileDown", "fileUp"], files, "File", mac),
    ...outOf(list, mac),
  ],
  modeBar: ({ part, file, list, mark, moves, files }: PartKeys, mac: boolean): Hint[] => [
    ...acting("bar", "part", part, mac),
    ...along("bar", ["down", "up"], moves, "Move", mac),
    ...reviewing(mac),
    ...marking("bar", { mark }, mac),
    ...acting("bar", "file", file, mac, " File"),
    ...along("bar", ["fileDown", "fileUp"], files, "File", mac),
    ...outOf(list, mac),
  ],
  hunkBar: (
    { part, file, list, mark, moves, files, isTall, ...unchanged }: HunkBarKeys,
    mac: boolean,
  ): Hint[] => [
    ...acting("bar", "part", part, mac),
    ...keyed("bar", ["into"], "Lines", mac),
    ...along("bar", ["down", "up"], moves, "Move", mac),
    ...(isTall ? keyed("view", ["pageDown"], "Page down", mac) : []),
    ...reviewing(mac),
    ...marking("bar", { mark }, mac),
    ...acting("bar", "file", file, mac, " File"),
    ...unchangedKeys("bar", unchanged, mac),
    ...along("bar", ["fileDown", "fileUp"], files, "File", mac),
    ...outOf(list, mac),
  ],
  // A hunk's selected lines.
  lines: (
    { part, file, mark, moves, files, ...unchanged }: Omit<HunkKeys, "list">,
    { commentable, widens, crosses }: LineKeys,
    mac: boolean,
  ): Hint[] => [
    ...acting("lines", "part", part, mac),
    ...(commentable ? keyed("lines", ["comment"], "Comment", mac) : []),
    ...along("lines", ["down", "up"], moves, "Move", mac),
    ...reviewing(mac),
    ...(widens ? keyed("lines", ["extendDown", "extendUp"], "Select", mac) : []),
    ...sideways(crosses, mac),
    ...marking("lines", { mark }, mac),
    ...acting("lines", "file", file, mac, " File"),
    ...unchangedKeys("lines", unchanged, mac),
    ...along("lines", ["fileDown", "fileUp"], files, "File", mac),
    ...elsewhere(mac),
  ],
};
