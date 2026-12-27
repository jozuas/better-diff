import { z } from "zod";

import type { Metadata } from "./kept-review";

// What the keys of a workspace's metadata that attempts to post its review are kept under start with,
// each before the attempt's ID: under a key of its own, two copies of the plugin on a host never keep
// one of them in place of another's.
const prefix = "better-diff.posting.";

export function attemptKey(id: string): string {
  return `${prefix}${id}`;
}

// What a workspace's metadata keeps of each attempt to post its review, with the attempt's ID.
export function attemptsKept(metadata: Metadata = {}): [string, Metadata[string]][] {
  return Object.entries(metadata)
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, keeps]) => [key.slice(prefix.length), keeps]);
}

const started = z.object({ state: z.literal("started") });

// The ID of an attempt that has started, and isn't known to be over, if there's one.
export function startedAttempt(metadata: Metadata | undefined): string | null {
  return attemptsKept(metadata).find(([, keeps]) => started.safeParse(keeps).success)?.[0] ?? null;
}

const posted = z.object({ state: z.literal("posted"), ids: z.array(z.int()) });

// The IDs of the comments and the replies that those that posted something had no longer pend.
export function postedIn(metadata: Metadata | undefined): ReadonlySet<number> {
  return new Set(
    attemptsKept(metadata).flatMap(([, keeps]) => posted.safeParse(keeps).data?.ids ?? []),
  );
}
