import type { Cursor, Kind } from "./line-cursor";
import type { NumberedLine } from "./lines";
import { numberIn } from "./numbering";
import { sides } from "./side-by-side";
import type { Side } from "./side-by-side";

const names: Record<Kind, string> = {
  added: "Added line",
  removed: "Removed line",
  context: "Line",
};

// What's read out once none are.
export const noLines = "No lines selected";

// How much of what a line says is read out.
const said = 200;

// The versions that number a line, the one of the side with focus first, or inline, the new one.
function versionsFrom(side: Side | undefined): readonly Side[] {
  return side === "old" ? sides : sides.toReversed();
}

// What the line's called: whether it's added or removed, and its number, in the version that has it.
function nameOf(line: NumberedLine, side: Side | undefined): string {
  const [number] = versionsFrom(side).flatMap((version) => numberIn(line, version) ?? []);

  return `${names[line.kind]} ${String(number)}`;
}

// What's read out of a hunk's lines as keys select them: one line, and what it says, or of several, which
// they are, by their numbers in the version that has the first of them and the last.
export function linesSaid(lines: readonly NumberedLine[], { anchor, head, side }: Cursor): string {
  const [first, ...more] = lines.slice(Math.min(anchor, head), Math.max(anchor, head) + 1);
  const last = more.at(-1);

  if (first === undefined) {
    return noLines;
  }

  if (last === undefined) {
    const text = first.text.trim().slice(0, said);

    return `${nameOf(first, side)}${text === "" ? ", blank" : `: ${text}`}`;
  }

  const [numbers] = versionsFrom(side).flatMap((version) => {
    const [from, to] = [numberIn(first, version), numberIn(last, version)];

    return from === undefined || to === undefined ? [] : [`${String(from)} to ${String(to)}`];
  });

  return numbers === undefined
    ? `${nameOf(first, side)} to ${nameOf(last, side).toLowerCase()} selected`
    : `Lines ${numbers} selected`;
}
