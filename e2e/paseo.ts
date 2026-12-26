import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

import type { ViewValues } from "../shared/settings";

function git(args: readonly string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

const root = git(["rev-parse", "--show-toplevel"]);

const gitDirectory = git(["rev-parse", "--absolute-git-dir"]);

export const pluginId = z
  .object({ id: z.string() })
  .parse(JSON.parse(readFileSync(join(root, "paseo-plugin.json"), "utf8"))).id;

// The tests' daemons: one most tests share, and one for tests that change the settings the host
// keeps for the plugin. Every tab on a daemon shares those, so those tests take turns on a daemon of
// their own, where they can't change what the others show.
export type Daemon = "shared" | "settings";

export const daemons: readonly Daemon[] = ["shared", "settings"];

// Where the daemon keeps its state, which stays after a run, for its logs.
export function homeOf(daemon: Daemon): string {
  return join(gitDirectory, daemon === "shared" ? "paseo-e2e" : "paseo-e2e-settings");
}

// Has the daemon's host keep the values as the plugin's settings of how diffs show, as the plugin
// saved them, in an earlier version or this one, for whatever reads them next.
export function keepViewSettings(daemon: Daemon, values: ViewValues): void {
  const directory = join(homeOf(daemon), "plugin-settings", pluginId);

  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, "view.json"), JSON.stringify({ version: 1, values }));
}

const paseoUiScript = join(root, ".claude/skills/paseo-ui/paseo-ui.sh");

// Has every run of the paseo-ui skill's script from now on run the paseo it finds now, rather than
// each finding it again, and builds it, where it has to, without paseoUi's minute, as the first
// build takes some.
export function pinPaseo(): void {
  process.env["PASEO_UI_PASEO"] = execFileSync(paseoUiScript, ["which"], {
    encoding: "utf8",
  }).trim();
}

// Runs the paseo-ui skill's script, against the daemon, with what's given in its environment as well.
// Asynchronously, so a test's timeout can stop a test waiting on it, and killed after a minute, since
// nothing stops global setup waiting on a daemon that doesn't answer.
export async function paseoUi(
  daemon: Daemon,
  args: readonly string[],
  environment: NodeJS.ProcessEnv = {},
): Promise<string> {
  const output = await new Promise<string>((resolve, reject) => {
    const child = execFile(
      paseoUiScript,
      args,
      {
        encoding: "utf8",
        timeout: 60_000,
        // Playwright forces colour in its workers, which would put escape codes in what paseo prints.
        env: {
          ...process.env,
          ...environment,
          PASEO_UI_HOME: homeOf(daemon),
          FORCE_COLOR: "0",
        },
      },
      (error, stdout) => {
        if (error === null) {
          resolve(stdout);
        } else {
          const reason = child.killed
            ? `paseo-ui.sh ${args.join(" ")} didn't finish in a minute`
            : error.message;

          reject(new Error(reason, { cause: error }));
        }
      },
    );

    child.stdin?.end();
  });

  return output.trim();
}

const address = z.object({ url: z.string(), server: z.string() });

// Where a daemon serves Paseo's web UI, and its server ID.
type Address = z.infer<typeof address>;

function variableOf(daemon: Daemon): string {
  return `PASEO_E2E_${daemon.toUpperCase()}`;
}

// Passes the tests the daemon's address, from what paseo-ui.sh start printed in
// e2e/global-setup.ts.
export function passAddress(daemon: Daemon, started: string): void {
  const passed = address.parse(/^url: (?<url>.+)\nserver: (?<server>.+)$/u.exec(started)?.groups);

  process.env[variableOf(daemon)] = JSON.stringify(passed);
}

export function addressOf(daemon: Daemon): Address {
  return address.parse(JSON.parse(z.string().parse(process.env[variableOf(daemon)])));
}

// The plugin whose provider's agents the tests send review comments to, and that provider.
export const testAgent = "better-diff-test-agent";

const providers = z.array(z.object({ provider: z.string(), status: z.string() }));

