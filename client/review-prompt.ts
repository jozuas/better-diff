import { pullPage } from "../shared/pull-request";
import { bodyOf } from "../shared/review";
import { numberOf } from "./comment-pulls";
import { reviewPrompt } from "./comments";
import type { Whose } from "./destinations";
import type { Going } from "./going";

// What an agent's told of what it's sent, which isn't its own to change, but where the user asks for that.
function onlyIfAsked(sent: string, where: string): string {
  return `${sent} below, ${where}. Change files only if I've asked you to.`;
}

function someoneElses(pull: string): string {
  return `on someone else's pull request, ${pull}`;
}

// The same, on someone else's pull request, called that: whose it is, as it's they who change it.
export function onOthers(sent: string, pull: string): string {
  return onlyIfAsked(sent, someoneElses(pull));
}

// Which pull request the comments are on, where an agent is to change nothing for them unasked: someone
// else's, or another than the branch has, whose files those it'd change aren't.
function whereOf({ comments }: Pick<Going, "comments">, whose: Whose): string | undefined {
  if (!("pullRequest" in whose)) {
    return undefined;
  }

  const page = pullPage(whose.pullRequest);
  const other = comments.find(({ pullRequest = page }) => pullRequest !== page)?.pullRequest;

  if (other !== undefined) {
    return `written on another pull request than this branch has, #${numberOf(other)}`;
  }

  return whose.kind === "other" ? someoneElses(`#${whose.pullRequest.number}`) : undefined;
}

// What an agent's asked with comments: what the user says, where they say anything, or else what Paseo's
// own diff asks. On someone else's pull request, or another than the branch has, it isn't asked to address
// them, but told what they are, after what the user says, or else asked to look into them.
export function askedOf(
  { comments, asks }: Pick<Going, "comments" | "asks">,
  whose: Whose,
): string {
  const said = bodyOf(asks);
  const where = whereOf({ comments }, whose);

  if (where === undefined) {
    return said ?? reviewPrompt;
  }

  const mine = comments.length === 1 ? "my review comment" : "my review comments";

  return said === undefined
    ? onlyIfAsked(`Please look into ${mine}`, where)
    : `${said}\n\n${onlyIfAsked(`This is about ${mine}`, where)}`;
}
