import type { RpcInput } from "@getpaseo/plugin";
import { z } from "zod";

import { handedThread } from "./handed";
import type { HandedChange, handedChangeRpc, HandedThread } from "./handed";
import type { Metadata } from "./kept-review";
import { takenOf, takenWrites, unmadeOf } from "./kept-writes";

// The key of a workspace's metadata the threads its agents were sent are kept under, apart from its
// review and its replies.
const key = "better-diff.handed-threads";

// How many sendings of threads a workspace keeps, the latest.
const threadsKept = 200;

// The threads a workspace's agents were sent, as its metadata keeps them, each as it was sent last, and
// to each agent before that whose turn on it hasn't ended, the one sent last the last, with the numbers
// of the writes made in them.
const kept = z.object({ threads: z.array(handedThread), taken: takenWrites });

export type KeptHanded = z.infer<typeof kept>;

const nothingKept: KeptHanded = { threads: [], taken: [] };

// The threads a workspace's metadata keeps as sent, or none where it keeps none, or the workspace has
// no metadata, or `unreadable` where this version of the plugin can't read them, as with replies.
export function handedKeptIn(metadata: Metadata | undefined): KeptHanded | "unreadable" {
  const keeps = metadata?.[key];

  if (keeps === undefined) {
    return nothingKept;
  }

  return kept.safeParse(keeps).data ?? "unreadable";
}

// What of a workspace's metadata keeps them, as the workspace's metadata is set.
export function keepingHanded(now: KeptHanded): Record<typeof key, KeptHanded> {
  return { [key]: now };
}

function changed(threads: readonly HandedThread[], change: HandedChange): readonly HandedThread[] {
  if (change.kind === "handed") {
    const again = new Map(change.threads.map(({ thread, agent }) => [thread, agent]));

    const goOn = threads.filter(
      ({ thread, agent, ended }) =>
        !again.has(thread) || (ended === undefined && again.get(thread) !== agent),
    );

    return [...goOn, ...change.threads].slice(-threadsKept);
  }

  const last = new Map(threads.map((each) => [each.thread, each]));

  return threads.flatMap((each) => {
    if (each.agent !== change.agent || each.sent !== change.sent || each.ended !== undefined) {
      return [each];
    }

    return last.get(each.thread) === each
      ? [{ ...each, title: change.title, ended: change.ended }]
      : [];
  });
}

// The threads sent once the changes are made, one after another.
export function handedChangedBy(
  current: readonly HandedThread[],
  changes: readonly HandedChange[],
): HandedThread[] {
  let now = current;

  for (const change of changes) {
    now = changed(now, change);
  }

  return [...now];
}

type Sent = Omit<RpcInput<typeof handedChangeRpc>, "workspace">;

// What a workspace keeps of them once a view's writes are made, one after another, but for those it
// keeps already: undefined where it keeps them all, as where they're sent again.
export function handedWrittenBy(before: KeptHanded, sent: Sent): KeptHanded | undefined {
  const unmade = unmadeOf(before, sent);

  return (
    unmade && { threads: handedChangedBy(before.threads, unmade.changes), taken: unmade.taken }
  );
}

// What a view is told of the threads sent, as it's told of the replies a workspace keeps.
export interface ToldHanded {
  taken: number;
  threads: readonly HandedThread[];
}

export function handedToldIn(
  metadata: Metadata | undefined,
  writer: string,
): ToldHanded | undefined {
  const now = handedKeptIn(metadata);

  return now === "unreadable" ? undefined : { taken: takenOf(now, writer), threads: now.threads };
}
