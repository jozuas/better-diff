import type { CommentPlace, Unpostable } from "../shared/posting";

// Why a comment can't be posted, and what to do about it: nothing of one whose line is gone, as the
// review says so where its line would be.
const reasons: Record<Unpostable, string | undefined> = {
  gone: undefined,
  unread: "Can't be posted: its diffs couldn't be read. Put it in your message",
  uncommitted: "Commit and push its line to post it",
  unpushed: "Push its line to post it",
  rewritten: "Its line is no longer on GitHub",
  changed: "Its line was changed on GitHub: pull to post it",
  merged: "Can't be posted: the pull request was merged without its line. Put it in your message",
  notInBase:
    "Can't be posted: the pull request's base doesn't have its line. Put it in your message, or on a line it has",
  outside:
    "Can't be posted: GitHub takes comments only within three lines of a change. Put it in your message, or on a nearer line",
  posted: "It's posted already",
};

// The same of one an agent can be sent though, on the viewer's own pull request, whose review goes to one
// first: what posting it takes, or why it can't be.
const agentsReasons: Partial<typeof reasons> = {
  uncommitted: "To post it, commit and push its line",
  unpushed: "To post it, push its line",
  rewritten: "It can't be posted: its line is no longer on GitHub",
  changed: "To post it, pull: its line was changed on GitHub",
  merged: "It can't be posted: the pull request was merged without its line",
  notInBase: "It can't be posted: the pull request's base doesn't have its line",
  outside: "It can't be posted: GitHub takes comments only within three lines of a change",
};

// What's said on the viewer's own pull request of a comment, which goes to an agent first.
export const goesToAgent = "Goes to an agent with your review";

function toAgent(said: string): string {
  return `${goesToAgent}. ${said}`;
}

// What the review says under a comment of where it goes on the pull request, the viewer's own or not:
// why it can't be posted, or that it's posted on the last of its lines alone, on their own once it's said
// that it goes to an agent, or nothing where it goes on all of them, or that's not known.
export function placeNote(at: CommentPlace | undefined, isOwn: boolean): string | undefined {
  if (at?.kind === "not") {
    const agents = isOwn ? agentsReasons[at.why] : undefined;

    return agents === undefined ? reasons[at.why] : toAgent(agents);
  }

  if (at === undefined || at.isWhole) {
    return undefined;
  }

  return isOwn
    ? toAgent("Posted, it goes on the last of its lines alone")
    : "Goes on the last of its lines alone";
}
