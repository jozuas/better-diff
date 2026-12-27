import * as fc from "fast-check";
import { expect, test } from "vitest";

import { pullThread } from "../test/pull-threads";
import {
  agentTold,
  isStill,
  openness,
  sayingOf,
  stillUnresolved,
  toastOptions,
} from "./posting-told";
import type { ReviewNotice, ReviewNow, Told } from "./posting-told";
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

// What there is as nothing pends, nor any thread's resolved, but for what's given.
function now(given: Partial<ReviewNow> = {}): ReviewNow {
  return { comments: 0, hasPending: false, resolved: new Set(), ...given };
}

test("what's said of comments left pending is so for as long as that many are, or more", () => {
  fc.assert(
    fc.property(fc.nat(5), fc.nat(5), fc.boolean(), (left, comments, hasPending) => {
      expect(isStill({ ...notice, left }, now({ comments, hasPending }))).toBe(comments >= left);
    }),
  );
  expect(isStill(notice, now({ hasPending: true }))).toBe(true);
});

const unresolved = ["t1", "t2"];

test("what's said of threads that weren't resolved is so for as long as any of them isn't", () => {
  const of = { ...notice, unresolved };

  expect(isStill(of, now({ resolved: new Set(["t1", "t3"]) }))).toBe(true);
  expect(isStill(of, now({ comments: 1, resolved: new Set(unresolved) }))).toBe(false);
  expect(isStill({ ...of, left: 1 }, now({ resolved: new Set(["t1"]) }))).toBe(true);
  expect(isStill({ ...of, left: 2 }, now({ resolved: new Set(unresolved) }))).toBe(false);
  expect(isStill({ ...of, left: 1 }, now({ comments: 1, resolved: new Set(unresolved) }))).toBe(
    true,
  );
});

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

test("what's said of a review pending on GitHub is no longer so to say once that's known of, which is said then", () => {
  const ofPending = { ...notice, isOfPending: true };

  expect(isStill(ofPending, now({ comments: 1 }))).toBe(true);
  expect(isStill(ofPending, now({ comments: 1, hasPending: true }))).toBe(false);
});
