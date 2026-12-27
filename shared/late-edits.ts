import { z } from "zod";

import { asUnfinished } from "./unfinished";

// Which comment or reply what's written was to be an edit of, by its id, where that was no longer pending
// as it was as the edit started: it's kept unfinished, in place of nothing.
export const lateOf = z.int().positive().exactOptional();

interface Pending {
  id: number;
  body: string;
  lateOf?: number;
}

// The one of those pending that a change of the one with the id is of: the one that has it, or where what
// it said as the change was made is known, only while it still says that, or else what a late edit of it
// was kept as, while that does.
export function changedOf<Each extends Pending>(
  pending: readonly Each[],
  { id, said }: { id: number; said?: string },
): Each | undefined {
  const own = pending.find((each) => each.id === id);

  return said === undefined || own?.body === said
    ? own
    : pending.find((each) => each.lateOf === id && each.body === said);
}

// Those pending but the one that's deleted, as it was as that was asked.
export function withoutOne<Each extends Pending>(
  pending: readonly Each[],
  deleted: { id: number; said?: string },
): Each[] {
  const gone = changedOf(pending, deleted);

  return pending.filter((each) => each !== gone);
}

interface Edit<Instead> {
  id: number;
  body: string;
  said?: string;
  instead?: Instead;
}

// What an edit that came late is kept as, if it says anything that what it's of didn't, and doesn't by now.
export function keptOf<Instead extends { id: number }>(
  pending: readonly Pending[],
  { id, body, said, instead }: Edit<Instead>,
): (Instead & { body: string; lateOf: number; unfinished: true }) | undefined {
  const isSaid = body === said || pending.some((each) => each.id === id && each.body === body);

  return instead === undefined || isSaid
    ? undefined
    : asUnfinished({ ...instead, body, lateOf: id });
}
