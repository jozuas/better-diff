import { join } from "node:path";
import { setImmediate, setTimeout } from "node:timers/promises";

import * as fc from "fast-check";
import { afterEach, expect, test, vi } from "vitest";

import { versionRpc, watchRpc } from "../shared/changes";
import { keepBusy } from "../test/busy";
import { commit } from "../test/commits";
import { diffChanges, filesAndLater, writeLater } from "../test/groups";
import {
  inDirectory,
  inRepository,
  makeExecutable,
  runGit,
  timeout,
  writeFile,
} from "../test/repository";
import { setUp } from "../test/staging";
import { listChanges } from "./changes";
import { readGroup } from "./groups";
import { unsubscribeAll } from "./subscribers";
import { readVersion, watchChanges } from "./versions";

afterEach(() => {
  unsubscribeAll();
});

interface Watching {
  // The versions of the changes it was told of, as changes.watch's subscribers are, and those of
  // the commits it was told of with them.
  versions: string[];
  commits: string[];
  leave: () => void;
}

// Subscribes to the directory's changes, as a view of them does, through the subscription's input
// and event validation.
function watching(directory: string, leaving = new AbortController()): Watching {
  const versions: string[] = [];
  const commits: string[] = [];

  watchChanges(watchRpc.input.parse({ directory }), {
    push: async (event) => {
      const told = watchRpc.event.parse(event);

      versions.push(told.version);
      commits.push(told.commits);
      await Promise.resolve();
    },
    signal: leaving.signal,
  });

  return {
    versions,
    commits,
    leave: () => {
      leaving.abort();
    },
  };
}

// The versions the subscription was told of, once it's been told of as many.
async function toldOf({ versions }: Watching, count: number): Promise<string[]> {
  await vi.waitFor(
    () => {
      expect(versions.length).toBeGreaterThanOrEqual(count);
    },
    { timeout: 5000 },
  );

  return [...versions];
}

async function versionNow(directory: string): Promise<string> {
  const { version } = await readVersion({ directory });

  return version;
}

// Each group's files and their diffs, as a view of them shows them.
async function shown(directory: string): Promise<string> {
  const groups = await Promise.all(
    (["modified", "untracked", "staged"] as const).map(async (group) => {
      const { files: read } = await readGroup({ directory, group });

      return read;
    }),
  );

  return JSON.stringify(groups);
}

test("tells a subscriber the version now", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");

    const [version] = await toldOf(watching(repository), 1);

    expect(version).toMatch(/^[\da-f]{64}$/u);
    expect(version).toBe(await versionNow(repository));
  });
});

test("tells a subscriber the commits' version now, and again once it alone changes, as with a branch fetched", async () => {
  await inRepository(async (repository) => {
    const made = commit(repository, "First");
    const subscription = watching(repository);
    const [version] = await toldOf(subscription, 1);
    const first = await readVersion({ directory: repository });

    expect(subscription.commits).toStrictEqual([first.commits]);

    await setTimeout(500);
    runGit(repository, ["update-ref", "refs/remotes/origin/fetched", made]);

    await expect(toldOf(subscription, 2)).resolves.toStrictEqual([version, version]);

    const [before, after] = subscription.commits;
    const now = await readVersion({ directory: repository });

    expect(after).not.toBe(before);
    expect(after).toBe(now.commits);
  });
}, 15_000);

test("tells once a modified file changes again, though git status says the same, and of nothing more while nothing changes", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");
    runGit(repository, ["add", "--all"]);
    writeFile(repository, "a", "b\n");

    const subscription = watching(repository);
    const [version] = await toldOf(subscription, 1);
    const status = runGit(repository, ["status", "--porcelain=v2"]);

    await setTimeout(500);
    writeFile(repository, "a", "c\n");

    const [, changed] = await toldOf(subscription, 2);

    expect(runGit(repository, ["status", "--porcelain=v2"])).toBe(status);
    expect(changed).not.toBe(version);
    expect(changed).toBe(await versionNow(repository));

    await setTimeout(2500);

    expect(subscription.versions).toStrictEqual([version, changed]);
  });
}, 15_000);

// Once it listens, it checks a second after it started to, and then only once told of a change, as
// of one to the worktree, but not of one to excludes outside the repository, or half a minute after
// its last check. Were it to check every second, it would find both.
test("tells of a change made a while after its last check once told of it, and not of one nothing tells of", async () => {
  await inRepository(async (repository) => {
    await inDirectory(async (outside) => {
      writeFile(outside, "exclude", "");
      runGit(repository, ["config", "core.excludesFile", join(outside, "exclude")]);
      writeFile(repository, "a", "a\n");

      const subscription = watching(repository);
      const [version] = await toldOf(subscription, 1);

      await setTimeout(2500);
      writeFile(outside, "exclude", "a\n");
      await setTimeout(2500);

      expect(subscription.versions).toStrictEqual([version]);

      writeFile(repository, "b", "b\n");

      await expect(toldOf(subscription, 2)).resolves.toStrictEqual([
        version,
        await versionNow(repository),
      ]);
    });
  });
}, 30_000);

