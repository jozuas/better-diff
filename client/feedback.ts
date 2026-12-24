import type { RpcOutput } from "@getpaseo/plugin";
import type { PluginCommandCapabilities } from "@getpaseo/plugin/client";

import type { diffRpc } from "../shared/diff";
import { bodyOf } from "../shared/review";
import type { ReviewChange, ReviewedWorktree } from "../shared/review";
import { reviewOf, reviewedDiffs } from "./attachment";
import type { Reviewed, Unsent } from "./attachment";
import type { Branch } from "./branch-review";
import { recipientsOf, reviewPrompt, stateOf, templateOf } from "./comments";
import type {
  AgentState,
  Doing,
  ListedAgent,
  NewAgent,
  Recipient,
  ReviewComment,
  SentReview,
} from "./comments";
import type { ReviewAttachment } from "./located";
import { fileKey } from "./numbering";
import type { CommentedFile } from "./numbering";
import type { WrittenNowhere } from "./placing";

type Diff = RpcOutput<typeof diffRpc>;

// Some of what's listed, and where what's listed after it starts, if anything is.
interface Page<Entry> {
  entries: Entry[];
  pageInfo: { nextCursor: string | null; hasMore: boolean };
}

// How many agents the daemon is asked to list at a time.
const agentsPerPage = 200;

// The page of agents to ask the daemon for: from where the cursor says, or the first.
export function agentsPage(cursor?: string): { limit: number; cursor?: string } {
  return cursor === undefined ? { limit: agentsPerPage } : { limit: agentsPerPage, cursor };
}

// Everything listed, a page at a time, from where the cursor says, or from the start.
async function listedAll<Entry>(
  list: (cursor: string | undefined) => Promise<Page<Entry>>,
  cursor?: string,
): Promise<Entry[]> {
  const { entries, pageInfo } = await list(cursor);

  return pageInfo.hasMore && pageInfo.nextCursor !== null
    ? [...entries, ...(await listedAll(list, pageInfo.nextCursor))]
    : entries;
}

type Paseo = PluginCommandCapabilities["paseo"];

type SendOptions = NonNullable<Parameters<ReturnType<Paseo["agents"]["ref"]>["send"]>[1]>;

// When an agent that may be taking a turn is sent a review: once the turn ends, or else in it.
type Delivery = Extract<NonNullable<SendOptions["activeTurnBehavior"]>, "queue" | "steer">;

// What sending feedback reaches the daemon with: a page of the host's agents, what an agent's doing
// now, unless the host no longer has it, a file's diff, how the branch changes the files at the paths,
// unless it has no base, what keeps the worktree as it is, for a review that's about to be sent, and
// gives the tree it's kept as, what has that be the worktree reviewed once the review's been sent,
// and says whether it's still kept, an agent the review is sent to when the delivery says, which
// interrupts nothing it's doing, and a new agent in the workspace started as the template says, which
// is sent it first.
export interface FeedbackServer {
  listAgents: (cursor: string | undefined) => Promise<Page<ListedAgent>>;
  readAgent: (agent: string) => Promise<Doing | null>;
  readDiff: (file: CommentedFile) => Promise<Diff>;
  readBranch: (paths: readonly string[]) => Promise<Branch | null>;
  keepWorktree: () => Promise<{ tree: string }>;
  keepReviewed: (tree: string) => Promise<{ kept: boolean }>;
  send: (
    agent: string,
    prompt: string,
    attachments: ReviewAttachment[],
    delivery: Delivery,
  ) => Promise<void>;
  start: (template: NewAgent, prompt: string, attachments: ReviewAttachment[]) => Promise<void>;
}

// The agents in the workspace that feedback can be sent to, and what a new agent it's sent to starts
// as, if one can be started, of all the host lists.
export interface Agents {
  recipients: Recipient[];
  template: NewAgent | undefined;
}

export async function agentsIn(server: FeedbackServer, workspace: string): Promise<Agents> {
  const listed = await listedAll(server.listAgents);

  return { recipients: recipientsOf(listed, workspace), template: templateOf(listed, workspace) };
}

