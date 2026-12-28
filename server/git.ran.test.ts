import { join } from "node:path";
import { setImmediate } from "node:timers/promises";

import { expect, test } from "vitest";

import { keepBusy } from "../test/busy";
import { inRepository, makeExecutable, runGit, writeFile } from "../test/repository";
import { git } from "./git";

test("tells how long a command ran, as git status that waits on a file system monitor, and that one ran that fails", async () => {
  await inRepository(async (repository) => {
    const ran: number[] = [];

    function tell(milliseconds: number): void {
      ran.push(milliseconds);
    }

    writeFile(repository, "monitor", "#!/bin/sh\nsleep 0.3\nexit 1\n");
    makeExecutable(repository, "monitor");
    runGit(repository, ["config", "core.fsmonitor", join(repository, "monitor")]);

    const started = performance.now();

    await git(repository, "status", [], [], { ran: tell });

    expect(ran).toStrictEqual([expect.toSatisfy((milliseconds: number) => milliseconds > 200)]);
    expect(ran[0]).toBeLessThan(performance.now() - started);

    await expect(git(repository, "status", ["--nonsense"], [], { ran: tell })).rejects.toThrow(
      "unknown option",
    );
    expect(ran).toHaveLength(2);
  });
});

test("tells how long a command ran, though the plugin was busy for long after it had", async () => {
  await inRepository(async (repository) => {
    const ran: number[] = [];

    const status = git(repository, "status", [], [], {
      ran: (milliseconds) => {
        ran.push(milliseconds);
      },
    });

    // Once it has started.
    await setImmediate();
    keepBusy(1000);
    await status;

    expect(ran).toHaveLength(1);
    expect(ran[0]).toBeLessThan(500);
  });
});
