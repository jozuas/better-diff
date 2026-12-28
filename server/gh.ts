import { once } from "node:events";
import { text } from "node:stream/consumers";

import { spawnProcess } from "@getpaseo/plugin/server";
import { z } from "zod";

type Json = z.core.util.JSONType;

const problem = z.object({
  // As `NOT_FOUND`. A failure of the host's own has none.
  type: z.string().optional(),
  message: z.string(),
});

// What came of asking a host's GraphQL API something.
export type Answer<T> =
  | { kind: "answered"; data: T }
  // The host says why it didn't do all it was asked, with whatever data it gives beside that. It can
  // have done it all the same, as where a review with many comments takes it longer than it gives a
  // request.
  | { kind: "refused"; errors: z.infer<typeof problem>[]; data: Json | undefined }
  // gh isn't installed, or not where Paseo looks for it either.
  | { kind: "missing" }
  // gh isn't signed in to the host, or no longer: nothing was done.
  | { kind: "signedOut" }
  // An organization's single sign-on has yet to let in who gh is signed in as, which the page at the URL has
  // it do: nothing was done.
  | { kind: "unauthorized"; url: string }
  // The host had an error of its own, or took too long, and what gh says of that. It may have done what it
  // was asked or not.
  | { kind: "failed"; reason: string }
  // No answer came, or none that can be read, so the host may have done what it was asked or not.
  | { kind: "unanswered"; reason: string };

interface Question<T> {
  // The host as a pull request's URL has it, as `github.com`.
  host: string;
  // In GraphQL, with one query or mutation.
  document: string;
  variables: Readonly<Record<string, Json>>;
  // What the answer's data is read with.
  schema: z.ZodType<T>;
  // Stops waiting for an answer, which then fails, though the host may have done what it was asked.
  signal?: AbortSignal | undefined;
  // How long gh has to answer, in milliseconds.
  limit?: number;
}

// What `gh api --include` prints of an answer: a line with its status, its headers, a blank line and
// its body.
const printedAnswer =
  /HTTP\/[\d.]+ (?<status>\d{3})[^\n]*\n(?<headers>(?:[^\r\n]+\r\n)*)\r\n(?<body>.*)/su;

const printed = z.object({ status: z.string(), headers: z.string(), body: z.string() });

// The header GitHub gives with what it refuses for an organization's single sign-on, and in it, the page
// that has that let in who's asking.
const authorizing = /x-github-sso:.*url=(?<url>[^;\s]+)/iu;

// That page, where it's one of GitHub's own, or of the host's.
function pageToAuthorize(headers: string, host: string): string | undefined {
  const { url } = authorizing.exec(headers)?.groups ?? {};

  return url !== undefined && ["github.com", host].some((its) => url.startsWith(`https://${its}/`))
    ? url
    : undefined;
}

// An answer's body: what it was asked for, and what went wrong with it, or in place of both, what
// went wrong with the request, as where a token may not be used for it.
const body = z.object({
  data: z.json().optional(),
  errors: z.array(problem).default([]),
  message: z.string().optional(),
});

const nothing: z.infer<typeof body> = { errors: [] };

// What a body says, or nothing where it isn't one of GitHub's, as a page of a proxy's is.
function bodyIn(answer: string): z.infer<typeof body> {
  try {
    return body.safeParse(JSON.parse(answer)).data ?? nothing;
  } catch {
    return nothing;
  }
}

// What a refusal says, or nothing where the answer isn't one.
function refusalIn(
  status: string,
  { errors, message }: z.infer<typeof body>,
  stderr: string,
): z.infer<typeof problem>[] {
  return errors.length === 0 && status.startsWith("4") ? [{ message: message ?? stderr }] : errors;
}

function answerOf<T>(
  { stdout, stderr }: Record<"stdout" | "stderr", string>,
  { host, schema }: Pick<Question<T>, "host" | "schema">,
): Answer<T> {
  const answer = printed.safeParse(printedAnswer.exec(stdout)?.groups).data;

  if (answer === undefined) {
    return { kind: "unanswered", reason: stderr };
  }

  if (answer.status === "401") {
    return { kind: "signedOut" };
  }

  if (answer.status.startsWith("5")) {
    return { kind: "failed", reason: stderr };
  }

  const said = bodyIn(answer.body);
  const { data } = said;
  const errors = refusalIn(answer.status, said, stderr);

  if (errors.length > 0) {
    const url = pageToAuthorize(answer.headers, host);

    return url === undefined ? { kind: "refused", errors, data } : { kind: "unauthorized", url };
  }

  const read = schema.safeParse(data);

  return read.success
    ? { kind: "answered", data: read.data }
    : { kind: "unanswered", reason: stderr === "" ? z.prettifyError(read.error) : stderr };
}

// The daemon's own environment, with the PATH, the config and any token that Paseo's own gh has, but
// for what makes gh print as it does in a terminal, or more than the answer. Node leaves out a
// variable that's undefined.
function environment(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GH_FORCE_TTY: undefined,
    CLICOLOR_FORCE: undefined,
    GH_DEBUG: undefined,
    DEBUG: undefined,
  };
}

// Whether gh has a token for the host, by its exit code: the token it prints goes nowhere.
async function isSignedIn(host: string, signal: AbortSignal): Promise<boolean> {
  const child = spawnProcess("gh", ["auth", "token", "--hostname", host], {
    stdio: "ignore",
    env: environment(),
    signal,
  });

  await once(child, "close");

  return child.exitCode === 0;
}

// Why a command can't be run where it isn't there.
const missing = z.object({ code: z.literal("ENOENT") });

// Asks the host's GraphQL API through gh, as whoever is signed in to it there, so no token passes
// here. Whether anyone is, is asked each time first, which takes no request: gh signed in to another
// host only sends the request without a token, which GitHub refuses as one over its rate limit.
export async function ask<T>({
  host,
  document,
  variables,
  schema,
  signal = new AbortController().signal,
  limit = 30_000,
}: Question<T>): Promise<Answer<T>> {
  const late = AbortSignal.timeout(limit);
  const either = AbortSignal.any([signal, late]);

  try {
    if (!(await isSignedIn(host, either))) {
      return { kind: "signedOut" };
    }

    const child = spawnProcess(
      "gh",
      ["api", "graphql", "--hostname", host, "--include", "--input", "-"],
      {
        // Stryker disable next-line StringLiteral: spawn pipes the streams anyway. "pipe" picks the overload whose type says so.
        stdio: "pipe",
        env: environment(),
        signal: either,
      },
    );

    // gh that fails before reading all its input closes it, and what it prints says it failed.
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify({ query: document, variables }));

    const [stdout, stderr] = await Promise.all([
      text(child.stdout),
      text(child.stderr),
      once(child, "close"),
    ]);

    return answerOf({ stdout, stderr: stderr.trim() }, { host, schema });
  } catch (error) {
    signal.throwIfAborted();

    if (late.aborted) {
      return { kind: "unanswered", reason: `gh took more than ${limit / 1000} seconds` };
    }

    if (missing.safeParse(error).success) {
      return { kind: "missing" };
    }

    throw error;
  }
}
