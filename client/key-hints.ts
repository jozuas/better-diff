import { buttonOf } from "./actions";
import type { Action, ItemFace } from "./actions";
import { chordsOf, chordText } from "./keymap";
import type { Command, CommandIn, Place } from "./keymap";
import type { MarkingText } from "./marks";
import type { KeptBase } from "./picker";
import { discardReview } from "./questions";
import { actionCommand } from "./shortcuts";
import type { Bar, Level } from "./shortcuts";
import type { SidebarTab } from "./tab-state";

// What some keys act on, which the panel has or not: a comment or a reply pending that a diff
// shows, or another than the one with focus, a thread of the pull request that isn't resolved, with
// a line here, or another than the one with focus, or such threads wherever they are, a review, of
// either, one sent that can be restored, a commit to go to, what the base and the head are picked
// of, and swapped, or swapped back, and each of the sidebar's tabs that a key shows, but for the one
// that shows already.
export type Needed =
  | "comments"
  | "otherComments"
  | "threads"
  | "otherThreads"
  | "unresolved"
  | "review"
  | "sent"
  | "steps"
  | "picks"
  | "swaps"
  | "swapsBack"
  | SidebarTab;

// Keys, as they're written, and what they do there, in a word or two.
export interface Hint {
  keys: string;
  does: string;
  // What the panel has while they do it, where they only do it then.
  needs?: Needed;
  // The button they press, where they press one, which may ask before it does it.
  button?: string;
}

// The actions keys run, on a bar's buttons.
export type Acted = Pick<Bar, "bar"> & {
  actions: readonly Pick<Action, "operation" | "label">[];
};

