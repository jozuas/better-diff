import { basename } from "node:path";

import type { RpcInput, RpcOutput, SubscriptionEvent, SubscriptionInput } from "@getpaseo/plugin";
import type { PluginSubscriptionContext } from "@getpaseo/plugin/server";
import { z } from "zod";

import type { versionRpc, watchRpc } from "../shared/changes";
import { changesVersion, statsOf, statusOf } from "./changes";
import type { Entry, Status } from "./changes";
import { commitsVersion, comparedSources } from "./comparison";
import type { Extras } from "./git";
import { pushTo, subscribe } from "./subscribers";
import { watchRepository } from "./watch";

// Whether git reads commits by the file at the path, whatever commits it reads: a committed file's
// attributes by the worktree's `.gitattributes`, and a commit's author by its `.mailmap`.
function readsCommits(path: string): boolean {
  return path === ".mailmap" || basename(path) === ".gitattributes";
}

// The paths of the files git reads commits by that git status lists: a renamed file's on either
// side, as one renamed away is gone.
function readByAmong(entries: readonly Entry[]): string[] {
  return entries.flatMap(({ path, original }) =>
    (original === undefined ? [path] : [path, original]).filter(readsCommits),
  );
}

type Versions = RpcOutput<typeof versionRpc>;

// The versions of what's read of the directory, as git status has it: of the files listed and their
// diffs, and of the repository's commits and branches, which changes whenever they could have, or
// what's read of them could: with what HEAD is on, which git status says, a branch, the base Paseo
// keeps, or the content of a file git status lists that git reads commits by.
async function versionsFrom(directory: string, status: Status): Promise<Versions> {
  const readBy = readByAmong(status.entries);

  const [version, compared, stats] = await Promise.all([
    changesVersion(directory, status),
    comparedSources(directory),
    statsOf(directory, readBy),
  ]);

  return {
    version,
    commits: commitsVersion(
      { branch: status.branch, commit: status.head },
      compared,
      readBy.map((path, index) => [path, stats[index]]),
    ),
  };
}

// The versions now. git status stops once the signal says to, and how long it ran is told.
async function versionsOf(
  directory: string,
  extras?: Pick<Extras, "signal" | "ran">,
): Promise<Versions> {
  const versions = await versionsFrom(directory, await statusOf(directory, extras));

  return versions;
}

type Push = PluginSubscriptionContext<SubscriptionEvent<typeof watchRpc>>["push"];

// The versions as one, which is another whenever either is, as subscribers are told of one.
const told = z.tuple([z.string(), z.string()]);

// Tells the subscriber of the directory's versions once it has looked at the files, and then
// whenever it finds another of either, until the subscriber leaves: of nothing, where it has left
// already, which nothing would tell the server of again.
export function watchChanges(
  { directory }: SubscriptionInput<typeof watchRpc>,
  { push, signal }: { push: Push; signal: AbortSignal },
): void {
  if (signal.aborted) {
    return;
  }

  const leave = subscribe(
    directory,
    {
      check: async (stop, ran) => {
        const { version, commits } = await versionsOf(directory, { signal: stop, ran });

        return JSON.stringify([version, commits]);
      },
      listen: async (changed, failed) => {
        const stop = await watchRepository(directory, process.platform, changed, failed);

        return stop;
      },
    },
    (versions) => {
      const [version, commits] = told.parse(JSON.parse(versions));

      void pushTo(push, { version, commits });
    },
  );

  signal.addEventListener("abort", leave);
}

export async function readVersion({
  directory,
}: RpcInput<typeof versionRpc>): Promise<RpcOutput<typeof versionRpc>> {
  const versions = await versionsOf(directory);

  return versions;
}
