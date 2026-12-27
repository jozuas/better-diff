import { z } from "zod";

// A message for the pull request with the number, as the workspace's branch may have another now, or
// none.
export const asideMessage = z.object({ to: z.int().positive(), text: z.string() });

export type AsideMessage = z.infer<typeof asideMessage>;

// Whom a review's message is for: an agent, or the pull request with the number.
type Addressee = "agent" | number;

// The messages but the one, however often it's there.
export function asideWithout(
  aside: readonly AsideMessage[],
  { to, text }: AsideMessage,
): AsideMessage[] {
  return aside.filter((each) => each.to !== to || each.text !== text);
}

// The messages with the one after them, there once.
export function asideWith(aside: readonly AsideMessage[], message: AsideMessage): AsideMessage[] {
  return [...asideWithout(aside, message), message];
}

// Whether a message for them is left behind on a branch that has the pull request with the number, or
// with none, no pull request: one for another is.
export function isLeftBehind(
  messageTo: Addressee | undefined,
  number: number | undefined,
): messageTo is number {
  return messageTo !== undefined && messageTo !== "agent" && messageTo !== number;
}
