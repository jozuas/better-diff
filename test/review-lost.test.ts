import * as fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { commentBody } from "./comments";
import { devicesOn, goOn } from "./devices";
import type { Device } from "./devices";
import { marked } from "./marking";
import { inTurn } from "./review-writes";
import { reviewed, textsIn } from "./reviewing";
import type { Doing, Done } from "./reviewing";
import { replied } from "./writing-replies";
import type { DoingReplies } from "./writing-replies";

// What happens on a device: what its user does to the review as it shows there, or what its connection to
// the host does, what's on its way, or its page.
type Step = { on: number } & (
  | { does: "review"; doing: Doing }
  | { does: "replies"; doing: DoingReplies }
  | { does: "connect"; network: Parameters<Device["connect"]>[0] }
  | { does: "mark" | "unmark"; path: string }
  | { does: "reload"; arrives: boolean }
  | { does: "arrive" | "hear" | "hide" }
);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const written = {
  at: fc.nat(),
  // Mostly the same one, as few change it.
  pull: fc.option(fc.constantFrom(12, 12, 12, 13), { nil: null }),
  text: commentBody,
};

// Any that does the review's messages, a comment, or all of it something.
const kinds = [
  "empty",
  "useLate",
  "forget",
  "move",
  "edit",
  "setAside",
  "delete",
  "discard",
  "send",
] as const;

function doing(more: Doing["kind"][]): fc.Arbitrary<Doing> {
  const kind = fc.oneof(
    { weight: 5, arbitrary: fc.constant("type" as const) },
    { weight: 2, arbitrary: fc.constant("add" as const) },
    { weight: 3, arbitrary: fc.constant("edit" as const) },
    { weight: 5, arbitrary: fc.constantFrom(...kinds, ...more) },
  );

  return fc.record({ kind, ...written }, { noNullPrototype: true });
}

const doingReplies: fc.Arbitrary<DoingReplies> = fc.record(
  {
    kind: fc.constantFrom("add", "add", "edit", "edit", "setAside", "delete", "discard"),
    at: fc.nat(),
    text: commentBody,
  },
  { noNullPrototype: true },
);

function step(devices: number, ...more: Doing["kind"][]): fc.Arbitrary<Step> {
  const on = fc.nat(devices - 1);

  return fc.oneof(
    {
      weight: 4,
      arbitrary: fc.record({ on, does: fc.constant("review" as const), doing: doing(more) }),
    },
    {
      weight: 2,
      arbitrary: fc.record({ on, does: fc.constant("replies" as const), doing: doingReplies }),
    },
    {
      weight: 2,
      arbitrary: fc.record({
        on,
        does: fc.constant("connect" as const),
        network: fc.constantFrom("up", "down", "deaf"),
      }),
    },
    {
      weight: 1,
      arbitrary: fc.record({
        on,
        does: fc.constantFrom("mark" as const, "unmark" as const),
        path: fc.constantFrom("a.txt", "b.txt"),
      }),
    },
    {
      weight: 1,
      arbitrary: fc.record({ on, does: fc.constant("reload" as const), arrives: fc.boolean() }),
    },
    {
      weight: 1,
      arbitrary: fc.record({ on, does: fc.constant("hide" as const) }),
    },
    {
      weight: 4,
      arbitrary: fc.record({ on, does: fc.constantFrom("arrive" as const, "hear" as const) }),
    },
  );
}

// What the user of the device does then, with the texts it did away with, and the one it made.
function doneOn(device: Device, each: Step, at: number): Done {
  if (each.does === "review") {
    return reviewed(device.review(), each.doing, at);
  }

  if (each.does === "replies") {
    return replied(device.replies(), each.doing, at);
  }

  if (each.does === "mark" || each.does === "unmark") {
    return marked(device.review(), each, at);
  }

  if (each.does === "connect") {
    device.connect(each.network);
  } else if (each.does === "reload") {
    device.reload(each.arrives);
  } else {
    device[each.does]();
  }

  return { gone: [], made: [] };
}

// Has the steps happen, one after another, and all of it reach the host and every device then, and gives
// what each shows, what the workspace keeps, and the texts it should have: each written on any device, but
// for those that a user of one had it show, and wrote another in place of, deleted or sent.
async function happen(count: number, steps: readonly Step[]) {
  const { devices, kept, replies, settle } = devicesOn(count);
  const texts = new Set<string>();

  await inTurn([...steps.entries()], async ([at, each]) => {
    const device = devices[each.on];

    if (device !== undefined) {
      const { gone, made } = doneOn(device, each, at);

      for (const text of gone) {
        texts.delete(text);
      }

      for (const text of made) {
        texts.add(text);
      }
    }

    await goOn();
  });
  await settle();

  return {
    shown: devices.map((device) => ({
      review: device.review().value(),
      replies: device.replies().value(),
    })),
    kept: { review: kept(), replies: replies() },
    texts: [...texts].toSorted(),
  };
}

test("nothing written in a review, or in reply to its pull request's threads, and no file marked as reviewed, on either of two devices is lost, but what was deleted, replaced, sent or unmarked where it showed, whatever order the host hears of it in, as either's cut off from it, and reloads", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(step(2, "deleteLate"), { maxLength: 30, size: "max" }),
      async (steps) => {
        const { shown, kept, texts } = await happen(2, steps);
        const keeps = textsIn(kept.review, kept.replies);

        expect(keeps).toStrictEqual(expect.arrayContaining(texts));
        expect(new Set(keeps).size).toBe(keeps.length);
        expect(shown).toStrictEqual([kept, kept]);
      },
    ),
    { numRuns: 500 },
  );
});

test("a review written on one device, with its replies, has just what's been written there, however it's cut off from the host, and reloads", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(step(1), { maxLength: 30, size: "max" }), async (steps) => {
      const { shown, kept, texts } = await happen(1, steps);

      expect(textsIn(kept.review, kept.replies)).toStrictEqual(texts);
      expect(shown).toStrictEqual([kept]);
    }),
  );
});
