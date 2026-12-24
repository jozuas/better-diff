import { createContext } from "react";

import { viewSettings } from "../shared/settings";
import { fileActions, hunkActions, lineActions } from "./actions";
import type { Action } from "./actions";
import type { GroupName } from "./groups";
import { chordsOf, chordText } from "./keymap";
import type { Command, CommandIn, Place } from "./keymap";
import type { KeptBase } from "./picker";
import { actionCommand } from "./shortcuts";
import type { Level } from "./shortcuts";
import type { SidebarTab } from "./tab-state";

// Keys, as they're written, and what they do there, in a word or two.
export interface Hint {
  keys: string;
  does: string;
  // Whether they only do it while comments are pending.
  pending?: true;
}

type Actions = readonly Pick<Action, "operation" | "label">[];

// One hint, of what the first key of each of the commands does in the place, if any has a key
// there.
function hinted(place: Place, commands: readonly Command[], does: string, mac: boolean): Hint[] {
  const keys = commands
    .flatMap((command) => chordsOf(place, command, mac).slice(0, 1))
    .map((chord) => chordText(chord, mac));

  return keys.slice(0, 1).map(() => ({ keys: keys.join(" "), does }));
}

// 1 for an action that discards, which Backspace runs, and 0 for another, which Enter does.
function discards({ operation }: Pick<Action, "operation">): number {
  return operation === "discard" ? 1 : 0;
}

// What the first key of each of the place's commands does there.
function keyed<In extends Place>(
  place: In,
  commands: readonly CommandIn<In>[],
  does: string,
  mac: boolean,
): Hint[] {
  return hinted(place, commands, does, mac);
}

// The key of each of the actions at the level in the place, as its button teaches it, Enter's
// before Backspace's, with what it acts on after its name where the name doesn't say.
function acting(
  place: Place,
  level: Level,
  actions: Actions | undefined,
  mac: boolean,
  on = "",
): Hint[] {
  return (actions ?? [])
    .toSorted((action, other) => discards(action) - discards(other))
    .flatMap((action) =>
      hinted(place, [actionCommand(action, level)], `${action.label}${on}`, mac),
    );
}

// The keys that move through the comments pending, and open the review of them, from anywhere in the
// panel, while any is.
function pendingHints(mac: boolean): Hint[] {
  return [
    ...keyed("panel", ["nextComment"], "Comments", mac),
    ...keyed("panel", ["review"], "Review", mac),
  ].map(({ keys, does }) => ({ keys, does, pending: true }));
}

// The keys that work anywhere in the panel: while comments are pending, those that act on
// them, those that filter and find, those that show the sidebar's tabs, and hide the sidebar, and
// then those that pick what's compared.
function anywhere(mac: boolean): Hint[] {
  return [
    ...pendingHints(mac),
    ...keyed("panel", ["filter"], "Filter", mac),
    ...keyed("panel", ["find"], "Find", mac),
    ...keyed("panel", ["files"], "Files", mac),
    ...keyed("panel", ["commits"], "Commits", mac),
    ...keyed("panel", ["sidebar"], "Sidebar", mac),
    ...keyed("panel", ["base"], "Base", mac),
    ...keyed("panel", ["head"], "Head", mac),
    ...keyed("panel", ["swap"], "Swap", mac),
  ];
}

// What a key that moves focus to the sidebar is said to move it to, by which of its tabs shows, if
// it has them: what the tab lists, and without tabs the files, as all it lists then.
function listOf(tab: SidebarTab | undefined): string {
  return tab === "commits" ? "Commit list" : "File list";
}

// What a bar's keys move focus out to: what the sidebar's tab that shows lists, if it has tabs.
interface BarKeys {
  list: SidebarTab | undefined;
}

// Whether the file whose bar or row it is can be marked as reviewed.
interface MarkKeys {
  markable: boolean;
}

// What a file's bar's keys act on: its actions, once its diff is read, and what E does there, if
// anything.
interface FileBarKeys extends BarKeys, MarkKeys {
  part: Actions | undefined;
  more: string | undefined;
}

// What a hunk's or a mode change's bar's keys act on: its actions, and its file's.
interface PartKeys extends MarkKeys {
  part: Actions;
  file: Actions;
}

type PartBarKeys = PartKeys & BarKeys;

// What a hunk's selected lines' keys act on: whether they show side by side, and whether a comment
// can be on any of them.
interface LineKeys {
  sideBySide: boolean;
  commentable: boolean;
}

// What a hunk's keys act on: whether lines in it are selected, and those.
interface HunkKeys extends BarKeys, MarkKeys, LineKeys {
  selected: boolean;
}

// The key that marks the file as reviewed, in the place, while it can be.
function marking(place: "row" | "bar" | "lines", { markable }: MarkKeys, mac: boolean): Hint[] {
  return markable ? hinted(place, ["reviewed"], "Reviewed", mac) : [];
}

