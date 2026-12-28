import { z } from "zod";

import type { Unasked } from "../shared/pull-request";
import { repositoryAt } from "../shared/remote-urls";
import { git } from "./git";
import { dataOf, readOrFailure } from "./github";
import { remotesFetched } from "./remotes";

// GitHub's own host, a company's own, by the name GitHub suggests for one, or one GitHub runs for it. Not
// a name of ssh's for one, as `github.com-work`, which nobody can sign in to.
const gitHubs = /(?:^|\.)github\.(?:[\w-]+\.)*[a-z]+$|\.ghe\.com$/u;

const who = {
  document: "query Viewer { viewer { login } }",
  schema: z.object({ viewer: z.object({ login: z.string() }) }),
  variables: {},
  limit: 5000,
};

// The host of GitHub's the branch has been pushed to, by its name there as last fetched, but for a
// remote's default branch, which pull requests go into.
async function pushedTo(directory: string, branch: string): Promise<string | undefined> {
  const remotes = await remotesFetched(directory);

  const output = await git(directory, "for-each-ref", [
    "--format=%(refname) %(symref)",
    ...remotes.flatMap(({ remote }) => [
      `refs/remotes/${remote}/HEAD`,
      `refs/remotes/${remote}/${branch}`,
    ]),
  ]);

  const refs = new Set(output.toString().split("\n"));

  return remotes
    .filter(({ remote }) => {
      const pushed = `refs/remotes/${remote}/${branch}`;

      return refs.has(`${pushed} `) && !refs.has(`refs/remotes/${remote}/HEAD ${pushed}`);
    })
    .flatMap(({ url }) => repositoryAt(url)?.host ?? [])
    .find((host) => gitHubs.test(host));
}

// Why GitHub can't be asked for the pull request of the branch, where that's been pushed there: that `gh`
// isn't here, or isn't signed in to the host.
export async function unaskedOf(directory: string, branch: string): Promise<Unasked | undefined> {
  const host = await pushedTo(directory, branch);

  if (host === undefined) {
    return undefined;
  }

  const read = await readOrFailure(async () => {
    await dataOf({ host, ...who });

    return { kind: "read" as const };
  });

  return read.kind === "missing" || read.kind === "signedOut"
    ? { kind: read.kind, host }
    : undefined;
}
