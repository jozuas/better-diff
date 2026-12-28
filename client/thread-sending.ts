import type { HandedThread } from "../shared/handed";
import type { LastReviewed, ReviewedWorktree } from "../shared/last-reviewed";
import type { PullThread } from "../shared/pull-threads";
import type { Reply } from "../shared/replies";
import { bodyOf } from "../shared/review";
import type { ReviewChange } from "../shared/review";
import { saidShort } from "./agent-said";
import type { SinceReview } from "./committed-files";
import { fileName } from "./copy";
import { reviewedOf, sentTo, wentTo, worktreeKept } from "./feedback";
import type { AgentServer, Destination, WorktreeKeeper } from "./feedback";
import { versionsAt } from "./file-versions";
import { stillHaving } from "./handed";
import type { HandedNote } from "./handed";
import { handedWith } from "./handing";
import type { SentBefore } from "./handing";
import type { PullRead, PullThreads } from "./pull-context";
import type { ListedThread } from "./pull-threads";
import { treeReviewed } from "./since-review";
import { whereSaid } from "./thread-listing";
import { threadsPrompt } from "./thread-prompt";
import type { SentThread, ThreadsToSend } from "./thread-prompt";

// The pull request's threads, in the order they're listed, once they're read.
type Listing = Pick<PullThreads, "listed"> | undefined;

// The one thread, with where it is here, as it's listed.
export function sentAlone(threads: Listing, { id }: Pick<PullThread, "id">): ListedThread[] {
  return threads?.listed.filter(({ thread }) => thread.id === id) ?? [];
}

// What's known here of the pull request's threads: those being sent, by their IDs, and the replies pending.
interface KnownHere {
  sending: ReadonlyMap<string, string>;
  replies: readonly Reply[];
}

// Threads of the branch's pull request, to send to an agent, once it's read, but for those being
// sent, and while there's one.
export function toSend(
  { pullRequest, read }: Pick<PullRead, "pullRequest" | "read">,
  threads: readonly SentThread[],
  { sending, replies }: KnownHere,
): ThreadsToSend | undefined {
  const left = threads.filter(({ thread }) => !sending.has(thread.id));

  return pullRequest === undefined || read === undefined || left.length === 0
    ? undefined
    : {
        pull: { number: pullRequest.number, url: read.url, viewer: read.viewer, isOwn: read.isOwn },
        threads: left,
        replies,
      };
}

// The threads being sent, once these are, to the agent, or aren't any more.
export function sendingAlso(
  sending: ReadonlyMap<string, string>,
  { threads }: Pick<ThreadsToSend, "threads">,
  to: Destination,
): ReadonlyMap<string, string> {
  const label = "agent" in to ? to.agent.label : "a new agent";

  return new Map([...sending, ...threads.map(({ thread }) => [thread.id, label] as const)]);
}

export function sendingBut(
  sending: ReadonlyMap<string, string>,
  { threads }: Pick<ThreadsToSend, "threads">,
): ReadonlyMap<string, string> {
  const sent = new Set(threads.map(({ thread }) => thread.id));

  return new Map([...sending].filter(([id]) => !sent.has(id)));
}

// What a note to the agent the threads are sent to is kept by, until they're sent.
export function noteKey({ threads }: Pick<ThreadsToSend, "threads">): string {
  return JSON.stringify(threads.map(({ thread }) => thread.id));
}

// The threads, as a menu says of what it sends: one or two by where they are.
export function threadsSaid({ threads }: Pick<ThreadsToSend, "threads">): string {
  return threads.length > 2
    ? `${threads.length} threads`
    : threads.map((each) => whereSaid(each)).join(" and ");
}

// Which agents still have any of the threads, before they're sent to another, and go on with them, by what
// each says of those, if any does.
export function goesOnSaid(
  { threads }: Pick<ThreadsToSend, "threads">,
  notes: ReadonlyMap<string, HandedNote>,
): string | undefined {
  const had = threads.flatMap(({ thread }) => {
    const still = stillHaving(notes.get(thread.id));

    return still.length === 0 ? [] : [still.map(({ says }) => says.title)];
  });

  const [title, ...others] = new Set(had.flat());

  if (title === undefined) {
    return undefined;
  }

  const count = had.length === 1 ? "1 is " : `${had.length} are `;
  const before = threads.length === 1 ? "With " : `${count}with `;
  const them = had.length === 1 ? "it" : "them";

  return others.length === 0
    ? saidShort({ before, title, after: `, which goes on with ${them}` })
    : `${before}${others.length + 1} agents, which go on with ${them}`;
}

