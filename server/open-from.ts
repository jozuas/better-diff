import { z } from "zod";

const node = z
  .object({ number: z.int(), url: z.string(), baseRefName: z.string() })
  .transform(({ number, url, baseRefName: base }) => ({ number, url, base }));

// The pull requests that are open from a branch, each with its page and what it's into: none once the
// branch is gone.
const openFrom = z
  .object({ associatedPullRequests: z.object({ nodes: z.array(node) }) })
  .nullable()
  .transform((branch) => branch?.associatedPullRequests.nodes ?? []);

// What GitHub's asked for of a pull request to know those open from its branch, and reads that with.
export const openFromHead = {
  selected: `
headRef {
  associatedPullRequests(first: 20, states: [OPEN]) { nodes { number url baseRefName } }
}`,
  schema: openFrom,
};

// The others, of the same repository, open from the branch of the pull request with the page.
export function othersOpen(
  page: string,
  open: z.output<typeof openFrom>,
): z.output<typeof openFrom> {
  const beside = page.slice(0, page.lastIndexOf("/") + 1);

  return open.filter(({ url }) => url !== page && url.startsWith(beside));
}

// The state of a pull request as GitHub gives it.
export const pullState = z
  .enum(["OPEN", "MERGED", "CLOSED"])
  .transform((state) => ({ OPEN: "open", MERGED: "merged", CLOSED: "closed" } as const)[state]);

// What GitHub's asked of a pull request that a branch had, to know whether it still has it: whether it's
// open, what it's into, and the others open from its branch.
export const standing = {
  document: `
query PullRequestStanding($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) { url state baseRefName ${openFromHead.selected} }
  }
}`,
  schema: z
    .object({
      repository: z.object({
        pullRequest: z.object({
          url: z.string(),
          state: pullState,
          baseRefName: z.string(),
          headRef: openFrom,
        }),
      }),
    })
    .transform(({ repository: { pullRequest } }) => ({
      state: pullRequest.state,
      base: pullRequest.baseRefName,
      others: othersOpen(pullRequest.url, pullRequest.headRef),
    })),
};
