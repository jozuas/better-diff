import type { Command, KeyPress } from "./keymap";

// The commands that run once however long their key is held down, as an action does, while a move
// runs again and again, but for one to another comment, thread or commit, which may open diffs:
// holding Backspace would confirm a discard.
const once: ReadonlySet<Command | undefined> = new Set<Command | undefined>([
  "stage",
  "discard",
  "stageFile",
  "discardFile",
  "reviewed",
  "comment",
  "nextComment",
  "previousComment",
  "nextThread",
  "previousThread",
  "olderCommit",
  "newerCommit",
  "reply",
  "resolve",
  "onGitHub",
  "send",
  "openAgent",
  "sendThreads",
  "edit",
  "delete",
  "show",
  "discardReview",
  "menu",
  "more",
  "moreFile",
  "keep",
  "submit",
  "nextVerdict",
  "previousVerdict",
]);

// Whether the key gives the command held down, which runs only once.
export function isHeld(command: Command | undefined, { repeat }: KeyPress): boolean {
  return repeat && once.has(command);
}
