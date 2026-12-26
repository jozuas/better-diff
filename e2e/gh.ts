import { existsSync, mkdirSync, readdirSync, renameSync, symlinkSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";

import { z } from "zod";

import { host, viewer } from "../test/github";
import { configure, signIn } from "../test/github-server";
import type { PullOnGitHub } from "./github";
import type { Daemon } from "./paseo";

const accounts = { [host]: viewer };

// The socket of the tests' GitHub, as e2e/global-setup.ts passes it to the tests.
export function gitHubSocket(): string {
  return z.string().parse(process.env["PASEO_E2E_GITHUB"]);
}

// Where the daemon's gh and its config are, for as long as the tests' GitHub is there.
function directoryOf(daemon: Daemon): string {
  return join(dirname(gitHubSocket()), daemon);
}

function binOf(daemon: Daemon): string {
  return join(directoryOf(daemon), "bin");
}

// Makes a directory of links to all that's in the other but gh.
function linkOthers(from: string, to: string): string {
  mkdirSync(to);

  for (const name of readdirSync(from)) {
    if (name !== "gh") {
      symlinkSync(join(from, name), join(to, name));
    }
  }

  return to;
}

// Gives the daemon a gh of its own, signed in to the tests' GitHub, which it asks whatever it asks
// of any host. Gives the environment to start the daemon in, for it to find that and no other.
export function giveGh(daemon: Daemon): Record<"GH_CONFIG_DIR" | "PATH", string> {
  const directory = directoryOf(daemon);
  const bin = binOf(daemon);
  const path = z.string().parse(process.env["PATH"]).split(delimiter);
  const having = path.filter((one) => existsSync(join(one, "gh")));
  const [found] = having;

  if (found === undefined) {
    throw new Error("The end-to-end tests need gh, which isn't on the PATH.");
  }

  mkdirSync(bin, { recursive: true });
  symlinkSync(join(found, "gh"), join(bin, "gh"));

  const others = path.map((one, index) =>
    having.includes(one) ? linkOthers(one, join(directory, `path-${index}`)) : one,
  );

  return {
    GH_CONFIG_DIR: configure(directory, gitHubSocket(), accounts),
    PATH: [bin, ...others].join(delimiter),
  };
}

// What a test does with the gh of its daemon's host, once Paseo has found the pull request: a host
// Paseo doesn't know, it asks gh about, and where that isn't signed in to it, not again for a minute,
// for any test.
interface Gh {
  // Signs out of the tests' GitHub, as `gh auth logout` does.
  signOut: (pull: PullOnGitHub) => Promise<void>;
  // Has the host have no gh.
  uninstall: (pull: PullOnGitHub) => Promise<void>;
}

// Runs the test with what changes the daemon's gh, which is there and signed in again after it.
export async function withGh(daemon: Daemon, test: (gh: Gh) => Promise<void>): Promise<void> {
  if (daemon === "shared") {
    throw new Error(
      "Every other test has this daemon's gh too: its file has to call changesSettings.",
    );
  }

  const directory = directoryOf(daemon);
  const bin = binOf(daemon);
  const uninstalled = `${bin}-uninstalled`;

  try {
    await test({
      signOut: async (pull) => {
        await pull.found();
        signIn(directory, {});
      },
      uninstall: async (pull) => {
        await pull.found();
        renameSync(bin, uninstalled);
      },
    });
  } finally {
    signIn(directory, accounts);

    if (existsSync(uninstalled)) {
      renameSync(uninstalled, bin);
    }
  }
}
