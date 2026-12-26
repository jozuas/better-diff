import type { GitHubReviews } from "../server/github-reviews";
import type { Host } from "../server/workspace-metadata";
import type { Answer, Operation } from "./posting-world";

type OnPage = Extract<Operation, { to: "submitThere" | "addThere" }>;

// What's asked for by what the checker runs, one thing at a time.
export interface Asked {
  paseo: Host;
  reviews: GitHubReviews;
  // Does what a user does on GitHub's own page.
  onPage: (operation: OnPage) => Promise<void>;
}

// Something the checker runs, which says what came of it.
export type Run<Came> = (asked: Asked) => Promise<Came>;

// What it asks next, or what came of it, or that it failed.
export type Next<Came> = { asks: Operation } | { came: Came } | { failed: true };

type AnswerTo<To> = Extract<Answer, { to: To }>;

function isTo<To extends Answer["to"]>(answer: Answer, to: To): answer is AnswerTo<To> {
  return answer.to === to;
}

// What it asks, answered as given, in turn. The first it has no answer for is said, and never answered.
function answering(answers: readonly Answer[], onAsked: (asks: Operation) => void): Asked {
  const left = [...answers];

  async function unanswered(asks: Operation): Promise<never> {
    onAsked(asks);

    const never = await new Promise<never>(() => {});

    return never;
  }

  async function ask<To extends Operation["to"]>(
    asks: Operation & { to: To },
  ): Promise<AnswerTo<To>> {
    const answer = left.shift() ?? (await unanswered(asks));

    if (isTo(answer, asks.to)) {
      return answer;
    }

    throw new Error(answer.to === "nothing" ? "No answer." : `No answer to ${asks.to}.`);
  }

  return {
    paseo: {
      workspaces: {
        ref: () => ({
          refresh: async () => {
            const { came } = await ask({ to: "keeps" });

            return { metadata: came };
          },
          setMetadata: async (patch) => {
            await ask({ to: "keep", patch });
          },
        }),
      },
    },
    reviews: {
      mine: async () => {
        const { came } = await ask({ to: "mine" });

        return came;
      },
      read: async (id) => {
        const { came } = await ask({ to: "read", id });

        return came;
      },
      create: async (commit, body, threads) => {
        const { came } = await ask({ to: "create", commit, body, threads });

        return came;
      },
      reply: async (id, _, body) => {
        const { came } = await ask({ to: "reply", id, body });

        return came;
      },
      submit: async (id, verdict, body) => {
        const { came } = await ask({ to: "submit", id, verdict, body });

        return came;
      },
      remove: async (id) => {
        const { came } = await ask({ to: "remove", id });

        return came;
      },
    },
    onPage: async (operation) => {
      await ask(operation);
    },
  };
}

// Runs it from its start with the answers it's had, up to what it asks next, or its end. So it can go
// on from anywhere it's been in as many ways as there are answers, though it's the plugin's own code.
export async function next<Came>(run: Run<Came>, answers: readonly Answer[]): Promise<Next<Came>> {
  const came = await new Promise<Next<Came>>((resolve) => {
    async function whole(): Promise<void> {
      try {
        resolve({ came: await run(answering(answers, (asks) => resolve({ asks }))) });
      } catch {
        resolve({ failed: true });
      }
    }

    void whole();
  });

  return came;
}
