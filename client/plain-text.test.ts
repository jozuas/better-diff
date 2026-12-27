import * as fc from "fast-check";
import { expect, test } from "vitest";

import { plainText } from "./plain-text";

// Markdown, and what it reads as.
type Written = [markdown: string, text: string];

const word = fc.string({
  unit: fc.constantFrom("a", "b", "é", "日", "7"),
  minLength: 1,
  maxLength: 4,
});

const inCode = fc
  .string({
    unit: fc.constantFrom("a", "*", "_", "[0]", "(", ")", "<", ">", "\\n", "#", "~"),
    minLength: 1,
    maxLength: 6,
  })
  .filter((code) => !code.startsWith("~~~"));

function around(before: string, after = before): (inside: Written) => Written {
  return ([markdown, text]) => [`${before}${markdown}${after}`, text];
}

const inLine: fc.Arbitrary<Written> = fc.letrec<{ one: Written; several: Written }>((tie) => ({
  one: fc.oneof(
    { maxDepth: 2 },
    word.map((text): Written => [text, text]),
    inCode.map((code): Written => [`\`${code}\``, code]),
    inCode.map((code): Written => [`\`\`${code}\`\``, code]),
    fc
      .constantFrom("*", "_", "`", "[", "]", "\\", "#", "!", "~", "<", ">")
      .map((mark): Written => [`\\${mark}`, mark]),
    fc
      .tuple(fc.constantFrom("http", "https"), word)
      .map(([scheme, name]) => `${scheme}://example.com/${name}`)
      .map((address): Written => [`<${address}>`, address]),
    tie("several").map(around("[", "](https://example.com/a_b_c)")),
    tie("several").map(around("[", "][ref]")),
    word.map((alt): Written => [`![${alt}](https://example.com/a.png)`, alt]),
    fc
      .constantFrom("*", "**", "***", "_", "__", "~~")
      .chain((mark) => word.map((text) => around(mark)([text, text]))),
    fc.tuple(fc.constantFrom("*", "_"), word, word, word).map(([mark, ...words]): Written => {
      const [before, within, after] = words;

      return [
        `${mark}${mark}${before} ${mark}${within}${mark} ${after}${mark}${mark}`,
        words.join(" "),
      ];
    }),
    tie("several").map(around("<b>", "</b>")),
    tie("several").map(around("<!-- *not shown* -->", '<br title="a">')),
  ),
  several: fc
    .array(tie("one"), { minLength: 1, maxLength: 4 })
    .map((each): Written => [
      each.map(([markdown]) => markdown).join(" "),
      each.map(([, text]) => text).join(" "),
    ]),
})).several;

const block: fc.Arbitrary<Written> = fc.oneof(
  { weight: 3, arbitrary: inLine },
  fc
    .constantFrom("# ", "### ", "- ", "* ", "+ ", "1. ", "12) ", "  - ", "- [ ] ", "-  [x] ")
    .chain((start) => inLine.map(around(start, ""))),
  fc.constantFrom("---", "***", "___", "- - -", "=====").map((rule): Written => [rule, ""]),
  fc
    .constantFrom("```", "~~~", "````", "~~~~")
    .chain((fence) =>
      fc.record({
        fence: fc.constant(fence),
        language: fc.constantFrom("", "ts", "suggestion"),
        lines: fc.array(fc.oneof(inCode, fc.constant(fence.slice(1))), {
          minLength: 1,
          maxLength: 3,
        }),
      }),
    )
    .map(({ fence, language, lines }): Written => [
      [fence + language, ...lines, fence].join("\n"),
      lines.join(" "),
    ]),
);

const written = fc
  .array(block, { maxLength: 5 })
  .map((blocks): Written => [
    blocks.map(([markdown]) => markdown).join("\n\n"),
    blocks.flatMap(([, text]) => (text === "" ? [] : [text])).join(" "),
  ]);

test("a comment reads on one line as its text, without Markdown's marks, code as it is, links and images as their text", () => {
  fc.assert(
    fc.property(written, ([markdown, text]) => {
      expect(plainText(markdown)).toBe(text);
    }),
  );
});

test("what Markdown quotes is left out, unless there's nothing else", () => {
  fc.assert(
    fc.property(inLine, inLine, ([quote, said], [reply, replied]) => {
      expect(plainText(`> ${quote}\n> > ${quote}\n\n${reply}`)).toBe(replied);
      expect(plainText(`> ${quote}`)).toBe(said);
      expect(plainText(`> > ${quote}`)).toBe(said);
    }),
  );
});

test.each([
  ["words with marks of Markdown's within them", "snake_case_name and a_b_ at 2 * 3 * 4"],
  ["marks alone", "* _ ~~ ` [ ] ( )"],
  ["a number that starts no list", "#12 fixes 3.5 of it"],
  ["a comparison", "a < b and c > d"],
  ["a type's parameter", "Promise<void>"],
  ["a mark left open", "**bold and [link and `code"],
])("%s stay as they are", (_, text) => {
  expect(plainText(`Say ${text}`)).toBe(`Say ${text}`);
});

test("code left open is code to its end, and code in a line that starts with it is no block", () => {
  expect(plainText("Try\n```ts\nconst *a* = 1;")).toBe("Try const *a* = 1;");
  expect(plainText("```a``` is *it*")).toBe("a is it");
  expect(plainText("Fence it in ~~~\nor *not*")).toBe("Fence it in ~~~ or not");
});

test("what's read of a long one is no more than has room to show", () => {
  expect(plainText("a".repeat(100_000))).toBe("a".repeat(4000));
});
