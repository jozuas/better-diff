import { bodyOf } from "../shared/review";
import { reviewPrompt } from "./comments";
import type { Whose } from "./destinations";
import type { Going } from "./going";

// What an agent's told of what it's sent, on someone else's pull request, called that: whose it is, as
// it's they who change it, rather than an agent, but where the user asks for that.
export function onOthers(sent: string, pull: string): string {
  return `${sent} below, on someone else's pull request, ${pull}. Change files only if I've asked you to.`;
}

// What an agent's asked with comments: what the user says, where they say anything, or else what Paseo's
// own diff asks. On someone else's pull request, it isn't asked to address them, but told what they are,
// after what the user says, or else asked to look into them.
export function askedOf(
  { comments, asks }: Pick<Going, "comments" | "asks">,
  whose: Whose,
): string {
  const said = bodyOf(asks);

  if (whose.kind !== "other") {
    return said ?? reviewPrompt;
  }

  const mine = comments.length === 1 ? "my review comment" : "my review comments";
  const pull = `#${whose.pullRequest.number}`;

  return said === undefined
    ? onOthers(`Please look into ${mine}`, pull)
    : `${said}\n\n${onOthers(`This is about ${mine}`, pull)}`;
}
