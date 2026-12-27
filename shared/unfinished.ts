import { z } from "zod";

// What marks a comment or a reply set aside while it was half written, as another was started: it's kept,
// shown, edited and deleted as any that's pending, but goes nowhere until it's saved.
export const unfinished = z.literal(true).exactOptional();

interface Marked {
  unfinished?: true;
}

export function isUnfinished({ unfinished: marked }: Marked): boolean {
  return marked === true;
}

// The one given, marked so.
export function asUnfinished<Written extends object>(written: Written): Written & Required<Marked> {
  return { ...written, unfinished: true };
}

// Those of what's pending that go with the review.
export function finishedOf<Each extends Marked>(pending: readonly Each[]): Each[] {
  return pending.filter((each) => !isUnfinished(each));
}
