import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { z } from "zod";

import { Thing } from "../test/github-answers";
import type { Value } from "../test/github-answers";
import { failure, gitHubServer } from "../test/github-server";
import type { AllOthers, GitHub } from "../test/github-server";
import { headOf, newPull, newReview, pullChange, readBranches } from "../test/github-state";
import type { Pull } from "../test/github-state";

type Json = z.core.util.JSONType;

// Where the tests tell the tests' GitHub what to do, on the socket gh asks it through.
export const testsPath = "/_tests";

const url = z.string();

// What a test, in a process of its own, has the tests' GitHub do.
export const told = z.discriminatedUnion("do", [
  z.object({ do: z.literal("open"), pull: newPull }),
  z.object({ do: z.literal("change"), url, change: pullChange }),
  z.object({ do: z.literal("review"), url, review: newReview }),
  z.object({ do: z.literal("reviews"), url }),
  z.object({ do: z.literal("fail"), failing: failure }),
  z.object({ do: z.literal("hold"), url, field: z.string() }),
  z.object({ do: z.literal("release"), url }),
  z.object({ do: z.literal("asked"), url }),
]);

// What has the request of each pull request that's held go on, by its URL.
const releases = new Map<string, () => void>();

function answerTest(body: string, github: GitHub): Json {
  const call = told.parse(JSON.parse(body));

  switch (call.do) {
    case "open": {
      return github.open(call.pull);
    }

    case "review": {
      return github.review(call.url, call.review);
    }

    case "reviews": {
      return github.reviews(call.url);
    }

    case "asked": {
      return github.asked(call.url);
    }

    case "change": {
      github.change(call.url, call.change);
      break;
    }

    case "fail": {
      github.fail(call.failing);
      break;
    }

    case "hold": {
      releases.set(call.url, github.hold(call.field, call.url));
      break;
    }

    case "release": {
      releases.get(call.url)?.();
      break;
    }

    // no default
  }

  return null;
}

// The documents gh asks with for itself, and Paseo, by their names.
const theirs = /^(?:PullRequest(?:ForBranch|ByNumber|StatusFacts|List)|RepositoryInfo|Paseo\w+)$/u;

const chosen = z.object({
  headRefName: z.string().nullish(),
  number: z.int().nullish(),
  states: z.array(z.string()).nullish(),
});

type Owner = Record<"id" | "login" | "name", string>;

function ownerOf(name: string): Owner {
  const [login = ""] = name.split("/");

  return { id: `U_${login}`, login, name: login };
}

// What gh and Paseo ask of a repository beside what Better Diff does.
function repositoryField(name: string, field: string, pulls: readonly Pull[]): Json | undefined {
  const parent = pulls.find(({ fork }) => fork?.repository === name)?.repository;

  const fields = {
    name: name.split("/")[1] ?? "",
    owner: ownerOf(name),
    isFork: parent !== undefined,
    parent:
      parent === undefined
        ? null
        : { id: `R_${parent}`, name: parent.split("/")[1] ?? "", owner: ownerOf(parent) },
    defaultBranchRef: { name: "main" },
    viewerDefaultMergeMethod: "MERGE",
    mergeCommitAllowed: true,
    squashMergeAllowed: true,
    rebaseMergeAllowed: true,
    autoMergeAllowed: false,
  };

  return new Map<string, Json>(Object.entries(fields)).get(field);
}

// And of a pull request.
function pullField(pull: Pull, field: string): Json | undefined {
  const checks = { nodes: [{ commit: { statusCheckRollup: null } }] };
  const at = "2026-01-01T00:00:00Z";

  const fields = {
    updatedAt: at,
    mergedAt: pull.state === "MERGED" ? at : null,
    mergeable: "MERGEABLE",
    mergeStateStatus: "CLEAN",
    headRepositoryOwner: ownerOf(pull.fork?.repository ?? pull.repository),
    statusCheckRollup: checks,
    commits: checks,
  };

  return new Map<string, Json>(Object.entries(fields)).get(field);
}

const others: AllOthers = {
  ask: (name) => theirs.test(name),

  field: ({ type, fields }, name, args, view, pulls): Value => {
    if (type === "Repository") {
      const repository = z.string().parse(fields["nameWithOwner"]);

      if (name !== "pullRequests") {
        return repositoryField(repository, name, pulls) ?? null;
      }

      const { headRefName, states } = chosen.parse(args);

      const found = pulls.filter(
        (pull) =>
          pull.repository === repository &&
          (headRefName ?? pull.head.name) === pull.head.name &&
          states?.includes(pull.state) !== false,
      );

      for (const pull of found) {
        readBranches(pull);
      }

      return new Thing("PullRequestConnection", {
        totalCount: found.length,
        nodes: found.map(view.pull),
        pageInfo: { hasNextPage: false, endCursor: null },
      });
    }

    const pull = pulls.find(({ id }) => id === fields["id"]);

    return (pull && pullField(pull, name)) ?? null;
  },

  rest: (path, body, github, pulls) => {
    if (path === testsPath) {
      return answerTest(body, github);
    }

    // What gh finds a fork's pull requests by.
    const listed =
      /^\/repos\/(?<repository>[^/]+\/[^/]+)\/pulls\?.*head=(?<owner>[^:]+)(?::|%3A)(?<branch>[^&]+)/u.exec(
        path,
      )?.groups;

    if (listed !== undefined) {
      return pulls
        .filter(
          ({ repository, fork, head }) =>
            repository === listed["repository"] &&
            ownerOf(fork?.repository ?? repository).login === listed["owner"] &&
            head.name === decodeURIComponent(listed["branch"] ?? ""),
        )
        .map((pull) => ({ number: pull.number, head: { sha: headOf(pull) } }));
    }

    return new Map<string, Json>([
      ["/", {}],
      ["/event-subscriptions?per_page=1", []],
      ["/rate_limit", { resources: { graphql: { limit: 5000, remaining: 4999, reset: 4e9 } } }],
    ]).get(path);
  },
};

// Starts the tests' GitHub, which the gh each daemon's given then asks, as in e2e/gh.ts, and gives what
// stops it.
export async function startGitHub(): Promise<() => void> {
  const directory = mkdtempSync(join(tmpdir(), "better-diff-gh-"));
  const socket = join(directory, "socket");
  const stop = await gitHubServer(others).serve(socket);

  process.env["PASEO_E2E_GITHUB"] = socket;

  return () => {
    stop();
    rmSync(directory, { recursive: true, force: true });
  };
}
