import * as fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { messageTyped } from "../client/comments";
import { devicesOn, goOn } from "./devices";
import type { Device } from "./devices";
import { inTurn } from "./review-writes";
import { blank, text } from "./typed-after";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

// What's typed next at the message's end, on the first device, or which of what's on its way between the
// host and one of the devices gets there.
type Step = { does: "type"; typed: string } | { does: "arrive" | "hear"; on: number };

const steps = fc.array(
  fc.oneof(
    fc.oneof(text, blank).map((typed): Step => ({ does: "type", typed })),
    fc.constant<Step>({ does: "arrive", on: 0 }),
    fc.nat(1).map((on): Step => ({ does: "hear", on })),
  ),
  { maxLength: 12 },
);

function type(device: Device | undefined, typed: string): void {
  const review = device?.review();
  const message = review?.value().message ?? "";

  void review?.change(messageTyped(message, `${message}${typed}`, 12));
}

// Has the message be typed, and read on both devices, and then what's typed on after it, and gets there,
// before it's posted, and since.
async function typedOn(posted: string, before: readonly Step[], since: readonly Step[]) {
  const { devices, kept, post, settle } = devicesOn(2);

  async function happen(all: readonly Step[]): Promise<void> {
    await inTurn(all, async (each) => {
      if (each.does === "type") {
        type(devices[0], each.typed);
      } else {
        devices[each.on]?.[each.does]();
      }

      await goOn();
    });
  }

  type(devices[0], posted);
  await settle();
  await happen(before);
  await post(posted);
  await happen(since);
  await settle();

  return {
    shown: devices.map((device) => device.review().value()),
    kept: kept(),
    typed: [...before, ...since]
      .flatMap((each) => (each.does === "type" ? [each.typed] : []))
      .join(""),
  };
}

test("of a message typed on without a pause as it's posted, just what's typed after that stays, once, on each device, whatever order the host hears of it in", async () => {
  await fc.assert(
    fc.asyncProperty(text, steps, steps, async (posted, before, since) => {
      const { shown, kept, typed } = await typedOn(posted, before, since);

      expect(kept.message.trimStart()).toBe(typed.trimStart());
      expect([kept.aside, kept.late]).toStrictEqual([undefined, undefined]);
      expect(shown).toStrictEqual([kept, kept]);
    }),
  );
});
