import { z } from "zod";

import type { Metadata } from "./kept-review";
import { pullKey } from "./pull-request";
import type { PullRequest } from "./pull-request";

// The key of a workspace's metadata whether its pull request is the viewer's is kept under.
const key = "better-diff.own-pull";

// The last pull request it was known of, by what tells it apart, and whether it's the viewer's.
const kept = z.object({ pull: z.string(), isOwn: z.boolean() });

// Whether the pull request is the viewer's, as the workspace's metadata keeps it: undefined where it
// keeps it of another, or of none.
export function ownIn(metadata: Metadata | undefined, of: PullRequest): boolean | undefined {
  const { data } = kept.safeParse(metadata?.[key]);

  return data?.pull === pullKey(of) ? data.isOwn : undefined;
}

// What of a workspace's metadata keeps whether the pull request is the viewer's, as the workspace's
// metadata is set.
export function keepingOwn(
  of: PullRequest,
  isOwn: boolean,
): Record<typeof key, z.infer<typeof kept>> {
  return { [key]: { pull: pullKey(of), isOwn } };
}
