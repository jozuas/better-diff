import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { IncomingMessage } from "node:http";
import { dirname, join } from "node:path";
import { text } from "node:stream/consumers";

import { expect } from "@playwright/test";
import { z } from "zod";

import { commit } from "../test/commits";
import { host } from "../test/github";
import { postedReview, startedReview } from "../test/github-model";
import type { PostedReview } from "../test/github-model";
import { asked } from "../test/github-server";
import type { Asked, failure } from "../test/github-server";
import type { newReview, pullChange } from "../test/github-state";
import { makeExecutable, runGit } from "../test/repository";
import { gitHubSocket } from "./gh";
import { testsPath } from "./github-server";
import type { told } from "./github-server";
import type { Daemon } from "./paseo";
import { refreshInPaseo } from "./paseo-refresh";

type Told = z.input<typeof told>;

// Has the tests' GitHub, which runs in the process of e2e/global-setup.ts, do it, and gives what comes
// of it.
async function tell<T>(call: Told, schema: z.ZodType<T>): Promise<T> {
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const asking = request(
      { socketPath: gitHubSocket(), path: testsPath, method: "POST" },
      resolve,
    );

    asking.on("error", reject);
    asking.end(JSON.stringify(call));
  });

  const said = await text(response);

  if (response.statusCode !== 200) {
    throw new Error(said);
  }

  return schema.parse(JSON.parse(said));
}

// Where the repository's copy of what the tests' GitHub keeps is: removed with it.
function servedFor(repository: string): string {
  return join(repository, ".git", "github");
}

// Has git in the repository reach the tests' GitHub's repositories: over ssh, as Paseo fetches from the
// remotes, by a command in ssh's place that runs what it's asked to, as ssh does there, in the
// directory they're served from, and over HTTPS, as Better Diff fetches from the pull request's, in
// that directory itself.
function serve(repository: string): void {
  const served = servedFor(repository);

  mkdirSync(served, { recursive: true });
  writeFileSync(
    join(served, "ssh"),
    `#!/bin/sh
for command; do :; done
cd '${served}' && eval "$command"
`,
  );
  makeExecutable(served, "ssh");
  runGit(repository, ["config", "core.sshCommand", `'${join(served, "ssh")}'`]);
  runGit(repository, ["config", `url.file://${served}/.insteadOf`, `https://${host}/`]);
}

// Makes the repository on the tests' GitHub, with the branches, each as the revision, has the remote
// be it, and fetches from it. Gives where it's kept.
function hostRepository(
  repository: string,
  remote: string,
  name: string,
  branches: readonly string[],
): string {
  const kept = join(servedFor(repository), `${name}.git`);

  mkdirSync(dirname(kept), { recursive: true });
  runGit(repository, ["init", "--quiet", "--bare", kept]);
  runGit(repository, ["remote", "add", remote, `git@${host}:${name}.git`]);
  runGit(repository, ["push", "--quiet", remote, ...branches]);
  runGit(repository, ["fetch", "--quiet", remote]);

  return kept;
}

interface Opening {
  number?: number;
  title?: string;
  body?: string;
  author?: string;
  createdAt?: string;
  // The local branch that the pull request is into, on GitHub by the same name.
  base?: string;
  // Whether the branch is a fork's, which is `origin` then, and the repository the pull request is in
  // `upstream`.
  isFork?: boolean;
}

// A pull request on the tests' GitHub, and what a test does with it and sees of it. Every test, and
// both daemons, share that GitHub, so each pull request is in a repository of its own.
export interface PullOnGitHub {
  url: string;
  // As `ada/app`.
  repository: string;
  change: (change: z.input<typeof pullChange>) => Promise<void>;
  // Opens another there from its branch, into the local branch that it's given, on GitHub by the same name,
  // which no page asks of but as what's beside it.
  openBeside: (opening: Pick<Opening, "title"> & { number: number; base: string }) => Promise<void>;
  // Has someone merge it there, with a merge commit, or its commits squashed into one.
  merge: (squashes?: "squashed") => Promise<void>;
  // Has someone leave a review on GitHub's own page, and gives its ID and its threads'.
  review: (review: z.input<typeof newReview>) => Promise<z.infer<typeof startedReview>>;
  // Those posted to it, and those pending, which only who they're by sees.
  reviews: () => Promise<PostedReview[]>;
  // Has someone else push a commit to its branch, of what the function makes of a clone they have, so
  // that the test's repository hasn't it. Gives its hash. After another of its commits than the last, it's
  // pushed by force.
  push: (change: (clone: string) => void, after?: string) => string;
  // Has the next request that's of it, and that the failure is of, fail as it says.
  fail: (failing: Omit<z.input<typeof failure>, "pull">) => Promise<void>;
  // Has the next request that's of it, and asks for the field, wait until what it gives is called.
  hold: (field: string) => Promise<() => Promise<void>>;
  // Has Paseo find it, once a page shows its workspace. The panel only asks Paseo for it each ten
  // seconds, so before that opens.
  found: () => Promise<void>;
  // Waits until Better Diff has asked it for the field.
  askedFor: (field: string) => Promise<void>;
  // What Better Diff has asked of it.
  asked: () => Promise<Asked[]>;
}

