import * as fc from "fast-check";
import { expect, test } from "vitest";

import { mentions } from "./mentions";

test.each([
  "@octocat, is that so?",
  "Is that so, @octocat?",
  "Is that so @Octocat",
  "cc @grace/@octocat.",
  "Ask **@octocat**, or _@octocat_",
  "(@octocat) knows",
  "@octocat's was better",
  "ねえ@octocatさん",
  "> Why?\n\n@octocat why?",
  "`limit` is @octocat's",
  "cc`limit`@octocat",
  "```ts\nlimit();\n```\n@octocat?",
  "See https://example.com/a @octocat",
])("%j mentions octocat", (body) => {
  expect(mentions(body, "octocat")).toBe(true);
  expect(mentions(body.toUpperCase(), "octocat")).toBe(true);
});

test.each([
  "octocat, is that so?",
  "@octocats, is that so?",
  "@octocat-bot, is that so?",
  "@octocat--bot, is that so?",
  "@octocat_corp, is that so?",
  "@octocat/tools has it",
  "@octocat.com",
  "@the-octocat",
  "mail ada@octocat, or ada_@octocat",
  "Add `@octocat` to it",
  "Add ``a ` @octocat`` to it",
  "```\n@octocat\n```",
  "~~~yaml\nowner: @octocat\n",
  "> @octocat why?\n\nSo?",
  "<!-- @octocat -->Done",
  "https://example.com/@octocat",
  "HTTP://example.com/@octocat",
])("%j doesn't mention octocat", (body) => {
  expect(mentions(body, "octocat")).toBe(false);
});

const name = fc.stringMatching(/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/u);

test("a comment mentions those named after an @ in what it says, each by all of their name, whatever comes between", () => {
  const between = fc.constantFrom(" ", ", ", "\n", ". ", " `@code` ", "? (", " — ", "!\n\n");
  const said = fc.array(fc.tuple(between, name), { maxLength: 4 });

  fc.assert(
    fc.property(said, name, (parts, other) => {
      const body = parts.map(([before, each]) => `${before}@${each}`).join("");
      const names = parts.map(([, each]) => each.toLowerCase());

      expect(names.filter((each) => !mentions(body, each))).toStrictEqual([]);
      expect(mentions(body, other)).toBe(names.includes(other.toLowerCase()));
    }),
  );
});
