import type { AgentNow } from "./comments";
import type { AgentServer } from "./feedback";
import { agentsRead } from "./handed";
import type { AgentsNow, agentsToRead } from "./handed";

// How many milliseconds apart an agent that has threads is read.
const readEvery = 10_000;

// An agent as read, as a query's data can't be undefined, nor told from none read where it's null.
interface ReadAgent {
  now: AgentNow | null;
}

// The query of an agent, as TanStack Query takes it.
interface AgentQuery {
  queryKey: [string, string, number];
  queryFn: () => Promise<ReadAgent>;
  enabled: boolean;
  refetchInterval: (query: { state: { data: ReadAgent | undefined } }) => number | false;
}

interface AgentsNowQueries {
  queries: AgentQuery[];
  combine: (results: { data: ReadAgent | undefined }[]) => AgentsNow;
}

// The queries of the agents, and what they come to: the agents as last read, again every so often while
// they're to be, but not one the host no longer has. While they aren't to be, they're as something else
// in the page has read them.
export function agentsNowQueries(
  { readAgent }: Pick<AgentServer, "readAgent">,
  toRead: ReturnType<typeof agentsToRead>,
  reads: boolean,
): AgentsNowQueries {
  return {
    queries: toRead.map(({ agent, sent }) => ({
      queryKey: ["better-diff agent sent threads", agent, sent],
      queryFn: async () => {
        const now = await readAgent(agent);

        return { now };
      },
      enabled: reads,
      refetchInterval: ({ state }) => (state.data?.now === null ? false : readEvery),
    })),
    combine: (results) =>
      agentsRead(
        toRead,
        results.map(({ data }) => data?.now),
      ),
  };
}
