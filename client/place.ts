import type { RpcOutput } from "@getpaseo/plugin";

import type { diffRpc } from "../shared/diff";
import { keptLine } from "./kept-lines";
import type { Unchanged } from "./lines";
import { lineId, unchangedLineId } from "./selection";

type Hunk = RpcOutput<typeof diffRpc>["hunks"][number];

// What a view shows of one of its files' diffs, a new one whenever what it shows changes: its diff,
// or whether the entire file shows.
export interface ShownFile {
  path: string;
  // The text of each of its lines, in order, by which a line is found again once it shows others.
  lines: readonly string[];
  // The id of each line's element.
  ids: readonly string[];
}

// What the view shows of a file's diff at the container, the id it gives the file's: each hunk's
// lines, and while the entire file shows, the unchanged lines before the first and after each.
export function shownFileOf(
  path: string,
  hunks: readonly Hunk[],
  unchanged: Unchanged,
  container: string,
): ShownFile {
  const shown = [
    ...unchanged.before.map((line) => ({ text: line.text, id: unchangedLineId(container, line) })),
    ...hunks.flatMap(({ lines }, hunk) => [
      ...lines.map(({ text }, line) => ({ text, id: lineId(container, hunk, line) })),
      ...(unchanged.after[hunk] ?? []).map((line) => ({
        text: line.text,
        id: unchangedLineId(container, line),
      })),
    ]),
  ];

  return { path, lines: shown.map(({ text }) => text), ids: shown.map(({ id }) => id) };
}

// The page, as a view on it is read and scrolled. Side by side, it reads a line on either side as
// the side with focus has it.
export interface ViewPage {
  // The ids of the elements in the view that have one, in the page's order.
  ids: () => readonly string[];
  // How far below the view's top the top of the element with the id is, if there's one in it.
  offsetOf: (id: string | undefined) => number | undefined;
  // How far the view is scrolled down.
  scrollTop: () => number;
  // Whether it's scrolled as far down as it goes, as the page leaves it once what it shows gets
  // shorter than how far down it was.
  atEnd: () => boolean;
  // Scrolls the view down by the distance, or up by a negative one, as far as it goes.
  scrollBy: (distance: number) => void;
  // What has focus in the view, if anything in it does.
  inFocus: () => InFocus | undefined;
}

// What has focus in a view.
interface InFocus {
  // The same while that has it: its element, or for a text box, whatever element that is, as the box of
  // what's being written is another once its line is in another hunk.
  what: unknown;
  // Its element, all the same.
  element: unknown;
  // How far below the view's top its top is, and its end.
  offset: number;
  end: number;
  // Whether it shows where the view scrolls it, or stuck at its top, over what's scrolled there, or not
  // at all.
  shows: "placed" | "stuck" | "hidden";
}

// What takes a file's path for what's over a view's diffs, as no file has it.
export const overDiffsPath = "";

// What an element of a view marks the place of: by its file's path, one of the lines the file shows,
// by them and its index among them, or else the start of the file's diff.
interface Mark {
  path: string;
  line?: { lines: readonly string[]; index: number };
}

// Where what an element marks was, and what had focus, and the element that had it last, while the view
// was scrolled down as far as `scrollTop` says, and showed the starts of the files' diffs that `starts`
// says.
interface Anchor {
  mark: Mark;
  offset: number;
  inFocus: InFocus | undefined;
  element: unknown;
  scrollTop: number;
  starts: ReadonlyMap<string, string>;
  // While the view keeps what's marked there, what shows it now, by its element's id, and for how many
  // more frames it does.
  keeping: { id: string | undefined; frames: number } | undefined;
}

// The place of the element with the id, which the diff shown at the container held for while it
// showed what `file` says, and the view was scrolled down as far as `scrollTop` says, and what to do
// once the view shows it there again.
interface Held {
  container: string;
  id: string;
  offset: number;
  file: ShownFile | undefined;
  scrollTop: number;
  onShown: (() => void) | undefined;
}

