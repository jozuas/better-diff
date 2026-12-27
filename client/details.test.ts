import * as fc from "fast-check";
import { expect, test } from "vitest";

import { partsOf } from "./details";
import type { Part } from "./details";

// What's written before, between and after what's folded: text, and what folds nothing, as it's code,
// or in a quote.
const text = fc
  .array(
    fc.oneof(
      fc.constantFrom(
        "Why?",
        "`<details>`",
        "``a`</details>``",
        "```html\n<details>\n</details>\n```",
        "> <details>",
        "- <details open>a</details>",
        "<b>so</b>",
        "é\r\n\tà",
      ),
      fc
        .string({ unit: "grapheme", maxLength: 6 })
        .map((said) => said.replaceAll(/[<>`~\r\n]/gu, "")),
    ),
    { minLength: 1, maxLength: 3 },
  )
  .map((lines) => `${lines.join("\n")}\n`)
  .filter((said) => said.trim() !== "");

type Written = { text: string } | { summary: string; tag: string; inside: Written[] };

// Text is one part, though it's written in several.
function apart(parts: readonly Written[]): Written[] {
  return parts.filter((part, at) => {
    const before = parts[at - 1];

    return before === undefined || !("text" in part && "text" in before);
  });
}

const { written } = fc.letrec<{ written: Written[]; folded: Written }>((tie) => ({
  written: fc
    .array(fc.oneof({ maxDepth: 2 }, fc.record({ text }), tie("folded")), { maxLength: 4 })
    .map(apart),
  folded: fc.record({
    summary: fc.constantFrom("Benchmarks", "Why", "Test plan"),
    tag: fc.constantFrom("<details>", "  <details open>", '<DETAILS class="a">', "<details\n>"),
    inside: tie("written"),
  }),
}));

function markdownOf(parts: readonly Written[]): string {
  return parts
    .map((part) =>
      "text" in part
        ? part.text
        : `${part.tag}<summary>${part.summary}</summary>\n\n${markdownOf(part.inside)}\n</details>\n`,
    )
    .join("");
}

// What's written, without the space around text.
function trimmed(parts: readonly Written[]): Written[] {
  return parts.map((part) =>
    "text" in part
      ? { text: part.text.trim() }
      : { ...part, tag: String(part.tag.includes("open")), inside: trimmed(part.inside) },
  );
}

// What's read of what's written, as it was written.
function readBack(parts: readonly Part[]): Written[] {
  return parts.map((part) =>
    "text" in part
      ? { text: part.text.trim() }
      : {
          summary: part.details.summary,
          tag: String(part.details.isOpen),
          inside: readBack(partsOf(part.details.body)),
        },
  );
}

test("what's folded in a comment is found, within what's folded too, and the rest is as it's written", () => {
  fc.assert(
    fc.property(written, (parts) => {
      expect(readBack(partsOf(markdownOf(parts)))).toStrictEqual(trimmed(parts));
    }),
  );
});

// The parts that are text, by where each starts.
function textsOf(parts: readonly Part[]): (readonly [at: number, text: string])[] {
  return parts.flatMap((part) => ("text" in part ? [[part.at, part.text] as const] : []));
}

test("each part is told from the others by where it starts", () => {
  fc.assert(
    fc.property(written, (parts) => {
      const markdown = markdownOf(parts);
      const read = partsOf(markdown);
      const starts = read.map(({ at }) => at);

      expect(starts).toStrictEqual([...new Set(starts)].toSorted((one, other) => one - other));
      expect(textsOf(read).filter(([at, said]) => !markdown.startsWith(said, at))).toStrictEqual(
        [],
      );
    }),
  );
});

test("what's folded without an end is all that's after it, and without a summary, says that it's details", () => {
  expect(partsOf("Slow.\n<details>\n1 ms\n<details>2 ms</details>")).toStrictEqual([
    { at: 0, text: "Slow.\n" },
    {
      at: 6,
      details: { summary: "Details", isOpen: false, body: "\n1 ms\n<details>2 ms</details>" },
    },
  ]);
});

test("a summary is said as text, on one line", () => {
  expect(
    partsOf("<details open><summary>The **`bench`**\n <b>run</b></summary></details>"),
  ).toStrictEqual([{ at: 0, details: { summary: "The bench run", isOpen: true, body: "" } }]);
});

test("what's folded is found however its tags' letters are written", () => {
  expect(partsOf("<DETAILS OPEN><Summary>Trace</SUMMARY>Slow.</Details>")).toStrictEqual([
    { at: 0, details: { summary: "Trace", isOpen: true, body: "Slow." } },
  ]);
});

test("what ends nothing is text, as is a tag that only starts alike", () => {
  expect(partsOf("a</details>\n<detailsopen>\n")).toStrictEqual([
    { at: 0, text: "a</details>\n<detailsopen>\n" },
  ]);
  expect(partsOf('<details data-open="no">a')).toMatchObject([{ details: { isOpen: false } }]);
});

test("nothing written has no parts", () => {
  expect(partsOf(" \n")).toStrictEqual([]);
});
