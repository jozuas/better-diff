import * as fc from "fast-check";
import { expect, test } from "vitest";

import { saidParts, saidPlain } from "./said-words";

test("commands in what's said are set apart from what's around them", () => {
  const parts = saidParts("Install `gh`, or run `gh auth login`.");

  expect(parts.filter(({ isCommand }) => isCommand).map(({ text }) => text)).toStrictEqual([
    "gh",
    "gh auth login",
  ]);
});

const words = fc.string({ unit: fc.constantFrom("a", " ", "é", "\n", "'") });

test("nothing of what's said is left out but its backticks, in parts, each in its place, or plain", () => {
  fc.assert(
    fc.property(fc.array(words, { minLength: 1 }), (texts) => {
      const said = texts.join("`");
      const parts = saidParts(said);

      expect(parts.map(({ text }) => text)).toStrictEqual(texts);
      expect(parts.map(({ at }) => at)).toStrictEqual([...texts.keys()]);
      expect(saidPlain(said)).toBe(texts.join(""));
    }),
  );
});