// One hint, of what the first key of each of the commands does in the place, if any has a key
// there.
export function hinted(
  place: Place,
  commands: readonly Command[],
  does: string,
  mac: boolean,
): Hint[] {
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
export function keyed<In extends Place>(
  place: In,
  commands: readonly CommandIn<In>[],
  does: string,
  mac: boolean,
): Hint[] {
  return hinted(place, commands, does, mac);
}

// The hints, of keys that press the button.
function pressing(button: string, hints: readonly Hint[]): Hint[] {
  return hints.map(({ keys, does }) => ({ keys, does, button }));
}

// The key of each of the actions at the level in the place, as its button teaches it, Enter's
// before Backspace's, with what it acts on after its name where the name doesn't say.
export function acting(
  place: Place,
  level: Level,
  acted: Acted | undefined,
  mac: boolean,
  on = "",
): Hint[] {
  return (
    acted?.actions
      .toSorted((action, other) => discards(action) - discards(other))
      .flatMap((action) =>
        pressing(
          buttonOf(acted.bar, action),
          hinted(place, [actionCommand(action, level)], `${action.label}${on}`, mac),
        ),
      ) ?? []
  );
}

// The hints, of keys that do that while the panel has what they act on.
export function needing(needs: Needed, hints: readonly Hint[]): Hint[] {
  return hints.map(({ keys, does }) => ({ keys, does, needs }));
}

// The key that swaps the two compared back, while they're swapped, and those a review goes on by, from
// anywhere in the panel, while there's something to go to: the one that opens it, and those that move
// through the pull request's threads and the comments pending, as from one of either, to another.
export function reviewing(
  mac: boolean,
  { threads = "threads", comments = "comments" }: { threads?: Needed; comments?: Needed } = {},
): Hint[] {
  return [
    ...needing("swapsBack", keyed("panel", ["swap"], "Swap back", mac)),
    ...needing("review", keyed("panel", ["review"], "Review", mac)),
    ...needing(threads, keyed("panel", ["nextThread"], "Threads", mac)),
    ...needing(comments, keyed("panel", ["nextComment"], "Comments", mac)),
  ];
}

// The other keys that work anywhere in the panel: while there are any, those that send the pull
// request's threads to an agent, restore the review last sent, and show the pull request, those
// that filter and find, those that show the sidebar's other tabs, and hide the sidebar, and then
// those that pick what's compared.
export function elsewhere(mac: boolean): Hint[] {
  return [
    ...needing("unresolved", keyed("panel", ["sendThreads"], "Send threads", mac)),
    ...needing("sent", keyed("panel", ["restore"], "Restore", mac)),
    ...needing("pull", keyed("panel", ["pull"], "Pull request", mac)),
    ...keyed("panel", ["filter"], "Filter", mac),
    ...keyed("panel", ["find"], "Find", mac),
    ...needing("files", keyed("panel", ["files"], "Files", mac)),
    ...needing("commits", keyed("panel", ["commits"], "Commits", mac)),
    ...needing("steps", keyed("panel", ["olderCommit", "newerCommit"], "Commit", mac)),
    ...keyed("panel", ["sidebar"], "Sidebar", mac),
    ...needing("picks", keyed("panel", ["base"], "Base", mac)),
    ...needing("picks", keyed("panel", ["head"], "Head", mac)),
    ...needing("swaps", keyed("panel", ["swap"], "Swap", mac)),
  ];
}

// The hints without those of the key that swaps the two compared, where it does something else, as with
// focus on a thread, which it replies to.
export function withoutSwap(hints: readonly Hint[]): Hint[] {
  return hints.filter(({ needs }) => needs !== "swaps" && needs !== "swapsBack");
}

// The key that takes back the question a button asks.
export function keeping(mac: boolean): Hint[] {
  return keyed("question", ["cancel"], "Keep", mac);
}

const lists: Record<SidebarTab, string> = {
  files: "File list",
  commits: "Commit list",
  pull: "Pull request",
};

// What a key that moves focus to the sidebar is said to move it to, by which of its tabs shows, if
// it has them: what the tab lists, and without tabs the files, as all it lists then.
export function listOf(tab: SidebarTab | undefined): string {
  return tab === undefined ? lists.files : lists[tab];
}

// What a bar's keys move focus out to: what the sidebar's tab that shows lists, if it has tabs.
export interface BarKeys {
  list: SidebarTab | undefined;
}

// What V does to the file whose bar or row it is, or to those selected with it, where it can be marked as
// reviewed.
export interface MarkKeys {
  mark: MarkingText | undefined;
}

// What a thread's keys do, as GitHub lets the viewer: reply to it, and resolve it, or unresolve it.
export interface ThreadActions {
  canReply: boolean;
  canResolve: boolean;
  isResolved: boolean;
  // Opens the agent it was sent to, where there's one to.
  onAgent: (() => void) | undefined;
}

// The keys that reply to a thread, and resolve or unresolve it, in the place, where they can be, that
// sends it to an agent, and that opens the one it was sent to.
export function onThread(
  place: "thread" | "threadItem",
  { canReply, canResolve, isResolved, onAgent }: ThreadActions,
  mac: boolean,
): Hint[] {
  return [
    ...(canReply ? hinted(place, ["reply"], "Reply", mac) : []),
    ...(canResolve ? hinted(place, ["resolve"], isResolved ? "Unresolve" : "Resolve", mac) : []),
    ...hinted(place, ["send"], "Send to agent", mac),
    ...(onAgent === undefined ? [] : hinted(place, ["openAgent"], "Open agent", mac)),
  ];
}

// The key that marks the file as reviewed, or unmarks it, in the place, while it can be.
export function marking(
  place: "row" | "bar" | "lines" | "underLine",
  { mark }: MarkKeys,
  mac: boolean,
): Hint[] {
  return mark === undefined ? [] : hinted(place, ["reviewed"], mark, mac);
}

// The keys that act on the file whose diff has what focus is on under a line.
export function onItsFile(file: MarkKeys, mac: boolean): Hint[] {
  return [
    ...marking("underLine", file, mac),
    ...keyed("underLine", ["fileDown", "fileUp"], "File", mac),
  ];
}

// The keys that work from anywhere in the review: those that press its buttons, and Escape, by what it does.
export interface InReview {
  submits: readonly Hint[];
  leaves: string;
}

// What a comment or a reply that's listed has: what Enter does with it, the button that deletes it,
// whether a diff shows it, and what it's in, unless that's the sidebar.
interface ReviewItem {
  does?: ItemFace["does"];
  button: string;
  shows: boolean;
  review: InReview | undefined;
}

// The keys that discard the review, from what it lists, and close it.
function leavingReview({ leaves }: InReview, mac: boolean): Hint[] {
  return [
    ...pressing(discardReview, keyed("reviewItem", ["discardReview"], "Discard review", mac)),
    { keys: chordText({ key: "Escape" }, mac), does: leaves },
  ];
}

// The keys that work with focus in each place, on a Mac or another computer, and what each does
// there: those that run its actions, as its buttons name them, with File after the name of one on
// all of a file where others act on a part of it, and then those that move focus from it.
export const hintsIn = {
  // A file's row, with its actions, where its group lists others to select with it or not.
  row: (
    { part, others, ...file }: { part: Acted; others: boolean } & MarkKeys,
    mac: boolean,
  ): Hint[] => [
    ...acting("row", "part", part, mac),
    ...marking("row", file, mac),
    ...keyed("row", ["down", "up"], "Move", mac),
    ...keyed("row", ["into"], "Diff", mac),
    ...reviewing(mac),
    ...(others ? keyed("row", ["selectDown", "selectUp"], "Select", mac) : []),
    ...keyed("row", ["groupDown", "groupUp"], "Group", mac),
    ...elsewhere(mac),
  ],
  // A group's heading, with its actions, while it has any, where the sidebar lists other groups or not.
  heading: (
    { file, expanded, others }: { file: Acted | undefined; expanded: boolean; others: boolean },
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
    ...reviewing(mac),
    ...(others ? keyed("heading", ["groupDown", "groupUp"], "Group", mac) : []),
    ...elsewhere(mac),
  ],
  // A commit's row, which a range of commits selected has or not, where its group lists others to select
  // with it or not.
  commit: ({ ranged, others }: { ranged: boolean; others: boolean }, mac: boolean): Hint[] => [
    ...keyed("commit", ["down", "up"], "Move", mac),
    ...keyed("commit", ["into"], "Diff", mac),
    ...(others ? keyed("commit", ["selectDown", "selectUp"], "Select", mac) : []),
    ...keyed("commit", ["none"], ranged ? "One commit" : "All commits", mac),
    ...reviewing(mac),
    ...keyed("commit", ["groupDown", "groupUp"], "Group", mac),
    ...elsewhere(mac),
  ],
  // The row of the uncommitted changes, at the top of Commits.
  uncommitted: (mac: boolean): Hint[] => [
    ...keyed("commit", ["down", "up"], "Move", mac),
    ...keyed("commit", ["into"], "Diff", mac),
    ...reviewing(mac),
    ...keyed("commit", ["groupDown", "groupUp"], "Group", mac),
    ...elsewhere(mac),
  ],
  // The row that lists more of a group's commits.
  moreCommits: (mac: boolean): Hint[] => [
    { keys: chordText({ key: "Enter" }, mac), does: "Show more" },
    ...keyed("commit", ["down", "up"], "Move", mac),
    ...reviewing(mac),
    ...keyed("commit", ["groupDown", "groupUp"], "Group", mac),
    ...elsewhere(mac),
  ],
  // The filter, empty or not, whose list has a first file to move to or not.
  filterInput: ({ empty, first }: { empty: boolean; first: boolean }, mac: boolean): Hint[] => [
    ...(first ? keyed("filter", ["first"], "First file", mac) : []),
    ...keyed("filter", ["clear"], empty ? "File list" : "Clear", mac),
    ...keyed("panel", ["find"], "Find", mac),
  ],
  // A comment or a reply pending under its line, whose button deletes it, and whether it goes to an agent by
  // itself.
  comment: (
    { button, sends, ...file }: { button: string; sends: boolean } & MarkKeys,
    mac: boolean,
  ): Hint[] => [
    ...keyed("comment", ["edit"], "Edit", mac),
    ...pressing(button, keyed("comment", ["delete"], "Delete", mac)),
    ...(sends ? keyed("comment", ["send"], "Send to agent", mac) : []),
    ...needing("otherComments", keyed("comment", ["nextComment", "previousComment"], "Move", mac)),
    ...reviewing(mac, { comments: "otherComments" }),
    ...onItsFile(file, mac),
    ...keyed("comment", ["toLines"], "Lines", mac),
    ...elsewhere(mac),
  ],
  // Where a comment or a reply is written, by what its button that saves it says, and whether it asks
  // before it's left, and by the one that saves a reply otherwise, where there's one.
  editor: (
    saves: string,
    asks: boolean,
    mac: boolean,
    otherwise?: { command: CommandIn<"reply">; does: string },
  ): Hint[] => [
    { keys: chordText({ key: "Enter" }, mac), does: saves },
    ...(otherwise === undefined ? [] : keyed("reply", [otherwise.command], otherwise.does, mac)),
    { keys: chordText({ key: "Enter", shift: true }, mac), does: "New line" },
    { keys: chordText({ key: "Escape" }, mac), does: asks ? "Discard draft" : "Cancel" },
  ],
  // A comment or a reply that's listed, whose button deletes it, which a diff shows or not: in the
  // review, whose keys work there too, or in the sidebar, where those that work anywhere in the panel do.
  reviewItem: ({ does = "Edit", button, shows, review }: ReviewItem, mac: boolean): Hint[] => [
    ...keyed("reviewItem", ["edit"], does, mac),
    ...pressing(button, keyed("reviewItem", ["delete"], "Delete", mac)),
    ...(review?.submits ?? []),
    ...keyed("reviewItem", ["down", "up"], "Move", mac),
    ...(shows ? keyed("reviewItem", ["show"], "Diff", mac) : []),
    ...(review === undefined ? [...reviewing(mac), ...elsewhere(mac)] : leavingReview(review, mac)),
  ],
  // What's being written, as the review lists it, with the same.
  unsavedItem: (review: InReview, mac: boolean): Hint[] => [
    ...keyed("reviewItem", ["edit"], "Go on writing", mac),
    ...review.submits,
    ...keyed("reviewItem", ["down", "up"], "Move", mac),
    ...leavingReview(review, mac),
  ],
  // The find bar, by whether what it finds has any match.
  findBar: (matches: boolean, mac: boolean): Hint[] => [
    ...(matches
      ? [...keyed("find", ["next"], "Next", mac), ...keyed("find", ["previous"], "Previous", mac)]
      : []),
    ...keyed("find", ["matchCase"], "Match case", mac),
    ...keyed("find", ["close"], "Close", mac),
  ],
  // A picker of the base or the head, with focus in its field, by how many rows it has, and what keeping
  // the active one's branch as the base does, if it can be kept.
  picker: (rows: number, kept: KeptBase | undefined, mac: boolean): Hint[] => [
    ...(rows > 1 ? keyed("picker", ["down", "up"], "Move", mac) : []),
    ...(rows > 0 ? [{ keys: chordText({ key: "Enter" }, mac), does: "Pick" }] : []),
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
    ...reviewing(mac),
    ...elsewhere(mac),
  ],
};
