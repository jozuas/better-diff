import { placeholderOf } from "./compared-model";
import type { Compared } from "./compared-model";
import type { GivenBases } from "./comparison";
import type { Changes, Hidden, Open } from "./groups";
import type { SelectionNow } from "./kept-selection";
import { listedAnew, openNow } from "./opened";
import type { ListedOf, Showing } from "./opened";
import { readingSaid } from "./pull-said";
import { isAwaited } from "./review-starts";
import type { PullKnown } from "./review-starts";
import type { Shown } from "./tab-state";

// How long a tab waits for what the pull request says, in milliseconds: before it compares what it would
// without one, and once it has compared it, before it opens what it would without one.
export const longestWait = { toCompare: 4000, toOpen: 1000 };

// The pull request of the branch checked out, as far as it's known, whether it's the viewer's, as it was
// last read before, if it was, and whether reading it has taken longer than a tab waits for it.
export interface PullAwaited extends PullKnown {
  isOwn: boolean | undefined;
  isLate: boolean;
}

// Whether what's compared waits until the pull request's read, as it does for one that's merged, so that
// what's open isn't gone before it's known what that changed: its base can have all its commits.
function awaitsMerged(pull: PullAwaited): boolean {
  return pull.asked?.state === "merged" && isAwaited(pull) && !pull.isLate;
}

// What the default base is worked out by, with where the pull request is on GitHub, as far as it's
// known.
export function basesGiven(
  { bases, pullRequest }: Pick<GivenBases, "bases" | "pullRequest">,
  pull: PullAwaited,
): GivenBases {
  const { read } = pull;

  return {
    bases,
    pullRequest: awaitsMerged(pull) ? undefined : pullRequest,
    pullAt: read && {
      commits: { head: read.head, base: read.base },
      isMerged: read.state === "merged",
    },
  };
}

// Whether a tab still starts: `anew` until it opens something, but `unsure` once it has waited to know
// whose the branch's pull request is for as long as it does, and opens what it would without one until
// that's known.
type Starts = "anew" | "unsure" | "done";

// What a tab has open, and had last, once nothing is, what listed that, as the tab compared it, whether
// it still starts, and what it opened by itself as it did, while nobody has opened anything since.
export interface Opened {
  open: Open | undefined;
  last: Open | undefined;
  listed: ListedOf | undefined;
  starts: Starts;
  landed: Open | undefined;
}

// The same, as a tab kept it: one that kept nothing open, nor selected, starts anew.
export function openedAs({ open, selected }: Pick<Shown, "open" | "selected">): Opened {
  return {
    open,
    last: open,
    listed: undefined,
    starts: open === undefined && selected === undefined ? "anew" : "done",
    landed: undefined,
  };
}

// The same, once someone has it open that, or nothing.
export function openedBy(was: Opened, next: Open | undefined): Opened {
  return { ...was, open: next, last: next ?? was.last, starts: "done", landed: undefined };
}

// The same, once it has waited to know whose the pull request is for as long as it does.
export function waited(was: Opened): Opened {
  return was.starts === "anew" ? { ...was, starts: "unsure" } : was;
}

// The same, once someone has pressed a key or the pointer in the panel, or scrolled it: what's open stays
// so, whoever's the pull request turns out to be.
export function touched(was: Opened): Opened {
  return was.starts === "unsure" ? { ...was, starts: "done" } : was;
}

// What a tab opens the first of: what lists it, once it's read, what it opens in place of that, if
// anything, what's selected in Commits, once something is, and what it says while nothing's open, with
// what it may yet open, while it waits to know, if that's listed.
interface Opening extends Pick<Showing, "opens" | "selected"> {
  listing: Changes | undefined;
  placeholder: string;
  awaits: Open | undefined;
}

// The same, with whether the tab still starts, and how many milliseconds it waits to know whose the
// branch's pull request is, while it does.
interface Started extends Opening {
  starts: Starts;
  waits: number | undefined;
}

const theirs: Open = { group: "committed" };

// What a tab that starts with nothing opens the first of: once the branch's commits are what it starts
// with, as nothing's uncommitted, nothing until it's known whose the branch's pull request is, if it has
// one, and then all the files of someone else's, as its overview is over those. Where the pull request is
// the viewer's, or can't be read, and in a tab that's started, what it has already, as it does where
// that isn't known in time, until it is.
function startedAs(starts: Starts, pull: PullAwaited, opening: Opening): Started {
  const { selected } = opening;

  if (starts === "done" || selected === undefined) {
    return { ...opening, starts, waits: undefined };
  }

  const asked = selected === "commits" ? pull.asked : undefined;
  const isOwn = pull.read?.isOwn ?? pull.isOwn;

  if (asked && isOwn === undefined && isAwaited(pull)) {
    return starts === "unsure" || pull.isLate
      ? { ...opening, starts: "unsure", waits: undefined }
      : {
          listing: undefined,
          opens: undefined,
          selected: undefined,
          placeholder: readingSaid(asked),
          awaits: (opening.listing?.committed ?? []).length > 0 ? theirs : undefined,
          starts,
          waits: longestWait.toOpen,
        };
  }

  return {
    ...opening,
    opens: asked && isOwn === false ? { open: theirs } : opening.opens,
    starts: "done",
    waits: undefined,
  };
}

// What the panel opens the first of, of what the tab compares, and what's selected of that.
export function openingOf(
  starts: Starts,
  pull: PullAwaited,
  compared: Compared | undefined,
  { opens, selected, keep }: Pick<SelectionNow, "opens" | "selected" | "keep">,
): Started {
  return startedAs(starts, pull, {
    listing: compared?.listing,
    opens,
    selected: keep ?? selected,
    placeholder:
      awaitsMerged(pull) && pull.asked ? readingSaid(pull.asked) : placeholderOf(compared),
    awaits: undefined,
  });
}

// What's open, from what the tab kept: once the changes are first listed, what's still open of it,
// or else the first file the sidebar lists, with what it hides hidden, and after that, moved on from
// the open file whenever the changes are listed again and its group no longer lists it, as after an
// action on it or an agent's change: past a hunk acted on, the next one is where it was. Once
// they're listed of another base or head than the tab `compared`, the first file the sidebar lists,
// as on opening Better Diff. What the opening opens is open in place of all that, once it opens
// something. Whatever opens, or is opened, is as what's selected in Commits lists it. The same as it
// was, until any of it changes, and while focus is `held` in a box under a line, which what's open
// shows, once something is.
export function openedNow(
  was: Opened,
  opening: Started,
  compared: string,
  hidden: Hidden,
  held = false,
): Opened {
  if (held && was.open !== undefined) {
    return was;
  }

  const { starts } = opening;
  const next = listedAnew(opening.listing, compared, was.listed);
  const open = openNow(was.open, was.listed, next, { hidden, ...opening });

  return next === undefined && open === was.open && starts === was.starts
    ? was
    : {
        open,
        last: open ?? was.last,
        listed: next ?? was.listed,
        starts,
        landed: was.starts === "done" ? was.landed : open,
      };
}
