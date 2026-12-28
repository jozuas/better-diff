import { expect, test, vi } from "vitest";

import { deleteLeft, editFace, leftFaces, moveFace } from "./actions";

test("what's pending is edited first, by the button's name for it", () => {
  expect(editFace("Edit reply")).toStrictEqual({
    label: "Edit reply",
    icon: "Pencil",
    does: "Edit",
  });
});

test("what's left with another pull request is copied, or deleted, which asks first", () => {
  const { none } = { none: undefined };
  const onCopy = vi.fn<() => void>();

  const kinds = ["comment", "reply", "message"] as const;

  expect(kinds.map((kind) => leftFaces(kind, onCopy, none))).toStrictEqual([
    { first: { label: "Copy comment", icon: "Copy", does: "Copy" }, onFirst: onCopy },
    { first: { label: "Copy reply", icon: "Copy", does: "Copy" }, onFirst: onCopy },
    { first: { label: "Copy message", icon: "Copy", does: "Copy" }, onFirst: onCopy },
  ]);
  expect(kinds.map(deleteLeft)).toStrictEqual([
    { label: "Delete comment", confirmation: "Confirm delete?", icon: "Trash2" },
    { label: "Delete reply", confirmation: "Confirm delete?", icon: "Trash2" },
    { label: "Delete message", confirmation: "Confirm delete?", icon: "Trash2" },
  ]);
});

test("a comment is moved to the branch's own pull request by a button that says which that is", () => {
  expect(moveFace(22)).toStrictEqual({
    label: "Move to #22",
    icon: undefined,
    does: "Move to #22",
  });
});

test("a message that came late is the review's first, and then copied", () => {
  const onCopy = vi.fn<() => void>();
  const onUse = vi.fn<() => void>();

  expect(leftFaces("message", onCopy, onUse)).toStrictEqual({
    first: { label: "Use instead", icon: undefined, does: "Use instead" },
    onFirst: onUse,
    second: { label: "Copy message", icon: "Copy", does: "Copy", onPress: onCopy },
  });
});
