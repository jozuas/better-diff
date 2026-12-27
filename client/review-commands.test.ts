import { expect, test } from "vitest";

import type { Verdict } from "../shared/posting";
import type { ListPlace } from "./list-focus";
import { messageCommand, verdictCommand } from "./review-commands";

// What a key does in the review's message, with the caret at its end or not, and whether it's handled.
function inMessage(command: "submit" | "intoList", isAtEnd: boolean): [boolean, string[]] {
  const done: string[] = [];

  const isHandled = messageCommand(command, {
    isAtEnd,
    onSubmit: () => {
      done.push("submitted");
    },
    onList: () => {
      done.push("moved on");
    },
  });

  return [isHandled, done];
}

test("in the review's message, Enter presses its first button wherever the caret is, and ↓ moves on from its end alone", () => {
  expect([inMessage("submit", true), inMessage("submit", false)]).toStrictEqual([
    [true, ["submitted"]],
    [true, ["submitted"]],
  ]);
  expect([inMessage("intoList", true), inMessage("intoList", false)]).toStrictEqual([
    [true, ["moved on"]],
    [false, []],
  ]);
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
