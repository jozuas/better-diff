import * as fc from "fast-check";
import { expect, test } from "vitest";

import {
  bothWays,
  elsewhere,
  leading,
  reviewing,
  said,
  someWays,
  withoutSwap,
} from "../test/hints";
import { pullHintsIn } from "./pull-hints";

// What each place in the pull request's tab ends its hints with: the keys that move focus through it, those
// a review goes on by, and those that work anywhere, with what's there on GitHub or not.
const move = "↓ ↑: Move";
const section = "Alt+↓ Alt+↑: Section";
const through = [move, ...reviewing, section, ...elsewhere];
const throughLinked = [move, ...reviewing, "O: GitHub", section, ...elsewhere];
const onFromThread = withoutSwap(throughLinked);

// There's something to move focus to, and another section, on both sides.
const beside = { moves: bothWays, sections: bothWays };

// An unresolved thread that a diff shows, which the viewer can reply to and resolve.
const thread = {
  canReply: true,
  canResolve: true,
  isResolved: false,
  onAgent: undefined,
  unfolded: undefined,
  hasFolded: false,
  ...beside,
};

test("a thread has the keys that reply to it, resolve it, send it to an agent, move into its diff and open it on GitHub, and then those that move focus on", () => {
  expect(said(pullHintsIn.thread(thread, false))).toStrictEqual([
    "Enter: Reply",
    "D: Resolve",
    "G: Send to agent",
    "→: Diff",
    ...onFromThread,
  ]);
});

test("a thread sent to an agent has the key that opens that, after the one that sends it", () => {
  const sent = { ...thread, onAgent: () => {} };

  expect(said(pullHintsIn.thread(sent, false)).slice(2, 5)).toStrictEqual([
    "G: Send to agent",
    "W: Open agent",
    "→: Diff",
  ]);
});

test("a thread no diff shows has the key that unfolds it in its row, or once it's unfolded, folds it", () => {
  const resolved = { ...thread, isResolved: true };

  expect(said(pullHintsIn.thread({ ...resolved, unfolded: false }, false))).toStrictEqual([
    "Enter: Reply",
    "D: Unresolve",
    "G: Send to agent",
    "→: Unfold",
    ...onFromThread,
  ]);
  expect(said(pullHintsIn.thread({ ...resolved, unfolded: true }, false))).toStrictEqual([
    "Enter: Reply",
    "D: Unresolve",
    "G: Send to agent",
    "←: Fold",
    ...onFromThread,
  ]);
});

test("a thread that's unfolded in its row, whose comments have anything folded, has the key that unfolds that too", () => {
  const folded = { ...thread, hasFolded: true };

  expect(said(pullHintsIn.thread({ ...folded, unfolded: true }, false)).slice(3, 6)).toStrictEqual([
    "→: Show more",
    "←: Fold",
    move,
  ]);
  expect(
    [undefined, false].map(
      (unfolded) => said(pullHintsIn.thread({ ...folded, unfolded }, false))[3],
    ),
  ).toStrictEqual(["→: Diff", "→: Unfold"]);
});

test("a thread has no key that replies to it, nor one that resolves it, where GitHub doesn't let the viewer", () => {
  expect(
    said(pullHintsIn.thread({ ...thread, canReply: false, canResolve: false }, false)),
  ).toStrictEqual(["G: Send to agent", "→: Diff", ...onFromThread]);
});

test("a section's heading has the key that collapses it, or once it's collapsed, expands it", () => {
  expect(said(pullHintsIn.heading({ expanded: true, ...beside }, false))).toStrictEqual([
    "←: Collapse",
    ...through,
  ]);
  expect(said(pullHintsIn.heading({ expanded: false, ...beside }, false))).toStrictEqual([
    "→: Expand",
    ...through,
  ]);
});

test("a review has the key that opens it on GitHub, and where it says anything, that unfolds it, or folds it", () => {
  expect(
    said(pullHintsIn.item({ unfolded: undefined, onGitHub: true, ...beside }, false)),
  ).toStrictEqual([...throughLinked]);
  expect(
    said(pullHintsIn.item({ unfolded: false, onGitHub: true, ...beside }, false)),
  ).toStrictEqual(["→: Unfold", ...throughLinked]);
  expect(
    said(pullHintsIn.item({ unfolded: true, onGitHub: true, ...beside }, false)),
  ).toStrictEqual(["←: Fold", ...throughLinked]);
});

test("what Enter presses says what that does, and has no key that opens GitHub while there's no page to open", () => {
  expect(
    said(pullHintsIn.item({ enter: "Try again", onGitHub: false, ...beside }, true)).slice(0, 2),
  ).toStrictEqual(["↩: Try again", "↓ ↑: Move"]);
});

test("what shows diffs has the key that moves focus into them", () => {
  const since = { enter: "Show changes", hasDiff: true, onGitHub: false, ...beside };

  expect(said(pullHintsIn.item(since, false))).toStrictEqual([
    "Enter: Show changes",
    "→: Diff",
    ...through,
  ]);
});

test("the pull request's bar has the keys that move focus into its overview and open it on GitHub only once it's read", () => {
  expect(said(pullHintsIn.bar({ isRead: true, ...beside }, false))).toStrictEqual([
    "Enter: Open",
    "→: Overview",
    ...throughLinked,
  ]);
  expect(said(pullHintsIn.bar({ isRead: false, ...beside }, false))).toStrictEqual([
    "Enter: Open",
    ...through,
  ]);
});

test("the note to an agent has the keys that send it, move to another agent, start a new line and close the menu", () => {
  expect(said(pullHintsIn.sendNote(2, false))).toStrictEqual([
    "Enter: Send",
    "↓ ↑: Agent",
    "Shift+Enter: New line",
    "Esc: Close",
  ]);
  expect(said(pullHintsIn.sendNote(2, true))).toStrictEqual([
    "↩: Send",
    "↓ ↑: Agent",
    "⇧↩: New line",
    "Esc: Close",
  ]);
});

test("the note to an agent has the keys that move to another only where there's one", () => {
  expect(said(pullHintsIn.sendNote(1, false))).toStrictEqual([
    "Enter: Send",
    "Shift+Enter: New line",
    "Esc: Close",
  ]);
});

test("what's listed has the arrows that move focus to what's beside it, and to another section, only the ways they lead somewhere", () => {
  fc.assert(
    fc.property(someWays, someWays, (moves, sections) => {
      expect(said(pullHintsIn.thread({ ...thread, moves, sections }, false))).toStrictEqual(
        leading(
          leading(said(pullHintsIn.thread(thread, false)), "Move", moves),
          "Section",
          sections,
        ),
      );
    }),
  );
});