async function testAgentAvailable(daemon: Daemon): Promise<boolean> {
  const listed = await paseoUi(daemon, ["paseo", "provider", "ls", "--json"]);

  return providers
    .parse(JSON.parse(listed))
    .some(({ provider, status }) => provider === testAgent && status === "available");
}

// Waits, up to `tries` half seconds, for the test agent's provider to be available, as it is once
// its plugin has loaded.
async function untilAvailable(daemon: Daemon, tries: number): Promise<void> {
  if (await testAgentAvailable(daemon)) {
    return;
  }

  if (tries === 0) {
    throw new Error("The test agent's provider didn't become available.");
  }

  await new Promise((resolve) => {
    setTimeout(resolve, 500);
  });
  await untilAvailable(daemon, tries - 1);
}

// Installs the plugin of the agents that note what they're sent, e2e/agent, on the daemon.
export async function addTestAgent(daemon: Daemon): Promise<void> {
  await paseoUi(daemon, ["paseo", "plugin", "add", join(root, "e2e", "agent"), "--id", testAgent]);
  await untilAvailable(daemon, 60);
}

// Has the daemon create a workspace as the options say, and gives its ID.
async function createWorkspace(daemon: Daemon, options: readonly string[]): Promise<string> {
  const created = await paseoUi(daemon, ["paseo", "workspace", "create", ...options, "--json"]);

  return z.object({ workspaceId: z.string() }).parse(JSON.parse(created)).workspaceId;
}

// Has Paseo make a worktree of the repository as a workspace on the daemon, on a new branch off the
// base, as it makes one for an agent, and gives the workspace's ID.
async function createPaseoWorktree(
  daemon: Daemon,
  repository: string,
  { base, branch }: PaseoWorktree,
): Promise<string> {
  const workspace = await createWorkspace(daemon, [
    "--isolation",
    "worktree",
    "--path",
    repository,
    "--mode",
    "branch-off",
    "--base",
    base,
    "--new-branch",
    branch,
  ]);

  return workspace;
}

async function archiveWorkspace(daemon: Daemon, workspace: string): Promise<void> {
  await paseoUi(daemon, ["paseo", "workspace", "archive", workspace]);
}

const projects = z.array(z.object({ projectId: z.string(), path: z.string() }));

// Deletes the project the daemon has of the repository, if it has one still, which archives its
// workspaces, and leaves the repository as it is. Without a workspace, one stays, and every page
// lists it and reads its settings, so each test would be slower than the last.
async function deleteProject(daemon: Daemon, repository: string): Promise<void> {
  const listed = projects.parse(
    JSON.parse(await paseoUi(daemon, ["paseo", "project", "ls", "--json"])),
  );

  const project = listed.find(({ path }) => path === repository);

  if (project !== undefined) {
    await paseoUi(daemon, ["paseo", "project", "delete", project.projectId]);
  }
}

// The base a worktree Paseo makes branches off, and the new branch it's on.
export interface PaseoWorktree {
  base: string;
  branch: string;
}

// Runs the test with what has Paseo make worktrees of the repository as workspaces on the daemon,
// as in createPaseoWorktree, and archives them after, which removes the worktrees, and then deletes
// the repository's project.
export async function inPaseoWorktrees(
  daemon: Daemon,
  repository: string,
  test: (make: (worktree: PaseoWorktree) => Promise<string>) => Promise<void>,
): Promise<void> {
  const made: string[] = [];

  try {
    await test(async (worktree) => {
      const workspace = await createPaseoWorktree(daemon, repository, worktree);

      made.push(workspace);

      return workspace;
    });
  } finally {
    await Promise.all(
      made.map(async (workspace) => {
        await archiveWorkspace(daemon, workspace);
      }),
    );
    await deleteProject(daemon, repository);
  }
}

// Runs the test with the repository open as a workspace on the daemon, and deletes its project after,
// so the daemon isn't left watching a directory that's gone once the repository is removed.
export async function inWorkspace(
  daemon: Daemon,
  repository: string,
  test: (workspace: string) => Promise<void>,
): Promise<void> {
  const workspace = await createWorkspace(daemon, ["--isolation", "local", "--path", repository]);

  try {
    await test(workspace);
  } finally {
    await deleteProject(daemon, repository);
  }
}