// Whether there's an agent to send feedback to, once they're listed: one in the workspace, or a new
// one.
export function canSendTo(agents?: Agents): agents is Agents {
  return agents !== undefined && (agents.recipients.length > 0 || agents.template !== undefined);
}

// Where feedback goes: to an agent in the workspace, or to a new one, started as the template says.
export type Destination = { agent: Recipient } | { template: NewAgent };

// What the menu of agents says of a new agent after "New agent": its provider and model, as Paseo
// writes them.
export function newAgentLabel({ provider, model }: NewAgent): string {
  return `${provider}/${model}`;
}

// What a new agent in a workspace is started as.
type AgentConfig = Parameters<
  ReturnType<Paseo["workspaces"]["ref"]>["agents"]["create"]
>[0]["config"];

// What a new agent feedback's sent to is started with: its provider and model, as Paseo writes them,
// and its mode and thinking option, where they aren't the provider's own.
export function configOf(template: NewAgent): AgentConfig {
  const config: AgentConfig = { provider: newAgentLabel(template) };

  if (template.mode !== null) {
    config.modeId = template.mode;
  }

  if (template.thinking !== null) {
    config.thinkingOptionId = template.thinking;
  }

  return config;
}

// Whether an agent doing that is taking a turn, which feedback would wait for the end of.
function atWork(state: AgentState): boolean {
  return state === "working" || state === "permission";
}

// When the agent's sent feedback, by what it's doing as it's sent, rather than as the menu listed
// it: once the turn it's taking ends, where it's at work, and else at once, so that a send that fails
// says so, as one waiting for a turn to end can't: Paseo answers once it has the message waiting,
// rather than once the agent's sent it. One the host no longer has takes no turn. The agent's read
// just before it's sent: one that starts a turn in between is sent it in the turn, and one that ends
// its turn in between is sent it at once, as Paseo sends an agent taking no turn what it's asked to
// queue for it.
function deliveryTo(doing: Doing | null): Delivery {
  return doing !== null && atWork(stateOf(doing)) ? "queue" : "steer";
}

// The menu of the agents feedback can be sent to, in sections: those not at work first, then those
// taking a turn, which it would wait for the end of, and last those it can't be sent to, as their
// providers are unavailable, each in the order listed.
export function agentSections(
  recipients: readonly Recipient[],
): [Recipient[], Recipient[], Recipient[]] {
  const available = recipients.filter(({ state }) => state !== "unavailable");

  return [
    available.filter(({ state }) => !atWork(state)),
    available.filter(({ state }) => atWork(state)),
    recipients.filter(({ state }) => state === "unavailable"),
  ];
}

const minute = 60 * 1000;
const hour = 60 * minute;
const day = 24 * hour;
const year = 365.25 * day;
const month = year / 12;

// The units an age is told in, the longest first, each with what follows its number.
const units = [
  [year, "y"],
  [month, "mo"],
  [day, "d"],
  [hour, "h"],
  [minute, "m"],
] as const;

// How long ago something was, `elapsed` milliseconds ago: under a minute as just now, and else in
// the whole number of the longest unit it's at least one of: minutes, hours, days, months or years.
export function agoLabel(elapsed: number): string {
  const unit = units.find(([length]) => elapsed >= length);

  return unit === undefined ? "Just now" : `${String(Math.floor(elapsed / unit[0]))}${unit[1]} ago`;
}

const stateLabels: Record<Exclude<AgentState, "idle">, string> = {
  working: "Working",
  permission: "Needs permission",
  error: "Error",
  unavailable: "Unavailable",
};

// What the menu of agents says of one after what it's called, at the time `now`, in milliseconds
// since 1970: what it's doing, unless it's doing nothing, and then how long ago it was last active.
export function agentState({ state, active }: Recipient, now: number): string {
  return state === "idle" ? agoLabel(now - active) : stateLabels[state];
}

