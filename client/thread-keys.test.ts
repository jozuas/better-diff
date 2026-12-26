import { expect, test } from "vitest";

import type { CommandIn } from "./keymap";
import { threadCommand } from "./thread-keys";
import type { ThreadKeys } from "./thread-keys";

type Did = [string, ...(number | boolean)[]][];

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
    onFold: (isFolded) => {
      did.push(["fold", isFolded]);
    },
    onGitHub: heard("GitHub"),
    ...given,
  });

  return its ? did : [...did, ["not its own"]];
}

test("with focus on a thread, keys move to the thread after it and before it, and back to its lines, and open it on GitHub", () => {
  expect(doneBy("nextThread")).toStrictEqual([["step", 1]]);
  expect(doneBy("previousThread")).toStrictEqual([["step", -1]]);
  expect(doneBy("toLines")).toStrictEqual([["lines"]]);
  expect(doneBy("onGitHub")).toStrictEqual([["GitHub"]]);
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
