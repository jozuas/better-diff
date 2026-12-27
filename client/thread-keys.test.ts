import { expect, test } from "vitest";

import type { CommandIn } from "./keymap";
import { pullItemCommand, threadCommand, threadItemCommand } from "./thread-keys";
import type { PullItemKeys, ThreadItemKeys, ThreadKeys } from "./thread-keys";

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
    onRow: () => false,
    onReply: heard("reply"),
    onResolve: heard("resolve"),
    onSend: heard("send"),
    onAgent: heard("agent"),
    onFold: (isFolded) => {
      did.push(["fold", isFolded]);
    },
    onWhole: heard("whole"),
    onFoldBack: () => false,
    onGitHub: heard("GitHub"),
    ...given,
  });

  return its ? did : [...did, ["not its own"]];
}

// What notes what each key did, and what they all move focus with.
function noted() {
  const did: Did = [];

  return {
    did,
    heard: (name: string) => () => {
      did.push([name]);
    },
    moves: {
      onStep: (by: number) => {
        did.push(["step", by]);
      },
      onSection: (by: number) => {
        did.push(["section", by]);
      },
    },
  };
}

// The same, of a thread the sidebar lists.
function doneInRow(
  command: CommandIn<"threadItem">,
  given: Partial<ThreadItemKeys> = {},
  own = true,
): Did {
  const { did, heard, moves } = noted();

  const its = threadItemCommand(command, own, {
    ...moves,
    canReply: true,
    canResolve: true,
    onShow: heard("show"),
    onFold: heard("fold"),
    isUnfolded: false,
    onUnfoldAll: heard("all"),
    onFoldBack: () => false,
    onReply: heard("reply"),
    onResolve: heard("resolve"),
    onSend: heard("send"),
    onAgent: heard("agent"),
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

test("a key opens the agent a thread was sent to, with focus on it or on one of its buttons, and a listed one's, where there's one to open", () => {
  for (const own of [true, false]) {
    expect(doneBy("openAgent", {}, own)).toStrictEqual([["agent"]]);
    expect(doneInRow("openAgent", {}, own)).toStrictEqual([["agent"]]);
  }

  expect(doneBy("openAgent", { onAgent: undefined })).toStrictEqual([]);
});

test("keys reply to a thread and resolve it where GitHub lets the viewer, and else do nothing", () => {
  expect([doneBy("reply"), doneBy("resolve")]).toStrictEqual([[["reply"]], [["resolve"]]]);
  expect([
    doneBy("reply", { canReply: false }),
    doneBy("resolve", { canResolve: false }),
  ]).toStrictEqual([[], []]);
});

test("the key that writes on lines, M, replies to a thread as Enter does, with focus on it or on one of its buttons, and to a listed one, where GitHub lets the viewer", () => {
  for (const own of [true, false]) {
    expect(doneBy("comment", {}, own)).toStrictEqual([["reply"]]);
    expect(doneInRow("comment", {}, own)).toStrictEqual([["reply"]]);
  }

  expect(doneBy("comment", { canReply: false })).toStrictEqual([]);
  expect(doneInRow("comment", { canReply: false })).toStrictEqual([]);
});

test("pressing Enter on a thread's button is the button's, rather than a reply, and the other keys are the thread's", () => {
  expect(doneBy("reply", {}, false)).toStrictEqual([["not its own"]]);
  expect(doneBy("resolve", {}, false)).toStrictEqual([["resolve"]]);
});

test("the arrows unfold a resolved thread that's folded, and fold one that isn't, or from any other, or one that's folded, go back to its lines, and the right one shows all of one that isn't folded", () => {
  const folded = { isResolved: true, isFolded: true };
  const unfolded = { isResolved: true, isFolded: false };

  expect([doneBy("unfold", folded), doneBy("fold", folded)]).toStrictEqual([
    [["fold", false]],
    [["lines"]],
  ]);
  expect([doneBy("unfold", unfolded), doneBy("fold", unfolded)]).toStrictEqual([
    [["whole"]],
    [["fold", true]],
  ]);
  expect([doneBy("unfold"), doneBy("fold")]).toStrictEqual([[["whole"]], [["lines"]]]);
});

test("the left arrow first folds back what's been unfolded in a thread's comments, unless the thread's folded itself", () => {
  const did: Did = [];

  const listed: Partial<ThreadKeys> = {
    isResolved: true,
    onFoldBack: () => {
      did.push(["back"]);

      return true;
    },
    onRow: () => {
      did.push(["row"]);

      return true;
    },
  };

  expect(doneBy("fold", listed)).toStrictEqual([]);
  expect(did).toStrictEqual([["back"]]);

  doneBy("fold", { ...listed, isFolded: true });

  expect(did).toStrictEqual([["back"], ["row"]]);
});

test("the left arrow goes from a thread to its row, where the sidebar lists it, resolved or not", () => {
  const did: Did = [];

  const listed: Partial<ThreadKeys> = {
    onRow: () => {
      did.push(["row"]);

      return true;
    },
  };

  expect([doneBy("fold", listed), doneBy("fold", { ...listed, isResolved: true })]).toStrictEqual([
    [],
    [],
  ]);
  expect(did).toStrictEqual([["row"], ["row"]]);
});

const moving = [
  ["down", ["step", 1]],
  ["up", ["step", -1]],
  ["groupDown", ["section", 1]],
  ["groupUp", ["section", -1]],
] as const;

test("with focus on a thread the sidebar lists, keys move through what it lists, go into the thread, fold it, and do as they do under its line", () => {
  for (const [command, done] of moving) {
    expect(doneInRow(command)).toStrictEqual([done]);
  }

  expect([doneInRow("show"), doneInRow("fold")]).toStrictEqual([[["show"]], [["fold"]]]);
  expect(
    (["reply", "resolve", "send", "onGitHub"] as const).map((command) => doneInRow(command)),
  ).toStrictEqual([[["reply"]], [["resolve"]], [["send"]], [["GitHub"]]]);
  expect([
    doneInRow("reply", { canReply: false }),
    doneInRow("resolve", { canResolve: false }),
    doneInRow("reply", {}, false),
    doneInRow("resolve", {}, false),
  ]).toStrictEqual([[], [], [["not its own"]], [["resolve"]]]);
});

test("on a thread that's unfolded in its row, the right arrow unfolds what its comments have folded, and the left one folds that back, or else the thread", () => {
  const back = { isUnfolded: true, onFoldBack: () => true };

  expect(doneInRow("show", { isUnfolded: true })).toStrictEqual([["all"]]);
  expect(doneInRow("fold", { isUnfolded: true })).toStrictEqual([["fold"]]);
  expect(doneInRow("fold", back)).toStrictEqual([]);
  expect(doneInRow("fold", { ...back, isUnfolded: false })).toStrictEqual([["fold"]]);
});

// The same, of what else it lists, which does each of what only some of that does, or none.
function doneOn(command: CommandIn<"pullItem">, doesAll: boolean): Did {
  const { did, heard, moves } = noted();

  const its: PullItemKeys = {
    ...moves,
    onGitHub: heard("GitHub"),
    onFold: (isFolded) => {
      did.push(["fold", isFolded]);
    },
    onInto: heard("into"),
  };

  pullItemCommand(command, doesAll ? its : moves);

  return did;
}

test("with focus on what else the sidebar lists of the pull request, keys move on from it, and unfold it, go into what it shows, fold it or open it on GitHub where that can be done", () => {
  for (const [command, done] of moving) {
    expect(doneOn(command, false)).toStrictEqual([done]);
  }

  const others = ["unfold", "fold", "onGitHub"] as const;

  expect(others.map((command) => doneOn(command, true))).toStrictEqual([
    [["fold", false], ["into"]],
    [["fold", true]],
    [["GitHub"]],
  ]);
  expect(others.map((command) => doneOn(command, false))).toStrictEqual([[], [], []]);
});
