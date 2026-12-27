import { expect, test } from "vitest";

import { copyFace, deleteLeft, editFace } from "./actions";

test("what's pending is edited first, by the button's name for it", () => {
  expect(editFace("Edit reply")).toStrictEqual({
    label: "Edit reply",
    icon: "Pencil",
    does: "Edit",
  });
});

test("a reply or a message left with another pull request is copied, or deleted, which asks first", () => {
  expect((["reply", "message"] as const).map(copyFace)).toStrictEqual([
    { label: "Copy reply", icon: "Copy", does: "Copy" },
    { label: "Copy message", icon: "Copy", does: "Copy" },
  ]);
  expect((["reply", "message"] as const).map(deleteLeft)).toStrictEqual([
    { label: "Delete reply", confirmation: "Confirm delete?", icon: "Trash2" },
    { label: "Delete message", confirmation: "Confirm delete?", icon: "Trash2" },
  ]);
});
