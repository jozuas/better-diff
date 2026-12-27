import { expect, test } from "vitest";

import type { GitHubFailure } from "./github";
import { postReviewRpc } from "./posting";
import { pullThreadsRpc, resolveThreadRpc } from "./pull-threads";

test.each<[string, GitHubFailure]>([
  ["the host has no gh", { kind: "missing" }],
  ["gh isn't signed in", { kind: "signedOut" }],
  ["single sign-on refuses", { kind: "unauthorized", url: "https://github.com/orgs/acme/sso" }],
  ["GitHub refuses", { kind: "refused", reason: "The pull request is locked." }],
  ["it's asked too often", { kind: "limited", reason: "API rate limit exceeded" }],
  ["GitHub has an error of its own", { kind: "failed", reason: "gh: HTTP 502" }],
  ["no answer comes", { kind: "unanswered", reason: "error connecting to github.com" }],
])("the view's told, whatever it asked of GitHub, where %s", (_, failure) => {
  for (const { output } of [pullThreadsRpc, resolveThreadRpc, postReviewRpc]) {
    expect(output.parse(failure)).toStrictEqual(failure);
  }
});
