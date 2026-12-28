import type { FoldedNow } from "./folds";
import { along, elsewhere, hinted, keyed, onThread, reviewing, withoutSwap } from "./key-hints";
import type { Hint, ThreadActions } from "./key-hints";
import { chordText } from "./keymap";
import type { Way } from "./ways";

// Which ways keys move focus on from what the sidebar lists of the pull request: to what's beside it, and
// to a section's heading.
export interface Beside {
  moves: readonly Way[];
  sections: readonly Way[];
}

// What a listed thread's keys act on: whether it's unfolded, where it unfolds there, as no diff shows it,
// and what its comments have folded then.
interface ThreadItemKeys extends ThreadActions, Beside, Pick<FoldedNow, "hasFolded"> {
  unfolded: boolean | undefined;
}

// What else the sidebar lists of a pull request: what Enter does on it, if anything, whether it shows
// diffs that focus can move into, whether it's unfolded, where it unfolds, and whether it has a page on
// GitHub.
interface PullItemKeys extends Beside {
  enter?: string | undefined;
  hasDiff?: boolean;
  unfolded?: boolean | undefined;
  onGitHub: boolean;
}

type Listed = "threadItem" | "pullItem";

const unfolds = { threadItem: "show", pullItem: "unfold" } as const;

// The key that unfolds what's folded there, or folds what's unfolded, where it unfolds.
function folding(place: Listed, unfolded: boolean | undefined, mac: boolean): Hint[] {
  if (unfolded === undefined) {
    return [];
  }

  return unfolded
    ? hinted(place, ["fold"], "Fold", mac)
    : hinted(place, [unfolds[place]], "Unfold", mac);
}

// The keys that move focus through what the sidebar lists of the pull request, those that a review goes on
// by, that open what's listed on GitHub, where it has a page there, and those that work anywhere.
function through(
  place: Listed,
  { moves, sections }: Beside,
  hasPage: boolean,
  mac: boolean,
): Hint[] {
  return [
    ...along(place, ["down", "up"], moves, "Move", mac),
    ...reviewing(mac),
    ...(hasPage ? hinted(place, ["onGitHub"], "GitHub", mac) : []),
    ...along(place, ["groupDown", "groupUp"], sections, "Section", mac),
    ...elsewhere(mac),
  ];
}

// The keys that work with focus in each place in the pull request's tab, as `hintsIn` has those of the
// others.
export const pullHintsIn = {
  // A thread, which a diff shows or not.
  thread: (thread: ThreadItemKeys, mac: boolean): Hint[] => [
    ...onThread("threadItem", thread, mac),
    ...(thread.unfolded === true && thread.hasFolded
      ? hinted("threadItem", ["show"], "Show more", mac)
      : []),
    ...(thread.unfolded === undefined
      ? hinted("threadItem", ["show"], "Diff", mac)
      : folding("threadItem", thread.unfolded, mac)),
    ...withoutSwap(through("threadItem", thread, true, mac)),
  ],
  // A section's heading.
  heading: ({ expanded, ...beside }: { expanded: boolean } & Beside, mac: boolean): Hint[] => [
    ...(expanded
      ? hinted("pullItem", ["fold"], "Collapse", mac)
      : hinted("pullItem", ["unfold"], "Expand", mac)),
    ...through("pullItem", beside, false, mac),
  ],
  // The pull request's bar, whose overview has parts to move focus to, and a page to open, once it's read.
  bar: ({ isRead, ...beside }: { isRead: boolean } & Beside, mac: boolean): Hint[] => [
    { keys: chordText({ key: "Enter" }, mac), does: "Open" },
    ...(isRead ? hinted("pullItem", ["unfold"], "Overview", mac) : []),
    ...through("pullItem", beside, isRead, mac),
  ],
  // What else there is.
  item: (
    { enter, hasDiff = false, unfolded, onGitHub, ...beside }: PullItemKeys,
    mac: boolean,
  ): Hint[] => [
    ...(enter === undefined ? [] : [{ keys: chordText({ key: "Enter" }, mac), does: enter }]),
    ...(hasDiff ? hinted("pullItem", ["unfold"], "Diff", mac) : []),
    ...folding("pullItem", unfolded, mac),
    ...through("pullItem", beside, onGitHub, mac),
  ],
  // The note threads are sent to an agent with, over the agents to choose from, by how many they are.
  sendNote: (agents: number, mac: boolean): Hint[] => [
    { keys: chordText({ key: "Enter" }, mac), does: "Send" },
    ...(agents > 1 ? keyed("sendNote", ["down", "up"], "Agent", mac) : []),
    { keys: chordText({ key: "Enter", shift: true }, mac), does: "New line" },
    { keys: chordText({ key: "Escape" }, mac), does: "Close" },
  ],
};
