import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { join } from "node:path";
import { text } from "node:stream/consumers";

import { z } from "zod";

import { gitHubModel } from "./github-model";
import type { Model, Others } from "./github-model";
import type { Pull } from "./github-state";
import { documentIn } from "./graphql";
import type { Json, Variables } from "./graphql";

export const failure = z.object({
  // What's asked for that fails, as `addPullRequestReview`, or whatever's asked next.
  of: z.string().optional(),
  // The pull request it's asked of, by its URL, or any.
  pull: z.string().optional(),
  // Whether GitHub does what it's asked all the same.
  isDone: z.boolean().default(false),
  answer: z.union([
    // The connection closes without an answer, or part of the way through one, or stays open.
    z.enum(["drop", "cut", "hang"]),
    // In place of GitHub's own.
    z.object({
      status: z.int().default(200),
      headers: z.record(z.string(), z.string()).default({ "content-type": "application/json" }),
      body: z.string().default(""),
    }),
  ]),
});

type Failure = z.output<typeof failure>;

type Answer = Failure["answer"];

export const asked = z.object({
  // The host gh meant to ask, as `api.github.localhost`.
  host: z.string(),
  method: z.string(),
  path: z.string(),
  authorization: z.string().nullable(),
  // As it was sent, and what a document in it asks for first, as `addPullRequestReview`, with its
  // variables.
  body: z.string(),
  fields: z.array(z.string()),
  variables: z.record(z.string(), z.json()),
  // Why the tests' GitHub refused it as nonsense.
  problems: z.array(z.string()),
});

export type Asked = z.infer<typeof asked>;

// What a test does with the tests' GitHub, by its pull requests' URLs, and sees of it.
export interface GitHub extends Pick<
  Model,
  "open" | "change" | "review" | "reviews" | "clear" | "idOf"
> {
  // Has the next request the failure is of fail as it says.
  fail: (failing: z.input<typeof failure>) => void;
  // Has the next requests that ask for the field, as many as it says, wait for each other, and count
  // as asked at the same moment.
  atOnce: (field: string, count: number) => void;
  // Has the next request of the pull request that asks for the field wait, before GitHub does it, until
  // what it gives is called.
  hold: (field: string, url: string) => () => void;
  // Has something happen just before it answers a request, the next being the first.
  before: (count: number, happen: () => void) => void;
  // What's been asked of the pull request, or of any, but for what gh and Paseo ask for themselves.
  asked: (url?: string) => Asked[];
}

// What else asks the tests' GitHub, of its REST API too, by its paths.
export interface AllOthers extends Others {
  rest: (path: string, body: string, github: GitHub, pulls: readonly Pull[]) => Json | undefined;
}

interface Served {
  github: GitHub;
  // How many connections to it are open.
  connections: () => number;
  // How many failures no request has had yet.
  left: () => number;
  // Serves it on the socket, and gives what stops it.
  serve: (socket: string) => Promise<() => void>;
}

function send(response: ServerResponse, answer: Answer): void {
  if (answer === "hang") {
    return;
  }

  if (answer === "drop") {
    response.socket?.destroy();

    return;
  }

  if (answer === "cut") {
    response.writeHead(200, { "content-type": "application/json", "content-length": 100 });
    response.write('{"data":', () => {
      response.socket?.destroy();
    });

    return;
  }

  response.writeHead(answer.status, answer.headers);
  response.end(answer.body);
}

// `gh auth status` looks for the scopes.
function answerWith(body: Json, status = 200): Answer {
  const headers = { "content-type": "application/json", "x-oauth-scopes": "repo, read:org" };

  return { status, headers, body: JSON.stringify(body) };
}

const request = z.object({
  query: z.string(),
  variables: z.record(z.string(), z.json()).default({}),
});

interface Read {
  name: string | undefined;
  fields: string[];
  query: string;
  variables: Variables;
}

const unread: Read = { name: undefined, fields: [], query: "", variables: {} };

// What a request asks, or nothing where it isn't GraphQL.
function readOf(body: string): Read {
  try {
    const { query, variables } = request.parse(JSON.parse(body));
    const { name, selected } = documentIn(query);

    const fields = selected.flatMap((one) => (one.kind === "field" ? [one.field.name] : []));

    return { name, fields, query, variables };
  } catch {
    return unread;
  }
}

// The token gh is signed in with as someone, by which the tests' GitHub knows them.
function tokenOf(login: string): string {
  return `gho_${login}`;
}

const signedToken = /^token gho_(?<login>.+)$/u;