// How far an agent has got with a thread, as said of what it knows.
const gotWith: Partial<Record<HandedNote["standing"], string>> = {
  queued: "has",
  with: "has",
  permission: "has",
  finished: "finished",
  failed: "failed at",
  dropped: "didn't start",
};

// The agent that knows what's sent, by its ID, and what's said of it for that.
export interface Knowing {
  agent: string;
  says: string;
}

// The one agent that all of the threads were last sent to, by what each says of that, if there's one.
export function knowingOf(
  { threads }: Pick<ThreadsToSend, "threads">,
  notes: ReadonlyMap<string, HandedNote>,
): Knowing | undefined {
  const last = threads.map(({ thread }) => notes.get(thread.id));
  const [agent, ...others] = new Set(last.map((note) => note?.agent));

  if (agent === undefined || others.length > 0) {
    return undefined;
  }

  const [got, ...more] = new Set(last.map((note) => note && gotWith[note.standing]));
  const says = more.length === 0 ? got : "had";

  return { agent, says: `${says} ${threads.length === 1 ? "it" : "them"}` };
}

// What threads are sent with: what the user adds, whether what changes from now on is what's changed
// since, as startsAnew says, and those sent before.
interface SentWith {
  note: string;
  starts: boolean;
  before: SentBefore;
}

// What came of sending threads to an agent, as the panel says it, the threads it was sent, and the
// worktree as they were sent of it, where what changes from then on is what's changed since.
export interface ThreadsTold {
  message: string;
  variant: "success" | "error";
  handed: HandedThread[];
  reviewed: ReviewedWorktree | undefined;
}

// How much of its title a new agent's called by.
const titleKept = 100;

// Where the threads go: a new agent's called after what it's sent, the file of one thread, or the
// pull request of several, rather than by the start of the prompt, as what they say of it, and
// Paseo's tabs, have it then.
function called({ pull, threads }: ThreadsToSend, to: Destination): Destination {
  if ("agent" in to) {
    return to;
  }

  const [first, ...others] = threads.map(({ path }) => fileName(path));
  const title = `Follow-up on ${others.length === 0 ? first : `#${pull.number}`}`;

  return { template: { ...to.template, title: title.slice(0, titleKept) } };
}

// Asks the agent, or a new one, to address the threads of the pull request, and says what came of it.
// The worktree's kept before they're sent, as a review's is.
export async function threadsTo(
  server: AgentServer & WorktreeKeeper,
  asked: ThreadsToSend,
  to: Destination,
  { note, starts, before }: SentWith,
): Promise<ThreadsTold> {
  const { threads } = asked;

  try {
    const [versions, worktree] = await Promise.all([
      versionsAt(
        server,
        threads.map(({ path }) => path),
      ),
      starts ? worktreeKept(server) : undefined,
    ]);

    const sent = Date.now();
    const prompt = threadsPrompt(asked, bodyOf(note));
    const went = await sentTo(server, called(asked, to), prompt, []);
    const reviewed = await reviewedOf(server, worktree);

    return {
      message: wentTo(threads.length === 1 ? "Thread" : `${threads.length} threads`, to, went),
      variant: "success",
      handed: threads.map((each) => handedWith(each, { ...went, sent, versions }, before)),
      reviewed: reviewed && { ...reviewed, of: "threads" },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const what = threads.length === 1 ? "the thread" : `the ${threads.length} threads`;

    return {
      message: `Couldn't send ${what}: ${reason}`,
      variant: "error",
      handed: [],
      reviewed: undefined,
    };
  }
}

// Whether what's changed since threads are sent is what changes from then on: not on someone else's pull
// request, as an agent's asked about the code there, and it's the author who changes it, nor while an
// agent still has some sent before, whose changes are then told since those were sent, or the review
// was, where there's a worktree to tell them from.
export function startsAnew(
  reviewed: LastReviewed | undefined,
  { isWith, isOwn }: { isWith: boolean; isOwn: boolean | undefined },
): boolean {
  return isOwn !== false && (!isWith || treeReviewed(reviewed) === undefined);
}

// Whether that's so of what's sent, where it is of a review. A thread, or a comment, sent by itself goes
// while the rest is still being read, so it leaves what's changed since as it is, where there's any.
export function startsWith(
  starts: boolean,
  { isAlone, since }: { isAlone: boolean; since: SinceReview | null | undefined },
): boolean {
  return starts && (!isAlone || since === null);
}

// What changes the review once the threads were sent: the worktree reviewed is the one they were sent
// of, if what's changed since is told from then on. The comments pending stay so.
export function reviewAfter({ reviewed }: Pick<ThreadsTold, "reviewed">): ReviewChange[] {
  return reviewed === undefined ? [] : [{ kind: "sent", comments: [], reviewed }];
}