// Keeps what a view shows at its top in place as what it shows changes, as when an agent's change
// adds lines above it or takes them away.
export interface KeptPlace {
  // Has the view keep the places of the lines of the file whose diff it shows at the container, the
  // id it gives the file's, until the returned function is called.
  show: (container: string, file: ShownFile) => () => void;
  // In a group's view, the id of the element at the start of each of its files' diffs, by the
  // file's path, after that at the start of what's over them, where there's something, by
  // overDiffsPath.
  showStarts: (starts: ReadonlyMap<string, string>) => void;
  // Holds the place of the element with the id in the diff shown at the container until the diff
  // shows something else, when the view scrolls to show it in the same place again, rather than
  // what it showed at its top. It's held until an action that's `busy` is done, so that an agent's
  // change shown before the action's doesn't end it, unless the view is scrolled first. Once the
  // view shows it in the same place again, it calls `onShown`.
  hold: (container: string, id: string, onShown?: () => void) => void;
  // Once the caller renders what the view shows, with whether an action is running, the view
  // shows what has focus in it in the same place, or where nothing in it does that shows, or once that's
  // gone, what it showed at its top, or what takes the place of that, unless the diff a place is held in
  // shows something else, or the view was scrolled since. It does for as many frames after, unless it's
  // scrolled, or focus moves, as what shows is measured. While an action runs, and as it ends, the view
  // stays as the action leaves it.
  settle: (busy: boolean) => void;
  // Hears the view scroll, or focus move in it, into it or out of it.
  moved: () => void;
}

