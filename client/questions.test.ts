import * as fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { deleteComment, deleteReply } from "./actions";
import { confirmation } from "./confirmation";
import type { Confirmation } from "./confirmation";
import { askWith, deleteButton } from "./questions";
import { replyKey } from "./replying";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

// A press of a button, and how long after the one before it, in milliseconds.
interface Press {
  button: string;
  after: number;
  // Whether a key presses it, rather than the pointer.
  isKeyed: boolean;
}

const press: fc.Arbitrary<Press> = fc.record({
  // Few buttons, so the same one is often pressed again, as confirming it does.
  button: fc.constantFrom("delete", "discard"),
  after: fc.constantFrom(0, 300, 2000, 4000),
  isKeyed: fc.boolean(),
});

// The buttons whose action each press is to run: its own, where one before it armed it, less than
// three seconds before, and for a key's, 0.4 seconds before or more.
function confirmed(presses: readonly Press[]): string[][] {
  let armed: { button: string; for: number } | undefined;

  return presses.map(({ button, after, isKeyed }) => {
    const asked = (armed?.for ?? 0) + after;
    const isAsked = armed?.button === button && asked < 3000;
    const runs = isAsked && (!isKeyed || asked >= 400);

    armed = runs ? undefined : { button, for: isAsked ? asked : 0 };

    return runs ? [button] : [];
  });
}

// Presses each button in turn, and gives the buttons whose action each press ran.
async function pressEach(
  confirm: Pick<Confirmation, "press">,
  presses: readonly Press[],
): Promise<string[][]> {
  const [next, ...rest] = presses;

  if (next === undefined) {
    return [];
  }

  const runs: string[] = [];

  await vi.advanceTimersByTimeAsync(next.after);
  askWith(confirm, () => next.isKeyed)(next.button, () => {
    runs.push(next.button);
  });

  const others = await pressEach(confirm, rest);

  return [runs, ...others];
}

test("what a button asks before runs on its second press in a row, or the first a key gives once it can have been read, and on no other", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(press), async (presses) => {
      const confirm = confirmation(() => {});
      const ran = await pressEach(confirm, presses);

      confirm.dispose();

      expect(ran).toStrictEqual(confirmed(presses));
    }),
  );
});

test("deleting a pending comment or reply asks as deleting a file does", () => {
  expect(deleteComment).toStrictEqual({
    label: "Delete review comment",
    confirmation: "Confirm delete?",
    icon: "Trash2",
  });
  expect(deleteReply).toStrictEqual({ ...deleteComment, label: "Delete reply" });
});

test("each comment and each reply has a button of its own that deletes it, under its line and where it's listed", () => {
  fc.assert(
    fc.property(fc.uniqueArray(fc.nat()), (ids) => {
      const buttons = ids
        .flatMap((id) => [id, replyKey(id)])
        .flatMap((id) => [
          deleteButton("line", id),
          deleteButton("list", id),
          deleteButton("review", id),
        ]);

      expect(new Set(buttons).size).toBe(buttons.length);
    }),
  );
});
