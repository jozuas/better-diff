import { expect, test, vi } from "vitest";

import { versionsAt } from "./file-versions";
import type { VersionReader } from "./file-versions";

test("the versions files are now are read once for each path, and are none where they can't be", async () => {
  const readVersions = vi
    .fn<VersionReader["readVersions"]>()
    .mockResolvedValueOnce({ versions: ["100644 aaaa", "none"] })
    .mockRejectedValueOnce(new Error("Disconnected"));

  await expect(versionsAt({ readVersions }, ["a.txt", "b.txt", "a.txt"])).resolves.toStrictEqual(
    new Map([
      ["a.txt", "100644 aaaa"],
      ["b.txt", "none"],
    ]),
  );
  await expect(versionsAt({ readVersions }, ["a.txt"])).resolves.toStrictEqual(new Map());
  expect(readVersions.mock.calls).toStrictEqual([[["a.txt", "b.txt"]], [["a.txt"]]]);
});
