import { z } from "zod";

import type { Metadata } from "./kept-review";
import { pullKey, pullRequest } from "./pull-request";
import type { PullRequest } from "./pull-request";

// The key of a workspace's metadata the pull requests its branches have had are kept under.
const key = "better-diff.pull-requests";

// How many of them are kept, at most.
const most = 20;

const stored = z.array(z.unknown());

// The pull requests the workspace's branches have had, as its metadata keeps them, each once, the last
// that one came to have last, but for those the plugin can't read, or none where it has no metadata.
export function pullsIn(metadata: Metadata | undefined): PullRequest[] {
  const { data = [] } = stored.safeParse(metadata?.[key]);

  return data.flatMap((each) => {
    const read = pullRequest.safeParse(each);

    return read.success ? [read.data] : [];
  });
}

// The same, once a branch has come to have those given, one after another, as they are now.
export function comingToHave(
  kept: readonly PullRequest[],
  came: readonly PullRequest[],
): PullRequest[] {
  const keys = new Set(came.map(pullKey));

  return [...kept.filter((each) => !keys.has(pullKey(each))), ...came].slice(-most);
}

// What of a workspace's metadata keeps them, as the workspace's metadata is set.
export function keepingPulls(
  pulls: readonly PullRequest[],
): Record<typeof key, PullRequest[] | null> {
  return { [key]: pulls.length === 0 ? null : [...pulls] };
}