// The keys that move focus from a bar.
function fromBar(list: SidebarTab | undefined, mac: boolean): Hint[] {
  return [
    ...keyed("bar", ["down", "up"], "Move", mac),
    ...keyed("bar", ["fileDown", "fileUp"], "File", mac),
    ...keyed("bar", ["out"], listOf(list), mac),
    ...anywhere(mac),
  ];
}

// The keys that work with focus in each place, on a Mac or another computer, and what each does
// there: those that run its actions, as its buttons name them, with File after the name of one on
// all of a file where others act on a part of it, and then those that move focus from it.
export const hintsIn = {
  // A file's row, with its actions.
  row: ({ part, ...file }: { part: Actions } & MarkKeys, mac: boolean): Hint[] => [
    ...acting("row", "part", part, mac),
    ...marking("row", file, mac),
    ...keyed("row", ["down", "up"], "Move", mac),
    ...keyed("row", ["into"], "Diff", mac),
    ...keyed("row", ["selectDown", "selectUp"], "Select", mac),
    ...keyed("row", ["groupDown", "groupUp"], "Group", mac),
    ...anywhere(mac),
  ],
  // A group's heading, with its actions, while it has any.
  heading: (
    { file, expanded }: { file: Actions | undefined; expanded: boolean },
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
    ...keyed("heading", ["down", "up"], "Move", mac),
    ...keyed("heading", ["groupDown", "groupUp"], "Group", mac),
    ...anywhere(mac),
  ],
  // A commit's row, which a range of commits selected has or not.
  commit: (ranged: boolean, mac: boolean): Hint[] => [
    ...keyed("commit", ["down", "up"], "Move", mac),
    ...keyed("commit", ["into"], "Diff", mac),
    ...keyed("commit", ["selectDown", "selectUp"], "Select", mac),
    ...keyed("commit", ["none"], ranged ? "One commit" : "All commits", mac),
    ...keyed("commit", ["groupDown", "groupUp"], "Group", mac),
    ...anywhere(mac),
  ],
  // The row of the uncommitted changes, at the top of Commits.
  uncommitted: (mac: boolean): Hint[] => [
    ...keyed("commit", ["down", "up"], "Move", mac),
    ...keyed("commit", ["into"], "Diff", mac),
    ...keyed("commit", ["groupDown", "groupUp"], "Group", mac),
    ...anywhere(mac),
  ],
  // The row that lists more of a group's commits.
  moreCommits: (mac: boolean): Hint[] => [
    { keys: chordText({ key: "Enter" }, mac), does: "Show more" },
    ...keyed("commit", ["down", "up"], "Move", mac),
    ...keyed("commit", ["groupDown", "groupUp"], "Group", mac),
    ...anywhere(mac),
  ],
  // The filter, empty or not.
  filterInput: (empty: boolean, mac: boolean): Hint[] => [
    ...keyed("filter", ["first"], "First file", mac),
    ...keyed("filter", ["clear"], empty ? "File list" : "Clear", mac),
    ...keyed("panel", ["find"], "Find", mac),
  ],
  fileBar: ({ part, more, list, markable }: FileBarKeys, mac: boolean): Hint[] => [
    ...acting("bar", "part", part, mac),
    ...marking("bar", { markable }, mac),
    ...(more === undefined ? [] : keyed("bar", ["more"], more, mac)),
    ...fromBar(list, mac),
  ],
  modeBar: ({ part, file, list, markable }: PartBarKeys, mac: boolean): Hint[] => [
    ...acting("bar", "part", part, mac),
    ...acting("bar", "file", file, mac, " File"),
    ...marking("bar", { markable }, mac),
    ...fromBar(list, mac),
  ],
  // A hunk's bar, or its selected lines while it has any, by its file's group.
  hunk: (
    group: GroupName,
    { selected, list, markable, ...lines }: HunkKeys,
    mac: boolean,
  ): Hint[] =>
    selected
      ? hintsIn.lines(
          { part: lineActions[group], file: fileActions[group], markable, ...lines },
          mac,
        )
      : hintsIn.hunkBar(
          { part: hunkActions[group], file: fileActions[group], list, markable },
          mac,
        ),
  hunkBar: ({ part, file, list, markable }: PartBarKeys, mac: boolean): Hint[] => [
    ...acting("bar", "part", part, mac),
    ...acting("bar", "file", file, mac, " File"),
    ...marking("bar", { markable }, mac),
    ...keyed("bar", ["into"], "Lines", mac),
    ...keyed("bar", ["more"], "Lines above", mac),
    ...keyed("bar", ["moreFile"], "Entire file", mac),
    ...fromBar(list, mac),
  ],
  // A hunk's selected lines, side by side or inline, which a comment can be on or not.
  lines: (
    { part, file, sideBySide, markable, commentable }: PartKeys & LineKeys,
    mac: boolean,
  ): Hint[] => [
    ...acting("lines", "part", part, mac),
    ...(commentable ? keyed("lines", ["comment"], "Comment", mac) : []),
    ...keyed("lines", ["extendDown", "extendUp"], "Select", mac),
    ...keyed("lines", ["down", "up"], "Move", mac),
    ...(sideBySide ? keyed("lines", ["left", "right"], "Side", mac) : []),
    ...keyed("lines", ["leave"], "Hunk", mac),
    ...acting("lines", "file", file, mac, " File"),
    ...marking("lines", { markable }, mac),
    ...keyed("lines", ["more"], "Lines above", mac),
    ...keyed("lines", ["moreFile"], "Entire file", mac),
    ...anywhere(mac),
  ],
  // A comment pending under its line.
  comment: (mac: boolean): Hint[] => [
    ...keyed("comment", ["edit"], "Edit", mac),
    ...keyed("comment", ["delete"], "Delete", mac),
    ...keyed("comment", ["nextComment", "previousComment"], "Move", mac),
    ...keyed("comment", ["toLines"], "Lines", mac),
    ...anywhere(mac),
  ],
  // A comment the review lists.
  reviewItem: (mac: boolean): Hint[] => [
    ...keyed("reviewItem", ["edit"], "Edit", mac),
    ...keyed("reviewItem", ["delete"], "Delete", mac),
    ...keyed("reviewItem", ["discardReview"], "Discard review", mac),
    ...keyed("reviewItem", ["down", "up"], "Move", mac),
    ...keyed("reviewItem", ["show"], "Diff", mac),
  ],
  findBar: (mac: boolean): Hint[] => [
    ...keyed("find", ["next"], "Next", mac),
    ...keyed("find", ["previous"], "Previous", mac),
    ...keyed("find", ["matchCase"], "Match case", mac),
    ...keyed("find", ["close"], "Close", mac),
  ],
  // A picker of the base or the head, with focus in its field, by what keeping the active row's
  // branch as the base does, if it can be kept.
  picker: (kept: KeptBase | undefined, mac: boolean): Hint[] => [
    ...keyed("picker", ["down", "up"], "Move", mac),
    { keys: chordText({ key: "Enter" }, mac), does: "Pick" },
    ...(kept === undefined
      ? []
      : keyed("picker", ["keep"], kept.base === null ? "Forget" : "Keep for branch", mac)),
    { keys: chordText({ key: "Escape" }, mac), does: "Close" },
  ],
  // Nowhere in the panel that keys act on, where the arrows move focus to what the sidebar lists,
  // or while it's hidden, into the diff.
  nowhere: (
    { list, hidden }: { list: SidebarTab | undefined; hidden: boolean },
    mac: boolean,
  ): Hint[] => [
    ...keyed("nowhere", ["open"], hidden ? "Diff" : listOf(list), mac),
    ...anywhere(mac),
  ],
};

