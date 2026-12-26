import type { RpcInput } from "@getpaseo/plugin";
import * as fc from "fast-check";
import { expect, test } from "vitest";

import { repliesChangedBy, repliesKeptIn } from "../shared/kept-replies";
import type { ReplyChange } from "../shared/replies";
import { replyChangeRpc } from "../shared/replies";
import { replyChange, replyOf } from "../test/replies";
import { reviewHost } from "../test/review-host";
import type { ReviewHost } from "../test/review-host";
import { added, change, hostWith, inTurn, reviewKey } from "../test/review-writes";
import { repliesKept } from "./replies";
import { reviewsKept } from "./reviews";

const key = "better-diff.replies";

// Sends the view's write to the server, as the RPC's schemas take and give it.
async function send(
  replies: ReturnType<typeof repliesKept>,
  host: ReviewHost,
  { writer, write, changes }: { writer: string; write: number; changes: ReplyChange[] },
): Promise<void> {
  const input: RpcInput<typeof replyChangeRpc> = replyChangeRpc.input.parse({
    workspace: "w",
    writer,
    writes: [{ write, changes }],
  });

  replyChangeRpc.output.parse(await replies.change(input, { paseo: host.paseo }));
}

// Views' writes, in the order they reach the server, with what becomes of each at the host at first, and
// which of two servers it reaches then, and which as it's sent again, as once the plugin's server has
// started again.
const turns = fc
  .array(
    fc.record({
      writer: fc.constantFrom("a", "b"),
      changes: fc.array(replyChange, { maxLength: 2 }),
      fails: fc.constantFrom("never", "refused", "lost"),
      reaches: fc.tuple(fc.constantFrom("one", "other"), fc.constantFrom("one", "other")),
    }),
    { maxLength: 8, size: "max" },
  )
  .map((sent) =>
    sent.map(({ writer, ...turn }, at) => {
      const write = sent.slice(0, at + 1).filter((each) => each.writer === writer).length;

      return { ...turn, writer, write };
    }),
  );

test("each write of the replies is made once, in the order the writes reach the server, though it's refused or its answer lost at first, and sent again to a server that's started since, and the review kept beside them stays as it is", async () => {
  await fc.assert(
    fc.asyncProperty(turns, async (sent) => {
      const host = hostWith();
      const servers = { one: repliesKept(), other: repliesKept() };

      await change(reviewsKept(), host, { writer: "a", write: 1, changes: [added] });

      const review = host.metadata("w")?.[reviewKey];

      await inTurn(sent, async ({ fails, reaches: [first, again], ...write }) => {
        host.fail(fails === "refused");
        host.lose(fails === "lost");
        await send(servers[first], host, write).catch(() => {});
        host.fail(false);
        host.lose(false);
        await send(servers[again], host, write);
      });

      expect(repliesKeptIn(host.metadata("w"))).toMatchObject({
        replies: repliesChangedBy(
          [],
          sent.flatMap(({ changes }) => changes),
        ),
      });
      expect(host.metadata("w")?.[reviewKey]).toStrictEqual(review);
    }),
  );
});

test("views' writes that reach the server at once take back none of each other's changes", async () => {
  const host = hostWith();
  const replies = repliesKept();

  await Promise.all(
    [1, 2, 3].map(async (id) => {
      await send(replies, host, {
        writer: `view ${id}`,
        write: 1,
        changes: [{ kind: "add", reply: replyOf({ id }) }],
      });
    }),
  );

  expect(repliesKeptIn(host.metadata("w"))).toMatchObject({
    replies: [replyOf({ id: 1 }), replyOf({ id: 2 }), replyOf({ id: 3 })],
  });
});

test("replies another version keeps that this one can't read stay as they are, and refuse changes", async () => {
  const host = reviewHost();
  const later = { [key]: { replies: "later", taken: [] } };

  host.add("w", later);

  await expect(send(repliesKept(), host, { writer: "a", write: 1, changes: [] })).rejects.toThrow(
    "Another version of Better Diff keeps the replies of workspace w.",
  );
  expect(host.metadata("w")).toStrictEqual(later);
});