// The review of the comments, by the diffs of their files as read now, with the lines around them,
// each comment's lines placed on those their lines are in its file's versions as those diffs have
// them. A diff that can't be read has none of them, and where the branch can't be, no line is one it
// added.
async function reviewNow(
  { readDiff, readBranch }: FeedbackServer,
  directory: string,
  comments: readonly ReviewComment[],
): Promise<Reviewed> {
  const [branch, read] = await Promise.all([
    readBranch([...new Set(comments.map(({ path }) => path))]).catch((): undefined => {}),
    Promise.allSettled(
      reviewedDiffs(comments).map(async (file) => {
        const diff = await readDiff(file);

        return [fileKey(file), diff] as const;
      }),
    ),
  ]);

  const diffs = new Map(read.flatMap((each) => (each.status === "fulfilled" ? [each.value] : [])));

  return reviewOf(directory, comments, (file) => diffs.get(fileKey(file)), branch);
}

// How a review went to an agent: sent, or queued until the turn it's taking ends.
type Went = "sent" | "queued";

// Sends the review to the agent, or starts a new one with it, and gives how it went.
async function sentTo(
  server: FeedbackServer,
  to: Destination,
  prompt: string,
  review: ReviewAttachment[],
): Promise<Went> {
  if ("template" in to) {
    await server.start(to.template, prompt, review);

    return "sent";
  }

  const delivery = deliveryTo(await server.readAgent(to.agent.id));

  await server.send(to.agent.id, prompt, review, delivery);

  return delivery === "queue" ? "queued" : "sent";
}

// What the panel says of who a review went to, by how it went: one queued is said to be until the
// agent's turn ends, as Paseo doesn't say when it's sent then.
const wentSaid: Record<Went, (label: string) => string> = {
  sent: (label) => `Feedback sent to ${label}.`,
  queued: (label) => `Feedback queued for ${label} until its turn ends.`,
};

// What the panel says of who a review went to, and how, or that nothing was sent, where nothing went.
function saidOf(to: Destination, went: Went | undefined): string {
  return went === undefined
    ? "Nothing was sent."
    : wentSaid[went]("agent" in to ? to.agent.label : "a new agent");
}

// Why comments weren't sent, as said of one and of several.
const why: Record<Unsent, readonly [string, string]> = {
  gone: ["its line is no longer in its diffs", "their lines are no longer in their diffs"],
  unread: ["its diffs couldn't be read", "their diffs couldn't be read"],
};

const reasons: readonly Unsent[] = ["gone", "unread"];

// What the panel says, after what was sent, of the comments that weren't, by why.
function unsentSaid(unsent: readonly Unsent[]): string[] {
  return reasons.flatMap((reason) => {
    const count = unsent.filter((each) => each === reason).length;
    const [one, several] = why[reason];

    if (count === 0) {
      return [];
    }

    return [
      count === 1 ? `1 comment wasn't, as ${one}.` : `${count} comments weren't, as ${several}.`,
    ];
  });
}

// What the panel says once it's tried to send feedback, and the comments that no longer pend, with
// the worktree as they were sent of it, where it could be kept.
export interface Told {
  message: string;
  variant: "success" | "warning" | "error";
  sent: readonly ReviewComment[];
  reviewed: ReviewedWorktree | undefined;
}

// The worktree as it is, kept for the changes since to be read from, or undefined where it can't
// be, which keeps no review from being sent.
async function worktreeKept(server: FeedbackServer): Promise<ReviewedWorktree | undefined> {
  const sent = Date.now();

  const kept = await server.keepWorktree().catch(() => null);

  return kept === null ? undefined : { tree: kept.tree, sent };
}

// The worktree the review that's been sent is of, once it's kept as the one reviewed, or undefined
// where it wasn't kept, or no longer is.
async function reviewedOf(
  server: FeedbackServer,
  worktree: ReviewedWorktree | undefined,
): Promise<ReviewedWorktree | undefined> {
  if (worktree === undefined) {
    return undefined;
  }

  const reviewed = await server.keepReviewed(worktree.tree).catch(() => null);

  if (reviewed === null) {
    return undefined;
  }

  return reviewed.kept ? worktree : undefined;
}