// Opens a pull request of the branch checked out in the repository on the tests' GitHub, with `main`
// there as well, and has the repository's remotes be what's on GitHub.
async function openPull(
  daemon: Daemon,
  repository: string,
  { base = "main", isFork = false, ...opening }: Opening = {},
): Promise<PullOnGitHub> {
  const app = `app-${randomUUID().slice(0, 8)}`;
  const name = `ada/${app}`;
  const head = runGit(repository, ["branch", "--show-current"]).trim();
  const bases = [...new Set(["main", base])];

  serve(repository);

  const [directory, fork] = isFork
    ? [
        hostRepository(repository, "upstream", name, bases),
        {
          repository: `grace/${app}`,
          directory: hostRepository(repository, "origin", `grace/${app}`, ["main", head]),
        },
      ]
    : [hostRepository(repository, "origin", name, [...bases, head]), undefined];

  // As `git push --set-upstream` does, by which gh finds a fork's pull request.
  runGit(repository, ["branch", "--quiet", `--set-upstream-to=origin/${head}`]);

  const url = await tell(
    { do: "open", pull: { number: 12, ...opening, repository: name, directory, base, head, fork } },
    z.string(),
  );

  async function allAsked(): Promise<Asked[]> {
    const all = await tell({ do: "asked", url }, z.array(asked));

    return all;
  }

  async function changeTo(change: z.input<typeof pullChange>): Promise<void> {
    await tell({ do: "change", url, change }, z.null());
  }

  return {
    url,
    repository: name,
    change: changeTo,
    openBeside: async (beside) => {
      runGit(repository, ["push", "--quiet", directory, beside.base]);
      await tell(
        { do: "open", pull: { ...beside, repository: name, directory, head, fork } },
        z.string(),
      );
    },
    merge: async (squashes) => {
      await changeTo({ state: "MERGED" });

      const last = `refs/pull/${opening.number ?? 12}/head`;
      const parents = squashes === undefined ? [base, last] : [base];

      const merged = runGit(directory, [
        "commit-tree",
        `${last}^{tree}`,
        ...parents.flatMap((parent) => ["-p", parent]),
        "-m",
        "Merge it",
      ]);

      runGit(directory, ["update-ref", `refs/heads/${base}`, merged.trim()]);
    },
    review: async (review) => {
      const made = await tell({ do: "review", url, review }, startedReview);

      return made;
    },
    reviews: async () => {
      const reviews = await tell({ do: "reviews", url }, z.array(postedReview));

      return reviews;
    },
    push: (change, after = "HEAD") => {
      const clone = join(servedFor(repository), randomUUID());
      const from = fork?.directory ?? directory;

      runGit(repository, ["clone", "--quiet", "--branch", head, from, clone]);
      runGit(clone, ["reset", "--quiet", "--hard", after]);
      change(clone);

      const pushed = commit(clone, "Pushed by someone else");

      runGit(clone, ["push", "--quiet", "--force"]);

      return pushed;
    },
    fail: async (failing) => {
      await tell({ do: "fail", failing: { ...failing, pull: url } }, z.null());
    },
    hold: async (field) => {
      await tell({ do: "hold", url, field }, z.null());

      return async () => {
        await tell({ do: "release", url }, z.null());
      };
    },
    found: async () => {
      await refreshInPaseo(daemon, repository);
    },
    askedFor: async (field) => {
      await expect
        .poll(async () => {
          const all = await allAsked();

          return all.flatMap(({ fields }) => fields);
        })
        .toContain(field);
    },
    asked: allAsked,
  };
}

export type OpenPull = (opening?: Opening) => Promise<PullOnGitHub>;

// Runs the test with what opens pull requests of the repository, which the daemon has a workspace of, as
// in openPull. What Better Diff asked of them that the tests' GitHub refused as nonsense, as a field
// GitHub doesn't have, fails the test, whatever it made of it.
export async function withPulls(
  daemon: Daemon,
  repository: string,
  test: (open: OpenPull) => Promise<void>,
): Promise<void> {
  const opened: PullOnGitHub[] = [];

  await test(async (opening) => {
    const pull = await openPull(daemon, repository, opening);

    opened.push(pull);

    return pull;
  });

  const problems = await Promise.all(
    opened.map(async (pull) => {
      const all = await pull.asked();

      return all.flatMap((one) => one.problems);
    }),
  );

  expect(problems.flat(), "nonsense asked of GitHub").toStrictEqual([]);
}
