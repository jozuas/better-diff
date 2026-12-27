import * as fc from "fast-check";
import { expect, test } from "vitest";

import { blank, text, typedAfter } from "../test/typed-after";
import { afterPosted } from "./posted-message";
import { changedBy, noReview } from "./review";

test("what a message says after what was posted is all that's typed after it, but for the whitespace between them", () => {
  fc.assert(
    fc.property(typedAfter, ({ posted, gap, more }) => {
      expect(afterPosted(`${posted}${gap}${more}`, posted)).toBe(more);
    }),
  );
});

test("whitespace typed after what was posted is left while nothing else is, and so is that a message starts with that was posted without one", () => {
  fc.assert(
    fc.property(text, blank, typedAfter, (posted, gap, { more }) => {
      expect(afterPosted(`${posted}${gap}`, posted)).toBe(gap);
      expect(afterPosted(`${gap}${more}`, "")).toBe(`${gap}${more}`);
    }),
  );
});

test("a message that doesn't start with what was posted says nothing after it", () => {
  const messages = ["Why", "why?", " Why?", ""];

  expect(messages.filter((message) => afterPosted(message, "Why?") !== undefined)).toStrictEqual(
    [],
  );
});

test("a message typed over what it said before that was posted is what's typed after that, or all of it where it no longer starts with it, but not once it says something else", () => {
  const posted = { ...noReview, posted: "Hm" };

  function typedOver(said: string, typed: string, message = ""): string {
    return changedBy({ ...posted, message }, [{ kind: "message", text: typed, said }]).message;
  }

  expect([
    typedOver("Hm", "Hm, and"),
    typedOver("Hm, and", "Hm, and more", ", and"),
    typedOver("Hm", "H"),
    typedOver("Hm", "Hm, and", "Another"),
    typedOver("Another", "Another one"),
  ]).toStrictEqual([", and", ", and more", "H", "Another", "Another one"]);
});
