import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { Action } from "./actions";
import { confirmation } from "./confirmation";
import { controlsStore, pressing } from "./controls";
import { latePresses, readIn } from "./read-in";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const target = { file: { group: "modified", path: "a.txt" }, version: "1" } as const;

const stage: Action = { operation: "stage", label: "Stage" };

const discard: Action = { ...stage, operation: "discard", confirmation: "Confirm discard?" };

// Calls back only once `show` is called, as a view does once it shows what changed.
function showing() {
  const callbacks: (() => void)[] = [];

  return {
    shown: (callback: () => void) => {
      callbacks.push(callback);
    },
    show: () => {
      for (const callback of callbacks.splice(0)) {
        callback();
      }
    },
  };
}

// A panel whose buttons are pressed by keys, or by the pointer once `isKeyed` is false, with what the
// actions it runs did, in order. Each ends as `run` does.
function panel(run: () => Promise<boolean>) {
  const store = controlsStore();
  const view = showing();
  const done: string[] = [];
  const input = { isKeyed: true };

  const late = latePresses(
    () => input.isKeyed,
    () => store.state().busy,
  );

  const confirm = confirmation((armed) => {
    store.update({ armed });
  });

  const press = pressing(
    { store, confirm, late },
    async ({ operation }, pressed) => {
      done.push(`${operation} ${"version" in pressed ? pressed.version : ""}`);

      const isRefused = await run();

      return isRefused;
    },
    view.shown,
  );

  return { store, view, done, input, late, press };
}

const applied = vi.fn<() => Promise<boolean>>().mockResolvedValue(false);

const refused = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);

test("an action keeps the panel busy while it runs, and until what it changed shows", async () => {
  const { store, view, done, press } = panel(applied);
  const ran = vi.fn<() => void>();

  press("a", stage, target, ran);

  expect(ran).toHaveBeenCalledTimes(1);
  expect(store.state().busy).toBe(true);

  await vi.advanceTimersByTimeAsync(0);

  expect(done).toStrictEqual(["stage 1"]);
  expect(store.state().busy).toBe(true);

  view.show();

  expect(store.state().busy).toBe(false);
});

test("an action that fails leaves the panel not busy once what it changed shows, and another can run", async () => {
  const { store, view, done, press } = panel(
    vi.fn<() => Promise<boolean>>().mockRejectedValue(new Error("failed")),
  );

  press("a", stage, target);
  await vi.advanceTimersByTimeAsync(0);
  view.show();

  expect(store.state().busy).toBe(false);

  await vi.advanceTimersByTimeAsync(0);
  press("a", stage, target);

  expect(done).toStrictEqual(["stage 1", "stage 1"]);
});

test("an action that asks for confirmation runs once it's confirmed", () => {
  const { store, done, press } = panel(applied);
  const ran = vi.fn<() => void>();

  press("a", discard, target, ran);

  expect(store.state()).toStrictEqual({ armed: "a", busy: false });
  expect(ran).not.toHaveBeenCalled();

  press("a", discard, target, ran);

  expect(done).toStrictEqual(["discard 1"]);
  expect(ran).toHaveBeenCalledTimes(1);
});

test("a key pressed right after what has focus changed neither runs an action, nor asks for confirmation, nor confirms", () => {
  const { store, done, late, press } = panel(applied);

  late.changed();
  press("a", stage, target);
  press("b", discard, target);

  expect(store.state().armed).toBeUndefined();

  vi.advanceTimersByTime(readIn);
  press("b", discard, target);
  late.changed();
  press("b", discard, target);

  expect(store.state().armed).toBe("b");
  expect(done).toStrictEqual([]);

  vi.advanceTimersByTime(readIn);
  press("b", discard, target);

  expect(done).toStrictEqual(["discard 1"]);
});

test("a key pressed again right after an action was refused does nothing, while one after it was applied runs the next", async () => {
  const kept = panel(refused);
  const gone = panel(applied);

  for (const { press } of [kept, gone]) {
    press("a", stage, target);
  }

  await vi.advanceTimersByTimeAsync(0);

  for (const { view } of [kept, gone]) {
    view.show();
  }

  await vi.advanceTimersByTimeAsync(0);

  for (const { press } of [kept, gone]) {
    press("a", stage, { ...target, version: "2" });
  }

  expect(kept.done).toStrictEqual(["stage 1"]);
  expect(gone.done).toStrictEqual(["stage 1", "stage 2"]);

  kept.input.isKeyed = false;
  kept.press("a", stage, { ...target, version: "3" });

  expect(kept.done).toStrictEqual(["stage 1", "stage 3"]);
});
