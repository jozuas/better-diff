import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

import { expect, test, vi } from "vitest";

import { readPulledFiles } from "./pull-lines";

test("reading from a worktree that's gone, as one removed meanwhile, fails, and leaves no rejection unhandled, which would stop the plugin", async () => {
  const worktree = mkdtempSync(join(tmpdir(), "better-diff-"));
  const unhandled = vi.fn<() => void>();

  const pulled = {
    pull: "1".repeat(40),
    pullBase: "2".repeat(40),
    files: [],
    had: "4".repeat(40),
    isRewrittenHere: false,
  };

  const local = { head: "3".repeat(40), files: [] };

  rmSync(worktree, { recursive: true });
  process.on("unhandledRejection", unhandled);

  await expect(readPulledFiles(worktree, pulled, local, null, false)).rejects.toThrow("ENOENT");
  await setTimeout(100);
  process.off("unhandledRejection", unhandled);

  expect(unhandled).not.toHaveBeenCalled();
});
