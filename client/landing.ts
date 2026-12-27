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

// How long a tab waits for what the pull request says, in milliseconds, before it opens what it would
// without one.
export const longestWait = 4000;

// The pull request of the branch checked out, as far as it's known, and whether reading it has taken
// longer than a tab waits for it.
export interface PullAwaited extends PullKnown {
  isLate: boolean;
}

// Whether what's compared waits until the pull request's read, as it does for one that's merged, so that
// what's open isn't gone before it's known what that changed: its base can have all its commits.
function awaitsMerged(pull: PullAwaited): boolean {
  return pull.asked?.state === "merged" && isAwaited(pull) && !pull.isLate;
}

// What the default base is worked out by, with where the pull request is on GitHub, as far as it's
// known, and that it's closed where either Paseo or GitHub says so.
export function basesGiven(
  { bases, pullRequest }: Pick<GivenBases, "bases" | "pullRequest">,
  pull: PullAwaited,
): GivenBases {
  const { read } = pull;

  const known =
    pullRequest && read?.state === "closed" ? { ...pullRequest, state: read.state } : pullRequest;

  return {
    bases,
    pullRequest: awaitsMerged(pull) ? undefined : known,
    pullAt: read && {
      commits: { head: read.head, base: read.base },
      isMerged: read.state === "merged",
    },
  };
}

// What a tab has open, and had last, once nothing is, what listed that, as the tab compared it, whether
// it still starts, and whether what it opened as it did is still the last thing opened, rather than what
// someone has since.
export interface Opened {
  open: Open | undefined;
  last: Open | undefined;
  listed: ListedOf | undefined;
  starts: boolean;
  landed: boolean;
}

// The same, as a tab kept it: one that kept nothing open, nor selected, starts anew.
export function openedAs({ open, selected }: Pick<Shown, "open" | "selected">): Opened {
  return {
    open,
    last: open,
    listed: undefined,
    starts: open === undefined && selected === undefined,
    landed: false,
  };
}

// The same, once someone has it open that, or nothing.
export function openedBy(was: Opened, next: Open | undefined): Opened {
  return { ...was, open: next, last: next ?? was.last, starts: false, landed: false };
}

// What a tab opens the first of: what lists it, once it's read, what it opens in place of that, if
// anything, what's selected in Commits, once something is, and what it says while nothing's open, with
// what it may yet open, while it waits to know, if that's listed.
interface Opening extends Pick<Showing, "opens" | "selected"> {
  listing: Changes | undefined;
  placeholder: string;
  awaits: Open | undefined;
}

// The same, with whether the tab still starts.
interface Started extends Opening {
  starts: boolean;
}

const theirs: Open = { group: "committed" };

// What a tab that starts with nothing opens the first of: once the branch's commits are what it starts
// with, as nothing's uncommitted, nothing until the branch's pull request is read, if it has one, and
// then all the files of someone else's, as its overview is over those. Where the pull request is the
// viewer's, or can't be read, or not in time, and in a tab that's started, what it has already.
function startedAs(starts: boolean, pull: PullAwaited, opening: Opening): Started {
  const { selected } = opening;

  if (!starts || selected === undefined) {
    return { ...opening, starts };
  }

  if (selected === "commits" && pull.asked && isAwaited(pull) && !pull.isLate) {
    return {
      listing: undefined,
      opens: undefined,
      selected: undefined,
      placeholder: readingSaid(pull.asked),
      awaits: (opening.listing?.committed ?? []).length > 0 ? theirs : undefined,
      starts,
    };
  }

  return {
    ...opening,
    opens: selected === "commits" && pull.read?.isOwn === false ? { open: theirs } : opening.opens,
    starts: false,
  };
}

// What the panel opens the first of, of what the tab compares, and what's selected of that.
export function openingOf(
  starts: boolean,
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
        landed: was.landed || (was.starts && !starts),
      };
}
