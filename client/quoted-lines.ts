import type { LineChange } from "../shared/placing";
import type { NumberedLine } from "./lines";

// Lines as they were when a comment, or a thread, was made on them, and whether each is still there.
type Was = LineChange["was"];

// Gives those of the lines something was on that show with it, as they were.
export type Quotes = (was: Was) => Was;

// Quotes all of them.
export function quotesAll(was: Was): Was {
  return was;
}

// Whether the line, as a diff has it, is that one, removed where it's no longer there.
function isShownAs({ kind, text }: NumberedLine, { isKept, text: was }: Was[number]): boolean {
  return text === was && (kind === "removed") === !isKept;
}

// How far over what shows under a line the diff has the last of the lines it was on, at most, for it not
// to quote them.
const near = 8;

// The index of the last of the lines, from one to another before it, that the diff has as that one, among
// changes alone. Undefined where there's none.
function lastAs(
  lines: readonly NumberedLine[],
  [first, last]: readonly [number, number],
  was: Was[number],
): number | undefined {
  for (let index = last; index >= first; index -= 1) {
    const line = lines[index];

    if (line !== undefined && isShownAs(line, was)) {
      return index;
    }

    if (line?.kind === "context") {
      return undefined;
    }
  }

  return undefined;
}

// Whether the diff has them all right over what shows under the line at the index, one after another, as
// it removes those that have changed.
function hasOver(lines: readonly NumberedLine[], index: number, was: Was): boolean {
  let within: readonly [number, number] = [Math.max(0, index - near), index];

  for (const each of was.toReversed()) {
    const at = lastAs(lines, within, each);

    if (at === undefined) {
      return false;
    }

    within = [0, at - 1];
  }

  return true;
}

// Quotes, with what shows under the line at the index, none of the lines it was on where the diff has
// them right over it.
export function quotesUnder(lines: readonly NumberedLine[], index: number): Quotes {
  return (was) => (hasOver(lines, index, was) ? [] : was);
}
