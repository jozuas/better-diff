import * as fc from "fast-check";
import { expect, test } from "vitest";

import { selectedCommit, selectedRange } from "../test/compared";
import {
  againstOf,
  commitsNamed,
  dateStyle,
  factsOf,
  rangeTitle,
  sinceReviewLabel,
  titled,
} from "./commit-details";

const format = new Intl.DateTimeFormat("en-GB", { ...dateStyle, timeZone: "UTC" });

// 1 December 2026, 16:38:26 UTC, in seconds since 1970.
const written = Date.UTC(2026, 11, 1, 16, 38, 26) / 1000;

const hour = 60 * 60 * 1000;

test("lists a commit's author, and when it was written, to the minute, and how long ago that was", () => {
  const commit = selectedCommit({ author: "Ada Lovelace", authored: written, committed: written });

  expect(factsOf(commit, written * 1000 + 2 * hour, format)).toStrictEqual([
    { label: "Author", value: "Ada Lovelace" },
    { label: "Authored", value: "1 Dec 2026, 16:38 · 2h ago" },
  ]);
});

test("lists when a commit was committed after when it was written, where that reads differently", () => {
  const committed = written + 24 * 60;
  const commit = selectedCommit({ author: "Ada Lovelace", authored: written, committed });

  expect(factsOf(commit, committed * 1000, format)).toStrictEqual([
    { label: "Author", value: "Ada Lovelace" },
    { label: "Authored", value: "1 Dec 2026, 16:38 · 24m ago" },
    { label: "Committed", value: "1 Dec 2026, 17:02" },
  ]);
});

test("lists when a commit was committed only where that's in another minute than when it was written", () => {
  const time = fc.integer({ min: 0, max: 4_000_000_000 });

  fc.assert(
    fc.property(time, fc.integer({ min: -180, max: 180 }), (authored, later) => {
      const committed = Math.max(0, authored + later);
      const facts = factsOf(selectedCommit({ authored, committed }), committed * 1000, format);

      expect(facts.some(({ label }) => label === "Committed")).toBe(
        Math.floor(authored / 60) !== Math.floor(committed / 60),
      );
    }),
    {
      examples: [
        [120, 59],
        [119, 1],
      ],
    },
  );
});

const text = fc.string({ unit: fc.constantFrom("a", ":", " ", "\n", "\r", "\t", "é", "😀") });

test("a commit's message shows whole, as its subject and the rest of it, but for the trailers at its end, and only them", () => {
  fc.assert(
    fc.property(text, text, (message, trailers) => {
      const { subject, rest } = titled({ message: message + trailers, trailers });

      expect(subject + rest).toBe(message);
    }),
  );
});

test("a commit's subject is the paragraph its message starts with, up to the first blank line, which the rest starts with", () => {
  fc.assert(
    fc.property(text, (message) => {
      const { subject, rest } = titled({ message, trailers: "" });

      expect(subject).not.toContain("\n\n");
      expect(rest).toMatch(/^(?:\n\n[\s\S]*)?$/u);
    }),
    {
      examples: [["Fix the login\n\nIt failed.\n\nTwice."], ["Fix\nthe login"], [""], ["\n\nLate"]],
    },
  );
});

test.each([
  ["Fix the login", "", "Fix the login", ""],
  ["Fix the login\n\nIt failed.\n\nTwice.\n", "", "Fix the login", "\n\nIt failed.\n\nTwice.\n"],
  ["Fix\nthe login\n\nIt failed.", "", "Fix\nthe login", "\n\nIt failed."],
  [
    "Fix the login\n\nCo-Authored-By: A <a@b.c>\n",
    "Co-Authored-By: A <a@b.c>\n",
    "Fix the login",
    "\n\n",
  ],
  ["", "", "", ""],
])(
  "the message %j, with the trailers %j, has the subject %j, and after it %j",
  (message, trailers, subject, rest) => {
    expect(titled({ message, trailers })).toStrictEqual({ subject, rest });
  },
);

test.each([
  [[], ["None, a root commit"]],
  [["a1b2c3d"], []],
  [["a1b2c3d", "b2c3d4e"], ["a1b2c3d and b2c3d4e, diffed against a1b2c3d"]],
  [["a1b2c3d", "b2c3d4e", "c3d4e5f"], ["a1b2c3d, b2c3d4e and c3d4e5f, diffed against a1b2c3d"]],
])("lists of a commit with the parents %j, as its parents, %j", (parents, said) => {
  const facts = factsOf(selectedCommit({ parents }), written * 1000, format);

  expect(facts.slice(2)).toStrictEqual(said.map((value) => ({ label: "Parents", value })));
});

test("the bar of a range of commits says how many they are, and from which to which", () => {
  expect(rangeTitle(selectedRange())).toBe("3 commits, 1111aaa to 3333ccc");
});

test.each([
  [2, 2, undefined],
  [10, 10, undefined],
  [11, 10, "and 1 more"],
  [345, 10, "and 335 more"],
])(
  "the bar of a range of %i commits names the newest %i of them, and says how many others there are: %j",
  (count, first, others) => {
    const commits = Array.from({ length: count }, (_, index) => ({
      hash: `hash ${index}`,
      short: `short ${index}`,
      subject: `Commit ${index}`,
    }));

    expect(commitsNamed({ commits })).toStrictEqual({ named: commits.slice(0, first), others });
  },
);

test("the bar of a range of commits says which its files are diffed against, or that they're against none", () => {
  expect(againstOf(selectedRange())).toStrictEqual({
    label: "Against",
    value: "0000fff, just before 1111aaa",
  });
  expect(againstOf(selectedRange({ parent: null }))).toStrictEqual({
    label: "Against",
    value: "Nothing, as 1111aaa is a root commit",
  });
});

test.each([
  ["review", 0, "Since the review sent 1 Dec 2026, 16:38 \u00B7 Just now"],
  ["threads", 2 * hour, "Since the threads sent 1 Dec 2026, 16:38 \u00B7 2h ago"],
  ["changesRequested", 2 * hour, "Since you requested changes 1 Dec 2026, 16:38 \u00B7 2h ago"],
  ["approved", 2 * hour, "Since you approved 1 Dec 2026, 16:38 \u00B7 2h ago"],
  ["commented", 2 * hour, "Since you commented 1 Dec 2026, 16:38 \u00B7 2h ago"],
  ["dismissed", 2 * hour, "Since you reviewed 1 Dec 2026, 16:38 \u00B7 2h ago"],
] as const)(
  "the bar over the changes since the last review, or since threads were last sent, says which it was, and when, to the minute, and how long ago that was: %s, %i ms, as %j",
  (how, elapsed, label) => {
    const at = written * 1000;

    expect(sinceReviewLabel({ how, at }, at + elapsed, format)).toBe(label);
  },
);
