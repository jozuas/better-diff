import * as fc from "fast-check";

const whitespace = [" ", "\n", "\r", "\t"];

export const blank = fc.string({ unit: fc.constantFrom(...whitespace), maxLength: 3 });

// What a message says, with whatever at either end.
export const text = fc.string({
  unit: fc.constantFrom("a", "é", "😀", ...whitespace),
  minLength: 1,
  maxLength: 5,
});

// What's posted of a message, and what's typed after it, which says something, with the whitespace that's
// between them.
export const typedAfter = fc.record({
  posted: text,
  gap: blank,
  more: text.map((typed) => `b${typed}`),
});
