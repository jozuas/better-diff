import { expect, test, vi } from "vitest";

import { feedbackServer } from "../test/feedback-server";
import { pullThread } from "../test/pull-threads";
import type { WorktreeKeeper } from "./feedback";
import { handedWith, versionsAt } from "./handing";

const handing = { agent: "a1", title: "Docs", sent: 7, after: 5, queued: true };

test("the versions files are now are read once for each path, and are none where they can't be", async () => {
  const readVersions = vi
    .fn<WorktreeKeeper["readVersions"]>()
    .mockResolvedValueOnce({ versions: ["100644 aaaa", "none"] })
    .mockRejectedValueOnce(new Error("Disconnected"));

  const server = feedbackServer({ readVersions });

  await expect(versionsAt(server, ["a.txt", "b.txt", "a.txt"])).resolves.toStrictEqual(
    new Map([
      ["a.txt", "100644 aaaa"],
      ["b.txt", "none"],
    ]),
  );
  await expect(versionsAt(server, ["a.txt"])).resolves.toStrictEqual(new Map());
  expect(readVersions.mock.calls).toStrictEqual([[["a.txt", "b.txt"]], [["a.txt"]]]);
});

test("a thread's kept as sent with the version its file was then, where that's known, up to its last comment", () => {
  const thread = pullThread();
  const kept = { ...handing, thread: "t1", last: "c1" };
  const versions = new Map([["b.txt", "100644 bbbb"]]);

  expect(
    ["a.txt", "b.txt"].map((path) => handedWith({ thread, path }, { ...handing, versions })),
  ).toStrictEqual([kept, { ...kept, version: "100644 bbbb" }]);
});
