import type { AgentNow, NewAgent } from "./comments";
import { agentsPage, configOf } from "./feedback";
import type { AgentServer } from "./feedback";

type Send = Parameters<AgentServer["send"]>;

type Listed = ReturnType<AgentServer["listAgents"]>;

// What of Paseo's API reaches agents.
interface PaseoAgents {
  agents: {
    list: (input: {
      page: ReturnType<typeof agentsPage>;
      sort: { key: "updated_at"; direction: "desc" }[];
    }) => Listed;
    ref: (agent: string) => {
      refresh: () => Promise<{ agent: AgentNow } | null>;
      send: (
        prompt: Send[1],
        options: { activeTurnBehavior: Send[3]; attachments: Send[2] },
      ) => Promise<void>;
    };
  };
  workspaces: {
    ref: (workspace: string) => {
      agents: {
        create: (input: {
          config: ReturnType<typeof configOf>;
          title?: string;
          prompt: Send[1];
          attachments: Send[2];
        }) => Promise<{ id: string; current: () => Pick<AgentNow, "title"> | null }>;
      };
    };
  };
}

function titled({ title }: NewAgent): Pick<NewAgent, "title"> {
  return title === undefined ? {} : { title };
}

// What reaches agents through the daemon: the host's, those active most recently first, one as the
// daemon has it now, one sent a message, once the turn it's taking ends or in it, as the delivery
// says, and a new one in the workspace, which starts with it, called what the template says, if anything.
export function agentServer(paseo: PaseoAgents, workspace: string): AgentServer {
  return {
    listAgents: async (cursor) => {
      const page = await paseo.agents.list({
        page: agentsPage(cursor),
        sort: [{ key: "updated_at", direction: "desc" }],
      });

      return page;
    },
    readAgent: async (agent) => {
      const read = await paseo.agents.ref(agent).refresh();

      return read?.agent ?? null;
    },
    send: async (agent, prompt, attachments, delivery) => {
      await paseo.agents.ref(agent).send(prompt, { activeTurnBehavior: delivery, attachments });
    },
    start: async (template, prompt, attachments) => {
      const started = await paseo.workspaces
        .ref(workspace)
        .agents.create({ config: configOf(template), ...titled(template), prompt, attachments });

      return { id: started.id, title: started.current()?.title ?? null };
    },
  };
}