// Sends the comments to the agent, or a new one, asking it what the message says, or what Paseo's own
// diff asks where it says nothing, and says what came of it: who they were sent or queued for, or
// that nothing was, and how many weren't, and why. The worktree's kept before they're sent, so that
// what the agent then changes is among the changes since, and is the one reviewed only once they
// have been.
export async function feedbackTo(
  server: FeedbackServer,
  directory: string,
  comments: readonly ReviewComment[],
  to: Destination,
  message: string,
): Promise<Told> {
  const prompt = bodyOf(message) ?? reviewPrompt;

  try {
    const [{ attachments, sent, unsent }, worktree] = await Promise.all([
      reviewNow(server, directory, comments),
      worktreeKept(server),
    ]);

    const went =
      attachments.length === 0 ? undefined : await sentTo(server, to, prompt, attachments);

    return {
      message: [saidOf(to, went), ...unsentSaid(unsent)].join(" "),
      variant: went === undefined ? "warning" : "success",
      sent,
      reviewed: went === undefined ? undefined : await reviewedOf(server, worktree),
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    return {
      message: `Couldn't send feedback: ${reason}`,
      variant: "error",
      sent: [],
      reviewed: undefined,
    };
  }
}

// What changes the review once its comments have been sent with the message, or haven't: those sent
// no longer pend, but for those changed since, the worktree they were sent of, if it was kept, is the
// one last reviewed, and once some are, the message is empty again, unless it's changed since.
export function changesAfter({ sent, reviewed }: Told, sentWith: string): ReviewChange[] {
  if (sent.length === 0) {
    return [];
  }

  const comments = [...sent];

  return [
    reviewed === undefined ? { kind: "sent", comments } : { kind: "sent", comments, reviewed },
    { kind: "message", text: "", said: sentWith },
  ];
}

// What the review says of the agents feedback can be sent to, while it can't be sent to one: that
// they're being listed, that they couldn't be, or that the workspace has none, and none can be
// started, as the host has none to start one like.
export function agentsNotice({
  pending,
  error,
  agents,
}: {
  pending: boolean;
  error: Error | null;
  agents: Agents | undefined;
}): string | undefined {
  if (pending) {
    return "Finding the workspace's agents…";
  }

  if (error !== null) {
    return `Couldn't list the workspace's agents: ${error.message}`;
  }

  return canSendTo(agents) ? undefined : "Start an agent in this workspace to send it feedback.";
}

// What the button that opens the review says: how many comments are pending.
export function reviewLabel(pending: number): string {
  return `Review (${pending})`;
}

// What the bar under the diff has: the comments pending, the review last sent, while it can be
// restored, and what's being written under a line while it shows under none, if anything.
export interface BarContents {
  comments: readonly ReviewComment[];
  restorable: SentReview | undefined;
  writtenNowhere: WrittenNowhere | undefined;
}

// Whether the bar under the diff has anything: while comments are pending, or a review sent can be
// restored, or what's being written under a line shows under none.
export function barShows({ comments, restorable, writtenNowhere }: BarContents): boolean {
  return comments.length > 0 || restorable !== undefined || writtenNowhere !== undefined;
}

// What the bar says while what's being written under a line shows under none, and what the button
// beside it that leaves it, as Cancel does, says: a new comment is discarded, and an edit of one
// saved is, the comment staying pending as it was saved.
const nowhereSaid: Record<WrittenNowhere, { note: string; discard: string }> = {
  comment: {
    note: "The comment being written is no longer in its diffs",
    discard: "Discard comment",
  },
  edit: { note: "The comment being edited is no longer in its diffs", discard: "Discard edit" },
};

export function writtenNowhereSaid(written: WrittenNowhere): { note: string; discard: string } {
  return nowhereSaid[written];
}

// What the button that sends feedback says, and while it's being sent.
export function sendLabel(sending: boolean): string {
  return sending ? "Sending feedback" : "Send feedback";
}

// What the button that discards the review says, or asks once it's pressed.
export function discardLabel(armed: boolean): string {
  return armed ? "Confirm discard?" : "Discard review";
}
