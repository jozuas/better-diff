import { expect, test } from "vitest";

import { agentNow } from "../test/handed";
import { agentServer } from "./agent-server";
import type { NewAgent } from "./comments";

type Paseo = Parameters<typeof agentServer>[0];

const template: NewAgent = { provider: "claude", model: "opus", mode: null, thinking: null };

// A daemon with one agent, a1, which notes what it's asked, and once it starts another, has told
// that of it.
function daemon(current: { title: string | null } | null = null) {
  const asked: unknown[] = [];

  const paseo: Paseo = {
    agents: {
      list: async (input) => {
        asked.push(["list", input]);
        await Promise.resolve();

        return { entries: [], pageInfo: { nextCursor: "2", hasMore: true } };
      },
      ref: (agent) => ({
        refresh: async () => {
          await Promise.resolve();

          return agent === "a1" ? { agent: agentNow() } : null;
        },
        send: async (...sent) => {
          asked.push(["send", agent, ...sent]);
          await Promise.resolve();
        },
      }),
    },
    workspaces: {
      ref: (workspace) => ({
        agents: {
          create: async (input) => {
            asked.push(["create", workspace, input]);
            await Promise.resolve();

            return { id: "a2", current: () => current };
          },
        },
      }),
    },
  };

  return { server: agentServer(paseo, "w"), asked };
}

const newest = [{ key: "updated_at", direction: "desc" }];

test("the host's agents are listed a page at a time, those active last first", async () => {
  const { server, asked } = daemon();
  const { start } = { start: undefined };

  await expect(server.listAgents(start)).resolves.toMatchObject({
    pageInfo: { nextCursor: "2" },
  });
  await server.listAgents("2");

  expect(asked).toStrictEqual([
    ["list", { page: { limit: 200 }, sort: newest }],
    ["list", { page: { limit: 200, cursor: "2" }, sort: newest }],
  ]);
});

test("an agent's read as the host has it, or as none once it no longer does", async () => {
  const { server } = daemon();

  await expect(server.readAgent("a1")).resolves.toStrictEqual(agentNow());
  await expect(server.readAgent("gone")).resolves.toBeNull();
});

test("an agent's sent a message when the delivery says", async () => {
  const { server, asked } = daemon();

  await server.send("a1", "Fix it.", [], "queue");

  expect(asked).toStrictEqual([
    ["send", "a1", "Fix it.", { activeTurnBehavior: "queue", attachments: [] }],
  ]);
});

test("a new agent starts in the workspace with the message, and is called what the host calls it, if anything yet", async () => {
  const { server, asked } = daemon({ title: "Fixer" });

  await expect(server.start(template, "Fix it.", [])).resolves.toStrictEqual({
    id: "a2",
    title: "Fixer",
  });
  expect(asked).toStrictEqual([
    ["create", "w", { config: { provider: "claude/opus" }, prompt: "Fix it.", attachments: [] }],
  ]);
});

test("a new agent's called what it's said to be, where that's said", async () => {
  const { server, asked } = daemon();

  await server.start({ ...template, title: "Fixer" }, "Fix it.", []);

  expect(asked).toStrictEqual([
    [
      "create",
      "w",
      {
        config: { provider: "claude/opus" },
        title: "Fixer",
        prompt: "Fix it.",
        attachments: [],
      },
    ],
  ]);
});

test.each([null, { title: null }])(
  "a new agent has no name while the host has told %j of it",
  async (current) => {
    const { server } = daemon(current);

    await expect(server.start(template, "", [])).resolves.toStrictEqual({ id: "a2", title: null });
  },
);
