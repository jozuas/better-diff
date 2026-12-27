import { expect, test } from "vitest";

import type { CommandIn } from "./keymap";
import type { ListPlace } from "./list-focus";
import { resolvedCommand, threadCommand, threadItemCommand } from "./thread-keys";
import type { ThreadKeys } from "./thread-keys";

type Did = [string, ...(number | boolean | string)[]][];

// What a key that gives the command does with focus on a thread, or on what's in it, and whether it's
// the thread's to do.
function doneBy(command: CommandIn<"thread">, given: Partial<ThreadKeys> = {}, own = true): Did {
  const did: Did = [];

  function heard(name: string) {
    return () => {
      did.push([name]);
    };
  }

  const its = threadCommand(command, own, {
    canReply: true,
    canResolve: true,
    isResolved: false,
    isFolded: false,
    onStep: (by) => {
      did.push(["step", by]);

      return true;
    },
    onLines: heard("lines"),
    onReply: heard("reply"),
    onResolve: heard("resolve"),
    onSend: heard("send"),
    onFold: (isFolded) => {
      did.push(["fold", isFolded]);
    },
    onGitHub: heard("GitHub"),
    ...given,
  });

  return its ? did : [...did, ["not its own"]];
}

test("with focus on a thread, keys move to the thread after it and before it, and back to its lines, and open it on GitHub, and send it to an agent", () => {
  expect(doneBy("nextThread")).toStrictEqual([["step", 1]]);
  expect(doneBy("previousThread")).toStrictEqual([["step", -1]]);
  expect(doneBy("toLines")).toStrictEqual([["lines"]]);
  expect(doneBy("onGitHub")).toStrictEqual([["GitHub"]]);
  expect(doneBy("send")).toStrictEqual([["send"]]);
});

test("keys reply to a thread and resolve it where GitHub lets the viewer, and else do nothing", () => {
  expect([doneBy("reply"), doneBy("resolve")]).toStrictEqual([[["reply"]], [["resolve"]]]);
  expect([
    doneBy("reply", { canReply: false }),
    doneBy("resolve", { canResolve: false }),
  ]).toStrictEqual([[], []]);
});

test("pressing Enter on a thread's button is the button's, rather than a reply, and the other keys are the thread's", () => {
  expect(doneBy("reply", {}, false)).toStrictEqual([["not its own"]]);
  expect(doneBy("resolve", {}, false)).toStrictEqual([["resolve"]]);
});

test("the arrows unfold a resolved thread that's folded, and fold one that isn't, and from any other, or one that's folded, the left one goes back to its lines", () => {
  const folded = { isResolved: true, isFolded: true };
  const unfolded = { isResolved: true, isFolded: false };

  expect([doneBy("unfold", folded), doneBy("fold", folded)]).toStrictEqual([
    [["fold", false]],
    [["lines"]],
  ]);
  expect([doneBy("unfold", unfolded), doneBy("fold", unfolded)]).toStrictEqual([
    [],
    [["fold", true]],
  ]);
  expect([doneBy("unfold"), doneBy("fold")]).toStrictEqual([[], [["lines"]]]);
});

const order: ListPlace[] = [7, "thread:t1", "resolved", "thread:t2"];

// The same, of a thread the review lists, at the place, or of what shows the resolved ones.
function doneInReview(
  command: CommandIn<"threadItem">,
  { place = "thread:t1", shown = true, canReply = true, own = true } = {},
): Did {
  const did: Did = [];

  function heard(name: string) {
    return () => {
      did.push([name]);
    };
  }

  const moves = {
    order,
    focus: {
      to: (to: ListPlace) => {
        did.push(["to", String(to)]);
      },
    },
  };

  const its =
    place === "resolved"
      ? resolvedCommand(command, { ...moves, place, onShow: heard("show") })
      : threadItemCommand(command, own, {
          ...moves,
          place: "thread:t1",
          canReply,
          canResolve: true,
          onShow: shown ? heard("show") : undefined,
          onReply: heard("reply"),
          onResolve: heard("resolve"),
          onSend: heard("send"),
          onGitHub: heard("GitHub"),
        });

  return its ? did : [...did, ["not its own"]];
}

test("with focus on a thread the review lists, keys move to what's listed after it and before it, show it in its diff, where one can, and do as they do under its line", () => {
  expect(doneInReview("down")).toStrictEqual([["to", "resolved"]]);
  expect(doneInReview("up")).toStrictEqual([["to", "7"]]);
  expect([doneInReview("show"), doneInReview("show", { shown: false })]).toStrictEqual([
    [["show"]],
    [],
  ]);
  expect(
    (["reply", "resolve", "send", "onGitHub"] as const).map((command) => doneInReview(command)),
  ).toStrictEqual([[["reply"]], [["resolve"]], [["send"]], [["GitHub"]]]);
  expect([
    doneInReview("reply", { canReply: false }),
    doneInReview("reply", { own: false }),
    doneInReview("resolve", { own: false }),
  ]).toStrictEqual([[], [["not its own"]], [["resolve"]]]);
});

test("with focus on what shows the resolved threads, keys move on from it, and show them, and Enter presses it", () => {
  const place = "resolved";

  expect(doneInReview("down", { place })).toStrictEqual([["to", "thread:t2"]]);
  expect(doneInReview("up", { place })).toStrictEqual([["to", "thread:t1"]]);
  expect(doneInReview("show", { place })).toStrictEqual([["show"]]);
  expect(doneInReview("reply", { place })).toStrictEqual([["not its own"]]);
  expect(
    (["onGitHub", "send"] as const).map((command) => doneInReview(command, { place })),
  ).toStrictEqual([[["not its own"]], [["not its own"]]]);
});
