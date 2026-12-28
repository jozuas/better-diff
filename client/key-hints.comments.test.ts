import * as fc from "fast-check";
import { expect, test } from "vitest";

import { bothWays, elsewhere, leading, reviewing, said, someWays } from "../test/hints";
import { hintsIn } from "./key-hints";

const files = bothWays;

test("a comment has the keys that edit it, delete it and send it to an agent, then those that move focus on from it, those that act on its file, and the one that moves back to its lines", () => {
  expect(
    said(hintsIn.comment({ button: "delete it", sends: true, mark: "Reviewed", files }, false)),
  ).toStrictEqual([
    "Enter: Edit",
    "Backspace: Delete",
    "G: Send to agent",
    "↓ ↑: Move",
    ...reviewing,
    "V: Reviewed",
    "Alt+↓ Alt+↑: File",
    "←: Lines",
    ...elsewhere,
  ]);
});

test("a comment in a file that can't be marked as reviewed has all its keys but the one that marks it", () => {
  const button = "delete it";
  const all = said(hintsIn.comment({ button, sends: false, mark: "Unmark", files }, false));

  expect(
    said(hintsIn.comment({ button, sends: false, mark: undefined, files }, false)),
  ).toStrictEqual(all.filter((hint) => hint !== "V: Unmark"));
  expect(all).toContain("V: Unmark");
});

test("a comment has the arrows that move focus to a file's bar only the ways they lead somewhere", () => {
  const comment = { button: "delete it", sends: true, mark: undefined };

  fc.assert(
    fc.property(someWays, (ways) => {
      expect(said(hintsIn.comment({ ...comment, files: ways }, false))).toStrictEqual(
        leading(said(hintsIn.comment({ ...comment, files }, false)), "File", ways),
      );
    }),
  );
});

test("a reply, and a comment that isn't finished, have all a comment's keys but the one that sends it to an agent", () => {
  const button = "delete it";
  const all = said(hintsIn.comment({ button, sends: true, mark: "Reviewed", files }, false));

  expect(
    said(hintsIn.comment({ button, sends: false, mark: "Reviewed", files }, false)),
  ).toStrictEqual(all.filter((hint) => hint !== "G: Send to agent"));
});

test("the keys that move focus on from a comment say there has to be another, and the one that deletes it, which button it presses", () => {
  expect(
    hintsIn.comment({ button: "delete it", sends: true, mark: undefined, files }, false),
  ).toStrictEqual(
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

const review = { submits: [{ keys: "Ctrl+Enter", does: "Approve\u2026" }], leaves: "Cancel" };
const { sidebar } = { sidebar: undefined };

test("a comment the review lists has the keys that edit it and delete it, those that press the review's buttons, those that move focus on from it, and those that discard the review and leave it", () => {
  expect(
    said(hintsIn.reviewItem({ button: "delete it", shows: true, review }, false)),
  ).toStrictEqual([
    "Enter: Edit",
    "Backspace: Delete",
    "Ctrl+Enter: Approve\u2026",
    "↓ ↑: Move",
    "→: Diff",
    "Shift+Backspace: Discard review",
    "Esc: Cancel",
  ]);
});

test("what the review lists only to be read is copied, rather than edited", () => {
  const item = { button: "delete it", shows: false, review };

  expect(said(hintsIn.reviewItem({ ...item, does: "Copy" }, false))).toStrictEqual([
    "Enter: Copy",
    "Backspace: Delete",
    "Ctrl+Enter: Approve\u2026",
    "↓ ↑: Move",
    "Shift+Backspace: Discard review",
    "Esc: Cancel",
  ]);
});

test("a comment for another pull request, which the review doesn't send, has the key that sends it to an agent by itself", () => {
  const item = { button: "delete it", shows: true, review, does: "Copy", sends: true } as const;

  expect(said(hintsIn.reviewItem(item, false)).slice(0, 4)).toStrictEqual([
    "Enter: Copy",
    "Backspace: Delete",
    "G: Send to agent",
    "Ctrl+Enter: Approve\u2026",
  ]);
});

test("a reply the sidebar lists has none of the keys of the review, but those that work anywhere in the panel, and move on from it, to itself in its diff too", () => {
  const hints = hintsIn.reviewItem({ button: "delete it", shows: true, review: sidebar }, false);

  expect(said(hints)).toStrictEqual([
    "Enter: Edit",
    "Backspace: Delete",
    "↓ ↑: Move",
    "→: Diff",
    ...reviewing,
    ...elsewhere,
  ]);
  expect(hints).toContainEqual({ keys: "N", does: "Comments", needs: "comments" });
});

test("a comment or a reply that's listed has the key that moves into its diff only while one shows it, and those that lose anything say which button they press", () => {
  const item = { button: "delete it", shows: false };
  const discards = { keys: "Shift+Backspace", does: "Discard review", button: "review:discard" };

  for (const place of [review, sidebar]) {
    const hints = hintsIn.reviewItem({ ...item, review: place }, false);

    expect(said(hints)).not.toContain("→: Diff");
    expect(hints).toContainEqual({ keys: "Backspace", does: "Delete", button: "delete it" });
  }

  expect(hintsIn.reviewItem({ ...item, review }, false)).toContainEqual(discards);
  expect(hintsIn.unsavedItem(review, false)).toContainEqual(discards);
});

test("what's being written, as the review lists it, has the key that goes on with it, beside those that act on the review", () => {
  expect(said(hintsIn.unsavedItem(review, false))).toStrictEqual([
    "Enter: Go on writing",
    "Ctrl+Enter: Approve\u2026",
    "↓ ↑: Move",
    "Shift+Backspace: Discard review",
    "Esc: Cancel",
  ]);
});

test("the keys of the comments, the threads, the review, the one sent, what's compared and the sidebar's tabs say what the panel has to have for them, and no others do", () => {
  const nowhere = hintsIn.nowhere({ list: "files", hidden: false }, false);

  expect(
    nowhere.filter(({ needs }) => needs !== undefined).map(({ does, needs }) => [does, needs]),
  ).toStrictEqual([
    ["Swap back", "swapsBack"],
    ["Review", "review"],
    ["Threads", "threads"],
    ["Comments", "comments"],
    ["Send threads", "unresolved"],
    ["Restore", "sent"],
    ["Pull request", "pull"],
    ["Files", "files"],
    ["Commits", "commits"],
    ["Commit", "steps"],
    ["Base", "picks"],
    ["Head", "picks"],
    ["Swap", "swaps"],
  ]);
});
