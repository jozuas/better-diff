import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { ReplyChange } from "../shared/replies";
import { pageStorage } from "../test/page-storage";
import { replyOf } from "../test/replies";
import { repliesView, repliesWorkspace } from "../test/replies-view";
import { leftReplies, leftWrites } from "./left-writes";
import type { PageStorage } from "./left-writes";
import type { SendingReplies } from "./workspace-replies";

const reply = replyOf({ id: 2 });

const added: ReplyChange = { kind: "add", reply };

const edited: ReplyChange = { kind: "edit", id: 2, body: "Fixed.", said: "Done." };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("a reply shows at once, as it's edited, and stays as the workspace keeps replies without it yet, until they're told of with it", async () => {
  const view = repliesView({});
  const other = replyOf({ id: 1, body: "And this?" });

  await view.change(added, edited);

  expect(view.value()).toStrictEqual([{ ...reply, body: "Fixed." }]);

  view.told({ taken: 0, replies: [other] });

  expect(view.value()).toStrictEqual([other, { ...reply, body: "Fixed." }]);

  view.told({ taken: 1, replies: [other] });

  expect(view.value()).toStrictEqual([other]);

  view.told();

  expect(view.value()).toStrictEqual([other]);
});

test("a reply that can't be kept still shows, says so once, and is tried again every five seconds until it is", async () => {
  const failed = vi.fn<() => void>();

  const change = vi
    .fn<SendingReplies["change"]>()
    .mockRejectedValueOnce(new Error("The host can't be reached."))
    .mockRejectedValueOnce(new Error("The host can't be reached."))
    .mockResolvedValue({});

  const view = repliesView({ change, failed });

  void view.change(added);
  await vi.advanceTimersByTimeAsync(0);

  expect([view.value(), failed.mock.calls.length]).toStrictEqual([[reply], 1]);

  await vi.advanceTimersByTimeAsync(20_000);

  expect([change.mock.calls.length, failed.mock.calls.length]).toStrictEqual([3, 1]);
  expect(change).toHaveBeenLastCalledWith({
    workspace: "w",
    writer: view.writer,
    writes: [{ write: 1, changes: [added] }],
  });
});

// Leaves the changes as the page goes away before they're kept.
async function leaving(storage: PageStorage, ...changes: ReplyChange[]): Promise<void> {
  const view = repliesView(
    {
      change: async () => {
        await new Promise(() => {});

        return {};
      },
    },
    storage,
  );

  void view.change(...changes);
  view.leave();
  await vi.advanceTimersByTimeAsync(0);
}

test("a reply not kept as the page goes away is kept on the device, apart from the review's changes, and sent once the workspace opens there again", async () => {
  const storage = pageStorage();
  const kept = repliesWorkspace();

  await leaving(storage, added, edited);

  expect(leftWrites("w", storage).read()).toStrictEqual([]);
  expect(leftReplies("other", storage).read()).toStrictEqual([]);

  const next = repliesView(
    {
      change: async (write) => {
        await Promise.resolve();
        kept.keep(write);

        return {};
      },
    },
    storage,
  );

  next.resend();
  await vi.advanceTimersByTimeAsync(0);

  expect(kept.kept().replies).toStrictEqual([{ ...reply, body: "Fixed." }]);
  expect(leftReplies("w", storage).read()).toStrictEqual([]);
});
