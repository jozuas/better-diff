import type { RpcOutput } from "@getpaseo/plugin";
import type { PluginCommandCapabilities } from "@getpaseo/plugin/client";

import type { diffRpc } from "../shared/diff";
import type { ReviewedWorktree } from "../shared/last-reviewed";
import { bodyOf } from "../shared/review";
import type { ReviewChange } from "../shared/review";
import { agoLabel } from "./ago";
import { reviewOf, reviewedDiffs } from "./attachment";
import type { Reviewed, Unsent } from "./attachment";
import type { Branch } from "./branch-review";
import { recipientsOf, reviewPrompt, stateOf, templateOf } from "./comments";
import type {
  AgentNow,
  AgentState,
  Doing,
  ListedAgent,
  NewAgent,
  Recipient,
  ReviewComment,
  SentReview,
} from "./comments";
import { versionsAt } from "./file-versions";
import type { VersionReader } from "./file-versions";
import { leftSaid } from "./left-said";
import type { LeftWords } from "./left-said";
import type { ReviewAttachment } from "./located";
import { fileKey } from "./numbering";
import type { CommentedFile } from "./numbering";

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

// An agent started, and what it's called, if anything yet.
interface Started {
  id: string;
  title: string | null;
}

// What reaches agents through the daemon: a page of the host's, one as it is now, unless the host
// no longer has it, one sent a message when the delivery says, which interrupts nothing it's doing,
// and a new one in the workspace started as the template says, which is sent it first.
export interface AgentServer {
  listAgents: (cursor: string | undefined) => Promise<Page<ListedAgent>>;
  readAgent: (agent: string) => Promise<AgentNow | null>;
  send: (
    agent: string,
    prompt: string,
    attachments: ReviewAttachment[],
    delivery: Delivery,
  ) => Promise<void>;
  start: (template: NewAgent, prompt: string, attachments: ReviewAttachment[]) => Promise<Started>;
}

// What keeps the worktree as it is, for something that's about to be sent, and gives the tree it's
// kept as, and what has that be the worktree reviewed once it's been sent, and says whether it's
// still kept, and what gives the versions of its files.
export interface WorktreeKeeper extends VersionReader {
  keepWorktree: () => Promise<{ tree: string }>;
  keepReviewed: (tree: string) => Promise<{ kept: boolean }>;
}

// What sending feedback reaches the daemon with: agents, what keeps the worktree, a file's diff, and
// how the branch changes the files at the paths, unless it has no base.
export interface FeedbackServer extends AgentServer, WorktreeKeeper {
  readDiff: (file: CommentedFile) => Promise<Diff>;
  readBranch: (paths: readonly string[]) => Promise<Branch | null>;
}

// The agents in the workspace that feedback can be sent to, and what a new agent it's sent to starts
// as, if one can be started, of all the host lists.
export interface Agents {
  recipients: Recipient[];
  template: NewAgent | undefined;
}

