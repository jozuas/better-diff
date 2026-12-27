import * as fc from "fast-check";
import { expect, test } from "vitest";

import { htmlAsMarkdown } from "../test/paseo-markdown";
import { withoutImages, withOtherTags } from "./markdown";

// Parts of Markdown that start an image, or end one, or what can hide that one starts, and any text.
const part = fc.oneof(
  fc.constantFrom(
    "!",
    "![",
    "[",
    "]",
    "](",
    "(https://example.com/a.png)",
    "[a]: https://example.com/a.png",
    "\\",
    "`",
    "``",
    "```",
    "\n```\n",
    "~~~",
    "    ",
    "\n",
    "\r\n",
    "\t",
    '<img src="https://example.com/a.png">',
    "<img src=a.png alt=b>",
    "<img alt='",
    "'",
    ">",
    '<a href="a.png">',
    "</a>",
    "<!-- a -->",
    "<b>",
    "</b>",
    "<code>",
    "</code>",
    "&#33;",
    "&#x0021;",
    "&excl;",
    "&#91;",
    "&lsqb;",
    "é",
  ),
  fc.string({ unit: "grapheme", maxLength: 3 }),
);

const markdown = fc.array(part, { maxLength: 12 }).map((parts) => parts.join(""));

test("no Markdown is left with what starts an image, in code or not, wherever it was, nor once Paseo writes its HTML as Markdown", () => {
  fc.assert(
    fc.property(markdown, (text) => {
      const shown = withoutImages(text);

      expect(shown).not.toContain("![");
      expect(htmlAsMarkdown(shown)).not.toContain("![");
    }),
    {
      examples: [
        ["!![a](b)"],
        ['!<img src="b">'],
        ["`![a](b)"],
        ["\\\\![a](b)"],
        ["![![a](b)](c)"],
        ["```\n![a](b)\n````\n![c](d)"],
        ["<img src=a.png>"],
        ['<img alt=">" src="a.png">'],
        ['!<a href="a.png">b</a>'],
        ["!<!-- a -->[b](c)"],
        ["<b>!</b>[a](b)"],
        ["<code>a\n\n&#33;[b](c)</code>"],
        ["<code>&#x21;[b](c)</code>"],
        ["<code>&#x0021;[b](c)</code>"],
        ["<code>&excl;&lsqb;b](c)</code>"],
        ["<code>!&#91;b](c)</code>"],
        ["`<img src=a.png>"],
      ],
    },
  );
});

test("text without an image is left as it is", () => {
  fc.assert(
    fc.property(markdown, (text) => {
      const plain = text.replaceAll(/[!&]|<img/gu, "");

      expect(withoutImages(plain)).toBe(plain);
    }),
  );
});

test.each([
  [
    "what it says",
    "See ![the graph](https://example.com/a.png).",
    "See [the graph](https://example.com/a.png).",
  ],
  ["that it's an image", "![ ](https://example.com/a.png)", "[image](https://example.com/a.png)"],
  ["what it says, where it's in the text of a link", "[a ![b](c) d](e)", "[a [b](c) d](e)"],
  ["what it says, by reference", "![a][b]\n\n[b]: c", "[a][b]\n\n[b]: c"],
  ["it's an image, by reference", "![][b]\n\n[b]: c", "[image][b]\n\n[b]: c"],
])("an image is a link to it, of %s", (_, text, shown) => {
  expect(withoutImages(text)).toBe(shown);
});

test("an image that's all of a link is that link", () => {
  expect(withoutImages("[![Coverage](a.svg)](https://example.com) and [![](b.svg)](c)")).toBe(
    "[Coverage](https://example.com) and [image](c)",
  );
  expect(withoutImages("[![ ](b.svg)](c)")).toBe("[image](c)");
  expect(withoutImages("[![Coverage](a.svg)] (as said)")).toBe("[[Coverage](a.svg)] (as said)");
});