export function gitHubServer(others?: AllOthers): Served {
  const model = gitHubModel(others);
  const all: Asked[] = [];
  const failures: Failure[] = [];
  // By how many requests came until then.
  const happening = new Map<number, () => void>();
  const connections = new Set<Socket>();
  const holds: { field: string; url: string; until: Promise<void> }[] = [];
  let together: { field: string; count: number; waiting: (() => void)[] } | undefined;

  const github: GitHub = {
    open: model.open,
    change: model.change,
    review: model.review,
    reviews: model.reviews,
    clear: model.clear,
    idOf: model.idOf,
    fail: (failing) => {
      failures.push(failure.parse(failing));
    },
    atOnce: (field, count) => {
      together = { field, count, waiting: [] };
    },
    hold: (field, url) => {
      let release: (() => void) | undefined;

      const until = new Promise<void>((resolve) => {
        release = resolve;
      });

      holds.push({ field, url, until });

      return () => {
        release?.();
      };
    },
    before: (count, happen) => {
      happening.set(all.length + count, happen);
    },
    asked: (url) => (url === undefined ? all : all.filter(({ body }) => model.mentions(url, body))),
  };

  // The failure the request is to have, if there's one, which no other has then.
  function failureOf({ fields, body }: Asked): Failure | undefined {
    const index = failures.findIndex(
      ({ of, pull }) =>
        (of === undefined || fields.includes(of)) &&
        (pull === undefined || model.mentions(pull, body)),
    );

    return index === -1 ? undefined : failures.splice(index, 1)[0];
  }

  // Waits until the request goes on, if it's to be held.
  async function goingOn({ fields, body }: Asked): Promise<void> {
    const index = holds.findIndex(
      ({ field, url }) => fields.includes(field) && model.mentions(url, body),
    );

    if (index !== -1) {
      await holds.splice(index, 1)[0]?.until;
    }
  }

  // Waits for those it's to be asked with, and gives the number from which on what GitHub made was
  // made beside it.
  async function turnOf(fields: readonly string[]): Promise<number> {
    const group = together;

    if (group === undefined || !fields.includes(group.field)) {
      return Infinity;
    }

    if (group.waiting.length + 1 === group.count) {
      together = undefined;

      for (const go of group.waiting) {
        go();
      }
    } else {
      await new Promise<void>((resolve) => {
        group.waiting.push(resolve);
      });
    }

    return model.next();
  }

  function doneOf(one: Asked, { query, variables }: Read, beside: number): Answer {
    const login = signedToken.exec(one.authorization ?? "")?.groups?.["login"];

    // As GitHub answers a request without a token, which isn't over any limit.
    if (login === undefined) {
      return answerWith({ message: "API rate limit exceeded for 203.0.113.1." }, 403);
    }

    if (!/^(?:\/api)?\/graphql$/u.test(one.path)) {
      one.problems.push(`No such path as ${one.path}`);

      return answerWith({ message: "Not Found" }, 404);
    }

    const host = one.host.replace(/^api\./u, "");
    const { body, problems } = model.answer(query, variables, { host, login, beside });

    one.problems.push(...problems);

    return answerWith(body);
  }

  async function answerTo(one: Asked, read: Read): Promise<Answer> {
    const answered = others?.rest(one.path, one.body, github, model.pulls);

    if (answered !== undefined) {
      return answerWith(answered);
    }

    if (read.name === undefined || others?.ask(read.name) !== true) {
      all.push(one);
      happening.get(all.length)?.();
    }

    await goingOn(one);

    const failing = failureOf(one);

    if (failing?.isDone === false) {
      return failing.answer;
    }

    const done = doneOf(one, read, await turnOf(read.fields));

    return failing?.answer ?? done;
  }

  async function serveOne(incoming: IncomingMessage, response: ServerResponse): Promise<void> {
    const { method = "", url: path = "", headers } = incoming;

    try {
      const body = await text(incoming);
      const read = readOf(body);

      const one = {
        host: headers.host ?? "",
        method,
        path,
        authorization: headers.authorization ?? null,
        body,
        fields: read.fields,
        variables: { ...read.variables },
        problems: [],
      };

      send(response, await answerTo(one, read));
    } catch (error) {
      // What asks was stopped as it asked, or a test had what can't be done be done.
      send(response, answerWith({ message: String(error) }, 500));
    }
  }

  const server = createServer((incoming, response) => {
    void serveOne(incoming, response);
  });

  server.on("connection", (connection) => {
    connections.add(connection);
    connection.on("close", () => {
      connections.delete(connection);
    });
  });

  return {
    github,
    connections: () => connections.size,
    left: () => failures.length,
    serve: async (socket) => {
      await new Promise<void>((resolve) => {
        server.listen(socket, resolve);
      });

      return () => {
        server.close();
        server.closeAllConnections();
      };
    },
  };
}

// Has the gh configured in the directory be signed in to the hosts, each as someone, and to no other.
export function signIn(directory: string, accounts: Readonly<Record<string, string>>): void {
  const hosts = Object.entries(accounts).map(
    ([host, login]) => `${host}:\n  user: ${login}\n  oauth_token: ${tokenOf(login)}\n`,
  );

  writeFileSync(join(directory, "gh", "hosts.yml"), hosts.join(""));
}

// Writes the config that has gh ask whatever it asks of any host through the socket, signed in to the
// hosts, each as someone, and gives the directory it's in.
export function configure(
  directory: string,
  socket: string,
  accounts: Readonly<Record<string, string>>,
): string {
  const config = join(directory, "gh");

  mkdirSync(config);
  writeFileSync(join(config, "config.yml"), `version: "1"\nhttp_unix_socket: ${socket}\n`);
  signIn(directory, accounts);

  return config;
}
