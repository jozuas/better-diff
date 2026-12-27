import type { RpcInput } from "@getpaseo/plugin";
import { expect, test } from "vitest";

import { handedChangeRpc } from "../shared/handed";
import type { HandedChange } from "../shared/handed";
import { handedKeptIn } from "../shared/kept-handed";
import { handedOne } from "../test/handed";
import { reviewHost } from "../test/review-host";
import type { ReviewHost } from "../test/review-host";
import { added, change, hostWith, reviewKey } from "../test/review-writes";
import { handedKept } from "./handed";
import { reviewsKept } from "./reviews";

// Sends the view's first write to the server, as the RPC's schemas take and give it.
async function send(host: ReviewHost, writer: string, ...changes: HandedChange[]): Promise<void> {
  const input: RpcInput<typeof handedChangeRpc> = handedChangeRpc.input.parse({
    workspace: "w",
    writer,
    writes: [{ write: 1, changes }],
  });

  handedChangeRpc.output.parse(await handedKept().change(input, { paseo: host.paseo }));
}

test("the workspace keeps which of its agents each thread was sent to, for all of its views, and the review kept beside them stays as it is", async () => {
  const host = hostWith();

  await change(reviewsKept(), host, { writer: "a", write: 1, changes: [added] });

  const review = host.metadata("w")?.[reviewKey];
  const ended = { at: 2000, failed: false };

  await send(host, "a", {
    kind: "handed",
    threads: [handedOne(), handedOne({ thread: "t2", agent: "a2" })],
  });
  await send(host, "b", { kind: "ended", agent: "a1", sent: 1000, title: "Docs", ended });

  expect(handedKeptIn(host.metadata("w"))).toMatchObject({
    threads: [handedOne({ title: "Docs", ended }), handedOne({ thread: "t2", agent: "a2" })],
  });
  expect(host.metadata("w")?.[reviewKey]).toStrictEqual(review);
});

test("what another version keeps of them that this one can't read stays as it is, and refuses changes", async () => {
  const host = reviewHost();
  const later = { "better-diff.handed-threads": { threads: "later", taken: [] } };

  host.add("w", later);

  await expect(send(host, "a")).rejects.toThrow(
    "Another version of Better Diff keeps the threads sent to agents of workspace w.",
  );
  expect(host.metadata("w")).toStrictEqual(later);
});
