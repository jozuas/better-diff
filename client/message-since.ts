import type { Came } from "../shared/posting";

// What's been written in the review's message since it was posted, if anything, as the server says it.
type Since = Extract<Came, { kind: "posted" }>["since"];

// What the message a review was posted with is called, if it had one: as it was, where it's been changed.
export function messageCalled(hasMessage: boolean, since: Since): string | undefined {
  if (!hasMessage) {
    return undefined;
  }

  return since === "changed" ? "your message as it was" : "your message";
}

const written = {
  added: "What you've written since is still",
  changed: "What you've changed it to is still",
};

// What's said of what's been written in it since, if anything, in the review, and where a toast says it.
export function sinceSaid(since: Since, where: "here" | "in the review"): string[] {
  return since === undefined ? [] : [`${written[since]} ${where}.`];
}
