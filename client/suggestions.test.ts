import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullThread } from "../test/pull-threads";
import { replacedIn, withSuggestions } from "./suggestions";

test("a suggested change shows as a diff of the lines it replaces and its own, under a heading that says it's one", () => {
  expect(
    withSuggestions("Round down:\n```suggestion\n  floor(a);\n```\nThanks", ["  ceil(a);"]),
  ).toBe("Round down:\n\n**Suggested change**\n\n```diff\n-  ceil(a);\n+  floor(a);\n```\nThanks");
});

// A line of code, with what a diff, or a block, could take for something else.
const line = fc.constantFrom("", "a", "  b", "-c", "+d", "``e", "h\r", "    ```", "é\t`f`", "@@ g");

const lines = fc.array(line, { maxLength: 4 });

const suggestion = fc.record({
  indent: fc.constantFrom("", " ", "   "),
  fence: fc.constantFrom("```", "~~~~"),
  language: fc.constantFrom("suggestion", " Suggestion", "suggestion :-0+0"),
  own: lines,
});

test("the diff takes away the lines a change replaces, and adds its own as they're written, however it's fenced and indented", () => {
  fc.assert(
    fc.property(suggestion, lines, ({ indent, fence, language, own }, replaced) => {
      const written = [fence + language, ...own, fence].map((each) => indent + each).join("\n");
      const shown = withSuggestions(written, replaced).split("\n");
      const from = shown.indexOf(`${indent}${fence}diff`);
      const diff = shown.slice(from + 1, -1).map((each) => each.slice(indent.length));

      expect(diff.slice(0, replaced.length)).toStrictEqual(replaced.map((each) => `-${each}`));
      expect(diff.slice(replaced.length).map((each) => each.slice(1))).toStrictEqual(own);
      expect(diff.slice(replaced.length).every((each) => each.startsWith("+"))).toBe(true);
      expect(shown.at(-1)).toBe(`${indent}${fence}`);
    }),
  );
});

test("a suggested change that's never ended goes on to the end, and one after inline code still shows", () => {
  expect(withSuggestions("```suggestion\na\n")).toBe(
    "\n**Suggested change**\n\n```diff\n+a\n+\n```",
  );
  expect(withSuggestions("```suggestion``` is how:\n~~~suggestion\na\n~~~")).toBe(
    "```suggestion``` is how:\n\n**Suggested change**\n\n~~~diff\n+a\n~~~",
  );
});

test.each([
  "```ts\nconst suggestion = 1;\n```",
  "```ts suggestion\na\n```",
  "```suggestions\na\n```",
  "````md\n```suggestion\na\n```\n````",
  "As a ```suggestion\nis",
  "```suggestion``` is how",
  "    ```suggestion\n    a",
  "suggestion",
])("what suggests no change stays as it's written, as %j", (markdown) => {
  expect(withSuggestions(markdown, ["b"])).toBe(markdown);
});

const hunk = "@@ -4,3 +4,4 @@ function a() {\n one\n-two\n+Two\n three\n+four";

// The lines that a change replaces in a thread made on these.
function replacedOn(
  made: { line: number; start: { line: number; side: "LEFT" | "RIGHT" } | null } | null,
  given: Partial<ReturnType<typeof pullThread>["position"]> = {},
): string[] {
  const { position } = pullThread();

  return replacedIn({
    position: { ...position, made: made && { ...made, commit: "1a" }, ...given },
    hunk,
  });
}

test("a change replaces the lines of the new side that its thread is on, as GitHub shows them with it", () => {
  expect(replacedOn({ line: 7, start: null })).toStrictEqual(["four"]);
  expect(replacedOn({ line: 7, start: { line: 5, side: "RIGHT" } })).toStrictEqual([
    "Two",
    "three",
    "four",
  ]);
  expect(replacedOn({ line: 7, start: { line: 4, side: "RIGHT" } })).toHaveLength(4);
});

test("the lines a change replaces aren't known where GitHub doesn't show them all, or the thread is on none, or on removed ones", () => {
  expect(replacedOn({ line: 7, start: { line: 3, side: "RIGHT" } })).toStrictEqual([]);
  expect(replacedOn({ line: 7, start: { line: 6, side: "LEFT" } })).toStrictEqual([]);
  expect(replacedOn({ line: 7, start: null }, { side: "LEFT" })).toStrictEqual([]);
  expect(replacedOn(null)).toStrictEqual([]);
});
