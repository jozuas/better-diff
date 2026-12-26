import { sentTo, wentTo } from "./feedback";
import type { AgentServer, Destination } from "./feedback";
import type { PullRead } from "./pull-context";
import type { ListedThread } from "./pull-threads";
import { threadsPrompt } from "./thread-prompt";
import type { SentThread } from "./thread-prompt";

// The threads that aren't resolved, in the order the review lists them.
export function unresolvedThreads(listed: readonly ListedThread[]): ListedThread[] {
  return listed.filter(({ thread }) => !thread.isResolved);
}

// The pull request threads are of, by its number, and its page.
interface PullPage {
  number: number;
  url: string;
}

// The branch's, once it's read.
export function pullPage({
  pullRequest,
  read,
}: Pick<PullRead, "pullRequest" | "read">): PullPage | undefined {
  return pullRequest === undefined || read === undefined
    ? undefined
    : { number: pullRequest.number, url: read.url };
}

// Threads of a pull request, to send to an agent.
export interface ThreadsToSend {
  pull: PullPage;
  threads: readonly SentThread[];
}

// What came of sending threads to an agent, as the panel says it.
interface ThreadsTold {
  message: string;
  variant: "success" | "error";
}

// Asks the agent, or a new one, to address the threads of the pull request, and says what came of it.
export async function threadsTo(
  server: AgentServer,
  { pull, threads }: ThreadsToSend,
  to: Destination,
): Promise<ThreadsTold> {
  try {
    const went = await sentTo(server, to, threadsPrompt(pull, threads), []);
    const what = threads.length === 1 ? "Thread" : `${threads.length} threads`;

    return { message: wentTo(what, to, went), variant: "success" };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const what = threads.length === 1 ? "the thread" : `the ${threads.length} threads`;

    return { message: `Couldn't send ${what}: ${reason}`, variant: "error" };
  }
}
