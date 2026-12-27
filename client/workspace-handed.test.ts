import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { HandedChange } from "../shared/handed";
import { handedOne } from "../test/handed";
import { handedView, handedWorkspace } from "../test/handed-view";
import { pageStorage } from "../test/page-storage";
import { leftHanded, leftReplies } from "./left-writes";
import type { SendingHanded } from "./workspace-handed";

const sent: HandedChange = { kind: "handed", threads: [handedOne()] };

const again: HandedChange = { kind: "handed", threads: [handedOne({ agent: "a2" })] };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("a thread sent is told of at once, and stays so until the workspace tells of it, and then as the workspace has it", async () => {
  const view = handedView();
  const other = handedOne({ thread: "t2" });

  expect(view.value()).toStrictEqual([]);

  await view.change(sent, again);

  expect(view.value()).toStrictEqual([handedOne({ agent: "a2" })]);

  view.told({ taken: 0, threads: [other] });

  expect(view.value()).toStrictEqual([other, handedOne({ agent: "a2" })]);

  view.told({ taken: 1, threads: [other] });

  expect(view.value()).toStrictEqual([other]);

  view.told();

  expect(view.value()).toStrictEqual([other]);
});

test("what can't be kept says so once, and is tried again, with what's sent since, until it is", async () => {
  const failed = vi.fn<() => void>();

  const change = vi
    .fn<SendingHanded["change"]>()
    .mockRejectedValueOnce(new Error("The host can't be reached."))
    .mockResolvedValue({});

  const view = handedView({ change, failed });

  void view.change(sent);
  void view.change(again);
  await vi.advanceTimersByTimeAsync(20_000);

  expect(failed).toHaveBeenCalledOnce();
  expect(change.mock.lastCall?.[0]).toMatchObject({ workspace: "w", writer: view.writer });
  expect(
    change.mock.calls.flatMap(([{ writes }]) => writes.flatMap(({ changes }) => changes)),
  ).toStrictEqual(expect.arrayContaining([sent, again]));
});

test("what's not kept as the page goes away is kept on the device, apart from the replies, and sent once the workspace opens there again", async () => {
  const storage = pageStorage();
  const kept = handedWorkspace();

  const view = handedView(
    {
      change: async () => {
        await new Promise(() => {});

        return {};
      },
    },
    storage,
  );

  void view.change(sent, again);
  view.leave();
  await vi.advanceTimersByTimeAsync(0);

  expect(leftReplies("w", storage).read()).toStrictEqual([]);
  expect(leftHanded("other", storage).read()).toStrictEqual([]);

  const next = handedView(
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

  expect(kept.kept().threads).toStrictEqual([handedOne({ agent: "a2" })]);
  expect(leftHanded("w", storage).read()).toStrictEqual([]);
});
