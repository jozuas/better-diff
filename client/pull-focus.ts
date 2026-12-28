import { listFocus } from "./list-focus";
import type { ListFocus } from "./list-focus";
import type { PullPlace } from "./thread-sections";

// The places the pull request's tab shows, in their order, and all those it would with nothing
// collapsed.
interface Listed {
  shown: readonly PullPlace[];
  all: readonly PullPlace[];
}

// Where keys move focus in the pull request's tab, which keeps where it last was, though another of
// the sidebar's tabs shows.
export interface PullFocus extends ListFocus {
  // Has the tab list the places.
  lists: (listed: Listed) => void;
  // Notes that focus is at the place, or on what it's of in the diff.
  reached: (place: PullPlace) => void;
  // The place after the one given, 1, or before it, -1, or the section's heading there, if any.
  stepFrom: (place: PullPlace, by: 1 | -1) => PullPlace | undefined;
  headingFrom: (place: PullPlace, by: 1 | -1) => PullPlace | undefined;
  // Moves focus to the place, or as near it as what shows.
  toNearest: (place: PullPlace) => void;
  // Moves focus there as well, or to a place that isn't listed yet, as a reply just written isn't, once
  // it shows.
  toListed: (place: PullPlace) => void;
  // Moves focus back to where it last was, or as near it as what shows, and at first, to the bar.
  toLast: () => void;
}

function isHeading(place: PullPlace): boolean {
  return place.startsWith("heading:");
}

// The place itself, while it shows, or where it's collapsed, the heading it's under, or once it's gone,
// what has the place it had, by its index then, or the last.
function nearest(place: PullPlace, { shown, all }: Listed, index: number): PullPlace {
  if (shown.includes(place)) {
    return place;
  }

  const at = all.indexOf(place);

  return (
    (at === -1
      ? shown[Math.min(index, shown.length - 1)]
      : all.slice(0, at).findLast((each) => isHeading(each) && shown.includes(each))) ?? "bar"
  );
}

// The place among the others that's after the one given, 1, or before it, -1, if any is.
function beside(places: readonly PullPlace[], place: PullPlace, by: 1 | -1): PullPlace | undefined {
  const at = places.indexOf(place);

  return at === -1 ? undefined : places[at + by];
}

export function pullFocus(): PullFocus {
  const items = listFocus();
  const nothing: readonly PullPlace[] = [];
  let listed: Listed = { shown: nothing, all: nothing };
  // Where focus last was, and its index among what showed then.
  let last: PullPlace = "bar";
  let index = 0;

  function reached(place: PullPlace): void {
    const at = listed.shown.indexOf(place);

    last = place;
    index = at === -1 ? index : at;
  }

  function toNearest(place: PullPlace): void {
    items.to(nearest(place, listed, index));
  }

  return {
    ...items,
    lists: (now) => {
      listed = now;
      reached(last);
    },
    reached,
    stepFrom: (place, by) => beside(listed.shown, place, by),
    headingFrom: (place, by) =>
      beside(
        listed.shown.filter((each) => each === place || isHeading(each)),
        place,
        by,
      ),
    toNearest,
    toListed: (place) => {
      if (listed.all.includes(place)) {
        toNearest(place);
      } else {
        items.backTo(place);
      }
    },
    toLast: () => {
      toNearest(last);
    },
  };
}
