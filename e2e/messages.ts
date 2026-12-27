import type { Page, WebSocketRoute } from "@playwright/test";
import { z } from "zod";

import { pluginId } from "./paseo";

// The daemon's answer to a request the page invoked one of a plugin's methods with.
export const rpcResponse = z.object({
  message: z.object({
    type: z.literal("plugin.rpc.invoke.response"),
    payload: z.object({ requestId: z.string() }),
  }),
});

export const reviewChangeRequest = z.object({
  message: z.object({
    type: z.literal("plugin.rpc.invoke.request"),
    requestId: z.string(),
    pluginId: z.literal(pluginId),
    method: z.literal("review.change"),
  }),
});

export const diffReadRequest = z.object({
  message: z.object({
    type: z.literal("plugin.rpc.invoke.request"),
    requestId: z.string(),
    pluginId: z.literal(pluginId),
    method: z.literal("diff.read"),
    input: z.object({ path: z.string() }),
  }),
});

// A request the page invokes the plugin's method with.
export function requestOf(method: string): z.ZodType {
  return z.object({
    message: z.object({
      type: z.literal("plugin.rpc.invoke.request"),
      pluginId: z.literal(pluginId),
      method: z.literal(method),
    }),
  });
}

export const listRequest = z.object({
  message: z.object({
    type: z.literal("plugin.rpc.invoke.request"),
    requestId: z.string(),
    pluginId: z.literal(pluginId),
    method: z.literal("changes.list"),
  }),
});

export const actionRequest = z.object({
  message: z.object({
    type: z.literal("plugin.rpc.invoke.request"),
    pluginId: z.literal(pluginId),
    method: z.string().startsWith("diff.apply-"),
  }),
});

// A request the page has a base kept for a branch with, or with null for the base, the one kept
// forgotten.
export function keepRequest(
  base: z.ZodString | z.ZodNull,
): z.ZodType<{ message: { requestId: string } }> {
  return z.object({
    message: z.object({
      type: z.literal("plugin.rpc.invoke.request"),
      requestId: z.string(),
      pluginId: z.literal(pluginId),
      method: z.literal("base.keep"),
      input: z.object({ base }),
    }),
  });
}

// What the daemon tells the page of a workspace once it changes, as its metadata does.
const workspaceUpdate = z.object({ message: z.object({ type: z.literal("workspace_update") }) });

// A request that subscribes the page to changes.
export const watchRequest = z.object({
  message: z.object({
    type: z.literal("plugin.rpc.subscribe.request"),
    requestId: z.string(),
    pluginId: z.literal(pluginId),
    method: z.literal("changes.watch"),
  }),
});

// The daemon's answer to one that subscribes the page, and what it then tells it.
export const subscribeResponse = z.object({
  message: z.object({
    type: z.literal("plugin.rpc.subscribe.response"),
    payload: z.object({ requestId: z.string(), subscriptionId: z.string() }),
  }),
});

export const subscriptionEvent = z.object({
  message: z.object({
    type: z.literal("plugin.rpc.event"),
    payload: z.object({ subscriptionId: z.string() }),
  }),
});

// What the daemon tells the page once it has closed the subscription.
export function closedMessage(subscriptionId: string): string {
  return JSON.stringify({
    type: "session",
    message: { type: "plugin.rpc.closed", payload: { subscriptionId } },
  });
}

// A message between the page and the daemon, as the schema reads it, if it does. Text that isn't
// JSON doesn't.
export function read<Message>(
  schema: z.ZodType<Message>,
  message: string | Buffer,
): Message | undefined {
  const text = z.string().safeParse(message);

  if (!text.success) {
    return undefined;
  }

  try {
    return schema.safeParse(JSON.parse(text.data)).data;
  } catch {
    return undefined;
  }
}

// From the function it gives on, has the page's changes of the review never reach the daemon, as what
// a page sends as it goes away may not, until the page connects again, and lets everything else
// through. Before the page connects.
export async function loseChanges(page: Page): Promise<() => void> {
  let losing = false;

  await page.routeWebSocket(/./u, (socket) => {
    const server = socket.connectToServer();

    losing = false;

    socket.onMessage((message) => {
      if (!losing || read(reviewChangeRequest, message) === undefined) {
        server.send(message);
      }
    });
  });

  return () => {
    losing = true;
  };
}

// What cuts a page off from the daemon, and lets it connect again.
interface Cutting {
  cut: () => Promise<void>;
  mend: () => void;
}

// Has the page's connection to the daemon close once it's cut, as where the host can't be reached any
// more, and each it opens after that, until it's mended, as Paseo goes on trying. Before the page connects.
export async function cutting(page: Page): Promise<Cutting> {
  const open = new Set<WebSocketRoute>();
  let isCut = false;

  await page.routeWebSocket(/./u, (socket) => {
    if (isCut) {
      void socket.close();
    } else {
      socket.connectToServer();
      open.add(socket);
    }
  });

  return {
    cut: async () => {
      isCut = true;
      await Promise.all(
        [...open].map(async (socket) => {
          await socket.close();
        }),
      );
      open.clear();
    },
    mend: () => {
      isCut = false;
    },
  };
}

