import { join } from "node:path";

import { z } from "zod";

import { configure, gitHubServer } from "./github-server";
import type { GitHub } from "./github-server";
import { inDirectory } from "./repository";
import { withVariable } from "./variables";

// The host the tests' GitHub is on, which gh asks without TLS, and which is only ever this computer,
// so a request that missed the tests' GitHub couldn't reach the real one.
export const host = "github.localhost";

// Who's signed in to it.
export const viewer = "octocat";

const signedIn = { [host]: viewer };

// What the tests of asking GitHub ask it: who's signed in.
export const viewerQuestion = {
  host,
  document: "query Viewer { viewer { login } }",
  variables: {},
  schema: z.object({ viewer: z.object({ login: z.string() }) }),
};

export interface TestGitHub extends GitHub {
  // How many connections to it are open.
  connections: () => number;
  // Has nothing answer from now on, as without a network.
  stop: () => void;
}

// Runs the test with gh, as the environment has the plugin run it, signed in to the hosts, each as
// someone, and asking a GitHub of the test's own whatever it asks of any host. What that refused as
// nonsense, as a field GitHub doesn't have, fails the test, whatever it made of it, as does a failure
// that it had come of a request that never came.
export async function withGitHub<T>(
  test: (github: TestGitHub) => Promise<T>,
  accounts: Readonly<Record<string, string>> = signedIn,
): Promise<T> {
  const result = await inDirectory(async (directory) => {
    const socket = join(directory, "socket");
    const { github, connections, left, serve } = gitHubServer();
    const stop = await serve(socket);

    try {
      const tested = await withVariable(
        "GH_CONFIG_DIR",
        configure(directory, socket, accounts),
        async () => {
          const came = await test({ ...github, connections, stop });

          return came;
        },
      );

      const problems = github.asked().flatMap((one) => one.problems);

      if (problems.length > 0) {
        throw new Error(`GitHub was asked nonsense: ${problems.join("; ")}`);
      }

      if (left() > 0) {
        throw new Error("GitHub wasn't asked what the test had fail.");
      }

      return tested;
    } finally {
      stop();
    }
  });

  return result;
}
