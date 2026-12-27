import { expect, test } from "vitest";

import { elsewhere, reviewing, said } from "../test/hints";
import { hintsIn } from "./key-hints";

test("a comment has the keys that edit it and delete it, and then those that move focus on from it, and back to its lines", () => {
  expect(said(hintsIn.comment("delete it", false))).toStrictEqual([
    "Enter: Edit",
    "Backspace: Delete",
    "↓ ↑: Move",
    ...reviewing,
    "←: Lines",
    ...elsewhere,
  ]);
});

test("the keys that move focus on from a comment say there has to be another, and the one that deletes it, which button it presses", () => {
  expect(hintsIn.comment("delete it", false)).toStrictEqual(
    expect.arrayContaining([
      { keys: "Backspace", does: "Delete", button: "delete it" },
      { keys: "↓ ↑", does: "Move", needs: "otherComments" },
      { keys: "N", does: "Comments", needs: "otherComments" },
    ]),
  );
});

test("where a comment's written, the keys save it, start a new line and leave it, or discard it once that's asked", () => {
  expect(said(hintsIn.editor("Comment", false, false))).toStrictEqual([
    "Enter: Comment",
    "Shift+Enter: New line",
    "Esc: Cancel",
  ]);
  expect(said(hintsIn.editor("Save", true, true))).toStrictEqual([
    "↩: Save",
    "⇧↩: New line",
    "Esc: Discard draft",
  ]);
});

test("where a reply that can be saved another way is written, that one's key does, after the one that saves it", () => {
  const resolving = { command: "saveAndResolve", does: "Reply and resolve" } as const;
  const unresolving = { command: "saveUnresolving", does: "Save, don't resolve" } as const;

  expect(said(hintsIn.editor("Reply", false, true, resolving))).toStrictEqual([
    "↩: Reply",
    "⌘↩: Reply and resolve",
    "⇧↩: New line",
    "Esc: Cancel",
  ]);
  expect(said(hintsIn.editor("Save", false, false, unresolving))[1]).toBe(
    "Ctrl+Shift+Enter: Save, don't resolve",
  );
});

const submits = [{ keys: "Ctrl+Enter", does: "Approve\u2026" }];

test("a comment the review lists has the keys that edit it and delete it, those given that press the review's buttons, those that move focus on from it, and the one that discards the review, and a reply the sidebar lists, neither of those that act on the review", () => {
  const item = { button: "delete it", shows: true };

  expect(said(hintsIn.reviewItem({ ...item, discardable: true, submits }, false))).toStrictEqual([
    "Enter: Edit",
    "Backspace: Delete",
    "Ctrl+Enter: Approve\u2026",
    "↓ ↑: Move",
    "→: Diff",
    "Shift+Backspace: Discard review",
  ]);
  expect(
    said(hintsIn.reviewItem({ ...item, discardable: false, submits: [] }, false)),
  ).toStrictEqual(["Enter: Edit", "Backspace: Delete", "↓ ↑: Move", "→: Diff"]);
});

test("what the review lists only to be read is copied, rather than edited", () => {
  const item = { button: "delete it", shows: false, discardable: true, submits: [] };

  expect(said(hintsIn.reviewItem({ ...item, does: "Copy" }, false))).toStrictEqual([
    "Enter: Copy",
    "Backspace: Delete",
    "↓ ↑: Move",
    "Shift+Backspace: Discard review",
  ]);
});

test("a comment or a reply that's listed has the key that moves into its diff only while one shows it, and those that lose anything say which button they press", () => {
  const item = { button: "delete it", shows: false, discardable: true, submits };
  const hints = hintsIn.reviewItem(item, false);
  const discards = { keys: "Shift+Backspace", does: "Discard review", button: "review:discard" };

  expect(said(hints)).toStrictEqual([
    "Enter: Edit",
    "Backspace: Delete",
    "Ctrl+Enter: Approve\u2026",
    "↓ ↑: Move",
    "Shift+Backspace: Discard review",
  ]);
  expect(hints).toStrictEqual(
    expect.arrayContaining([{ keys: "Backspace", does: "Delete", button: "delete it" }, discards]),
  );
  expect(hintsIn.unsavedItem(submits, false)).toContainEqual(discards);
});

test("what's being written, as the review lists it, has the key that goes on with it, beside those that act on the review", () => {
  expect(said(hintsIn.unsavedItem(submits, false))).toStrictEqual([
    "Enter: Go on writing",
    "Ctrl+Enter: Approve\u2026",
    "↓ ↑: Move",
    "Shift+Backspace: Discard review",
  ]);
});

test("the keys of the comments, the threads, the review, the one sent, what's compared and the sidebar's tabs say what the panel has to have for them, and no others do", () => {
  const nowhere = hintsIn.nowhere({ list: "files", hidden: false }, false);

  expect(
    nowhere.filter(({ needs }) => needs !== undefined).map(({ does, needs }) => [does, needs]),
  ).toStrictEqual([
    ["Review", "review"],
    ["Threads", "threads"],
    ["Comments", "comments"],
    ["Send threads", "unresolved"],
    ["Restore review", "sent"],
    ["Pull request", "pull"],
    ["Files", "files"],
    ["Commits", "commits"],
    ["Commit", "steps"],
    ["Base", "picks"],
    ["Head", "picks"],
    ["Swap", "swaps"],
  ]);
});