// Counts the messages the page sends the daemon from now on that the schema reads, and gives how many
// there have been. Before the page connects.
export function countSent(page: Page, schema: z.ZodType): () => number {
  let count = 0;

  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      if (read(schema, payload) !== undefined) {
        count += 1;
      }
    });
  });

  return () => count;
}

// What lets messages held back reach the daemon, and how many were.
export interface Held {
  release: () => void;
  held: () => number;
}

// Keeps the page's messages to the daemon that the schema reads from reaching it until they're
// released, and lets the others through, and those after they're released.
export async function hold(page: Page, schema: z.ZodType): Promise<Held> {
  const held: (() => void)[] = [];
  let count = 0;
  let released = false;

  await page.routeWebSocket(/./u, (socket) => {
    const server = socket.connectToServer();

    socket.onMessage((message) => {
      if (!released && read(schema, message) !== undefined) {
        count += 1;
        held.push(() => {
          server.send(message);
        });
      } else {
        server.send(message);
      }
    });
  });

  return {
    release: () => {
      released = true;

      for (const send of held.splice(0)) {
        send();
      }
    },
    held: () => count,
  };
}

// Whether the daemon's message is its answer to the page's request.
function answers(message: string | Buffer, requestId: string): boolean {
  return read(rpcResponse, message)?.message.payload.requestId === requestId;
}

// Keeps the daemon's answer to the page's first request that the schema reads from reaching the
// page, and lets everything else through.
export async function holdAnswer(
  page: Page,
  schema: z.ZodType<{ message: { requestId: string } }>,
): Promise<void> {
  let first: string | undefined;

  await page.routeWebSocket(/./u, (socket) => {
    const server = socket.connectToServer();

    socket.onMessage((message) => {
      first ??= read(schema, message)?.message.requestId;
      server.send(message);
    });

    server.onMessage((message) => {
      if (first === undefined || !answers(message, first)) {
        socket.send(message);
      }
    });
  });
}

// What lets the page be told of its workspaces again, and whether its request has been answered.
interface Untold {
  release: () => void;
  answered: () => boolean;
}

// From the page's first request that the schema reads on, keeps what the daemon tells the page of
// its workspaces from reaching it until it's released, and lets everything else through, as its
// answer to the request.
export async function holdTold(
  page: Page,
  schema: z.ZodType<{ message: { requestId: string } }>,
): Promise<Untold> {
  const held: (() => void)[] = [];
  let first: string | undefined;
  let answered = false;
  let released = false;

  await page.routeWebSocket(/./u, (socket) => {
    const server = socket.connectToServer();

    socket.onMessage((message) => {
      first ??= read(schema, message)?.message.requestId;
      server.send(message);
    });

    server.onMessage((message) => {
      if (first !== undefined && !released && read(workspaceUpdate, message) !== undefined) {
        held.push(() => {
          socket.send(message);
        });
      } else {
        socket.send(message);
        answered ||= first !== undefined && answers(message, first);
      }
    });
  });

  return {
    release: () => {
      released = true;

      for (const send of held.splice(0)) {
        send();
      }
    },
    answered: () => answered,
  };
}

// The daemon's answer to the page's asking for its workspaces, as they are now.
const workspacesAnswer = z.object({
  message: z.object({ type: z.literal("fetch_workspaces_response") }),
});

// What keeps the daemon from telling the page of its workspaces, and lets it again, and whether the
// page has had the changes it lists, since it connected again meanwhile.
interface Unasked {
  hold: () => void;
  release: () => void;
  listed: () => boolean;
}

// Once it's held, keeps all the daemon tells the page of its workspaces from reaching it, asked or
// not, until it's released, as if the daemon were slow to, and lets everything else through. Before
// the page connects.
export async function holdWorkspaces(page: Page): Promise<Unasked> {
  const kept: (() => void)[] = [];
  let listed = false;
  let holding = false;

  await page.routeWebSocket(/./u, (socket) => {
    const server = socket.connectToServer();
    const since = holding;
    let listing: string | undefined;

    socket.onMessage((message) => {
      listing ??= read(listRequest, message)?.message.requestId;
      server.send(message);
    });

    server.onMessage((message) => {
      const telling = read(workspaceUpdate, message) ?? read(workspacesAnswer, message);

      if (holding && telling !== undefined) {
        kept.push(() => {
          socket.send(message);
        });
      } else {
        socket.send(message);
        listed ||= since && listing !== undefined && answers(message, listing);
      }
    });
  });

  return {
    hold: () => {
      holding = true;
    },
    release: () => {
      holding = false;

      for (const send of kept.splice(0)) {
        send();
      }
    },
    listed: () => listed,
  };
}
