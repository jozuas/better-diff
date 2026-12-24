import * as fc from "fast-check";

import { numberLines } from "../client/lines";
import type { NumberedLine } from "../client/lines";

type Kind = NumberedLine["kind"];

type Hunk = Parameters<typeof numberLines>[0];

// A hunk's lines, numbered, of every kind in any order. Each has text no other line has.
export const hunkLines = fc
  .array(
    fc.record({
      kind: fc.constantFrom<Kind>("context", "removed", "added"),
      text: fc.string({ unit: "binary" }),
      newline: fc.boolean(),
      runs: fc.constant<NumberedLine["runs"]>([]),
    }),
    { maxLength: 20 },
  )
  .map((lines) =>
    numberLines({
      oldStart: 1,
      newStart: 1,
      lines: lines.map((line, index) => ({ ...line, text: `${index} ${line.text}` })),
    }),
  );

const kinds = { " ": "context", "-": "removed", "+": "added" } as const;

function isSign(sign: string): sign is keyof typeof kinds {
  return Object.hasOwn(kinds, sign);
}

// The kind of line the line written is: " " starts an unchanged line, "-" a removed one and "+" an
// added one.
function kindOf(written: string): Kind {
  const sign = written.slice(0, 1);

  return isSign(sign) ? kinds[sign] : "context";
}

// A hunk of the lines, each of the kind and with the text it's written with.
export function hunkOf(oldStart: number, newStart: number, written: readonly string[]): Hunk {
  return {
    oldStart,
    newStart,
    lines: written.map((line) => ({
      kind: kindOf(line),
      text: line.slice(1),
      newline: true,
      runs: [],
    })),
  };
}
