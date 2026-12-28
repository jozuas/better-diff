import { expect, test } from "vitest";

import { labelOf, showsLines, unchangedButton } from "./labels";

test.each([
  ["unchanged", "No changes"],
  ["renamed", "Renamed"],
  ["symlink", "Symlink"],
  ["binary", "Binary file, changed"],
  ["unmerged", "Merge conflicts"],
  ["whitespace", "Only whitespace changes"],
  ["submodule", "Submodule"],
  ["submodule files", "Submodule's files changed"],
  ["repository", "Git repository"],
] as const)("labels a diff of kind %s %j instead of showing it", (kind, label) => {
  expect(labelOf({ kind, hunks: [] })).toBe(label);
});

test.each([
  ["new", "Binary file, new"],
  ["deleted", "Binary file, deleted"],
] as const)("labels a %s binary file's diff %j", (whole, label) => {
  expect(labelOf({ kind: "binary", hunks: [], whole })).toBe(label);
});

test("shows a mode change on its own without a label, as its bar shows it", () => {
  expect(labelOf({ kind: "mode", hunks: [] })).toBeUndefined();
});

test("labels a new or deleted empty file's diff, which has no lines, as an empty file", () => {
  expect(labelOf({ kind: "text", hunks: [] })).toBe("Empty file");
});

test.each([
  ["generated", "Generated file"],
  ["large", "Large diff"],
] as const)("labels a diff collapsed as %s %j", (collapsed, label) => {
  expect(labelOf({ kind: "text", hunks: [], collapsed })).toBe(label);
});

test("shows a diff with lines", () => {
  expect(
    labelOf({
      kind: "text",
      hunks: [
        {
          oldStart: 1,
          newStart: 1,
          lines: [{ kind: "added", text: "a", newline: true, runs: [] }],
        },
      ],
    }),
  ).toBeUndefined();
});

// A diff as far as whether it shows its lines.
type Shown = Parameters<typeof showsLines>[0];

const oneLine: Shown["hunks"] = [
  {
    oldStart: 1,
    newStart: 1,
    lines: [{ kind: "added", text: "a", newline: true, runs: [] }],
  },
];

test.each<[string, Shown]>([
  ["a diff with lines", { kind: "text", hunks: oneLine }],
  ["a mode change on its own, which its bar shows", { kind: "mode", hunks: [] }],
  ["a rename on its own, under its label", { kind: "renamed", hunks: [] }],
  [
    "a diff of changes only to hidden whitespace, under its label",
    { kind: "whitespace", hunks: [] },
  ],
])("shows the lines a comment keeps shown of %s", (_, diff) => {
  expect(showsLines(diff)).toBe(true);
});

test.each<[string, Shown]>([
  ["a diff collapsed", { kind: "text", hunks: oneLine, collapsed: "generated" }],
  ["a rename on its own collapsed", { kind: "renamed", hunks: [], collapsed: "large" }],
  [
    "changes only to hidden whitespace collapsed",
    { kind: "whitespace", hunks: [], collapsed: "generated" },
  ],
  ["a new or deleted empty file", { kind: "text", hunks: [] }],
  ["a file without changes", { kind: "unchanged", hunks: [] }],
  ["a binary file", { kind: "binary", hunks: [] }],
  ["a symlink", { kind: "symlink", hunks: [] }],
  ["a file with merge conflicts", { kind: "unmerged", hunks: [] }],
  ["a submodule", { kind: "submodule", hunks: [] }],
])("shows no lines of %s, only its label", (_, diff) => {
  expect(showsLines(diff)).toBe(false);
});

test.each([
  [1, "1 unchanged line"],
  [2, "2 unchanged lines"],
  [27, "27 unchanged lines"],
])("says %i of a hunk's unchanged lines left out before it as %j", (count, label) => {
  expect(unchangedButton(count, "hidden")).toStrictEqual({ label, hides: false });
});

test.each([
  [1, "Hide 1 unchanged line"],
  [27, "Hide 27 unchanged lines"],
])(
  "while %i of a hunk's unchanged lines before it show, says it hides them as %j",
  (count, label) => {
    expect(unchangedButton(count, "open")).toStrictEqual({ label, hides: true });
  },
);

test("the middle of a hunk's bar shows how many unchanged lines are left out before it, which shows them, or while they're open, hides them, and nothing while there are none", () => {
  expect(unchangedButton(27, "hidden")).toStrictEqual({
    label: "27 unchanged lines",
    hides: false,
  });
  expect(unchangedButton(1, "open")).toStrictEqual({ label: "Hide 1 unchanged line", hides: true });
  expect(unchangedButton(0, "hidden")).toBeUndefined();
  expect(unchangedButton(0, "open")).toBeUndefined();
});
