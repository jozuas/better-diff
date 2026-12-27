import * as fc from "fast-check";
import { expect, test } from "vitest";

import { saidShort, saidWhole } from "./agent-said";

const around = { before: "With ", after: " failed" };

// What shows of the title, of what's said.
function titleIn(said: string): string {
  return said.slice(around.before.length, -around.after.length);
}

// Whether that's the title, or a start of it before an ellipsis.
function isStartOf(title: string, shown: string): boolean {
  return shown === title || (shown.endsWith("…") && title.startsWith(shown.slice(0, -1)));
}

test("a title of up to 24 characters is said whole, and a longer one is cut to no more, with what's said around it", () => {
  expect(saidShort({ ...around, title: "Address review feedback." })).toBe(
    "With Address review feedback. failed",
  );
  expect(saidShort({ ...around, title: "Address review feedback on the sliding window" })).toBe(
    "With Address review feedback… failed",
  );
  expect(saidWhole({ ...around, title: "Address review feedback on the sliding window" })).toBe(
    "With Address review feedback on the sliding window failed",
  );
});

test("a title cut after a word has its ellipsis right after that", () => {
  expect(saidShort({ ...around, title: "Address all the review comments" })).toBe(
    "With Address all the review… failed",
  );
});

test("whatever an agent's called, all that's said around it shows, with a title that's whole, or the start of it, no longer than 24 characters", () => {
  fc.assert(
    fc.property(fc.string({ unit: "grapheme", maxLength: 40 }), (title) => {
      const short = saidShort({ ...around, title });
      const shown = titleIn(short);

      expect(short).toBe(saidWhole({ ...around, title: shown }));
      expect(shown).toMatch(/^.{0,24}$/su);
      expect(isStartOf(title, shown)).toBe(true);
    }),
  );
});
