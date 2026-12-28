import { isHeld } from "./held-keys";
import { commandOf } from "./keymap";
import type { CommandIn, KeyPress, Place } from "./keymap";

// An element on the page, which may take text typed in it, with what it's marked with.
interface KeyTarget {
  readonly id?: string;
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
  readonly dataset?: Readonly<Record<string, string | undefined>>;
  // A text field's: what's typed in it, and where in it the caret is, or what's selected starts, and ends.
  readonly value?: string;
  readonly selectionStart?: number | null;
  readonly selectionEnd?: number | null;
  readonly getAttribute?: (name: string) => string | null;
}

// A key's event, as the element it's pressed in hears it.
export interface KeyEvent extends Readonly<KeyPress> {
  readonly target: KeyTarget | null;
  // Whether something inside the element handled it.
  readonly defaultPrevented: boolean;
}

const view = "view";

// What a view of the panel that scrolls is marked with, as focus on it is on nothing keys act on.
export const restMark = { rest: view };

// Whether focus is nowhere in the panel that keys act on, given whether it's on the panel itself,
// as after a click on empty space in it, or else on a view of it that scrolls.
export function atRest(target: KeyTarget | null, own: boolean): boolean {
  return own || target?.dataset?.["rest"] === view;
}

// What takes text typed in it.
const textFields = new Set<string | undefined>(["INPUT", "TEXTAREA", "SELECT"]);

// The places that are text fields, whose keys give commands though they're typed into one.
const typedIn: ReadonlySet<Place> = new Set<Place>([
  "filter",
  "find",
  "picker",
  "message",
  "sendNote",
]);

// Whether the element takes text typed in it, as a text field does.
export function takesText(element: KeyTarget | null): boolean {
  return element?.isContentEditable === true || textFields.has(element?.tagName);
}

// Whether a space, pressed with focus on the element, presses it, as a button, or a menu's item.
function isPressable(element: KeyTarget | null): boolean {
  return element?.tagName === "BUTTON" || element?.getAttribute?.("role") === "menuitem";
}

// Whether the key, pressed with focus on what doesn't take text, starts some all the same: it types a
// character, or part of one, as an accent does before its letter, or a key an input method takes, and
// isn't a space that presses what has focus.
export function startsText({
  key,
  target,
  altKey,
  ctrlKey,
  metaKey,
}: Pick<KeyEvent, "key" | "target" | "altKey" | "ctrlKey" | "metaKey">): boolean {
  return (
    !takesText(target) &&
    !(altKey || ctrlKey || metaKey) &&
    (/^.$/u.test(key) || key === "Dead" || key === "Process") &&
    !(key === " " && isPressable(target))
  );
}

// Whether the key, pressed with focus on the element in a view of diffs, scrolls the view: one that the
// browser scrolls it by, but a space that presses what has focus, or that shows another of the find bar's
// matches.
export function scrollsView(event: KeyEvent, mac: boolean): boolean {
  const { key, target } = event;
  const command = commandOf("panel", event, mac);

  return (
    command === "findNext" ||
    command === "findPrevious" ||
    (commandOf("view", event, mac) !== undefined && !(key === " " && isPressable(target)))
  );
}

// Whether the caret is at the end of what's typed in the text field, where ↓ moves it no further,
// rather than before it, or before what's selected.
export function caretAtEnd(element: KeyTarget | null): boolean {
  const { value, selectionStart } = element ?? {};

  return value !== undefined && selectionStart === value.length;
}

// Whether it's at its start, rather than after it, or after what's selected.
export function caretAtStart(element: KeyTarget | null): boolean {
  return element?.selectionEnd === 0;
}

// Whether the key is Enter held down, which would press what's been opened, or asked, since it was
// pressed. With Shift, it types new lines.
export function isHeldEnter({
  key,
  repeat,
  shiftKey,
}: Pick<KeyEvent, "key" | "repeat" | "shiftKey">): boolean {
  return key === "Enter" && repeat && !shiftKey;
}

// Whether the key, pressed with Cmd or Ctrl, types nothing in a text field.
function typesNothing({ ctrlKey, metaKey }: KeyEvent): boolean {
  return ctrlKey || metaKey;
}

// What the key pressed gives in the place, on a Mac or another computer: its command there, or
// "held" for a key held down whose command runs only once, which runs nothing more. Keys typed into
// a text field give commands only in the places that are text fields, but for those with Cmd or
// Ctrl, which type nothing, and one something inside the element handled gives none.
export function heard<In extends Place>(
  place: In,
  event: KeyEvent,
  mac: boolean,
): CommandIn<In> | "held" | undefined {
  const typed = !typedIn.has(place) && takesText(event.target) && !typesNothing(event);
  const command = event.defaultPrevented || typed ? undefined : commandOf(place, event, mac);

  return isHeld(command, event) ? "held" : command;
}

// Whether the key is handled, so that nothing else on the page does anything with it: held down,
// for a command that runs only once, or giving a command that `run` says it did something with.
export function handled<Given>(
  command: Given | "held" | undefined,
  run: (command: Given) => boolean,
): boolean {
  if (command === undefined) {
    return false;
  }

  return command === "held" || run(command);
}