// The hints the panel shows: those of the place focus is in, by what showed them, and what hears
// them change.
export interface KeyHints {
  // Shows the hints of the owner with the id, in place of any others.
  show: (owner: string, shown: readonly Hint[]) => void;
  // Shows none, if the hints shown are those of the owner with the id.
  hide: (owner: string) => void;
  // The hints shown, the same list until they change.
  state: () => readonly Hint[];
  // Calls the listener each time the hints change, until the returned function is called.
  subscribe: (listener: () => void) => () => void;
}

// The hints that hold as comments are pending or not.
export function hintsWhile(pending: boolean, hints: readonly Hint[]): readonly Hint[] {
  return pending ? hints : hints.filter((hint) => hint.pending !== true);
}

const none: readonly Hint[] = [];

function written(shown: readonly Hint[]): string {
  return shown.map(({ keys, does }) => `${keys}\t${does}`).join("\n");
}

export function keyHints(): KeyHints {
  let shownBy: string | undefined;
  let shown = none;
  const listeners = new Set<() => void>();

  function tell(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  return {
    show: (owner, next) => {
      if (shownBy !== owner || written(shown) !== written(next)) {
        shownBy = owner;
        shown = next;
        tell();
      }
    },
    hide: (owner) => {
      if (shownBy === owner) {
        shownBy = undefined;
        shown = none;
        tell();
      }
    },
    state: () => shown,
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// Whether the panel shows its strip of keys, as the settings say, and until they do, as they start.
export const KeysShownContext = createContext(viewSettings.schema.parse({}).showKeys);

// Which of the sidebar's tabs shows, while it has them, which the hints name what it lists by.
export const ListShownContext = createContext<SidebarTab | undefined>(undefined);

// The panel's, which the places focus is in show their hints with.
export const KeyHintsContext = createContext(keyHints());
