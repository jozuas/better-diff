import { expect, test } from "vitest";

import type { Verdict } from "../shared/posting";
import type { ListPlace } from "./list-focus";
import { messageCommand, noticesCommand, verdictCommand } from "./review-commands";

type InMessage = Parameters<typeof messageCommand>;

// What a key does in the review's message, by where the caret is, and whether it's handled.
function inMessage(
  command: InMessage[0],
  at: Partial<Pick<InMessage[1], "isAtEnd" | "isUnderNotices">> = {},
): [boolean, string[]] {
  const done: string[] = [];

  const isHandled = messageCommand(command, {
    isAtEnd: false,
    isUnderNotices: false,
    ...at,
    onSubmit: () => {
      done.push("submitted");
    },
    onList: () => {
      done.push("moved on");
    },
    onNotices: () => {
      done.push("moved up");
    },
  });

  return [isHandled, done];
}

test("in the review's message, Enter presses its first button wherever the caret is, ↓ moves on from its end alone, and ↑ up from its start alone, to what's said over it", () => {
  const ends = { isAtEnd: true, isUnderNotices: true };

  expect([inMessage("submit", ends), inMessage("submit")]).toStrictEqual([
    [true, ["submitted"]],
    [true, ["submitted"]],
  ]);
  expect([
    inMessage("intoList", { isAtEnd: true }),
    inMessage("intoList", { isUnderNotices: true }),
  ]).toStrictEqual([
    [true, ["moved on"]],
    [false, []],
  ]);
  expect([
    inMessage("intoNotices", { isUnderNotices: true }),
    inMessage("intoNotices", { isAtEnd: true }),
  ]).toStrictEqual([
    [true, ["moved up"]],
    [false, []],
  ]);
});

// What a key does in what's said over the message, by whether there's more to press that way.
function inNotices(command: "up" | "down", hasNext: boolean): (number | "message")[] {
  const done: (number | "message")[] = [];

  noticesCommand(command, {
    onStep: (by) => {
      done.push(by);

      return hasNext;
    },
    onMessage: () => {
      done.push("message");
    },
  });

  return done;
}

test("in what's said over the message, ↓ and ↑ move from one thing to press to another, and ↓ from the last to the message, and ↑ from the first nowhere", () => {
  expect([
    inNotices("down", true),
    inNotices("down", false),
    inNotices("up", true),
    inNotices("up", false),
  ]).toStrictEqual([[1], [1, "message"], [-1], [-1]]);
});

const verdicts: readonly Verdict[] = ["COMMENT", "APPROVE", "REQUEST_CHANGES"];

type Command = Parameters<typeof verdictCommand>[0];

// What a key does with focus on the review's verdict, the one given, before what the review lists.
function onVerdict(command: Command, verdict: Verdict): (Verdict | ListPlace | "submitted")[] {
  const done: (Verdict | ListPlace | "submitted")[] = [];

  const isHandled = verdictCommand(command, {
    verdict,
    onVerdict: (chosen) => {
      done.push(chosen);
    },
    onSubmit: () => {
      done.push("submitted");
    },
    order: ["verdict", 1, 2],
    focus: {
      to: (place) => {
        done.push(place);
      },
    },
  });

  expect(isHandled).toBe(true);

  return done;
}

test("on the review's verdict, → chooses the next, and ← the one before, round from the last to the first and back", () => {
  expect(verdicts.map((verdict) => onVerdict("nextVerdict", verdict))).toStrictEqual([
    ["APPROVE"],
    ["REQUEST_CHANGES"],
    ["COMMENT"],
  ]);
  expect(verdicts.map((verdict) => onVerdict("previousVerdict", verdict))).toStrictEqual([
    ["REQUEST_CHANGES"],
    ["COMMENT"],
    ["APPROVE"],
  ]);
});

test("on the review's verdict, Enter presses its first button, ↓ moves on to what it lists, and ↑ back to its message", () => {
  expect(
    (["submit", "down", "up"] as const).map((command) => onVerdict(command, "COMMENT")),
  ).toStrictEqual([["submitted"], [1], ["message"]]);
});
