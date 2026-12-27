import { expect, test, vi } from "vitest";

import { deleteLeft, editFace, leftFaces } from "./actions";

test("what's pending is edited first, by the button's name for it", () => {
  expect(editFace("Edit reply")).toStrictEqual({
    label: "Edit reply",
    icon: "Pencil",
    does: "Edit",
  });
});

test("a reply or a message left with another pull request is copied, or deleted, which asks first", () => {
  const { none } = { none: undefined };
  const onCopy = vi.fn<() => void>();

  expect([leftFaces("reply", onCopy, none), leftFaces("message", onCopy, none)]).toStrictEqual([
    { first: { label: "Copy reply", icon: "Copy", does: "Copy" }, onFirst: onCopy },
    { first: { label: "Copy message", icon: "Copy", does: "Copy" }, onFirst: onCopy },
  ]);
  expect((["reply", "message"] as const).map(deleteLeft)).toStrictEqual([
    { label: "Delete reply", confirmation: "Confirm delete?", icon: "Trash2" },
    { label: "Delete message", confirmation: "Confirm delete?", icon: "Trash2" },
  ]);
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
