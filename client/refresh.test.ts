import * as fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { refreshOnChanges } from "./refresh";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

// What happens to a view: the changes are told to be at a version, what it shows is read at one, or
// it's told to stop refreshing.
type Happening =
  | { kind: "told"; version: string }
  | { kind: "read"; version: string }
  | { kind: "stop" };

// Few versions, so that the changes are often told to be at the one shown.
const version = fc.constantFrom("a", "b", "c");

const happening: fc.Arbitrary<Happening> = fc.oneof(
  { weight: 6, arbitrary: fc.record({ kind: fc.constant("told" as const), version }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("read" as const), version }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("stop" as const) }) },
);

// Each a while after the one before it.
const happenings = fc.array(fc.record({ after: fc.integer({ min: 0, max: 3000 }), happening }), {
  maxLength: 12,
});

// How each refresh in turn goes: how many milliseconds it takes, and whether it fails. Those after
// the last take none, and don't fail.
interface Outcome {
  takes: number;
  fails: boolean;
}

const outcomes = fc.array(
  fc.record({ takes: fc.integer({ min: 0, max: 3000 }), fails: fc.boolean() }),
  { maxLength: 12 },
);

// What the changes were last told to be at, what the view shows them at, by what it was first read
// at and the last refresh that didn't fail, and whether it's been told to stop.
interface State {
  told: string | undefined;
  shown: string | undefined;
  stopped: boolean;
}

// What happened, in order, and when, with the state after it, or for a refresh that began, before.
// A refresh that ended is rested after for so long at least, and at most while the changes are told
// to be at no other version.
type Entry = State & { at: number } & (
    | { kind: "happened" }
    | { kind: "began"; version: string }
    | { kind: "ended"; failed: boolean; version: string; rested: number; longest: number }
  );

