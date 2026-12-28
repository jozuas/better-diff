import type { PullApart } from "../shared/pull-apart";
import type { PullRequest } from "../shared/pull-request";
import type { PullReview, ThreadsRead } from "../shared/pull-threads";
import { agoWithin } from "./ago";
import { behindText, unpushedText } from "./pull-apart";
import { pullNamed } from "./pull-said";
import { becomeOf } from "./pull-standing";
import { did, verdictSaid } from "./reviewers";
import { authorOf } from "./thread-said";
import { standing } from "./verdicts";

type Verdict = PullReview["verdict"];

// What it's called where it shows over the diffs, apart from the sidebar's tab of the same.
export function overviewLabel(pullRequest: Pick<PullRequest, "number">): string {
  return `Overview of pull request ${pullNamed(pullRequest).number}`;
}

// What a review's called there, by whose it is, and what it does.
export function messageLabel({ author, verdict }: Pick<PullReview, "author" | "verdict">): string {
  return `Review by ${authorOf({ author })}, ${verdict === "dismissed" ? verdict : did[verdict]}`;
}

// Who opened it, and how long ago that is as of `now`, in milliseconds since 1970.
export function openedSaid(
  { author, isOwn, opened }: Pick<ThreadsRead, "author" | "isOwn" | "opened">,
  now: number,
): string {
  return `${isOwn ? "You" : authorOf({ author })} \u00B7 opened ${agoWithin(now - opened)}`;
}

// What it's to do to its base, or has done.
function toBase(
  { state, isDraft }: Pick<ThreadsRead, "state" | "isDraft">,
  { base }: Pick<PullRequest, "base">,
): string {
  if (state === "closed") {
    return "Closed";
  }

  return state === "merged" ? `Merged into ${base}` : `${isDraft ? "Draft" : "Open"} into ${base}`;
}

// The same, and that its conversation is locked, while it is, so that nothing can be posted to it.
export function stateSaid(
  { isLocked, ...read }: Pick<ThreadsRead, "state" | "isDraft" | "isLocked">,
  pullRequest: Pick<PullRequest, "base">,
): string {
  const said = toBase(read, pullRequest);

  return isLocked ? `${said} \u00B7 conversation locked` : said;
}

// What's said of another pull request that's open from its branch.
export function alsoOpenSaid({ number, base }: Pick<PullRequest, "number" | "base">): string {
  return `#${number}, into ${base}, is open from this branch too`;
}

// What there is to say of it where it shows over the diffs: its title, and the same.
export function overviewDescribed(
  pullRequest: Pick<PullRequest, "number" | "base">,
  read: Pick<ThreadsRead, "title" | "state" | "isDraft" | "isLocked">,
): string {
  return `${pullNamed(pullRequest, read).title}. ${stateSaid(read, pullRequest)}`;
}

// That the changes shown aren't the pull request's own, as they're compared with another branch than its
// base, by either's name: nothing where they are.
export function comparedSaid(
  { base }: Pick<PullRequest, "base">,
  compared: string | undefined,
): string | undefined {
  return compared === undefined || compared === base || compared.endsWith(`/${base}`)
    ? undefined
    : `With ${compared}, not ${base}`;
}

// How many commits it is, as that's written, and which of the pull request's on GitHub aren't here,
// which is wrong, and which of those here aren't there.
export function commitsSaid(
  commits: string,
  apart: PullApart | null | undefined,
): { said: string; isWarning: boolean }[] {
  return [
    { said: commits, isWarning: false },
    ...[behindText(apart)].flatMap((said) => (said === undefined ? [] : { said, isWarning: true })),
    ...[unpushedText(apart)].flatMap((said) =>
      said === undefined ? [] : { said, isWarning: false },
    ),
  ];
}

// The verdicts, as they're said in turn.
const verdicts = ["changesRequested", "approved", "commented", "dismissed"] as const;

// How many people who did the same are named, where there are more.
const mostNamed = 3;

// The names, as they're listed: the first ones, and how many others there are.
function named(names: readonly string[]): string {
  const [last, ...others] = names.toReversed();

  if (names.length > mostNamed) {
    return `${names.slice(0, mostNamed - 1).join(", ")} and ${names.length - mostNamed + 1} more`;
  }

  return others.length === 0 ? `${last}` : `${others.toReversed().join(", ")} and ${last}`;
}

// The reviews that count, but for the author's of the pull request, whose answers to the others aren't
// reviews of it.
function counted({ author, reviews }: Pick<ThreadsRead, "author" | "reviews">): PullReview[] {
  return standing(reviews.filter((review) => review.author !== author));
}