// Of the ids of elements, in the page's order, that of the last at or above the place that far below
// the view's top, or else the first's.
function lastAt(
  place: number,
  ids: readonly string[],
  offsetOf: ViewPage["offsetOf"],
): string | undefined {
  let low = 0;
  let high = ids.length - 1;
  let top = ids[0];

  while (low <= high) {
    const middle = Math.floor((low + high) / 2);

    if ((offsetOf(ids[middle]) ?? 0) <= place) {
      top = ids[middle];
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  return top;
}

// How far below the view's top what has focus is, or where that's stuck, what shows under it, or the
// view's top itself where it doesn't show, or nothing has it.
function focusedAt(inFocus: InFocus | undefined): number {
  if (inFocus === undefined || inFocus.shows === "hidden") {
    return 0;
  }

  return inFocus.shows === "stuck" ? inFocus.end : inFocus.offset;
}

// The marks of the files' lines and of their starts, by their elements' ids.
function marksOf(
  files: Iterable<ShownFile>,
  starts: ReadonlyMap<string, string>,
): Map<string | undefined, Mark> {
  const marks = new Map<string | undefined, Mark>();

  for (const [path, id] of starts) {
    marks.set(id, { path });
  }

  for (const { path, lines, ids } of files) {
    for (const [index, id] of ids.entries()) {
      marks.set(id, { path, line: { lines, index } });
    }
  }

  return marks;
}

// How many frames a view keeps its place for once it has settled, as the lines around it, whose heights
// are only guessed at until they're near the view, and what's under them take their own.
const settlingFrames = 12;

type Schedule = (task: () => void) => void;

// Keeps the place of a view on the page, settling once `schedule` runs a task, after all of what
// the view shows has rendered, and in each of the frames after that `nextFrame` runs a task in.
export function keptPlace(page: ViewPage, schedule: Schedule, nextFrame: Schedule): KeptPlace {
  const files = new Map<string, ShownFile>();
  let starts: ReadonlyMap<string, string> = new Map();
  // The marks, until a file or the files' starts are shown, and the ids of the elements with them,
  // in the page's order, until then or until the view settles, as what's shown is laid out anew.
  let marks: Map<string | undefined, Mark> | undefined;
  let order: string[] | undefined;
  let anchor: Anchor | undefined;
  let held: Held | undefined;
  let isWaiting = false;
  // Stryker disable next-line BooleanLiteral: settle sets it before settling reads it.
  let busy = false;
  let wasBusy = false;
  let settling = false;

  function changed(): void {
    marks = undefined;
    order = undefined;
  }

  function capture(): Anchor | undefined {
    marks ??= marksOf(files.values(), starts);

    const known = marks;

    order ??= page.ids().filter((id) => known.has(id));

    const inFocus = page.inFocus();
    const top = lastAt(0, order, page.offsetOf);
    const isOver = known.get(top)?.path === overDiffsPath;
    const id = isOver ? lastAt(focusedAt(inFocus), order, page.offsetOf) : top;
    const mark = known.get(id);

    return mark === undefined
      ? undefined
      : {
          mark,
          offset: page.offsetOf(id) ?? 0,
          inFocus,
          element: inFocus?.element,
          scrollTop: page.scrollTop(),
          starts,
          keeping: undefined,
        };
  }

  function scrollTo(id: string | undefined, offset: number): void {
    const now = page.offsetOf(id);

    if (now !== undefined) {
      page.scrollBy(now - offset);
    }
  }

  // Whether what had focus as the anchor was found has it, but as another element, as a box shown anew.
  function isAnew({ inFocus, element }: Anchor): boolean {
    const now = page.inFocus();

    return now !== undefined && now.what === inFocus?.what && now.element !== element;
  }

  // Whether the view is scrolled down as far as it was when the anchor was found, or up from there
  // only as far as it goes now, or as it went once the element that had focus was off the page, before
  // all of what the view shows now was on it.
  function unscrolled(from: Anchor): boolean {
    const now = page.scrollTop();

    return now <= from.scrollTop && (now === from.scrollTop || page.atEnd() || isAnew(from));
  }

  // The id of the element of what the anchor marks, as the view shows it now, or once the view shows
  // none of its file's lines, of the start of its file's diff, or else of the next file's still there.
  function idOf({ mark: { path, line }, starts: then }: Anchor): string | undefined {
    const file = [...files.values()].find((shown) => shown.path === path);

    if (line !== undefined && file !== undefined) {
      return file.ids[keptLine(line.lines, file.lines, line.index)];
    }

    const paths = [...then.keys()];

    return paths
      .slice(paths.indexOf(path))
      .map((next) => starts.get(next))
      .find((id) => id !== undefined);
  }

  // Whether the view is where it's kept, with focus where it was.
  function keepsPlace(): boolean {
    return (
      anchor?.keeping !== undefined &&
      page.scrollTop() === anchor.scrollTop &&
      page.inFocus()?.what === anchor.inFocus?.what
    );
  }

  // Scrolls the view to show what had focus as the anchor was found where it was then, while it still
  // has it, or else what shows what the anchor marks. Gives the anchor as it's scrolled now, with what has
  // focus by now, where something else does.
  function keepAt(from: Anchor, keeping: NonNullable<Anchor["keeping"]>): Anchor {
    const { inFocus, offset } = from;
    const now = page.inFocus();
    const hasMoved = now !== undefined && now.what !== inFocus?.what;

    if (now !== undefined && inFocus?.shows === "placed" && !hasMoved) {
      page.scrollBy(now.offset - inFocus.offset);
    } else {
      scrollTo(keeping.id, offset);
    }

    return {
      ...from,
      inFocus: hasMoved ? page.inFocus() : inFocus,
      element: now?.element,
      scrollTop: page.scrollTop(),
      keeping,
    };
  }

  // Has the view keep on showing what it settled on in the same place in the next frame, if it's to, and so
  // on for as many as it is.
  function keepOn(): void {
    if (isWaiting) {
      return;
    }

    isWaiting = true;
    nextFrame(() => {
      isWaiting = false;

      if (anchor?.keeping === undefined) {
        return;
      }

      const { id, frames } = anchor.keeping;

      if (frames !== 0 && unscrolled(anchor)) {
        anchor = keepAt(anchor, { id, frames: frames - 1 });
        keepOn();
      } else {
        anchor = capture();
      }
    });
  }

  // What the view shows once it shows a place held where it was, but for as many pixels as it couldn't
  // scroll down, or up, to: what's at its top, to keep that many higher, as soon as it can.
  function captureOff(missed: number): Anchor | undefined {
    const now = capture();

    return (
      now && {
        ...now,
        offset: now.offset - missed,
        inFocus: now.inFocus && { ...now.inFocus, offset: now.inFocus.offset - missed },
        keeping: { id: idOf(now), frames: settlingFrames },
      }
    );
  }

  function settleNow(): void {
    settling = false;

    const place = held;
    const moved = place !== undefined && files.get(place.container) !== place.file;
    let kept: Anchor | undefined;
    let missed = 0;

    if (moved) {
      scrollTo(place.id, place.offset);
      missed = (page.offsetOf(place.id) ?? place.offset) - place.offset;
      place.onShown?.();
    } else if (!busy && !wasBusy && anchor !== undefined && unscrolled(anchor)) {
      kept = keepAt(anchor, { id: idOf(anchor), frames: settlingFrames });
    }

    held =
      place === undefined || (!busy && (moved || wasBusy))
        ? undefined
        : { ...place, file: files.get(place.container), scrollTop: page.scrollTop() };

    wasBusy = busy;
    order = undefined;
    anchor = kept ?? (moved && !busy ? captureOff(missed) : capture());
    keepOn();
  }

  return {
    show: (container, file) => {
      files.set(container, file);
      changed();

      return () => {
        files.delete(container);
      };
    },
    showStarts: (shown) => {
      starts = shown;
      changed();
    },
    hold: (container, id, onShown) => {
      const offset = page.offsetOf(id);

      held =
        offset === undefined
          ? undefined
          : {
              container,
              id,
              offset,
              file: files.get(container),
              scrollTop: page.scrollTop(),
              onShown,
            };
    },
    settle: (running) => {
      busy = running;

      if (!settling) {
        settling = true;
        schedule(settleNow);
      }
    },
    moved: () => {
      if (held !== undefined && page.scrollTop() !== held.scrollTop) {
        held = undefined;
      }

      // Not as what's rendered moves focus, before the view has settled, nor as the view keeps its place.
      if (!settling && !keepsPlace()) {
        anchor = capture();
      }
    },
  };
}