async function elapsed(milliseconds: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

// How long a refresh that took the milliseconds should be rested after, at least.
function restAfter(took: number, failed: boolean): number {
  return failed ? Math.max(1000, 2 * took) : 2 * took;
}

// How long a refresh that failed, as the one of so many running that did, should be rested after
// at most: twice as long each time, from what it's rested after at least, up to a minute.
function longestAfter(rested: number, failures: number): number {
  return Math.max(rested, Math.min(rested * 2 ** (failures - 1), 60_000));
}

// What refreshOnChanges does as the happenings happen, with a refresh that goes as the outcomes
// say, until nothing is left for it to do.
async function run(
  given: readonly { after: number; happening: Happening }[],
  refreshes: readonly Outcome[],
): Promise<Entry[]> {
  const stopping = new AbortController();
  const start = Date.now();
  const log: Entry[] = [];
  const state: State = { told: undefined, shown: undefined, stopped: false };
  let began = 0;
  // How many refreshes running failed, since the changes were told to be at another version.
  let failures = 0;

  function now(): number {
    return Date.now() - start;
  }

  const following = refreshOnChanges(async (asked) => {
    const { takes, fails } = refreshes[began] ?? { takes: 0, fails: false };

    began += 1;
    log.push({ kind: "began", version: asked, at: now(), ...state });
    await elapsed(takes);

    if (!fails) {
      state.shown = asked;
    }

    failures = fails ? failures + 1 : 0;

    const rested = restAfter(takes, fails);

    log.push({
      kind: "ended",
      failed: fails,
      version: asked,
      rested,
      longest: fails ? longestAfter(rested, failures) : rested,
      at: now(),
      ...state,
    });

    if (fails) {
      throw new Error("The refresh failed.");
    }
  }, stopping.signal);

  function happen(happened: Happening): void {
    switch (happened.kind) {
      case "told": {
        failures = happened.version === state.told ? failures : 0;
        state.told = happened.version;
        log.push({ kind: "happened", at: now(), ...state });
        following.told(happened.version);
        break;
      }

      case "read": {
        state.shown ??= happened.version;
        log.push({ kind: "happened", at: now(), ...state });
        following.read(happened.version);
        break;
      }

      case "stop": {
        state.stopped = true;
        log.push({ kind: "happened", at: now(), ...state });
        stopping.abort();
        break;
      }
    }
  }

  async function take(rest: readonly { after: number; happening: Happening }[]): Promise<void> {
    const [next, ...later] = rest;

    if (next !== undefined) {
      await vi.advanceTimersByTimeAsync(next.after);
      happen(next.happening);
      await take(later);
    }
  }

  await take(given);
  await vi.runAllTimersAsync();

  return log;
}

// Whether a refresh is called for: what's shown has been read, the changes aren't at the version
// it's at, and it hasn't been told to stop.
function calledFor({ told, shown, stopped }: State): boolean {
  return !stopped && shown !== undefined && told !== undefined && told !== shown;
}

interface Busy {
  // When the rest after the last refresh that ended is over, or was, if one has.
  free: number;
  // Whether a refresh is under way.
  refreshing: boolean;
}

// Whether the changes were told to be at another version than the one whose refresh ended at the
// index, by the time what's at the other index happened, which ends the rest after it, once it has
// rested as long as it does at least.
function movedBy(log: readonly Entry[], ended: number, by: number): boolean {
  return log.slice(ended, by + 1).some(({ told }) => told !== log[ended]?.told);
}

// As the entry at the index happens.
function busyAt(log: readonly Entry[], index: number): Busy {
  const ended = log.slice(0, index).findLastIndex(({ kind }) => kind !== "happened");
  const last = log[ended];

  return {
    free:
      last?.kind === "ended"
        ? last.at + (movedBy(log, ended, index) ? last.rested : last.longest)
        : -Infinity,
    refreshing: last?.kind === "began",
  };
}

// The refreshes that began though none was called for, or for another version than the changes were
// last told to be at, or while another was under way.
function uncalledFor(log: readonly Entry[]): Entry[] {
  return log.filter(
    (entry, index) =>
      entry.kind === "began" &&
      !(calledFor(entry) && entry.version === entry.told && !busyAt(log, index).refreshing),
  );
}

// The refreshes that began before the rest after the one before was over.
function unrested(log: readonly Entry[]): Entry[] {
  return log.filter((entry, index) => entry.kind === "began" && entry.at < busyAt(log, index).free);
}

// What happened that called for a refresh, with none under way and the rest after the last over,
// without one beginning at once.
function leftWaiting(log: readonly Entry[]): Entry[] {
  return log.filter((entry, index) => {
    const { free, refreshing } = busyAt(log, index);
    const next = log[index + 1];

    return (
      entry.kind === "happened" &&
      calledFor(entry) &&
      !refreshing &&
      entry.at > free &&
      !(next?.kind === "began" && next.at === entry.at)
    );
  });
}

// What happened since the refresh that ended at the index, by the time.
function happenedBy(log: readonly Entry[], index: number, time: number): number {
  return (
    index + log.slice(index + 1).filter(({ kind, at }) => kind === "happened" && at <= time).length
  );
}

// When the rest after the refresh that ended at the index is over without anything ending it: as
// long after as it rests at least, where the changes were told to be at another version by then,
// and else as long as it rests at most. Unknown where they're told to be at another between the
// two, which ends the rest then, as one called for at once.
function restedAt(log: readonly Entry[], index: number): number | undefined {
  const ended = log[index];

  if (ended?.kind !== "ended") {
    return undefined;
  }

  const least = ended.at + ended.rested;
  const most = ended.at + ended.longest;

  if (movedBy(log, index, happenedBy(log, index, least))) {
    return least;
  }

  return movedBy(log, index, happenedBy(log, index, most)) ? undefined : most;
}

// The state as the rest after the refresh that ended at the index is over, at the time, unless
// something happens just then, when it may be either side of that.
function stateAt(log: readonly Entry[], index: number, time: number): State | undefined {
  const until = log.slice(index, happenedBy(log, index, time) + 1);

  return until.some(({ kind, at }) => kind === "happened" && at === time)
    ? undefined
    : until.at(-1);
}

// The refreshes that ended with one called for as the rest after them was over, without one
// beginning then.
function leftRested(log: readonly Entry[]): Entry[] {
  return log.filter((_, index) => {
    const free = restedAt(log, index);
    const state = free === undefined ? undefined : stateAt(log, index, free);

    return (
      state !== undefined &&
      calledFor(state) &&
      !log.some(({ kind, at }) => kind === "began" && at === free)
    );
  });
}

test("refreshes one at a time, for the version the changes were last told to be at, and only while what's shown, once it's read, isn't at it, until it's told to stop", async () => {
  await fc.assert(
    fc.asyncProperty(happenings, outcomes, async (given, refreshes) => {
      expect(uncalledFor(await run(given, refreshes))).toStrictEqual([]);
    }),
  );
});

test("rests twice as long as a refresh took before the next, a second at least after one that failed, and twice as long each time one fails again, up to a minute, while the changes are told to be at no other version", async () => {
  await fc.assert(
    fc.asyncProperty(happenings, outcomes, async (given, refreshes) => {
      expect(unrested(await run(given, refreshes))).toStrictEqual([]);
    }),
    {
      examples: [
        [
          [
            { after: 0, happening: { kind: "read", version: "a" } },
            { after: 0, happening: { kind: "told", version: "b" } },
            { after: 400, happening: { kind: "told", version: "c" } },
          ],
          [{ takes: 300, fails: false }],
        ],
      ],
    },
  );
});

test("refreshes at once when a refresh comes to be called for, unless it's refreshing or resting, as it does after failing only as long as after one failure once the changes are told to be at another version", async () => {
  await fc.assert(
    fc.asyncProperty(happenings, outcomes, async (given, refreshes) => {
      expect(leftWaiting(await run(given, refreshes))).toStrictEqual([]);
    }),
    {
      examples: [
        [
          [
            { after: 0, happening: { kind: "told", version: "b" } },
            { after: 500, happening: { kind: "read", version: "a" } },
          ],
          [],
        ],
      ],
    },
  );
});

test("refreshes as soon as it has rested, if a refresh is called for then, as for a version told of meanwhile, or one whose refresh failed", async () => {
  await fc.assert(
    fc.asyncProperty(happenings, outcomes, async (given, refreshes) => {
      expect(leftRested(await run(given, refreshes))).toStrictEqual([]);
    }),
    {
      examples: [
        [
          [
            { after: 0, happening: { kind: "read", version: "a" } },
            { after: 0, happening: { kind: "told", version: "b" } },
          ],
          [
            { takes: 700, fails: true },
            { takes: 300, fails: true },
          ],
        ],
      ],
    },
  );
});

test("does nothing if the signal has said to stop already", async () => {
  const refresh = vi.fn<(asked: string) => Promise<void>>();
  const following = refreshOnChanges(refresh, AbortSignal.abort());

  following.read("a");
  following.told("b");
  await vi.runAllTimersAsync();

  expect(refresh).not.toHaveBeenCalled();
});
