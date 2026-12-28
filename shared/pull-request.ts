import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

// The pull request of a workspace's branch, as Paseo has read it.
export const pullRequest = z.object({
  number: z.int().positive(),
  // The branch it's of, by the name it has in the worktree, as git shortens that.
  branch: z.string(),
  // The branch it's into, by its name in the repository the pull request is in.
  base: z.string(),
  // That repository, as `owner/name`, and the host it's on, as `github.com`.
  repository: z.string(),
  host: z.string(),
  // Whether that's GitHub's, whose review threads show, rather than GitLab's or Gitea's, which give
  // the base alone.
  isGitHub: z.boolean(),
  // Whether it's been merged, or closed without being: none of the two while it's open.
  state: z.enum(["merged", "closed"]).exactOptional(),
});

export type PullRequest = z.infer<typeof pullRequest>;

// What tells the pull request apart from the others the workspace's branch may have had, or from none.
export function pullKey(
  pull: Pick<PullRequest, "host" | "repository" | "number"> | undefined,
): string {
  return pull === undefined ? "" : `${pull.host}/${pull.repository}#${pull.number}`;
}

// Whether it's of the branch, by its full name. Paseo names it as git shortens that, which leaves
// `heads/` before it where a tag has its name too.
export function isPullOf({ branch }: Pick<PullRequest, "branch">, ref: string | null): boolean {
  return ref === `refs/heads/${branch}` || ref === `refs/${branch}`;
}

// The address of its page, on GitHub.
export function pullPage({
  host,
  repository,
  number,
}: Pick<PullRequest, "host" | "repository" | "number">): string {
  return `https://${host}/${repository}/pull/${number}`;
}

// Why it isn't known which pull request a branch has that's been pushed to GitHub: that GitHub's CLI isn't
// there, or isn't signed in to the host.
const unasked = z.object({ kind: z.enum(["missing", "signedOut"]), host: z.string() });

export type Unasked = z.infer<typeof unasked>;

export const pullRequestRpc = defineRpc({
  name: "pull-request.read",
  input: z.object({ workspace: z.string() }),
  output: z.object({
    // Whether Paseo has read the worktree's git state, which it does only once a client shows the
    // workspace: until it has, whether there's a pull request isn't known.
    read: z.boolean(),
    // None where the branch checked out has none, or Paseo can't ask the host it's on, and hasn't read
    // one of the branch's before.
    pullRequest: pullRequest.nullable(),
    // Whether it's the one the branch had before, as Paseo can't ask the host for it now.
    isKept: z.boolean(),
    // The others the workspace's branches have had, as they were last known.
    before: z.array(pullRequest),
    // Whether it's the viewer's, where it's been read of GitHub, by any client, and it's the last one
    // the workspace had that was.
    isOwn: z.boolean().exactOptional(),
    // What it takes for Paseo to say which it is, where there's none, as it can't ask GitHub.
    unasked: unasked.exactOptional(),
  }),
});