export async function agentsIn(server: AgentServer, workspace: string): Promise<Agents> {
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

// Whether an agent is taking a turn, or about to, as one that starts is.
export function isAtWork(agent: AgentNow): boolean {
  return agent.status === "initializing" || atWork(stateOf(agent));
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

// When the agent was last sent anything, by the host's clock, in milliseconds since 1970, or 0
// where it hasn't been, or the host no longer has it.
export function heardAt(agent: AgentNow | null): number {
  const heard = agent?.lastUserMessageAt ?? null;

  return heard === null ? 0 : Date.parse(heard);
}

// How a message went to an agent: to which, and what it's called, whether it's queued until the turn
// it's taking ends, or else sent, and when it had last been sent anything before, or null for one
// started with it.
interface Went {
  agent: string;
  title: string;
  queued: boolean;
  after: number | null;
}

// How something went to an agent, when it was sent, in milliseconds since 1970, and the versions the
// files it's of were then, by their paths, so far as they could be read.
export interface Handing extends Went {
  sent: number;
  versions: ReadonlyMap<string, string>;
}

// Sends the message to the agent, with the review, if it has one, or starts a new one with it, and
// gives how it went.
export async function sentTo(
  server: AgentServer,
  to: Destination,
  prompt: string,
  review: ReviewAttachment[],
): Promise<Went> {
  if ("template" in to) {
    const { id, title } = await server.start(to.template, prompt, review);

    return { agent: id, title: title ?? "New agent", queued: false, after: null };
  }

  const { id, label } = to.agent;
  const now = await server.readAgent(id);
  const delivery = deliveryTo(now);

  await server.send(id, prompt, review, delivery);

  return { agent: id, title: label, queued: delivery === "queue", after: heardAt(now) };
}

// What an agent something goes to is called, or a new one.
export function calledTo(to: Destination): string {
  return "agent" in to ? to.agent.label : "a new agent";
}

// What the panel says once what's named so went to an agent, or a new one, by how it went: what's
// queued is said to be until the agent's turn ends, as Paseo doesn't say when it's sent then.
export function wentTo(what: string, to: Destination, { queued }: Pick<Went, "queued">): string {
  const label = calledTo(to);

  return queued ? `${what} queued for ${label} until its turn ends.` : `${what} sent to ${label}.`;
}

// Why comments weren't sent, as said of one and of several.
const why: LeftWords<Unsent> = {
  gone: ["its line is no longer in its diffs", "their lines are no longer in their diffs"],
  unread: ["its diffs couldn't be read", "their diffs couldn't be read"],
};

// What the panel says once it's tried to send feedback, and the comments that no longer pend, with
// the worktree as they were sent of it, where it could be kept, or that the one before is still the one
// that what's changed since is told from.
export interface Told {
  message: string;
  variant: "success" | "warning" | "error";
  sent: readonly ReviewComment[];
  reviewed: ReviewedWorktree | "still" | undefined;
  // How they went to the agent, where any did.
  handing: Handing | undefined;
}

// The worktree as it is, kept for the changes since to be read from, or undefined where it can't
// be, which keeps nothing from being sent.
export async function worktreeKept(server: WorktreeKeeper): Promise<ReviewedWorktree | undefined> {
  const sent = Date.now();

  const kept = await server.keepWorktree().catch(() => null);

  return kept === null ? undefined : { tree: kept.tree, sent };
}

// The worktree that what's been sent is of, once it's kept as the one reviewed, or undefined
// where it wasn't kept, or no longer is.
export async function reviewedOf(
  server: WorktreeKeeper,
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

// The same, but where the one before still is.
async function reviewedSince(
  server: WorktreeKeeper,
  worktree: Told["reviewed"],
): Promise<Told["reviewed"]> {
  if (worktree === "still") {
    return worktree;
  }

  const reviewed = await reviewedOf(server, worktree);

  return reviewed;
}

// What comments are sent with: what the user asks, and whether what changes from now on is what's
// changed since, as startsAnew says. And whether they're the review, or one of its comments by itself.
interface AskedWith {
  message: string;
  starts: boolean;
  what: SentReview["what"];
}

// What's said to have been sent, and what couldn't be.
const called = {
  review: { sent: "Feedback", unsent: "feedback" },
  comment: { sent: "Comment", unsent: "the comment" },
} as const;

// Sends the comments to the agent, or a new one, asking it what the message says, or what Paseo's own
// diff asks where it says nothing, and says what came of it: who they were sent or queued for, or
// that nothing was, and how many weren't, and why. Where what changes from then on is what's changed
// since, the worktree's kept before they're sent, so that what the agent then changes is among that,
// and is the one reviewed only once they have been.
export async function feedbackTo(
  server: FeedbackServer,
  directory: string,
  comments: readonly ReviewComment[],
  to: Destination,
  { message, starts, what }: AskedWith,
): Promise<Told> {
  const prompt = bodyOf(message) ?? reviewPrompt;

  try {
    const [{ attachments, sent, unsent }, worktree, versions] = await Promise.all([
      reviewNow(server, directory, comments),
      starts ? worktreeKept(server) : ("still" as const),
      versionsAt(
        server,
        comments.map(({ path }) => path),
      ),
    ]);

    const at = Date.now();

    const went =
      attachments.length === 0 ? undefined : await sentTo(server, to, prompt, attachments);

    const said = went === undefined ? "Nothing was sent." : wentTo(called[what].sent, to, went);

    return {
      message: [said, ...leftSaid(unsent, ["gone", "unread"], why)].join(" "),
      variant: went === undefined ? "warning" : "success",
      sent,
      reviewed: went === undefined ? undefined : await reviewedSince(server, worktree),
      handing: went && { ...went, sent: at, versions },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    return {
      message: `Couldn't send ${called[what].unsent}: ${reason}`,
      variant: "error",
      sent: [],
      reviewed: undefined,
      handing: undefined,
    };
  }
}

// What changes the review once its comments have been sent, with its message or without, or haven't:
// those sent no longer pend, but for those changed since, the worktree they were sent of, if it was
// kept, is the one last reviewed, unless the one before still is, and once some are, the message they
// went with is empty again, unless it's changed since.
export function changesAfter(
  { sent, reviewed }: Pick<Told, "sent" | "reviewed">,
  sentWith: string | undefined,
): ReviewChange[] {
  if (sent.length === 0) {
    return [];
  }

  const comments = [...sent];

  return [
    reviewed === undefined ? { kind: "sent", comments } : { kind: "sent", comments, reviewed },
    ...(sentWith === undefined ? [] : [{ kind: "message" as const, text: "", said: sentWith }]),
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
