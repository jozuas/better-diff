import { expect, test } from "vitest";

import type { ReplyChange } from "../shared/replies";
import { pullThread, threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import type { ListedKey } from "./focus-into";
import { repliesOf, replyKey } from "./replying";
import type { Replies, Replying } from "./replying";

const kept = replyOf({ id: 3 });
const read = threadsRead({ url: kept.pullRequest, threads: [pullThread()] });

function plainly({ onSave }: Replies): void {
  onSave("Done.");
}

// Whether focus moves in the sidebar once what's written is saved, and nowhere but to the reply that
// adds.
function reaches(
  written: Partial<Replying>,
  saving: (replies: Replies) => void = plainly,
): boolean {
  const { pullRequest, thread, id: added } = { ...kept, id: undefined };
  const changes: ReplyChange[] = [];
  const reached: ListedKey[] = [];

  saving(
    repliesOf(
      {
        replies: [kept],
        onChange: (...made) => {
          changes.push(...made);
        },
      },
      read,
      {
        replying: { pullRequest, thread, id: added, said: "", where: "line", ...written },
        box: { written: () => "", onWrite: () => {}, asks: false, onCancel: () => {} },
        focus: {
          toListed: (key) => {
            reached.push(key);

            return true;
          },
        },
        onStart: () => {},
        onEnd: () => {},
      },
    ),
  );

  const replies = changes.flatMap((change) => (change.kind === "add" ? [change.reply] : []));

  expect([[], replies.map(({ id }) => replyKey(id))]).toContainEqual(reached);

  return reached.length > 0;
}

test("focus moves to a reply saved from its thread's row, or written in it, in the sidebar, however it's saved", () => {
  expect(reaches({ fromRow: true })).toBe(true);
  expect(reaches({ where: "list" })).toBe(true);
  expect(
    reaches({ fromRow: true }, ({ otherwise }) => {
      otherwise?.save("Done.");
    }),
  ).toBe(true);
});

test("focus stays out of the sidebar once a reply written under its thread's line is saved, and where it is once an edit is, or nothing's written", () => {
  expect(reaches({})).toBe(false);
  expect(reaches({ where: "list", id: kept.id, said: kept.body })).toBe(false);
  expect(
    reaches({ fromRow: true }, ({ onSave }) => {
      onSave(" ");
    }),
  ).toBe(false);
});