test.each([
  [
    "whatever's in its text, and however it's written",
    `Look: <img width="300" height=20 alt="A [b] > c" SRC='https://github.com/user-attachments/assets/1' />`,
    "Look: [A \\[b\\] > c](<https://github.com/user-attachments/assets/1>)",
  ],
  ["on several lines", '<IMG\n  src="a b.png"\n>', "[image](<a b.png>)"],
  ["with a quote of the other kind", `<img alt="It's" src="a.png">`, "[It's](<a.png>)"],
  ["without quotes", "<img src=a.png alt=b>", "[b](<a.png>)"],
  ["of its own source", `<img alt=" src='b.png'" src="a.png">`, "[ src='b.png'](<a.png>)"],
  ["with what ends a link's address", `<img src="a>b.png">`, "[image](<a%3Eb.png>)"],
])("an image pasted into GitHub is a link to it, %s", (_, text, shown) => {
  expect(withoutImages(text)).toBe(shown);
});

test("an image pasted into GitHub that's all of a link is that link, and one of nothing is what it says", () => {
  const link = '<a href="b"> <img src="a.png" alt="c"> </a>';

  expect(withoutImages(link)).toBe('<a href="b"> c </a>');
  expect(withoutImages('<a href="b">d <img src="a.png" alt="c"></a>')).toBe(
    '<a href="b">d [c](<a.png>)</a>',
  );
  expect(withoutImages("<img alt='a'> <imgs src='b'>")).toBe("a <\u2060imgs src='b'>");
});

test.each([
  ["in a line", "`![a](b)`", "`!\u2060[a](b)`"],
  ["in a line, with a backtick in it", "``a`![a](b)``", "``a`!\u2060[a](b)``"],
  ["fenced", "```md\n![a](b)\n```", "```md\n!\u2060[a](b)\n```"],
  [
    "fenced with tildes, indented",
    "  ~~~\n```\n![a](b)\n  ~~~",
    "  ~~~\n```\n!\u2060[a](b)\n  ~~~",
  ],
  ["fenced, and never ended", "```\n![a](b)\n\nc", "```\n!\u2060[a](b)\n\nc"],
  ["of an HTML tag", '`<img src="a">`', '`<\u2060img src="a">`'],
])("code %s stays as it is, but that nothing in it can start an image", (_, code, shown) => {
  expect(withoutImages(code)).toBe(shown);
});

test("an image after code is a link to it", () => {
  expect(withoutImages("```\na\n```\n![b](c)")).toBe("```\na\n```\n[b](c)");
  expect(withoutImages("`a` ![b](c) `d`")).toBe("`a` [b](c) `d`");
  expect(withoutImages("a ` b\n![c](d)")).toBe("a ` b\n[c](d)");
  expect(withoutImages("a ``` b\n![c](d)")).toBe("a ``` b\n[c](d)");
});

test("an exclamation mark before an image, or one that's escaped, stays, and starts none", () => {
  expect(withoutImages("Look!![a](b)")).toBe("Look!!\u2060[a](b)");
  expect(withoutImages("\\![a](b)")).toBe("\\!\u2060[a](b)");
});

test.each([
  [
    "a type's parameter",
    "A Promise<void> or Map<Key, Value<T>>.",
    "A Promise\\<void> or Map<Key, Value\\<T>>.",
  ],
  ["a component", '<Foo bar="a" on /> and </Foo >', '\\<Foo bar="a" on /> and \\</Foo >'],
  ["what starts as an element does", "<details-of> <br2> <Tab>", "\\<details-of> \\<br2> \\<Tab>"],
  ["one after a backslash that's written", "\\\\<T>", "\\\\\\<T>"],
])("%s that's taken for a tag shows as it's written", (_, text, shown) => {
  expect(withOtherTags(text)).toBe(shown);
});

test.each([
  ["an element GitHub shows", '<B>a</b><br/><h2 align="center">b</h2><kbd\n>c</kbd>'],
  ["one that only plays something", '<video controls src="https://example.com/a.mp4"></video>'],
  ["code", "`<T>` ``a`<T>``\n```ts\nPromise<void>\n```"],
  ["code after a backtick that starts none", "\\` is one, and `Promise<void>` a type"],
  ["what's indented as code is", "a\n\n    Promise<void>\n\tPromise<void>"],
  ["what's no tag", "1 < 2 > 1, <3, <https://example.com>, <a@example.com>, \\<T>"],
])("%s stays as it's written", (_, text) => {
  expect(withOtherTags(text)).toBe(text);
});
