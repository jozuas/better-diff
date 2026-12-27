import { expect, test } from "vitest";

import { pullThread } from "../test/pull-threads";
import {
  agentTold,
  canPressAny,
  openness,
  sayingOf,
  stillUnresolved,
  toastOptions,
} from "./posting-told";
import type { ReviewNotice, Told } from "./posting-told";
import { listedThreads } from "./pull-threads";

const severities = ["done", "warning", "error", "waiting"] as const;

function toldAs(severity: Told["severity"], toast = "Posted."): Told {
  return { severity, said: "It's posted.", toast };
}

test("what came of sending the review to an agent matters as the toast of it did, and says the same of it in the review", () => {
  expect(
    (["success", "warning", "error"] as const).map((variant) =>
      agentTold({ message: "Sent.", variant }),
    ),
  ).toStrictEqual(
    (["done", "warning", "error"] as const).map((severity) => ({
      severity,
      said: "Sent.",
      toast: "Sent.",
      isOfAgent: true,
    })),
  );
});

test("a toast shows by how what it says matters", () => {
  expect(severities.map((severity) => toastOptions(toldAs(severity)).variant)).toStrictEqual([
    "success",
    "warning",
    "error",
    "info",
  ]);
});

test("a toast stays four seconds, and a second more for each 40 characters over 60", () => {
  const stays = [0, 60, 61, 100, 300].map(
    (length) => toastOptions(toldAs("done", "x".repeat(length))).durationMs,
  );

  expect(stays).toStrictEqual([4000, 4000, 4025, 5000, 10_000]);
});

test("the review says it where it shows, and else a toast does, after which the review says it as it's opened, but where it's done", () => {
  const each = severities.map((severity) => toldAs(severity));
  const others = each.slice(1);

  expect(each.map((told) => sayingOf(told, true))).toStrictEqual(
    each.map((told) => ({ toasts: [], last: told })),
  );
  expect(others.map((told) => sayingOf(told, false))).toStrictEqual(
    others.map((told) => ({ toasts: [told], last: told })),
  );
  expect(sayingOf(toldAs("done"), false)).toStrictEqual({
    toasts: [toldAs("done")],
    last: undefined,
  });
});

test("the review's open from each time it's opened until it's closed", () => {
  const { isOpen, open } = openness();

  expect(isOpen()).toBe(false);

  const close = open();

  expect(isOpen()).toBe(true);

  close();

  expect(isOpen()).toBe(false);
});

const notice: ReviewNotice = { severity: "warning", said: "Hm." };

const unresolved = ["t1", "t2"];

test("those of the threads it says weren't resolved that still aren't are named", () => {
  const listed = listedThreads(
    [pullThread(), pullThread({ id: "t2", isResolved: true }), pullThread({ id: "t3" })],
    new Map(),
  );

  expect(
    stillUnresolved({ ...notice, unresolved }, listed).map(({ thread }) => thread.id),
  ).toStrictEqual(["t1"]);
  expect(stillUnresolved(notice, listed)).toStrictEqual([]);
});

test("something the review says can be pressed where it has a page to go to, or something to try again, or says what came of the last try", () => {
  const last = { ...notice };
  const { none } = { none: undefined };

  expect([
    canPressAny([notice, last], last),
    canPressAny([notice, { ...notice, url: "https://github.com" }], none),
    canPressAny([{ ...notice, retries: true }], none),
  ]).toStrictEqual([true, true, true]);
  expect([
    canPressAny([notice, { ...notice, retries: false, url: undefined }], last),
    canPressAny([], none),
  ]).toStrictEqual([false, false]);
});
