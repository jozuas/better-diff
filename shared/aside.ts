import { z } from "zod";

// A message for the pull request with the number, as the workspace's branch may have another now, or
// none.
export const asideMessage = z.object({ to: z.int().positive(), text: z.string() });

export type AsideMessage = z.infer<typeof asideMessage>;

// Whom the review's message is written to: an agent, or those on the pull request with the number.
export const addressee = z.union([z.literal("agent"), z.int().positive()]);

export type Addressee = z.infer<typeof addressee>;

// A message that was typed over another than the review's was by the time the workspace had it, as one
// written while its client couldn't reach the host, and whom it's for, if that's known.
export const lateMessage = z.object({ text: z.string(), to: addressee.exactOptional() });

export type LateMessage = z.infer<typeof lateMessage>;

// The message, for whom that is, if it's known.
export function messageFor(text: string, to: Addressee | undefined): LateMessage {
  return to === undefined ? { text } : { text, to };
}

export function isSameMessage(one: LateMessage, other: LateMessage): boolean {
  return one.to === other.to && one.text === other.text;
}

// The messages but the one, however often it's there.
export function asideWithout<Message extends LateMessage>(
  aside: readonly Message[],
  message: LateMessage,
): Message[] {
  return aside.filter((each) => !isSameMessage(each, message));
}

// The messages with the one after them, there once.
export function asideWith(aside: readonly AsideMessage[], message: AsideMessage): AsideMessage[] {
  return [...asideWithout(aside, message), message];
}

// The message last set aside for the pull request with the number, if one is.
export function asideFor(
  aside: readonly AsideMessage[],
  number: number | undefined,
): AsideMessage | undefined {
  return aside.findLast(({ to }) => to === number);
}

// The messages without those that say the same as one before them, for the same.
export function eachOnce<Message extends LateMessage>(messages: readonly Message[]): Message[] {
  return messages.filter(
    (message, at) => messages.findIndex((each) => isSameMessage(each, message)) === at,
  );
}

// What a message is typed over: what it said, and whom it was for, if that's known.
interface Over {
  said: string;
  to: Addressee | undefined;
}

// Whether that's what one of the messages beside the review's own says.
export function isBeside(message: LateMessage, { said, to }: Over): boolean {
  return (
    message.text === said && (message.to === undefined || to === undefined || message.to === to)
  );
}

// The messages once the text's typed over that, in the one that says it, which goes without any.
export function typedOn<Message extends LateMessage>(
  messages: readonly Message[],
  over: Over,
  text: string | undefined,
): Message[] {
  return messages.flatMap((each) => {
    if (!isBeside(each, over)) {
      return [each];
    }

    return text === undefined ? [] : [{ ...each, text }];
  });
}

// Whether a message for them is left behind on a branch that has the pull request with the number, or
// with none, no pull request: one for another is.
export function isLeftBehind(
  messageTo: Addressee | undefined,
  number: number | undefined,
): messageTo is number {
  return messageTo !== undefined && messageTo !== "agent" && messageTo !== number;
}
