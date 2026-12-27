import * as fc from "fast-check";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { deleteComment, deleteReply } from "./actions";
import { confirmation } from "./confirmation";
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
}

const press: fc.Arbitrary<Press> = fc.record({
  // Few buttons, so the same one is often pressed again, as confirming it does.
  button: fc.constantFrom("delete", "discard"),
  after: fc.constantFrom(0, 2000, 4000),
});

// The buttons whose action each press is to run: its own, where the press before it armed it, less
// than three seconds before.
function confirmed(presses: readonly Press[]): string[][] {
  let armed: string | undefined;

  return presses.map(({ button, after }) => {
    const runs = armed === button && after < 3000;

    armed = runs ? undefined : button;

    return runs ? [button] : [];
  });
}

// Presses each button in turn, and gives the buttons whose action each press ran.
async function pressEach(
  ask: ReturnType<typeof askWith>,
  presses: readonly Press[],
): Promise<string[][]> {
  const [next, ...rest] = presses;

  if (next === undefined) {
    return [];
  }

  const runs: string[] = [];

  await vi.advanceTimersByTimeAsync(next.after);
  ask(next.button, () => {
    runs.push(next.button);
  });

  const others = await pressEach(ask, rest);

  return [runs, ...others];
}

test("what a button asks before runs on its second press in a row, and on no other", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(press), async (presses) => {
      const confirm = confirmation(() => {});
      const ran = await pressEach(askWith(confirm), presses);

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