// The reviewers, by their names, with the viewer as `you`, in the words given.
function namesOf(reviews: readonly PullReview[], viewer: string, you: "You" | "you"): string {
  return named(reviews.map(({ author }) => (author === viewer ? you : authorOf({ author }))));
}

// That the reviewers did the same, and where one did, when, as of `now`: but of one whose review was
// dismissed, only that it was, as GitHub doesn't say when.
function didSame(
  reviews: readonly [PullReview, ...PullReview[]],
  viewer: string,
  now: number,
): string {
  const [first, ...others] = reviews;
  const { who, said } = verdictSaid(first, viewer);

  if (first.verdict === "dismissed") {
    return others.length === 0
      ? `${who} ${said}`
      : `Reviews by ${namesOf(reviews, viewer, "you")} were dismissed`;
  }

  return others.length === 0
    ? `${who} ${said} ${agoWithin(now - first.submitted)}`
    : `${namesOf(reviews, viewer, "You")} ${said}`;
}

// What those of the reviewers who gave the verdict did, with the viewer first. Nothing where none did.
function gave(
  reviews: readonly PullReview[],
  verdict: Verdict,
  viewer: string,
  now: number,
): string[] {
  const same = reviews.filter((review) => review.verdict === verdict);

  const [first, ...others] = [
    ...same.filter(({ author }) => author === viewer),
    ...same.filter(({ author }) => author !== viewer),
  ];

  return first === undefined ? [] : [didSame([first, ...others], viewer, now)];
}

// Who reviewed it and how, by what they did, changes requested first, and how long ago that is as of
// `now`, in milliseconds since 1970.
export function reviewsSaid(
  read: Pick<ThreadsRead, "author" | "reviews" | "viewer">,
  now: number,
): string {
  const reviews = counted(read);
  const said = verdicts.flatMap((verdict) => gave(reviews, verdict, read.viewer, now));

  return said.length === 0 ? "None yet" : said.join(" \u00B7 ");
}

// What the reviews come to: that changes are requested, or else that it's approved, if it is.
function decided(reviews: readonly PullReview[]): string | undefined {
  if (reviews.some(({ verdict }) => verdict === "changesRequested")) {
    return "Changes requested";
  }

  return reviews.some(({ verdict }) => verdict === "approved") ? "Approved" : undefined;
}

// Where it stands, in a word or two, if anything's to be said of it: what's become of it, or while it's
// open, what its reviews come to before that it's a draft.
function standsSaid(
  read: Pick<ThreadsRead, "author" | "reviews" | "state" | "isDraft">,
): string | undefined {
  const become = becomeOf(read);

  return read.state === "open" ? (decided(counted(read)) ?? become) : become;
}

// The pull request on one line: its name, which can be cut short, and what's said after it, which can't,
// and what it's called, as it shows the overview once pressed.
interface LineSaid {
  name: string;
  rest: string;
  label: string;
}

// What a pull request says over a file of its own.
export function lineSaid(
  pullRequest: Pick<PullRequest, "number">,
  read: Pick<ThreadsRead, "title" | "author" | "isOwn" | "reviews" | "state" | "isDraft">,
): LineSaid {
  const stands = standsSaid(read);
  const said = [read.isOwn ? "you" : authorOf(read), ...(stands === undefined ? [] : [stands])];

  const name = pullNamed(pullRequest, read).whole;
  const rest = said.map((each) => ` \u00B7 ${each}`).join("");

  return { name, rest, label: `Show overview of ${name}${rest}` };
}

// The reviews whose messages say something still: not one that its reviewer has given a verdict since.
// Those that request changes come first, and then the latest.
export function messagesOf(reviews: readonly PullReview[]): PullReview[] {
  const messages = reviews
    .filter(
      ({ author, body, submitted }) =>
        body.trim() !== "" &&
        !reviews.some(
          (other) =>
            other.author === author && other.verdict !== "commented" && other.submitted > submitted,
        ),
    )
    .toSorted((one, other) => other.submitted - one.submitted);

  return [
    ...messages.filter(({ verdict }) => verdict === "changesRequested"),
    ...messages.filter(({ verdict }) => verdict !== "changesRequested"),
  ];
}

// How many reviews' messages show until the others are asked for.
export const mostMessages = 3;

// What shows the messages that don't, of which there are so many, if any.
export function othersSaid(others: number): string | undefined {
  if (others === 0) {
    return undefined;
  }

  return others === 1 ? "Show 1 more review" : `Show ${others} more reviews`;
}
