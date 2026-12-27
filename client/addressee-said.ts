import type { Addressee } from "../shared/review";

// Whom the review's message is for, what its box is called, and what that says while it's empty.
export interface MessageText {
  to: string;
  label: string;
  hint: string;
}

// Whom the review's message is for, where that's known.
function addresseeSaid(to: Addressee): string {
  return to === "agent" ? "an agent" : `#${to}`;
}

// What's said with the box for the review's message, by whom it's for, once that's known: the pull
// request, or an agent, which is asked the prompt where the message is left empty.
export function messageText(to: Addressee | undefined, prompt: string): MessageText {
  if (to === undefined || to === "agent") {
    return { to: "To an agent", label: "Message for the agent", hint: prompt };
  }

  const label = `Message for pull request #${to}`;

  return { to: `To ${addresseeSaid(to)}`, label, hint: label };
}

// That the review goes to one with a message written to another, if that's so.
export function misaddressed(messageTo: Addressee | undefined, to: Addressee): string[] {
  return messageTo === undefined || messageTo === to
    ? []
    : [`With your message to ${addresseeSaid(messageTo)}`];
}