// How long after the change it's told of it, once it's been told of the version before.
async function untilTold(subscription: Watching, change: () => void): Promise<number> {
  await toldOf(subscription, 1);
  change();

  const changed = performance.now();

  await toldOf(subscription, 2);

  return performance.now() - changed;
}

test("tells of a change within a second or so, though the plugin was busy as it checked before that, as while several panels open", async () => {
  await inRepository(async (repository) => {
    const subscription = watching(repository);

    // Once git status has started.
    await setImmediate();
    keepBusy(500);

    const until = await untilTold(subscription, () => {
      writeFile(repository, "a", "a\n");
    });

    expect(until).toBeLessThan(3000);
  });
});

test("tells of a change ten times as long after a check as git status ran for it, where that's slow", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "monitor", "#!/bin/sh\nsleep 0.2\nexit 1\n");
    makeExecutable(repository, "monitor");
    runGit(repository, ["config", "core.fsmonitorHookVersion", "2"]);
    runGit(repository, ["config", "core.fsmonitor", join(repository, "monitor")]);

    const until = await untilTold(watching(repository), () => {
      writeFile(repository, "a", "a\n");
    });

    expect(until).toBeGreaterThan(1500);
  });
}, 15_000);

test("tells a subscriber that has left of no change", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");

    const stays = watching(repository);
    const leaves = watching(repository);
    const [version] = await toldOf(leaves, 1);

    leaves.leave();
    await setTimeout(1500);
    writeFile(repository, "a", "b\n");
    await toldOf(stays, 2);

    expect(leaves.versions).toStrictEqual([version]);
  });
}, 15_000);

test("tells a subscriber that had left before the server heard of it of nothing", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");

    const left = new AbortController();

    left.abort();

    const leaves = watching(repository, left);
    const stays = watching(repository);

    await toldOf(stays, 1);
    await setTimeout(100);

    expect(leaves.versions).toStrictEqual([]);
  });
});

test("a subscriber that can't be told, as once the plugin is cut off from Paseo, leaves no rejection unhandled", async () => {
  await inRepository(async (repository) => {
    const unhandled = vi.fn<() => void>();

    const push = vi.fn<(event: { version: string }) => Promise<void>>(async () => {
      await Promise.reject(new Error("The channel closed."));
    });

    writeFile(repository, "a", "a\n");
    process.on("unhandledRejection", unhandled);
    watchChanges({ directory: repository }, { push, signal: new AbortController().signal });
    await vi.waitFor(() => {
      expect(push).toHaveBeenCalledTimes(1);
    });
    await setTimeout(100);
    process.off("unhandledRejection", unhandled);

    expect(unhandled).not.toHaveBeenCalled();
  });
});

test(
  "the version stays the same while nothing changes, and changes whenever the files listed or their diffs do",
  async () => {
    await fc.assert(
      fc.asyncProperty(filesAndLater, async ([all, written]) => {
        await inRepository(async (repository) => {
          setUp(repository, all, "myers");

          const version = await versionNow(repository);
          const before = await shown(repository);

          await expect(versionNow(repository)).resolves.toBe(version);

          writeLater(repository, written);

          fc.pre((await shown(repository)) !== before);

          await expect(versionNow(repository)).resolves.not.toBe(version);
        });
      }),
      { numRuns: 30, examples: diffChanges },
    );
  },
  timeout,
);

test(
  "changes.list and changes.version answer with the version changes.watch tells of while the files are as they are",
  async () => {
    await fc.assert(
      fc.asyncProperty(filesAndLater, async ([all, written]) => {
        await inRepository(async (repository) => {
          setUp(repository, all, "myers");
          writeLater(repository, written);

          const { version: listed } = await listChanges({ directory: repository });
          const { version: now } = await readVersion({ directory: repository });
          const subscription = watching(repository);

          await expect(toldOf(subscription, 1)).resolves.toStrictEqual([listed]);
          expect(now).toBe(listed);

          subscription.leave();
          unsubscribeAll();
        });
      }),
      { numRuns: 20, examples: diffChanges },
    );
  },
  timeout,
);

test("changes.version answers the same through the RPC's input and output validation", async () => {
  await inRepository(async (repository) => {
    writeFile(repository, "a", "a\n");

    const input = { directory: repository };
    const answer = await readVersion(input);

    expect(versionRpc.output.parse(await readVersion(versionRpc.input.parse(input)))).toStrictEqual(
      answer,
    );
  });
});
