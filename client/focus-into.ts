import type { GroupName, Open, OpenFile } from "./groups";
import { sameSelected } from "./selecting";
import type { Selected } from "./tab-state";

// What a view that shows is of, and what it shows of what's selected in Commits, if that's known.
export interface Showing {
  view: Open;
  shows: Selected | undefined;
  // Scrolls it to its top, and says whether that shows all of the bar with focus.
  toTop?: (() => boolean) | undefined;
}

// What keys move focus into the view of: a group's, or without one any view, and what it's to show
// of what's selected in Commits, if it matters.
export interface Into {
  group: GroupName | undefined;
  shows: Selected | undefined;
  // Whether it takes the place of what the keys were pressed in, as [ and ] open a commit's diffs, so that
  // focus is nowhere until it shows, and it then shows from its top, if there's room there for the bar
  // focus moves to.
  isCrossing?: boolean;
}

// What a diff shows under its lines that takes focus, and the review lists: a comment pending, by its
// ID, a thread of the pull request, by its ID on GitHub, or a reply pending to one, by its own. And
// what's being written, wherever its box is.
export type CommentKey = number | ListedKey | "draft";

// The same, of a thread or a reply, which the pull request's tab lists too.
export type ListedKey = `thread:${string}` | `reply:${number}`;

// A file to open where what's selected in Commits has its group list it, for a committed file, which
// several of those can: without that, wherever its group lists it.
export interface FileInto extends OpenFile {
  shows?: Selected;
}

// Where in a view keys move focus: to its first file's first hunk, or to what's at its top, over that.
export type IntoBar = "first" | "top";

// A file the keys opened, and which of its bars focus moves to once it shows: past the bars of the
// view they were pressed in, its own or its last, and from the sidebar, its first hunk's, or its own
// if it has none. Or what they move focus into the view of, once it shows, and where in it. Or the
// comment, thread or reply they move focus to once a diff shows it, with the file they opened to show
// it, until its diff shows, or focus goes back to once it's written.
export type Pending =
  | { file: OpenFile; bar: "file" | "last" | "entry" }
  | { bar: "comment"; key: CommentKey; file: FileInto | undefined; isBack?: boolean }
  | ({ bar: IntoBar } & Into);

export function sameFile<File extends OpenFile>(
  file: File | undefined,
  other: Pick<Open, "group" | "path">,
): file is File {
  return file !== undefined && file.group === other.group && file.path === other.path;
}

// Whether the view that shows is of what the file's to be opened as listed by, where that matters.
export function isListing({ shows }: FileInto, showing: Showing): boolean {
  return shows === undefined || sameSelected(showing.shows, shows);
}

// Whether the view that shows is of the file, where it's to be opened.
export function isOf(file: FileInto | undefined, showing: Showing): file is FileInto {
  return sameFile(file, showing.view) && isListing(file, showing);
}

// Whether the view is of the whole group, rather than of a file or files selected in it, or without
// a group, a view of anything.
function ofGroup(view: Open, group: GroupName | undefined): boolean {
  return (
    group === undefined || (view.group === group && view.path === undefined && !("paths" in view))
  );
}

// Whether the view that shows is the one keys move focus into: of the group, and showing what
// they're to show, where that matters.
export function isInto({ group, shows }: Into, showing: Showing): boolean {
  return (
    ofGroup(showing.view, group) && (shows === undefined || sameSelected(showing.shows, shows))
  );
}

// Whether keys pressed in the view opened the file focus is to move to, past its bars, or to show a
// comment, or opened another commit's diffs, which go as it opens, leaving focus nowhere until it
// shows. From the sidebar, focus stays where it was meanwhile.
export function crossing(pending: Pending | undefined): boolean {
  return (
    pending?.bar === "file" ||
    pending?.bar === "last" ||
    (pending?.bar === "first" && pending.isCrossing === true) ||
    (pending?.bar === "comment" && pending.file !== undefined)
  );
}
