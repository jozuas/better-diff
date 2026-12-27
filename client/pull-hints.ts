import { anywhere, hinted, keyed, onThread } from "./key-hints";
import type { Hint, ThreadActions } from "./key-hints";
import { chordText } from "./keymap";

// What a listed thread's keys act on: whether it's unfolded, where it unfolds there, as no diff shows it.
interface ThreadItemKeys extends ThreadActions {
  unfolded: boolean | undefined;
}

// What else the sidebar lists of a pull request: what Enter does on it, if anything, whether it's
// unfolded, where it unfolds, and whether it has a page on GitHub.
interface PullItemKeys {
  enter?: string;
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

// The key that opens it on GitHub.
function onGitHub(place: Listed, mac: boolean): Hint[] {
  return hinted(place, ["onGitHub"], "GitHub", mac);
}

// The keys that move focus through what the sidebar lists of the pull request.
function through(place: Listed, mac: boolean): Hint[] {
  return [
    ...hinted(place, ["down", "up"], "Move", mac),
    ...hinted(place, ["groupDown", "groupUp"], "Section", mac),
    ...anywhere(mac),
  ];
}

// The keys that work with focus in each place in the pull request's tab, as `hintsIn` has those of the
// others.
export const pullHintsIn = {
  // A thread, which a diff shows or not.
  thread: (thread: ThreadItemKeys, mac: boolean): Hint[] => [
    ...onThread("threadItem", thread, mac),
    ...(thread.unfolded === undefined
      ? hinted("threadItem", ["show"], "Diff", mac)
      : folding("threadItem", thread.unfolded, mac)),
    ...onGitHub("threadItem", mac),
    ...through("threadItem", mac),
  ],
  // A section's heading.
  heading: (expanded: boolean, mac: boolean): Hint[] => [
    ...(expanded
      ? hinted("pullItem", ["fold"], "Collapse", mac)
      : hinted("pullItem", ["unfold"], "Expand", mac)),
    ...through("pullItem", mac),
  ],
  // The pull request's bar, whose overview has parts to move focus to, and a page to open, once it's read.
  bar: (isRead: boolean, mac: boolean): Hint[] => [
    { keys: chordText({ key: "Enter" }, mac), does: "Open" },
    ...(isRead
      ? [...hinted("pullItem", ["unfold"], "Overview", mac), ...onGitHub("pullItem", mac)]
      : []),
    ...through("pullItem", mac),
  ],
  // What else there is.
  item: ({ enter, unfolded, onGitHub: linked }: PullItemKeys, mac: boolean): Hint[] => [
    ...(enter === undefined ? [] : [{ keys: chordText({ key: "Enter" }, mac), does: enter }]),
    ...folding("pullItem", unfolded, mac),
    ...(linked ? onGitHub("pullItem", mac) : []),
    ...through("pullItem", mac),
  ],
  // The note threads are sent to an agent with, over the agents to choose from.
  sendNote: (mac: boolean): Hint[] => [
    { keys: chordText({ key: "Enter" }, mac), does: "Send" },
    ...keyed("sendNote", ["down", "up"], "Agent", mac),
    { keys: chordText({ key: "Enter", shift: true }, mac), does: "New line" },
    { keys: chordText({ key: "Escape" }, mac), does: "Close" },
  ],
};
